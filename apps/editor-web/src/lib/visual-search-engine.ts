import type { CatalogItem } from '@scifig/editor-core';
import { apiUrl } from './api.js';
import {
  clipEmbedImage,
  getClipReadyDevice,
  rasterizeUrlToDataUrl,
  siglipEmbedImage
} from './clip-client.js';
import { getStaticCatalogItemsByIds, searchStaticCatalog } from './static-catalog.js';
import {
  matchConceptsByFilenameHint,
  SCIENTIFIC_VISUAL_CONCEPTS,
  type ScientificVisualConcept
} from './visual-concepts.js';
import {
  computeDatabaseConsensusTokens,
  loadSiglipVisualIndex,
  loadStructuralVisualIndex,
  querySiglipConcepts,
  querySiglipDatabase,
  queryStructuralDatabase,
  type DatabaseVisualHit
} from './visual-db-index.js';
import {
  computeStructuralDescriptor,
  computeVisualDescriptorFromUrl,
  cosineSimilarity,
  getAllVisualIndexRecords,
  loadImageElement,
  maxMirrorCosineSimilarity,
  putVisualIndexRecords,
  type StructuralDescriptor,
  type VisualIndexRecord
} from './visual-descriptor.js';
import { searchWikimediaScientificSvgs } from './wikimedia-search.js';

interface CachedQueryImage {
  imageDataUrl: string;
  fileName: string;
  descriptor: StructuralDescriptor;
  siglipEmbedding: number[] | null;
  detectedConcepts: DetectedConcept[];
  dbHits: DatabaseVisualHit[];
  engine: VisualSearchOutput['engine'];
  lowConfidence: boolean;
}

let lastAnalyzedCache: CachedQueryImage | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export type MatchTier = 'exact' | 'similar' | 'approx';

export interface VisualSearchResultItem {
  item: CatalogItem;
  tier: MatchTier;
  score: number; // 0..100
  semanticScore: number; // 0..100
  visualScore: number; // 0..100
  reasonPt: string;
  reasonEn: string;
}

export interface DetectedConcept {
  concept: ScientificVisualConcept;
  confidence: number; // 0..100 (calibrated honest confidence, NOT inflated softmax!)
  origin: 'siglip-db' | 'siglip' | 'db-consensus' | 'filename';
}

export interface VisualSearchOutput {
  engine: 'cloud-gemini' | 'siglip-webgpu' | 'siglip-wasm' | 'db-structural' | 'local-descriptor';
  descriptor: StructuralDescriptor;
  detectedConcepts: DetectedConcept[];
  activeQuery: string;
  results: VisualSearchResultItem[];
  indexedCount: number;
  clipIndexedCount: number;
  /** True when neither direct DB visual similarity nor concept confidence is strong enough to trust blindly. */
  lowConfidence: boolean;
}

async function fetchCatalogCandidates(query: string, limit = 24): Promise<CatalogItem[]> {
  try {
    const res = await fetch(
      apiUrl(`/api/catalog/search?q=${encodeURIComponent(query)}&limit=${limit}`)
    );
    if (res.ok) {
      const data = (await res.json()) as { items?: CatalogItem[] };
      if (Array.isArray(data.items) && data.items.length > 0) return data.items;
    }
  } catch {
    // Fallback to client static catalog
  }
  const st = await searchStaticCatalog({ q: query, limit });
  return st.items;
}

function classifyTier(score: number, allowExact: boolean): MatchTier {
  if (allowExact && score >= 68) return 'exact';
  if (score >= 44) return 'similar';
  return 'approx';
}

/**
 * Scores every concept using BOTH:
 * - Precomputed multi-prompt SigLIP text cosine (when available)
 * - Consensus voting from the Top-10 nearest visual neighbors directly inside the database!
 */
