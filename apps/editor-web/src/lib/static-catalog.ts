import {
  damerauLevenshtein,
  decodeCompactShard,
  expandSearchToken,
  extractSmartCategoryKeywords,
  foldSearchText,
  resolveFuzzyTerms,
  type CatalogItem,
  type CatalogManifestV2,
  type CatalogRecord,
  type CatalogShardManifestEntry,
  type CompactCatalogShardV2
} from '@scifig/editor-core';
import type { SourceStatus } from '../store/editor-store.js';

interface IndexedStaticItem {
  rec: CatalogRecord;
  titleEnFold: string;
  titlePtFold: string;
  titleFold: string;
  tagsFold: string;
  catFold: string;
  sourceFold: string;
}

let cachedSources: SourceStatus[] | null = null;
let manifestPromise: Promise<CatalogManifestV2> | null = null;
let cachedManifest: CatalogManifestV2 | null = null;
const shardPromises = new Map<string, Promise<IndexedStaticItem[]>>();
const loadedShards = new Map<string, IndexedStaticItem[]>();

const fold = foldSearchText;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const expandTokenWithSynonyms = expandSearchToken;
const extractCategoryKeywords = extractSmartCategoryKeywords;
const levenshtein = damerauLevenshtein;

const CORS_FRIENDLY_HOSTS = new Set(['raw.githubusercontent.com']);

function resolveStaticSvgUrl(remoteSvgUrl: string): string {
  if (!remoteSvgUrl) return '';
  try {
    const u = new URL(remoteSvgUrl);
    if (CORS_FRIENDLY_HOSTS.has(u.hostname.toLowerCase())) {
      return remoteSvgUrl;
    }
    return `/api/catalog/proxy-svg?url=${encodeURIComponent(remoteSvgUrl)}`;
  } catch {
    return remoteSvgUrl;
  }
}

export async function loadStaticSources(): Promise<SourceStatus[]> {
  if (cachedSources) return cachedSources;
  const res = await fetch('/data/sources.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { sources: SourceStatus[] };
  cachedSources = data.sources ?? [];
  return cachedSources;
}

async function ensureManifest(): Promise<CatalogManifestV2> {
  if (cachedManifest) return cachedManifest;
  if (!manifestPromise) {
    manifestPromise = fetch('/data/catalog-manifest.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CatalogManifestV2>;
      })
      .then((manifest) => {
        cachedManifest = manifest;
        return manifest;
      })
      .catch((err) => {
        manifestPromise = null;
        throw err;
      });
  }
  return manifestPromise;
}

function indexShard(shard: CompactCatalogShardV2): IndexedStaticItem[] {
  const records = decodeCompactShard(shard);
  return records.map((rec) => {
    const titleEnFold = fold(rec.titleEn);
    const titlePtFold = fold(rec.titlePt);
    const titleFold = titlePtFold === titleEnFold ? titleEnFold : `${titleEnFold} ${titlePtFold}`;
    return {
      rec,
      titleEnFold,
      titlePtFold,
      titleFold,
      tagsFold: fold(rec.tags),
      catFold: fold(rec.categoryPath),
      sourceFold: fold(rec.source)
    };
  });
}

