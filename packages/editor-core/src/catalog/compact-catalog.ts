/**
 * Lossless compact encoding & decoding helpers for SciRender static catalog shards (v2).
 * Shared by `packages/asset-pipeline/src/export-static.ts` and `apps/editor-web/src/lib/static-catalog.ts`.
 */

export interface CatalogRecord {
  id: string;
  titleEn: string;
  titlePt: string;
  source: string;
  author: string;
  license: string;
  shareAlike: boolean;
  categoryPath: string;
  tags: string;
  sourceUrl: string;
  remoteSvgUrl: string;
}

export interface CompactCatalogDict {
  /** Source identifiers */
  s: string[];
  /** Author names */
  a: string[];
  /** License identifiers */
  l: string[];
  /** Full categoryPath strings */
  c: string[];
  /** Shared URL prefixes; index 0 is always "" */
  u: string[];
}

/**
 * [id, titleEn, titlePtOr0, srcIdx, authIdx, licIdx, shareAlike, catIdx, tags, srcUrlPfxIdx, srcUrlSuf, remUrlPfxIdx, remUrlSuf]
 * - `titlePtOr0 === 0` indicates `titlePt === titleEn` (omits duplicate string).
 * - Any string value in `titlePtOr0` (including "") is preserved verbatim.
 */
export type CompactCatalogRowV2 = [
  id: string,
  titleEn: string,
  titlePtOr0: string | 0,
  srcIdx: number,
  authIdx: number,
  licIdx: number,
  shareAlike: 0 | 1,
  catIdx: number,
  tags: string,
  srcUrlPfxIdx: number,
  srcUrlSuf: string,
  remUrlPfxIdx: number,
  remUrlSuf: string
];

export interface CompactCatalogShardV2 {
  version: 2;
  shardId: string;
  total: number;
  dict: CompactCatalogDict;
  items: CompactCatalogRowV2[];
}

export interface CatalogShardManifestEntry {
  id: string;
  file: string;
  count: number;
  sources: string[];
  priority: number;
  bytes: number;
}

export interface CatalogManifestV2 {
  version: 2;
  generatedAt: string;
  total: number;
  shards: CatalogShardManifestEntry[];
}

function foldForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Removes tag tokens that already appear literally (case/accent-insensitive)
 * inside `titleEn`, `titlePt`, or `categoryPath`.
 */
export function pruneRedundantTags(
  tags: readonly string[],
  titleEn: string,
  titlePt: string,
  categoryPath: string
): string[] {
  const haystack = foldForMatch(`${titleEn} ${titlePt} ${categoryPath}`);
  const tokens = new Set<string>();
  for (const raw of haystack.split(/\s+/)) {
    if (!raw) continue;
    tokens.add(raw);
    const stripped = raw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (stripped) tokens.add(stripped);
  }
  for (const part of haystack.split(/[^a-z0-9]+/)) {
    if (part) tokens.add(part);
  }

  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawTag of tags) {
    const clean = rawTag.trim();
    if (!clean) continue;
    const f = foldForMatch(clean);
    if (!f || seen.has(f)) continue;
    if (tokens.has(f)) continue;
    seen.add(f);
    out.push(clean);
  }
  return out;
}

function collectUrlPrefixes(urls: readonly string[]): string[] {
  // Count every ancestor prefix ending at `/` (including full URLs ending at `/`)
  const counts = new Map<string, number>();
  for (const url of urls) {
    if (!url) continue;
    const schemeEnd = url.indexOf('://');
    if (schemeEnd === -1) continue;
    const firstSlash = url.indexOf('/', schemeEnd + 3);
    if (firstSlash === -1) continue;
    let pos = url.indexOf('/', firstSlash + 1);
    // Include exact URL if it ends with `/` (e.g. https://smart.servier.com/)
    if (firstSlash + 1 === url.length) {
      counts.set(url, (counts.get(url) ?? 0) + 1);
      continue;
    }
    while (pos !== -1) {
      const pfx = url.slice(0, pos + 1);
      counts.set(pfx, (counts.get(pfx) ?? 0) + 1);
      pos = url.indexOf('/', pos + 1);
    }
    // Also count origin + `/` in case paths diverge immediately after host
    const originPfx = url.slice(0, firstSlash + 1);
    counts.set(originPfx, (counts.get(originPfx) ?? 0) + 1);
  }

  // Keep prefixes that actually save bytes (occurring >= 2 times and length >= 12)
  const kept: string[] = [''];
  const sorted = [...counts.entries()]
    .filter(([pfx, count]) => count >= 2 && pfx.length >= 12 && (pfx.length - 4) * count > pfx.length + 4)
    .sort((a, b) => b[0].length - a[0].length || b[1] - a[1]);

  // First pass: assign each URL its longest valid prefix, then prune prefixes used < 2 times
  const keptSet = new Set(sorted.map(([p]) => p));
  const usedCounts = new Map<string, number>();
  for (const url of urls) {
    if (!url) continue;
    let best = '';
    let pos = url.lastIndexOf('/');
    while (pos >= 11) {
      const cand = url.slice(0, pos + 1);
      if (keptSet.has(cand)) {
        best = cand;
        break;
      }
      pos = url.lastIndexOf('/', pos - 1);
    }
    if (best) usedCounts.set(best, (usedCounts.get(best) ?? 0) + 1);
  }

  for (const [pfx] of sorted) {
    if ((usedCounts.get(pfx) ?? 0) >= 2) kept.push(pfx);
  }
  return kept;
}