function rankValidatedConcepts(
  siglipConceptScores: ReadonlyMap<string, number>,
  dbConsensusTokens: ReadonlyMap<string, number>
): { ranked: DetectedConcept[]; topRawStrength: number } {
  const scored: Array<{
    concept: ScientificVisualConcept;
    combined: number;
    rawSiglip: number;
    dbVote: number;
  }> = [];

  let maxDbVote = 0;
  const voteEntries: Array<{ concept: ScientificVisualConcept; vote: number }> = [];
  for (const c of SCIENTIFIC_VISUAL_CONCEPTS) {
    const tokens = `${c.id} ${c.searchQuery} ${c.labelEn}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    const seen = new Set<string>();
    let vote = 0;
    for (const t of tokens) {
      if (seen.has(t)) continue;
      seen.add(t);
      vote += dbConsensusTokens.get(t) ?? 0;
    }
    if (vote > maxDbVote) maxDbVote = vote;
    voteEntries.push({ concept: c, vote });
  }

  for (const { concept, vote } of voteEntries) {
    const rawSiglip = siglipConceptScores.get(concept.id) ?? 0;
    const normVote = maxDbVote > 0 ? vote / maxDbVote : 0;
    // Database consensus strongly validates or overrides uncertain text predictions!
    const combined =
      siglipConceptScores.size > 0
        ? rawSiglip * 1.45 + normVote * 0.22
        : normVote;
    scored.push({ concept, combined, rawSiglip, dbVote: normVote });
  }

  scored.sort((a, b) => b.combined - a.combined);

  // Convert raw SigLIP cosine (typically 0.02..0.28 for zero-shot) + DB consensus into an honest 0..99% confidence
  const top = scored[0];
  const topRawStrength = top ? top.rawSiglip : 0;
  const ranked: DetectedConcept[] = scored
    .slice(0, 4)
    .filter((s) => (siglipConceptScores.size > 0 ? s.combined > 0.05 : s.dbVote >= 0.4))
    .map((s) => {
      let conf: number;
      let origin: DetectedConcept['origin'];
      if (siglipConceptScores.size > 0) {
        // Empirically calibrated for SigLIP multi-prompt cosine: 0.04 ≈ weak, 0.10 ≈ clear match, 0.17+ ≈ very strong
        const sigNorm = Math.max(0, Math.min(1, (s.rawSiglip - 0.03) / 0.14));
        conf = Math.round(Math.min(97, Math.max(5, (sigNorm * 0.72 + s.dbVote * 0.28) * 100)));
        origin = s.dbVote >= 0.45 ? 'siglip-db' : 'siglip';
      } else {
        conf = Math.round(Math.min(72, Math.max(18, s.dbVote * 68)));
        origin = 'db-consensus';
      }
      return { concept: s.concept, confidence: conf, origin };
    });

  return { ranked, topRawStrength };
}

/**
 * Runs definitive Database-First Local AI Visual Search:
 * 1) Always computes instant 92-dim perceptual structural fingerprint (< 20 ms, 0 MB AI).
 * 2) Always validates directly against SciRender's precomputed catalog visual index FIRST
 *    (SigLIP `int8` ~1.2 MB when AI enabled, or structural `int8` ~145 KB immediately!).
 * 3) Votes on scientific concepts using Top-10 nearest database icons BEFORE expanding search.
 * 4) Applies honest confidence calibration — never displays fake "Exata · 87%" on weak guesses!
 */
export async function runVisualSearch(opts: {
  imageDataUrl: string;
  fileName?: string;
  overrideQuery?: string;
  includeWikimedia?: boolean;
  useClipIfReady?: boolean;
  forceClip?: boolean;
  /** When true (Cloud AI Gemini result), completely isolate results from local SigLIP/DB shape guesses. */
  cloudOverride?: boolean;
  cloudLabel?: string;
}): Promise<VisualSearchOutput> {
  const {
    imageDataUrl,
    fileName = '',
    overrideQuery,
    includeWikimedia = true,
    useClipIfReady = true,
    forceClip = false,
    cloudOverride = false,
    cloudLabel
  } = opts;

  const isCloudMode = Boolean(cloudOverride && overrideQuery && overrideQuery.trim());
  const shouldRunSiglip = !isCloudMode && (forceClip || (useClipIfReady && getClipReadyDevice() !== null));

  let descriptor: StructuralDescriptor;
  let siglipEmbedding: number[] | null = null;
  let detectedConcepts: DetectedConcept[] = [];
  let dbHits: DatabaseVisualHit[] = [];
  let engine: VisualSearchOutput['engine'] = isCloudMode ? 'cloud-gemini' : 'local-descriptor';
  let lowConfidence = false;
  let precomputedCount = 0;

  const canReuseCache =
    !isCloudMode &&
    lastAnalyzedCache !== null &&
    lastAnalyzedCache.imageDataUrl === imageDataUrl &&
    lastAnalyzedCache.fileName === fileName &&
    (!shouldRunSiglip || lastAnalyzedCache.siglipEmbedding !== null);

  if (isCloudMode) {
    // Cloud AI mode: zero interference from local SigLIP/shape guesses!
    const img = await loadImageElement(imageDataUrl, false);
    descriptor = computeStructuralDescriptor(img);
    detectedConcepts = [];
    dbHits = [];
    lowConfidence = false;
  } else if (canReuseCache && lastAnalyzedCache) {
    descriptor = lastAnalyzedCache.descriptor;
    siglipEmbedding = lastAnalyzedCache.siglipEmbedding;
    detectedConcepts = lastAnalyzedCache.detectedConcepts;
    dbHits = lastAnalyzedCache.dbHits;
    engine = lastAnalyzedCache.engine;
    lowConfidence = lastAnalyzedCache.lowConfidence;
  } else {
    const img = await loadImageElement(imageDataUrl, false);
    descriptor = computeStructuralDescriptor(img);

    if (shouldRunSiglip) {
      const [normalizedPng, dbIdx] = await Promise.all([
        rasterizeUrlToDataUrl(imageDataUrl, 224),
        loadSiglipVisualIndex()
      ]);
      const embRes = await siglipEmbedImage(normalizedPng);
      siglipEmbedding = embRes.embedding;
      engine = embRes.device === 'webgpu' ? 'siglip-webgpu' : 'siglip-wasm';

      const siglipConceptMap = new Map<string, number>();
      if (dbIdx) {
        precomputedCount = dbIdx.count;
        // STEP 1: Direct image → database icon search across ALL pre-indexed catalog items!
        dbHits = querySiglipDatabase(dbIdx, siglipEmbedding, 36);
        // STEP 2: Multi-prompt SigLIP concept scoring from precomputed 40 KB concept bank
        for (const ch of querySiglipConcepts(dbIdx, siglipEmbedding)) {
          siglipConceptMap.set(ch.id, ch.cosine);
        }
      }

      // STEP 3: Database consensus voting validates/overrides noisy text guesses!
      const consensusTokens = computeDatabaseConsensusTokens(dbHits, 10);
      const { ranked, topRawStrength } = rankValidatedConcepts(siglipConceptMap, consensusTokens);
      detectedConcepts = ranked;

      const topDbCosine = dbHits[0]?.cosine ?? 0;
      // p95 unrelated SigLIP cosine ≈ 0.68; below both thresholds means genuinely uncertain match
      lowConfidence = topDbCosine < 0.68 && topRawStrength < 0.09;
    } else {
      // Instant 0-MB Database-First fallback using precomputed 92-dim structural index
      const structIdx = await loadStructuralVisualIndex();
      if (structIdx) {
        precomputedCount = structIdx.count;
        engine = 'db-structural';
        dbHits = queryStructuralDatabase(structIdx, descriptor.structVec, descriptor.aspectRatio, 36);
        const consensusTokens = computeDatabaseConsensusTokens(dbHits, 10);
        const { ranked } = rankValidatedConcepts(new Map(), consensusTokens);
        detectedConcepts = ranked;
        lowConfidence = (dbHits[0]?.sim ?? 0) < 0.62;
      } else {
        lowConfidence = true;
      }
    }

    // Transparent filename hint ONLY if DB/AI gave no clear concept
    const nameHints = matchConceptsByFilenameHint(fileName);
    if (nameHints.length > 0 && (detectedConcepts.length === 0 || lowConfidence)) {
      const hintConcepts = nameHints.slice(0, 3).map((c, idx) => ({
        concept: c,
        confidence: Math.max(40, 78 - idx * 12),
        origin: 'filename' as const
      }));
      detectedConcepts = [...hintConcepts, ...detectedConcepts].slice(0, 4);
      if (engine !== 'siglip-webgpu' && engine !== 'siglip-wasm') lowConfidence = false;
    }

    lastAnalyzedCache = {
      imageDataUrl,
      fileName,
      descriptor,
      siglipEmbedding,
      detectedConcepts,
      dbHits,
      engine,
      lowConfidence
    };
  }

  // Also check user's personal IndexedDB custom vector cache
  const indexRows = await getAllVisualIndexRecords();
  const clipIndexedCount = indexRows.filter((r) => r.clipVec && r.clipVec.length > 0).length + precomputedCount;

  const vectorScoreMap = new Map<string, { visualSim: number; cosine: number; usedSiglipDb: boolean; usedClipVec: boolean }>();
  for (const h of dbHits) {
    vectorScoreMap.set(h.id, {
      visualSim: h.sim,
      cosine: h.cosine,
      usedSiglipDb: h.engine === 'siglip-db',
      usedClipVec: h.engine === 'siglip-db'
    });
  }
  for (const rec of indexRows) {
    if (vectorScoreMap.has(rec.assetId)) continue;
    if (siglipEmbedding && rec.clipVec && rec.clipVec.length === siglipEmbedding.length) {
      const cSim = Math.max(0, cosineSimilarity(siglipEmbedding, rec.clipVec));
      const norm = Math.min(1, Math.max(0, (cSim - 0.56) / 0.34));
      vectorScoreMap.set(rec.assetId, { visualSim: norm, cosine: cSim, usedSiglipDb: false, usedClipVec: true });
    } else if (rec.structVec.length === descriptor.structVec.length) {
      const sSim = Math.max(0, maxMirrorCosineSimilarity(descriptor.structVec, rec.structVec));
      const aspectDiff = Math.abs(Math.log((descriptor.aspectRatio || 1) / (rec.aspectRatio || 1)));
      const aspectBonus = Math.max(0, 1 - aspectDiff * 0.55);
      vectorScoreMap.set(rec.assetId, { visualSim: sSim * 0.8 + aspectBonus * 0.2, cosine: sSim, usedSiglipDb: false, usedClipVec: false });
    }
  }

  // Determine validated semantic search query
  const topConcept = detectedConcepts[0]?.concept;
  const activeQuery =
    overrideQuery && overrideQuery.trim()
      ? overrideQuery.trim()
      : topConcept
      ? topConcept.searchQuery
      : descriptor.aspectHint === 'tall'
      ? 'flask | cylinder | tube | pipette | burette | column'
      : descriptor.aspectHint === 'wide'
      ? 'hplc | chromatogram | membrane | dna | microscope | centrifuge'
      : 'erlenmeyer | beaker | cell | molecule | flask | microscope';

  const wikiTerm =
    overrideQuery?.trim() || topConcept?.wikimediaQuery || topConcept?.labelEn || 'laboratory glassware';

  // Fetch canonical CatalogItems for direct DB hits + semantic search + Wikimedia in parallel!
  const topDbIds = isCloudMode ? [] : dbHits.slice(0, 20).map((h) => h.id);
  const [resolvedDbItems, catalogCandidates, wikiCandidates] = await Promise.all([
    topDbIds.length > 0
      ? getStaticCatalogItemsByIds(topDbIds).catch(() => new Map<string, CatalogItem>())
      : Promise.resolve(new Map<string, CatalogItem>()),
    fetchCatalogCandidates(activeQuery, isCloudMode ? 28 : 20),
    includeWikimedia
      ? searchWikimediaScientificSvgs(wikiTerm, 6).catch(() => [])
      : Promise.resolve([])
  ]);

  const poolMap = new Map<string, CatalogItem>();
  // In local mode, direct database visual matches enter the pool FIRST!
  for (const id of topDbIds) {
    const it = resolvedDbItems.get(id);
    if (it) poolMap.set(it.id, it);
  }
  for (const item of catalogCandidates) poolMap.set(item.id, item);
  for (const item of wikiCandidates) poolMap.set(item.id, item);

  // Live structural check only for semantic candidates not already in our precomputed DB index
  const poolList = [...poolMap.values()];
  const toScoreLive = isCloudMode ? [] : poolList.filter((it) => !vectorScoreMap.has(it.id)).slice(0, 12);
  const newIndexEntries: VisualIndexRecord[] = [];
  await Promise.allSettled(
    toScoreLive.map(async (item) => {
      try {
        const thumbUrl = apiUrl(item.thumbnailUrl);
        const desc = await withTimeout(computeVisualDescriptorFromUrl(thumbUrl), 2200);
        const sSim = Math.max(0, maxMirrorCosineSimilarity(descriptor.structVec, desc.structVec));
        const aspectDiff = Math.abs(Math.log((descriptor.aspectRatio || 1) / (desc.aspectRatio || 1)));
        const aspectBonus = Math.max(0, 1 - aspectDiff * 0.55);
        vectorScoreMap.set(item.id, { visualSim: sSim * 0.8 + aspectBonus * 0.2, cosine: sSim, usedSiglipDb: false, usedClipVec: false });
        newIndexEntries.push({
          assetId: item.id,
          source: item.source,
          titleEn: item.titleEn,
          titlePt: item.titlePt,
          license: item.license,
          thumbnailUrl: item.thumbnailUrl,
          structVec: desc.structVec,
          aspectRatio: desc.aspectRatio,
          updatedAt: Date.now()
        });
      } catch {
        // Ignore slow/CORS SVG
      }
    })
  );
  if (newIndexEntries.length > 0) void putVisualIndexRecords(newIndexEntries);

  // Final honest fused ranking
  const preferIllustrated = !topConcept || topConcept.categoryGroup !== 'organisms';
  const totalCatalog = Math.max(1, catalogCandidates.length);
  const catalogRank = new Map<string, number>();
  catalogCandidates.forEach((it, idx) => catalogRank.set(it.id, idx));

  const queryTerms = activeQuery
    .toLowerCase()
    .split(/\s*\|\s*|\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const wordRes = queryTerms.map((t) => new RegExp(`\\b${t}\\b`, 'i'));

  const allowExact = isCloudMode || (!lowConfidence && (engine.startsWith('siglip') || Boolean(overrideQuery?.trim())));

  const results: VisualSearchResultItem[] = poolList.map((item) => {
    const rankIdx = catalogRank.get(item.id);
    const titleLow = `${item.titleEn} ${item.titlePt}`;
    const directTermHit = wordRes.some((re) => re.test(titleLow));
    const isPhylo = item.source.toLowerCase().includes('phylopic');

    let semNorm = 0.25;
    if (isCloudMode) {
      // Strictly follow Cloud AI semantic rank & term hits — zero local interference!
      const rankScore = rankIdx !== undefined ? 1 - (rankIdx / totalCatalog) * 0.45 : 0.65;
      semNorm = directTermHit ? Math.max(0.75, rankScore) : rankScore * 0.82;
    } else if (overrideQuery?.trim() && directTermHit) {
      semNorm = 0.9;
    } else if (detectedConcepts.length === 0 && !overrideQuery?.trim()) {
      // Never inflate fallback keyword results above real visual DB matches when no concept was detected
      semNorm = directTermHit ? 0.38 : 0.22;
    } else if (rankIdx !== undefined) {
      semNorm = (1 - (rankIdx / totalCatalog) * 0.42) * (directTermHit ? 1 : 0.72);
    } else if (directTermHit) {
      semNorm = 0.76;
    } else if (item.source === 'wikimedia') {
      semNorm = directTermHit ? 0.74 : 0.5;
    }
    if (preferIllustrated && isPhylo) semNorm *= 0.4;

    const visInfo = isCloudMode ? undefined : vectorScoreMap.get(item.id);
    const visNorm = visInfo ? Math.min(1, Math.max(0, visInfo.visualSim)) : semNorm * 0.85;

    // Weight REAL visual database similarity heavily when SigLIP DB ran!
    let fused: number;
    if (isCloudMode) {
      fused = semNorm;
    } else if (overrideQuery?.trim()) {
      fused = visInfo?.usedSiglipDb ? visNorm * 0.5 + semNorm * 0.5 : semNorm * 0.7 + visNorm * 0.3;
    } else if (visInfo?.usedSiglipDb) {
      fused = visNorm * 0.80 + semNorm * 0.20;
    } else if (visInfo?.usedClipVec) {
      fused = visNorm * 0.68 + semNorm * 0.32;
    } else if (engine === 'db-structural') {
      fused = visNorm * 0.72 + semNorm * 0.28;
    } else {
      fused = visNorm * 0.6 + semNorm * 0.4;
    }

    const score = Math.min(99, Math.max(10, Math.round(fused * 100)));
    const semanticScore = Math.round(semNorm * 100);
    const visualScore = Math.round(visNorm * 100);

    const canItemBeExact =
      allowExact &&
      (isCloudMode
        ? directTermHit || (rankIdx !== undefined && rankIdx < 8)
        : Boolean(overrideQuery?.trim() && directTermHit) ||
          Boolean(visInfo?.usedSiglipDb && visInfo.cosine >= 0.75) ||
          Boolean(directTermHit && visNorm >= 0.58));
    const tier = classifyTier(score, canItemBeExact);

    let reasonPt = 'Aproximação estrutural';
    let reasonEn = 'Structural match';
    if (isCloudMode) {
      reasonPt = cloudLabel ? `Gemini · ${cloudLabel}` : 'IA na Nuvem (Gemini)';
      reasonEn = cloudLabel ? `Gemini · ${cloudLabel}` : 'Cloud AI (Gemini)';
    } else if (visInfo?.usedSiglipDb) {
      reasonPt = directTermHit ? 'SigLIP banco + conceito' : 'SigLIP foto → ícone';
      reasonEn = directTermHit ? 'SigLIP DB + concept' : 'SigLIP image → icon';
    } else if (visInfo?.usedClipVec) {
      reasonPt = 'Embedding local + conceito';
      reasonEn = 'Local vector + concept';
    } else if (engine === 'db-structural' && vectorScoreMap.has(item.id)) {
      reasonPt = 'Índice de forma do banco';
      reasonEn = 'DB shape index';
    } else if (overrideQuery?.trim()) {
      reasonPt = directTermHit ? 'Termo exato + forma' : 'Similaridade visual';
      reasonEn = directTermHit ? 'Exact term + shape' : 'Visual similarity';
    } else if (item.source === 'wikimedia') {
      reasonPt = 'Wikimedia SVG público';
      reasonEn = 'Wikimedia public SVG';
    }

    return {
      item,
      tier,
      score,
      semanticScore,
      visualScore,
      reasonPt,
      reasonEn
    };
  });

  results.sort((a, b) => b.score - a.score);

  const localTop = results.filter((r) => r.item.source !== 'wikimedia').slice(0, 20);
  const wikiTop = results.filter((r) => r.item.source === 'wikimedia').slice(0, 4);
  const merged = [...localTop, ...wikiTop].sort((a, b) => b.score - a.score);

  return {
    engine,
    descriptor,
    detectedConcepts,
    activeQuery,
    results: merged.slice(0, 24),
    indexedCount: precomputedCount + indexRows.length + newIndexEntries.length,
    clipIndexedCount,
    lowConfidence
  };
}

/**
 * Incrementally indexes additional catalog icons into IndexedDB with structural fingerprints
 * (and optional SigLIP embeddings if the user enables AI).
 */
export async function indexCatalogItemsVisually(
  items: readonly CatalogItem[],
  opts: {
    useClip: boolean;
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  }
): Promise<{ indexed: number; clipCount: number }> {
  const existing = await getAllVisualIndexRecords();
  const byId = new Map<string, VisualIndexRecord>();
  for (const r of existing) byId.set(r.assetId, r);

  let indexed = 0;
  let clipCount = 0;
  const total = items.length;
  const batch: VisualIndexRecord[] = [];

  for (let i = 0; i < total; i++) {
    if (opts.signal?.aborted) break;
    const item = items[i]!;
    const prev = byId.get(item.id);
    if (prev && (!opts.useClip || (prev.clipVec && prev.clipVec.length === 768))) {
      opts.onProgress?.(i + 1, total);
      continue;
    }

    try {
      const url = apiUrl(item.thumbnailUrl);
      const desc = prev
        ? { structVec: prev.structVec, aspectRatio: prev.aspectRatio }
        : await computeVisualDescriptorFromUrl(url);
      let clipVec = prev?.clipVec && prev.clipVec.length === 768 ? prev.clipVec : undefined;
      if (opts.useClip && !clipVec) {
        const png = await rasterizeUrlToDataUrl(url, 224);
        clipVec = await clipEmbedImage(png);
        clipCount += 1;
      }
      batch.push({
        assetId: item.id,
        source: item.source,
        titleEn: item.titleEn,
        titlePt: item.titlePt,
        license: item.license,
        thumbnailUrl: item.thumbnailUrl,
        structVec: desc.structVec,
        aspectRatio: desc.aspectRatio,
        ...(clipVec ? { clipVec } : {}),
        updatedAt: Date.now()
      });
      indexed += 1;
    } catch {
      // Skip unreachable/corrupt SVG
    }

    if (batch.length >= 12) {
      await putVisualIndexRecords(batch.splice(0, batch.length));
    }
    opts.onProgress?.(i + 1, total);
  }

  if (batch.length > 0) {
    await putVisualIndexRecords(batch);
  }
  return { indexed, clipCount };
}