function ensureShard(entry: CatalogShardManifestEntry): Promise<IndexedStaticItem[]> {
  const existing = loadedShards.get(entry.id);
  if (existing) return Promise.resolve(existing);
  const inflight = shardPromises.get(entry.id);
  if (inflight) return inflight;

  const p = fetch(entry.file)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} (${entry.file})`);
      return res.json() as Promise<CompactCatalogShardV2>;
    })
    .then((shard) => {
      const indexed = indexShard(shard);
      loadedShards.set(entry.id, indexed);
      return indexed;
    })
    .catch((err) => {
      shardPromises.delete(entry.id);
      throw err;
    });
  shardPromises.set(entry.id, p);
  return p;
}

function warmRemainingShardsInBackground(manifest: CatalogManifestV2): void {
  const pending = manifest.shards.filter((s) => !loadedShards.has(s.id) && !shardPromises.has(s.id));
  if (pending.length === 0) return;
  const kick = () => {
    for (const s of pending) {
      void ensureShard(s).catch(() => {});
    }
  };
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(kick);
  } else {
    setTimeout(kick, 120);
  }
}

function recordToCatalogItem(r: CatalogRecord): CatalogItem {
  const svgUrl = resolveStaticSvgUrl(r.remoteSvgUrl);
  const tagList = r.tags ? r.tags.split(' ').filter(Boolean) : [];
  return {
    id: r.id,
    hash: r.id,
    titleEn: r.titleEn,
    titlePt: r.titlePt,
    tagsEn: tagList,
    tagsPt: tagList,
    categoryPath: r.categoryPath ? r.categoryPath.split(' / ') : ['Geral'],
    thumbnailUrl: svgUrl,
    svgUrl,
    extractedColors: [],
    source: r.source,
    author: r.author,
    license: r.license,
    sourceUrl: r.sourceUrl || 'https://scirender.local',
    shareAlike: r.shareAlike,
    format: 'svg',
    cached: false
  };
}

function scoreTokenMatch(entry: IndexedStaticItem, tok: string): number {
  if (!tok) return 0;
  if (entry.titleEnFold === tok || entry.titlePtFold === tok) return 120;
  if (entry.titleEnFold.startsWith(tok) || entry.titlePtFold.startsWith(tok)) return 75;
  const wordRe = new RegExp(`\\b${escapeRe(tok)}\\b`);
  if (wordRe.test(entry.titleFold)) return 55;
  if (entry.titleFold.includes(tok)) return 32;
  if (entry.tagsFold.includes(tok)) return 10;
  if (entry.catFold.includes(tok)) return 4;
  if (entry.sourceFold.includes(tok)) return 3;
  return 0;
}

export async function searchStaticCatalog(params: {
  q?: string;
  source?: string;
  excludeSources?: string[];
  category?: string;
  license?: string;
  excludeShareAlike?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; items: CatalogItem[] }> {
  const manifest = await ensureManifest();
  const {
    q = '',
    source = 'all',
    excludeSources = [],
    category = 'all',
    license = 'all',
    excludeShareAlike = false,
    limit = 60,
    offset = 0
  } = params;

  const excludedSet = new Set(excludeSources);
  const licFold = license && license !== 'all' ? license.toLowerCase() : '';
  const hasFilter =
    Boolean(q.trim()) ||
    Boolean(category && category !== 'all') ||
    Boolean(licFold) ||
    excludeShareAlike ||
    Boolean(source && source !== 'all');

  const eligibleShards = manifest.shards.filter((sh) => {
    if (source && source !== 'all') return sh.sources.includes(source);
    if (excludedSet.size > 0) return sh.sources.some((srcId) => !excludedSet.has(srcId));
    return true;
  });

  // Fast initial browse: serve curated priority-0 shard immediately, warm the rest in background.
  let all: IndexedStaticItem[];
  let optimisticTotal: number | null = null;
  if (!hasFilter && offset === 0) {
    const coreShards = eligibleShards.filter((s) => s.priority === 0);
    const initialShards = coreShards.length > 0 ? coreShards : eligibleShards.slice(0, 1);
    const chunks = await Promise.all(initialShards.map((s) => ensureShard(s)));
    all = chunks.flat();
    if (initialShards.length < eligibleShards.length) {
      optimisticTotal = eligibleShards.reduce((acc, s) => acc + s.count, 0);
      warmRemainingShardsInBackground(manifest);
    }
  } else {
    const chunks = await Promise.all(eligibleShards.map((s) => ensureShard(s)));
    all = chunks.flat();
  }

  const catOptions =
    category && category !== 'all'
      ? category
          .split('|')
          .map((c) => c.trim())
          .filter(Boolean)
          .map((raw) => ({ rawFold: fold(raw), keywords: extractCategoryKeywords(raw) }))
      : [];

  const orGroups = q.trim()
    ? q
        .split(/\s*\|\s*|\s+OR\s+/i)
        .map((grp) =>
          fold(grp)
            .split(/\s+/)
            .filter(Boolean)
        )
        .filter((arr) => arr.length > 0)
    : [];

  const matched: Array<{ rec: CatalogRecord; score: number }> = [];

  for (let i = 0; i < all.length; i++) {
    const entry = all[i]!;
    const r = entry.rec;
    if (source && source !== 'all' && r.source !== source) continue;
    if (excludedSet.size > 0 && excludedSet.has(r.source)) continue;
    if (excludeShareAlike && r.shareAlike) continue;
    if (licFold && !r.license.toLowerCase().includes(licFold)) continue;

    // Smart cross-source category matching: matches upstream categoryPath
    // OR title/tags containing the category's bilingual scientific keywords.
    let catScore = 0;
    if (catOptions.length > 0) {
      let bestCat = 0;
      for (const opt of catOptions) {
        if (entry.catFold.includes(opt.rawFold)) {
          bestCat = Math.max(bestCat, 30);
        } else {
          for (const kw of opt.keywords) {
            if (kw.length >= 3 && (entry.titleFold.includes(kw) || entry.tagsFold.includes(kw))) {
              bestCat = Math.max(bestCat, entry.titleFold.includes(kw) ? 24 : 8);
              break;
            }
          }
        }
      }
      if (bestCat === 0) continue;
      catScore = bestCat;
    }

    // Smart bilingual query matching with synonym expansion & relevance scoring
    let qScore = 0;
    if (orGroups.length > 0) {
      let bestGroup = 0;
      for (const andTokens of orGroups) {
        let groupHit = true;
        let groupScore = 0;
        for (const tok of andTokens) {
          const candidates = expandTokenWithSynonyms(tok);
          let bestTokScore = 0;
          for (const cand of candidates) {
            const s = scoreTokenMatch(entry, cand);
            const weighted = cand === tok ? s : s * 0.8;
            if (weighted > bestTokScore) bestTokScore = weighted;
          }
          if (bestTokScore === 0) {
            groupHit = false;
            break;
          }
          groupScore += bestTokScore;
        }
        if (groupHit && groupScore > bestGroup) {
          bestGroup = groupScore;
        }
      }
      if (bestGroup === 0) continue;
      qScore = bestGroup;
    }

    const totalScore =
      qScore + catScore - (orGroups.length > 0 || catOptions.length > 0 ? Math.min(18, r.titleEn.length * 0.06) : 0);
    matched.push({ rec: r, score: totalScore });
  }

  // Automatic fuzzy typo-tolerant fallback using shared scientific vocabulary + Damerau-Levenshtein
  if (matched.length === 0 && orGroups.length === 1 && orGroups[0]!.length === 1) {
    const queryTok = orGroups[0]![0]!;
    if (queryTok.length >= 4) {
      const fuzzyTargets = resolveFuzzyTerms(queryTok, undefined, 5);
      for (let i = 0; i < all.length; i++) {
        const entry = all[i]!;
        const r = entry.rec;
        if (source && source !== 'all' && r.source !== source) continue;
        if (excludedSet.size > 0 && excludedSet.has(r.source)) continue;
        if (excludeShareAlike && r.shareAlike) continue;

        let bestScore = 0;
        for (const ft of fuzzyTargets) {
          const s = scoreTokenMatch(entry, ft) * 0.85;
          if (s > bestScore) bestScore = s;
        }
        if (bestScore === 0) {
          const words = entry.titleFold.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
          let bestDist = 3;
          for (const w of words) {
            const d = levenshtein(queryTok, w);
            if (d < bestDist) bestDist = d;
          }
          if (bestDist <= 2) bestScore = (3 - bestDist) * 20;
        }
        if (bestScore > 0) {
          matched.push({ rec: r, score: bestScore - r.titleEn.length * 0.05 });
        }
      }
    }
  }

  if (orGroups.length > 0 || catOptions.length > 0) {
    matched.sort((a, b) => b.score - a.score || a.rec.titleEn.localeCompare(b.rec.titleEn));
  }

  const slice = matched.slice(offset, offset + limit).map((m) => recordToCatalogItem(m.rec));
  return { total: optimisticTotal ?? matched.length, items: slice };
}

/**
 * Resolves exact canonical `CatalogItem` objects by ID across static catalog shards
 * (searches priority-0/core first, then remaining shards only if IDs are still missing).
 */
export async function getStaticCatalogItemsByIds(ids: readonly string[]): Promise<Map<string, CatalogItem>> {
  const out = new Map<string, CatalogItem>();
  if (ids.length === 0) return out;
  const manifest = await ensureManifest();
  const want = new Set(ids);
  const orderedShards = [...manifest.shards].sort((a, b) => {
    if (a.id === 'core') return -1;
    if (b.id === 'core') return 1;
    return (a.priority ?? 9) - (b.priority ?? 9);
  });

  for (const shardEntry of orderedShards) {
    if (out.size >= want.size) break;
    try {
      const items = await ensureShard(shardEntry);
      for (let i = 0; i < items.length; i++) {
        const rec = items[i]!.rec;
        if (want.has(rec.id) && !out.has(rec.id)) {
          out.set(rec.id, recordToCatalogItem(rec));
          if (out.size >= want.size) break;
        }
      }
    } catch {
      // Ignore individual shard failure and continue searching others
    }
  }
  return out;
}
