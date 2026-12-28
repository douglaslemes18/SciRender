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
  titleEnFold: string;
  titlePtFold: string;
  titleFold: string;
  tagsFold: string;
  catFold: string;
  searchFold: string;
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

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com', 'por',
  'the', 'of', 'and', 'for', 'in', 'to', 'with', 'on', 'a', 'an'
]);

/**
 * Bidirectional scientific synonym groups so searching or filtering in PT or EN
 * automatically discovers matching items across ALL 12 sources regardless of how
 * each upstream repository categorized or named them.
 */
const SCIENTIFIC_SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ['hplc', 'uhplc', 'cromatografia', 'chromatograph', 'chromatography', 'agilent', 'coluna', 'column'],
  ['gc', 'gas chromatograph', 'cromatografia gasosa', 'capillary'],
  ['espectrometro', 'spectrometer', 'spectrophotometer', 'mass spec', 'ms', 'uv-vis', 'uv'],
  ['pcr', 'qpcr', 'rt-pcr', 'thermocycler', 'termociclador'],
  ['dna', 'rna', 'mrna', 'plasmid', 'plasmideo', 'helix', 'helice', 'gene', 'nucleic'],
  ['celula', 'cell', 'organela', 'organelle', 'cytoplasm', 'nucleus', 'nucleo'],
  ['mitocondria', 'mitochondria', 'mitochondrion'],
  ['membrana', 'membrane', 'bilayer', 'bicamada', 'phospholipid', 'fosfolipidio'],
  ['proteina', 'protein', 'enzyme', 'enzima', 'receptor', 'antibody', 'anticorpo', 'igG'],
  ['virus', 'viral', 'bacteria', 'bacterium', 'pathogen', 'microbe', 'microbio'],
  ['neuronio', 'neuron', 'brain', 'cerebro', 'axon', 'synapse', 'sinapse', 'neural'],
  ['coracao', 'heart', 'cardiac', 'cardio', 'vascular', 'vessel', 'vaso'],
  ['pulmao', 'lung', 'pulmonary', 'airway', 'alvei', 'bronch', 'respiratory', 'respiratorio'],
  ['figado', 'liver', 'hepatic', 'hepato'],
  ['rim', 'kidney', 'renal', 'nephron'],
  ['sangue', 'blood', 'erythrocyte', 'hemacia', 'platelet', 'leukocyte', 'neutrophil'],
  ['camundongo', 'mouse', 'mice', 'rato', 'rat', 'rodent'],
  ['seringa', 'syringe', 'needle', 'agulha'],
  ['bequer', 'beaker', 'flask', 'erlenmeyer', 'balao', 'funil', 'funnel', 'burette', 'bureta', 'pipette', 'pipeta'],
  ['microscopio', 'microscope', 'centrifuga', 'centrifuge', 'vortex', 'incubator', 'incubadora'],
  ['reprodutivo', 'reproductive', 'ovary', 'ovario', 'uterus', 'utero', 'testis', 'testiculo', 'sperm', 'embryo', 'embriao'],
  ['eletrodo', 'electrode', 'voltammetry', 'voltametria', 'sensor', 'biosensor'],
  ['farmaco', 'drug', 'medicine', 'compound', 'composto', 'molecule', 'molecula', 'chemical', 'quimica']
];

const SYNONYM_MAP = new Map<string, readonly string[]>();
for (const group of SCIENTIFIC_SYNONYM_GROUPS) {
  for (const term of group) {
    const key = fold(term);
    if (!SYNONYM_MAP.has(key)) {
      SYNONYM_MAP.set(key, group.map(fold));
    }
  }
}

function expandTokenWithSynonyms(token: string): string[] {
  const f = fold(token);
  const syn = SYNONYM_MAP.get(f);
  if (!syn) return [f];
  return syn.includes(f) ? [...syn] : [f, ...syn];
}

function extractCategoryKeywords(catRaw: string): string[] {
  const f = fold(catRaw);
  const tokens = f
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  const expanded = new Set<string>(tokens);
  for (const tok of tokens) {
    const syns = SYNONYM_MAP.get(tok);
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return [...expanded];
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const prev = Array.from({ length: n + 1 }, (_, i) => i);
  const curr = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]!;
  }
  return prev[n]!;
}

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
          const titleEnFold = fold(tuple[1]);
          const titlePtFold = fold(tuple[2]);
          const titleFold = `${titleEnFold} ${titlePtFold}`;
          const tagsFold = fold(tuple[8]);
          const catFold = fold(tuple[7]);
          return {
            tuple,
            titleEnFold,
            titlePtFold,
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

function scoreTokenMatch(entry: IndexedStaticItem, tok: string): number {
  if (!tok) return 0;
  if (entry.titleEnFold === tok || entry.titlePtFold === tok) return 120;
  if (entry.titleEnFold.startsWith(tok) || entry.titlePtFold.startsWith(tok)) return 75;
  const wordRe = new RegExp(`\\b${escapeRe(tok)}\\b`);
  if (wordRe.test(entry.titleFold)) return 55;
  if (entry.titleFold.includes(tok)) return 32;
  if (entry.tagsFold.includes(tok)) return 10;
  if (entry.catFold.includes(tok)) return 4;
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
  const licFold = license && license !== 'all' ? license.toLowerCase() : '';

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

  const matched: Array<{ tuple: CompactCatalogTuple; score: number }> = [];

  for (let i = 0; i < all.length; i++) {
    const entry = all[i]!;
    const t = entry.tuple;
    if (source && source !== 'all' && t[3] !== source) continue;
    if (excludedSet.size > 0 && excludedSet.has(t[3])) continue;
    if (excludeShareAlike && t[6] === 1) continue;
    if (licFold && !t[5].toLowerCase().includes(licFold)) continue;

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
            // Slight preference for the exact term the user typed over synonyms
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
      qScore + catScore - (orGroups.length > 0 || catOptions.length > 0 ? Math.min(18, t[1].length * 0.06) : 0);
    matched.push({ tuple: t, score: totalScore });
  }

  // Automatic fuzzy typo-tolerant fallback if user typed a single/short query with 0 exact hits
  if (matched.length === 0 && orGroups.length === 1 && orGroups[0]!.length === 1) {
    const queryTok = orGroups[0]![0]!;
    if (queryTok.length >= 4) {
      for (let i = 0; i < all.length; i++) {
        const entry = all[i]!;
        const t = entry.tuple;
        if (source && source !== 'all' && t[3] !== source) continue;
        if (excludedSet.size > 0 && excludedSet.has(t[3])) continue;
        if (excludeShareAlike && t[6] === 1) continue;
        const words = entry.titleFold.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
        let bestDist = 3;
        for (const w of words) {
          const d = levenshtein(queryTok, w);
          if (d < bestDist) bestDist = d;
        }
        if (bestDist <= 2) {
          matched.push({ tuple: t, score: (3 - bestDist) * 20 - t[1].length * 0.05 });
        }
      }
    }
  }

  if (orGroups.length > 0 || catOptions.length > 0) {
    matched.sort((a, b) => b.score - a.score || a.tuple[1].localeCompare(b.tuple[1]));
  }

  const slice = matched.slice(offset, offset + limit).map((m) => tupleToCatalogItem(m.tuple));
  return { total: matched.length, items: slice };
}
