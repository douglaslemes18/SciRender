import {
  decodeCompactShard,
  type CatalogManifestV2,
  type CatalogRecord,
  type CatalogShardManifestEntry,
  type CompactCatalogShardV2
} from '@scifig/editor-core';
import type { CatalogItem } from '@scifig/editor-core';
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
 * automatically discovers matching items across ALL sources regardless of how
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
  ['farmaco', 'drug', 'medicine', 'compound', 'composto', 'molecule', 'molecula', 'chemical', 'quimica', 'farmacologia', 'pharmacology', 'inhibitor', 'inibidor', 'agonist', 'antagonist'],
  ['proteomica', 'proteomics', 'orbitrap', 'maldi', 'timstof', 'astral', 'exploris', 'lumos', 'solarix', 'rapiflex', 'lc-ms', 'uhplc'],
  ['metabolismo', 'metabolism', 'glycolysis', 'glicolise', 'krebs', 'citric', 'atp', 'nadh', 'bioquimica', 'biochemistry'],
  ['microbiologia', 'microbiology', 'biofilm', 'biofilme', 'yeast', 'levedura', 'fungus', 'fungo', 'e. coli', 'escherichia', 'archaea'],
  ['anatomia', 'anatomy', 'organ', 'orgao', 'tissue', 'tecido', 'physiology', 'fisiologia', 'muscle', 'musculo', 'skeleton', 'esqueleto'],
  ['crispr', 'cas9', 'eletroforese', 'electrophoresis', 'western', 'elisa', 'citometria', 'cytometry', 'assay', 'ensaio'],
  ['vidraria', 'glassware', 'spatula', 'espatula', 'mortar', 'almofariz', 'pestle', 'destilacao', 'distillation', 'titulacao', 'titration']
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

  // Automatic fuzzy typo-tolerant fallback if user typed a single/short query with 0 exact hits
  if (matched.length === 0 && orGroups.length === 1 && orGroups[0]!.length === 1) {
    const queryTok = orGroups[0]![0]!;
    if (queryTok.length >= 4) {
      for (let i = 0; i < all.length; i++) {
        const entry = all[i]!;
        const r = entry.rec;
        if (source && source !== 'all' && r.source !== source) continue;
        if (excludedSet.size > 0 && excludedSet.has(r.source)) continue;
        if (excludeShareAlike && r.shareAlike) continue;
        const words = entry.titleFold.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
        let bestDist = 3;
        for (const w of words) {
          const d = levenshtein(queryTok, w);
          if (d < bestDist) bestDist = d;
        }
        if (bestDist <= 2) {
          matched.push({ rec: r, score: (3 - bestDist) * 20 - r.titleEn.length * 0.05 });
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
