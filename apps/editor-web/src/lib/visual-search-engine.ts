import type { CatalogItem } from '@scifig/editor-core';
import { apiUrl } from './api.js';
import {
  clipClassifyAndEmbed,
  clipEmbedImage,
  getClipReadyDevice,
  rasterizeUrlToDataUrl
} from './clip-client.js';
import { searchStaticCatalog } from './static-catalog.js';
import {
  matchConceptsByFilenameHint,
  SCIENTIFIC_VISUAL_CONCEPTS,
  type ScientificVisualConcept
} from './visual-concepts.js';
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
  clipEmbedding: number[] | null;
  detectedConcepts: DetectedConcept[];
  engine: VisualSearchOutput['engine'];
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
  confidence: number; // 0..100
  origin: 'clip' | 'filename' | 'shape';
}

export interface VisualSearchOutput {
  engine: 'clip-webgpu' | 'clip-wasm' | 'local-descriptor';
  descriptor: StructuralDescriptor;
  detectedConcepts: DetectedConcept[];
  activeQuery: string;
  results: VisualSearchResultItem[];
  indexedCount: number;
  clipIndexedCount: number;
}

async function fetchCatalogCandidates(query: string, limit = 28): Promise<CatalogItem[]> {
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

function classifyTier(score: number): MatchTier {
  if (score >= 70) return 'exact';
  if (score >= 48) return 'similar';
  return 'approx';
}

/**
 * Runs hybrid local AI Visual Search:
 * - Always computes instant 92-dim perceptual structural descriptor (< 25 ms, 0 KB model)
 * - Uses real open-source CLIP (`Xenova/clip-vit-base-patch32`) if initialized/enabled
 * - Searches SciRender's 20,086-item catalog (local API or static JSON fallback)
 * - Re-ranks candidates visually using cached IndexedDB vectors + live descriptor comparison
 * - Optionally queries Wikimedia Commons free public scientific SVG API (`origin=*`)
 */
export async function runVisualSearch(opts: {
  imageDataUrl: string;
  fileName?: string;
  overrideQuery?: string;
  includeWikimedia?: boolean;
  useClipIfReady?: boolean;
  forceClip?: boolean;
}): Promise<VisualSearchOutput> {
  const {
    imageDataUrl,
    fileName = '',
    overrideQuery,
    includeWikimedia = true,
    useClipIfReady = true,
    forceClip = false
  } = opts;

  const shouldRunClip = forceClip || (useClipIfReady && getClipReadyDevice() !== null);

  // Fast memory cache: refining query/Wikimedia/filter on the same image skips re-decoding & CLIP inference!
  let descriptor: StructuralDescriptor;
  let clipEmbedding: number[] | null = null;
  let detectedConcepts: DetectedConcept[] = [];
  let engine: VisualSearchOutput['engine'] = 'local-descriptor';

  const canReuseCache =
    lastAnalyzedCache !== null &&
    lastAnalyzedCache.imageDataUrl === imageDataUrl &&
    lastAnalyzedCache.fileName === fileName &&
    (!shouldRunClip || lastAnalyzedCache.clipEmbedding !== null);

  if (canReuseCache && lastAnalyzedCache) {
    descriptor = lastAnalyzedCache.descriptor;
    clipEmbedding = lastAnalyzedCache.clipEmbedding;
    detectedConcepts = lastAnalyzedCache.detectedConcepts;
    engine = lastAnalyzedCache.engine;
  } else {
    const img = await loadImageElement(imageDataUrl, false);
    descriptor = computeStructuralDescriptor(img);

    // 1) Open-source CLIP classification & 512-dim embedding (when active/requested)
    if (shouldRunClip) {
      const normalizedPng = await rasterizeUrlToDataUrl(imageDataUrl, 224);
      const out = await clipClassifyAndEmbed(normalizedPng);
      clipEmbedding = out.embedding;
      engine = out.device === 'webgpu' ? 'clip-webgpu' : 'clip-wasm';
      detectedConcepts = out.predictions
        .map((p): DetectedConcept | null => {
          const concept = SCIENTIFIC_VISUAL_CONCEPTS.find((c) => c.id === p.id);
          if (!concept) return null;
          return {
            concept,
            confidence: Math.min(99, Math.max(1, Math.round(p.score * 100))),
            origin: 'clip'
          };
        })
        .filter((x): x is DetectedConcept => x !== null)
        .slice(0, 4);
    }

    // 2) Transparent filename hint boost when CLIP is not yet active (or as secondary signal)
    const nameHints = matchConceptsByFilenameHint(fileName);
    if (detectedConcepts.length === 0 && nameHints.length > 0) {
      detectedConcepts = nameHints.slice(0, 4).map((c, idx) => ({
        concept: c,
        confidence: Math.max(35, 82 - idx * 14),
        origin: 'filename' as const
      }));
    }

    lastAnalyzedCache = {
      imageDataUrl,
      fileName,
      descriptor,
      clipEmbedding,
      detectedConcepts,
      engine
    };
  }

  // 3) Check IndexedDB vector index for instant visual-similarity hits across already-indexed icons
  const indexRows = await getAllVisualIndexRecords();
  const indexById = new Map<string, VisualIndexRecord>();
  let clipIndexedCount = 0;
  for (const r of indexRows) {
    indexById.set(r.assetId, r);
    if (r.clipVec && r.clipVec.length > 0) clipIndexedCount += 1;
  }

  const vectorRanked: Array<{ rec: VisualIndexRecord; visualSim: number; usedClipVec: boolean }> = [];
  for (const rec of indexRows) {
    if (clipEmbedding && rec.clipVec && rec.clipVec.length === clipEmbedding.length) {
      const cSim = Math.max(0, cosineSimilarity(clipEmbedding, rec.clipVec));
      // Typical CLIP image-to-image cosine spans 0.25..0.95; normalize nicely
      const norm = Math.min(1, Math.max(0, (cSim - 0.18) / 0.72));
      vectorRanked.push({ rec, visualSim: norm, usedClipVec: true });
    } else if (rec.structVec.length === descriptor.structVec.length) {
      const sSim = Math.max(0, maxMirrorCosineSimilarity(descriptor.structVec, rec.structVec));
      const aspectDiff = Math.abs(Math.log((descriptor.aspectRatio || 1) / (rec.aspectRatio || 1)));
      const aspectBonus = Math.max(0, 1 - aspectDiff * 0.55);
      const fused = sSim * 0.8 + aspectBonus * 0.2;
      vectorRanked.push({ rec, visualSim: fused, usedClipVec: false });
    }
  }
  vectorRanked.sort((a, b) => b.visualSim - a.visualSim);

  // 4) Determine primary semantic search query
  const topConcept = detectedConcepts[0]?.concept;
  const activeQuery =
    overrideQuery && overrideQuery.trim()
      ? overrideQuery.trim()
      : topConcept
      ? topConcept.searchQuery
      : descriptor.aspectHint === 'tall'
      ? 'syringe | column | tube | pipette | burette | flask'
      : descriptor.aspectHint === 'wide'
      ? 'hplc | chromatogram | membrane | dna | vessel | apparatus'
      : 'cell | molecule | virus | heart | brain | beaker | embryo';

  // 5) Fetch catalog candidates + optional Wikimedia Commons public scientific SVGs in parallel
  const wikiTerm =
    overrideQuery?.trim() || topConcept?.wikimediaQuery || topConcept?.labelEn || 'scientific apparatus';

  const [catalogCandidates, wikiCandidates] = await Promise.all([
    fetchCatalogCandidates(activeQuery, 24),
    includeWikimedia
      ? searchWikimediaScientificSvgs(wikiTerm, 6).catch(() => [])
      : Promise.resolve([])
  ]);

  // Deduplicate candidates by id
  const poolMap = new Map<string, CatalogItem>();
  for (const item of catalogCandidates) poolMap.set(item.id, item);
  for (const item of wikiCandidates) poolMap.set(item.id, item);

  // Include top visually-similar indexed items even if keyword didn't match!
  const indexedOnlyHits = vectorRanked.slice(0, 8);
  const indexedScoreMap = new Map<string, { visualSim: number; usedClipVec: boolean }>();
  for (const hit of vectorRanked) {
    indexedScoreMap.set(hit.rec.assetId, { visualSim: hit.visualSim, usedClipVec: hit.usedClipVec });
  }
  for (const hit of indexedOnlyHits) {
    if (!poolMap.has(hit.rec.assetId) && hit.visualSim >= 0.55) {
      poolMap.set(hit.rec.assetId, {
        id: hit.rec.assetId,
        hash: hit.rec.assetId,
        titleEn: hit.rec.titleEn,
        titlePt: hit.rec.titlePt,
        tagsEn: [],
        tagsPt: [],
        categoryPath: ['Visual Index'],
        thumbnailUrl: hit.rec.thumbnailUrl,
        svgUrl: hit.rec.thumbnailUrl,
        extractedColors: [],
        source: hit.rec.source,
        author: hit.rec.source,
        license: hit.rec.license,
        sourceUrl: 'https://scirender.pages.dev/',
        shareAlike: /by-sa/i.test(hit.rec.license),
        format: 'svg',
        cached: false
      });
    }
  }

  // 6) Live mirror-invariant perceptual visual scoring on top 20 candidates (with 2.2s timeout per SVG)
  const poolList = [...poolMap.values()];
  const toScoreLive = poolList.filter((it) => !indexedScoreMap.has(it.id)).slice(0, 20);
  const newIndexEntries: VisualIndexRecord[] = [];

  await Promise.allSettled(
    toScoreLive.map(async (item) => {
      try {
        const thumbUrl = apiUrl(item.thumbnailUrl);
        const desc = await withTimeout(computeVisualDescriptorFromUrl(thumbUrl), 2200);
        const sSim = Math.max(0, maxMirrorCosineSimilarity(descriptor.structVec, desc.structVec));
        const aspectDiff = Math.abs(Math.log((descriptor.aspectRatio || 1) / (desc.aspectRatio || 1)));
        const aspectBonus = Math.max(0, 1 - aspectDiff * 0.55);
        indexedScoreMap.set(item.id, { visualSim: sSim * 0.8 + aspectBonus * 0.2, usedClipVec: false });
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
        // Ignore cross-origin, slow, or malformed SVG thumbnail during background scoring
      }
    })
  );

  if (newIndexEntries.length > 0) {
    void putVisualIndexRecords(newIndexEntries);
  }

  // 7) Rank results fusing semantic rank + visual similarity (penalizing PhyloPic silhouettes for non-organisms)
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

  const results: VisualSearchResultItem[] = poolList.map((item) => {
    const rankIdx = catalogRank.get(item.id);
    const titleLow = `${item.titleEn} ${item.titlePt}`;
    const directTermHit = wordRes.some((re) => re.test(titleLow));
    const isPhylo = item.source.toLowerCase().includes('phylopic');

    let semNorm = 0.22;
    if (rankIdx !== undefined) {
      semNorm = (1 - (rankIdx / totalCatalog) * 0.48) * (directTermHit ? 1 : 0.72);
    } else if (item.source === 'wikimedia') {
      semNorm = directTermHit ? 0.74 : 0.52;
    } else if (directTermHit) {
      semNorm = 0.68;
    }
    if (preferIllustrated && isPhylo) {
      semNorm *= 0.42;
    }

    const visInfo = indexedScoreMap.get(item.id);
    const visNorm = visInfo ? Math.min(1, Math.max(0, visInfo.visualSim)) : semNorm * 0.7;

    // Weighting: if CLIP ran, favor semantic+CLIP vector heavily; otherwise balanced
    const fused =
      visInfo?.usedClipVec
        ? visNorm * 0.62 + semNorm * 0.38
        : engine.startsWith('clip')
        ? semNorm * 0.65 + visNorm * 0.35
        : topConcept || overrideQuery?.trim()
        ? semNorm * 0.62 + visNorm * 0.38
        : visNorm * 0.78 + semNorm * 0.22;

    const score = Math.min(99, Math.max(12, Math.round(fused * 100)));
    const semanticScore = Math.round(semNorm * 100);
    const visualScore = Math.round(visNorm * 100);

    // Honest tiering: without CLIP, filename hint, or explicit term, cap pure-shape matches at 'similar'
    const hasSemanticAnchor =
      engine.startsWith('clip') ||
      Boolean(overrideQuery?.trim()) ||
      detectedConcepts.length > 0 ||
      Boolean(visInfo?.usedClipVec);
    const rawTier = classifyTier(score);
    const tier: MatchTier = !hasSemanticAnchor && rawTier === 'exact' ? 'similar' : rawTier;

    let reasonPt = 'Aproximação estrutural';
    let reasonEn = 'Structural match';
    if (visInfo?.usedClipVec) {
      reasonPt = 'Embedding CLIP + semântica';
      reasonEn = 'CLIP vector + semantic';
    } else if (engine.startsWith('clip')) {
      reasonPt = directTermHit ? 'CLIP semântico + forma' : 'CLIP + proximidade';
      reasonEn = directTermHit ? 'CLIP semantic + shape' : 'CLIP + similarity';
    } else if (overrideQuery?.trim()) {
      reasonPt = directTermHit ? 'Termo exato + forma' : 'Similaridade visual';
      reasonEn = directTermHit ? 'Exact term + shape' : 'Visual similarity';
    } else if (detectedConcepts[0]?.origin === 'filename') {
      reasonPt = 'Nome do arquivo + forma';
      reasonEn = 'Filename hint + shape';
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

  // Guarantee public Wikimedia Commons matches appear visibly (up to 4 slots) instead of being truncated
  const localTop = results.filter((r) => r.item.source !== 'wikimedia').slice(0, 20);
  const wikiTop = results.filter((r) => r.item.source === 'wikimedia').slice(0, 4);
  const merged = [...localTop, ...wikiTop].sort((a, b) => b.score - a.score);

  return {
    engine,
    descriptor,
    detectedConcepts,
    activeQuery,
    results: merged.slice(0, 24),
    indexedCount: indexRows.length + newIndexEntries.length,
    clipIndexedCount
  };
}

/**
 * Incrementally indexes a batch of catalog icons into IndexedDB with structural fingerprints
 * (and optional real 512-dim CLIP embeddings if CLIP is enabled).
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
    if (prev && (!opts.useClip || (prev.clipVec && prev.clipVec.length > 0))) {
      opts.onProgress?.(i + 1, total);
      continue;
    }

    try {
      const url = apiUrl(item.thumbnailUrl);
      const desc = prev
        ? { structVec: prev.structVec, aspectRatio: prev.aspectRatio }
        : await computeVisualDescriptorFromUrl(url);
      let clipVec = prev?.clipVec;
      if (opts.useClip && (!clipVec || clipVec.length === 0)) {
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