function splitUrlByPrefix(url: string, prefixList: readonly string[], prefixSet: ReadonlyMap<string, number>): [number, string] {
  if (!url) return [0, ''];
  let pos = url.lastIndexOf('/');
  while (pos >= 11) {
    const cand = url.slice(0, pos + 1);
    const idx = prefixSet.get(cand);
    if (idx !== undefined) {
      return [idx, url.slice(pos + 1)];
    }
    pos = url.lastIndexOf('/', pos - 1);
  }
  // Silence unused param warning while guaranteeing fallback to exact entry
  if (prefixList[0] === url) return [0, ''];
  return [0, url];
}

function intern(val: string, list: string[], map: Map<string, number>): number {
  const existing = map.get(val);
  if (existing !== undefined) return existing;
  const idx = list.length;
  list.push(val);
  map.set(val, idx);
  return idx;
}

/**
 * Losslessly encodes catalog records into a compact dictionary-interned shard (v2).
 */
export function encodeCompactShard(shardId: string, records: readonly CatalogRecord[]): CompactCatalogShardV2 {
  const s: string[] = [];
  const a: string[] = [];
  const l: string[] = [];
  const c: string[] = [];
  const sMap = new Map<string, number>();
  const aMap = new Map<string, number>();
  const lMap = new Map<string, number>();
  const cMap = new Map<string, number>();

  const allUrls: string[] = [];
  for (const r of records) {
    if (r.sourceUrl) allUrls.push(r.sourceUrl);
    if (r.remoteSvgUrl) allUrls.push(r.remoteSvgUrl);
  }
  const u = collectUrlPrefixes(allUrls);
  const uMap = new Map<string, number>();
  for (let i = 0; i < u.length; i++) uMap.set(u[i]!, i);

  const items: CompactCatalogRowV2[] = records.map((r) => {
    const titlePtOr0: string | 0 = r.titlePt === r.titleEn ? 0 : r.titlePt;
    const [srcUrlPfxIdx, srcUrlSuf] = splitUrlByPrefix(r.sourceUrl, u, uMap);
    const [remUrlPfxIdx, remUrlSuf] = splitUrlByPrefix(r.remoteSvgUrl, u, uMap);
    return [
      r.id,
      r.titleEn,
      titlePtOr0,
      intern(r.source, s, sMap),
      intern(r.author, a, aMap),
      intern(r.license, l, lMap),
      r.shareAlike ? 1 : 0,
      intern(r.categoryPath, c, cMap),
      r.tags,
      srcUrlPfxIdx,
      srcUrlSuf,
      remUrlPfxIdx,
      remUrlSuf
    ];
  });

  return {
    version: 2,
    shardId,
    total: items.length,
    dict: { s, a, l, c, u },
    items
  };
}

/**
 * Losslessly decodes a compact v2 shard back into full `CatalogRecord[]`.
 */
export function decodeCompactShard(shard: CompactCatalogShardV2): CatalogRecord[] {
  const { s, a, l, c, u } = shard.dict;
  return shard.items.map((row) => ({
    id: row[0],
    titleEn: row[1],
    titlePt: row[2] === 0 ? row[1] : row[2],
    source: s[row[3]] ?? '',
    author: a[row[4]] ?? '',
    license: l[row[5]] ?? '',
    shareAlike: row[6] === 1,
    categoryPath: c[row[7]] ?? '',
    tags: row[8],
    sourceUrl: `${u[row[9]] ?? ''}${row[10]}`,
    remoteSvgUrl: `${u[row[11]] ?? ''}${row[12]}`
  }));
}
