import type { CatalogItem } from '@scifig/editor-core';
import type { SourceStatus } from '../store/editor-store.js';

type CompactCatalogTuple = [
  id: string,
  titleEn: string,
  titlePt: string,
  source: string,
  author: string,
  license: string,
  shareAlike: 0 | 1,
  categoryPath: string,
  tags: string,
  sourceUrl: string,
  remoteSvgUrl: string
];

interface IndexedStaticItem {
  tuple: CompactCatalogTuple;
  titleFold: string;
  tagsFold: string;
  searchFold: string;
  catFold: string;
}

let cachedSources: SourceStatus[] | null = null;
let cachedItems: IndexedStaticItem[] | null = null;
let loadingPromise: Promise<IndexedStaticItem[]> | null = null;

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const CORS_FRIENDLY_HOSTS = new Set([
  'raw.githubusercontent.com'
]);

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

async function ensureStaticItems(): Promise<IndexedStaticItem[]> {
  if (cachedItems) return cachedItems;
  if (!loadingPromise) {
    loadingPromise = fetch('/data/catalog-static.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ items: CompactCatalogTuple[] }>;
      })
      .then((data) => {
        const indexed: IndexedStaticItem[] = (data.items ?? []).map((tuple) => {
          const titleFold = fold(`${tuple[1]} ${tuple[2]}`);
          const tagsFold = fold(tuple[8]);
          const catFold = fold(tuple[7]);
          return {
            tuple,
            titleFold,
            tagsFold,
            catFold,
            searchFold: `${titleFold} ${tagsFold} ${catFold} ${fold(tuple[3])}`
          };
        });
        cachedItems = indexed;
        return indexed;
      })
      .catch((err) => {
        loadingPromise = null;
        throw err;
      });
  }
  return loadingPromise;
}

function tupleToCatalogItem(t: CompactCatalogTuple): CatalogItem {
  const svgUrl = resolveStaticSvgUrl(t[10]);
  return {
    id: t[0],
    hash: t[0],
    titleEn: t[1],
    titlePt: t[2],
    tagsEn: t[8] ? t[8].split(' ') : [],
    tagsPt: t[8] ? t[8].split(' ') : [],
    categoryPath: t[7] ? t[7].split(' / ') : ['Geral'],
    thumbnailUrl: svgUrl,
    svgUrl,
    extractedColors: [],
    source: t[3],
    author: t[4],
    license: t[5],
    sourceUrl: t[9] || 'https://scirender.local',
    shareAlike: t[6] === 1,
    format: 'svg',
    cached: false
  };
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
  const all = await ensureStaticItems();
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
  const catOptions =
    category && category !== 'all'
      ? category
          .split('|')
          .map((c) => fold(c.trim()))
          .filter(Boolean)
      : [];

  const orTerms = q.trim()
    ? q
        .split(/\s*\|\s*|\s+OR\s+/i)
        .map((grp) =>
          fold(grp)
            .split(/\s+/)
            .filter(Boolean)
        )
        .filter((arr) => arr.length > 0)
    : [];

  const licFold = license && license !== 'all' ? license.toLowerCase() : '';

  const matched: Array<{ tuple: CompactCatalogTuple; score: number }> = [];
  for (let i = 0; i < all.length; i++) {
    const entry = all[i]!;
    const t = entry.tuple;
    if (source && source !== 'all' && t[3] !== source) continue;
    if (excludedSet.size > 0 && excludedSet.has(t[3])) continue;
    if (excludeShareAlike && t[6] === 1) continue;
    if (licFold && !t[5].toLowerCase().includes(licFold)) continue;

    if (catOptions.length > 0) {
      let catHit = false;
      for (const c of catOptions) {
        if (entry.catFold.includes(c)) {
          catHit = true;
          break;
        }
      }
      if (!catHit) continue;
    }

    let score = 0;
    if (orTerms.length > 0) {
      let qHit = false;
      for (const andTokens of orTerms) {
        if (andTokens.every((tok) => entry.searchFold.includes(tok))) {
          qHit = true;
          const tEn = fold(t[1]);
          const tPt = fold(t[2]);
          let groupScore = 0;
          for (const tok of andTokens) {
            if (tEn === tok || tPt === tok) groupScore += 120;
            else if (tEn.startsWith(tok) || tPt.startsWith(tok)) groupScore += 70;
            else if (
              new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(entry.titleFold)
            ) {
              groupScore += 50;
            } else if (entry.titleFold.includes(tok)) {
              groupScore += 30;
            } else if (entry.tagsFold.includes(tok)) {
              groupScore += 8;
            } else {
              groupScore += 2;
            }
          }
          if (groupScore > score) score = groupScore;
        }
      }
      if (!qHit) continue;
      score -= Math.min(20, t[1].length * 0.08);
    }

    matched.push({ tuple: t, score });
  }

  if (orTerms.length > 0) {
    matched.sort((a, b) => b.score - a.score || a.tuple[1].localeCompare(b.tuple[1]));
  }

  const slice = matched.slice(offset, offset + limit).map((m) => tupleToCatalogItem(m.tuple));
  return { total: matched.length, items: slice };
}
