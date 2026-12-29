/**
 * Shared bilingual scientific search, synonym expansion, lightweight stemming,
 * typo-tolerant (Damerau-Levenshtein) fuzzy correction, and AI icon ranking.
 *
 * Used uniformly by:
 * - `packages/asset-pipeline` (SQLite FTS5 catalog API)
 * - `apps/editor-web/src/lib/static-catalog.ts` (static sharded catalog)
 * - `apps/editor-web/src/components/TextToDraftModal.tsx` & `NextElementBar.tsx` (AI matching)
 *
 * Zero external dependencies, zero APIs, zero extra downloads.
 */

export function foldSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const SEARCH_STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com', 'por', 'no', 'na', 'nos', 'nas',
  'the', 'of', 'and', 'for', 'in', 'to', 'with', 'on', 'a', 'an', 'by'
]);

/**
 * Bidirectional PT/EN scientific synonym & concept groups.
 * Searching ANY term in a group automatically discovers related terms & stems across all sources.
 */
export const SCIENTIFIC_SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ['filtro', 'filtros', 'filtrar', 'filtracao', 'filter', 'filters', 'filtration', 'filtering', 'membrane filter', 'syringe filter', 'funil', 'funnel', 'kiriyama', 'buchner', 'sieve', 'peneira', 'strainer'],
  ['hplc', 'uhplc', 'uplc', 'clae', 'agilent', 'ultimate 3000', 'vanquish', 'liquid chromatograph', 'cromatografia liquida'],
  ['coluna', 'column', 'c18', 'hplc column', 'columnpacked', 'chromatography column'],
  ['cromatograma', 'chromatogram', 'curva', 'curve', 'gauss curve', 'density plot', 'qpcr plot', 'peak', 'pico', 'plot', 'grafico', 'graph'],
  ['gc', 'gc-ms', 'gas chromatograph', 'cromatografia gasosa', 'capillary'],
  ['espectrofotometro', 'spectrophotometer', 'uv-vis', 'detector uv', 'absorbance', 'uv detector'],
  ['espectrometro', 'spectrometer', 'mass spec', 'lc-ms', 'orbitrap', 'maldi', 'timstof', 'ft-icr', 'nmr'],
  ['pcr', 'qpcr', 'rt-pcr', 'rt-qpcr', 'thermocycler', 'termociclador'],
  ['dna', 'adn', 'rna', 'arn', 'mrna', 'plasmid', 'plasmideo', 'helix', 'helice', 'gene', 'nucleic', 'nucleico'],
  ['celula', 'cell', 'organela', 'organelle', 'cytoplasm', 'citoplasma', 'nucleus', 'nucleo'],
  ['mitocondria', 'mitochondria', 'mitochondrion'],
  ['membrana', 'membrane', 'bilayer', 'bicamada', 'phospholipid', 'fosfolipidio', 'pvdf'],
  ['proteina', 'protein', 'enzyme', 'enzima', 'receptor', 'rtk', 'antibody', 'anticorpo', 'igg', 'ligand', 'ligante', 'kinase', 'quinase'],
  ['virus', 'viral', 'bacteria', 'bacterium', 'pathogen', 'patogeno', 'microbe', 'microbio'],
  ['neuronio', 'neuron', 'brain', 'cerebro', 'axon', 'axonio', 'synapse', 'sinapse', 'neural'],
  ['coracao', 'heart', 'cardiac', 'cardiaco', 'cardio', 'vascular', 'vessel', 'vaso'],
  ['pulmao', 'lung', 'pulmonary', 'pulmonar', 'airway', 'alveol', 'bronch', 'respiratory', 'respiratorio'],
  ['figado', 'liver', 'hepatic', 'hepatico', 'hepato'],
  ['rim', 'rins', 'kidney', 'renal', 'nephron', 'nefron'],
  ['sangue', 'blood', 'blood sample', 'plasma', 'soro', 'serum'],
  ['hemacia', 'erythrocyte', 'red blood cell', 'rbc', 'hemacea'],
  ['camundongo', 'mouse', 'mice', 'rato', 'rat', 'rodent', 'roedor'],
  ['seringa', 'syringe', 'needle', 'agulha'],
  ['bequer', 'beaker', 'flask', 'erlenmeyer', 'balao', 'burette', 'bureta', 'pipette', 'pipeta', 'micropipette', 'micropipeta', 'proveta', 'cylinder'],
  ['tubo', 'tube', 'microtube', 'microtubo', 'eppendorf', 'vial', 'frasco', 'amostra', 'sample', 'extrato', 'extract'],
  ['microscopio', 'microscope', 'centrifuga', 'centrifuge', 'vortex', 'incubator', 'incubadora', 'estufa', 'balanca', 'balance', 'phmeter', 'phmetro'],
  ['reprodutivo', 'reproductive', 'ovary', 'ovario', 'uterus', 'utero', 'testis', 'testiculo', 'sperm', 'embryo', 'embriao'],
  ['eletrodo', 'electrode', 'voltammetry', 'voltametria', 'sensor', 'biosensor'],
  ['farmaco', 'drug', 'medicine', 'medicamento', 'compound', 'composto', 'molecule', 'molecula', 'chemical', 'quimica', 'farmacologia', 'pharmacology', 'inhibitor', 'inibidor', 'agonist', 'antagonist'],
  ['proteomica', 'proteomics', 'orbitrap', 'maldi', 'timstof', 'astral', 'exploris', 'lumos', 'solarix', 'rapiflex'],
  ['metabolismo', 'metabolism', 'glycolysis', 'glicolise', 'krebs', 'citric', 'atp', 'nadh', 'bioquimica', 'biochemistry'],
  ['microbiologia', 'microbiology', 'biofilm', 'biofilme', 'yeast', 'levedura', 'fungus', 'fungo', 'escherichia', 'archaea'],
  ['anatomia', 'anatomy', 'organ', 'orgao', 'tissue', 'tecido', 'physiology', 'fisiologia', 'muscle', 'musculo', 'skeleton', 'esqueleto'],
  ['crispr', 'cas9', 'eletroforese', 'electrophoresis', 'western', 'blot', 'elisa', 'citometria', 'cytometry', 'assay', 'ensaio', 'microplate', 'microplaca', 'placa', 'plate'],
  ['vidraria', 'glassware', 'spatula', 'espatula', 'mortar', 'almofariz', 'pestle', 'destilacao', 'distillation', 'titulacao', 'titration', 'condenser', 'condensador', 'evaporator', 'evaporador', 'rotavap']
];

const SYNONYM_MAP = new Map<string, readonly string[]>();
const VOCAB_SET = new Set<string>();

for (const group of SCIENTIFIC_SYNONYM_GROUPS) {
  const foldedGroup = group.map(foldSearchText);
  for (const term of foldedGroup) {
    if (!SYNONYM_MAP.has(term)) {
      SYNONYM_MAP.set(term, foldedGroup);
    }
    for (const word of term.split(/[^a-z0-9]+/)) {
      if (word.length >= 3) VOCAB_SET.add(word);
    }
  }
}

// Common extra English scientific root stems for fuzzy correction
const EXTRA_VOCAB = [
  'filtration', 'filter', 'funnel', 'centrifuge', 'spectrometer', 'spectrophotometer',
  'chromatograph', 'chromatography', 'chromatogram', 'microscope', 'microplate',
  'electrophoresis', 'thermocycler', 'pipette', 'syringe', 'beaker', 'erlenmeyer',
  'membrane', 'mitochondria', 'nucleus', 'antibody', 'receptor', 'kinase', 'inhibitor',
  'ligand', 'neuron', 'macrophage', 'neutrophil', 'erythrocyte', 'platelet', 'sample',
  'column', 'buffer', 'solution', 'extract', 'vial', 'tube', 'plate', 'gel', 'blot',
  'enzyme', 'protein', 'peptide', 'chromosome', 'ribosome', 'vesicle', 'lysosome'
];
for (const w of EXTRA_VOCAB) VOCAB_SET.add(w);

export const SCIENTIFIC_VOCABULARY: readonly string[] = Array.from(VOCAB_SET);

/**
 * Lightweight PT/EN stemmer so `filtro` / `filter` / `filtration` / `filtering`
 * share a common prefix root (`filtr` / `filt`).
 */
export function lightStem(token: string): string {
  const f = foldSearchText(token);
  if (f.length < 5) return f;
  // Common morphological endings
  const stripped = f
    .replace(/(ation|ition|ement|mento|izacao|isation|cacao|grafia|graphy|meter|metro|scopia|scopy|logia|logy)$/i, '')
    .replace(/(acoes|icoes|ings|tion|sion|ment|able|ible|ator|ador|eiro|eira|ico|ica|oso|osa|ese|ise|ize)$/i, '')
    .replace(/(er|or|ar|ir|es|os|as|o|a|e|s)$/i, '');
  if (stripped.length >= 4) return stripped;
  return f.slice(0, Math.min(f.length, 5));
}

/**
 * Optimal String Alignment / Damerau-Levenshtein distance.
 * Treats adjacent transpositions (e.g., `filtor` <-> `filter` or `hlpc` <-> `hplc`) as distance 1!
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 4) return 99;

  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i]![0] = i;
  for (let j = 0; j <= n; j++) d[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1]![j]! + 1,      // deletion
        d[i]![j - 1]! + 1,      // insertion
        d[i - 1]![j - 1]! + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2]![j - 2]! + 1); // transposition
      }
      d[i]![j] = val;
    }
  }
  return d[m]![n]!;
}

/**
 * Expands a single token with bidirectional PT/EN synonyms and (optionally)
 * its short stem when the token matches a known scientific group.
 */
export function expandSearchToken(token: string): string[] {
  const f = foldSearchText(token);
  if (!f) return [];
  const out = new Set<string>([f]);

  const direct = SYNONYM_MAP.get(f);
  if (direct) {
    for (const s of direct) out.add(s);
  }

  // Also check if `f` shares a stem with a dictionary key (e.g. `filtrando` -> `filtro` group)
  if (!direct && f.length >= 4) {
    const stem = lightStem(f);
    if (stem.length >= 4) {
      for (const [key, grp] of SYNONYM_MAP.entries()) {
        if (key.length >= 4 && (key.startsWith(stem) || stem.startsWith(key.slice(0, 5)) && lightStem(key) === stem)) {
          for (const s of grp) out.add(s);
          break;
        }
      }
    }
  }

  return Array.from(out);
}

/**
 * Resolves typo-tolerant candidate terms for a single query token against
 * the built-in scientific vocabulary plus optional extra words from the live catalog.
 * Example: `filtor` -> `['filter', 'filtro', 'filtration', ...]`
 */
export function resolveFuzzyTerms(
  rawToken: string,
  extraVocab?: Iterable<string>,
  maxMatches = 4
): string[] {
  const q = foldSearchText(rawToken);
  if (q.length < 4) return [];

  const maxDist = q.length <= 5 ? 1 : 2;
  const scored: Array<{ term: string; dist: number; bonus: number }> = [];
  const seen = new Set<string>();

  const checkWord = (candidate: string) => {
    const c = foldSearchText(candidate);
    if (!c || c === q || c.length < 3 || seen.has(c)) return;
    seen.add(c);

    // Direct Damerau-Levenshtein (catches `filtor` <-> `filter`, `hlpc` <-> `hplc`, `celula` <-> `ceula`)
    const dist = damerauLevenshtein(q, c);
    if (dist <= maxDist) {
      const sameFirst = c[0] === q[0] ? 0.25 : 0;
      scored.push({ term: c, dist, bonus: sameFirst + (c.startsWith(q.slice(0, 3)) ? 0.2 : 0) });
      return;
    }

    // Stem/prefix tolerance for longer words (e.g. `filtor` vs `filtration` via prefix `filt` + distance)
    if (c.length > q.length + 2 && q.length >= 5) {
      const prefixDist = damerauLevenshtein(q, c.slice(0, q.length));
      if (prefixDist <= 1 && c.slice(0, 3) === q.slice(0, 3)) {
        scored.push({ term: c, dist: prefixDist + 0.5, bonus: 0.1 });
      }
    }
  };

  for (const w of SCIENTIFIC_VOCABULARY) checkWord(w);
  if (extraVocab) {
    for (const w of extraVocab) checkWord(w);
  }

  scored.sort((a, b) => (a.dist - a.bonus) - (b.dist - b.bonus) || a.term.length - b.term.length);
  const out = new Set<string>();
  for (const hit of scored.slice(0, maxMatches)) {
    out.add(hit.term);
    // Pull synonyms of the corrected term so `filtor` also surfaces `filtration` & `funnel`!
    const syns = SYNONYM_MAP.get(hit.term);
    if (syns) {
      for (const s of syns.slice(0, 10)) out.add(s);
    }
  }
  return Array.from(out);
}

/**
 * Extracts bilingual keywords for cross-source category filtering.
 */
export function extractSmartCategoryKeywords(catRaw: string): string[] {
  const f = foldSearchText(catRaw);
  const tokens = f
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !SEARCH_STOP_WORDS.has(t));
  const expanded = new Set<string>(tokens);
  for (const tok of tokens) {
    for (const s of expandSearchToken(tok)) expanded.add(s);
  }
  return Array.from(expanded);
}

export interface RankableCatalogCandidate {
  titleEn: string;
  titlePt?: string;
  source: string;
  tagsEn?: readonly string[];
  tagsPt?: readonly string[];
}

/**
 * Ranks catalog candidates for AI features (Text-to-Draft, Next-Element suggestions).
 * Strongly prefers illustrated scientific icons over PhyloPic species silhouettes
 * (unless `categoryHint === 'organism'`) and rewards word-boundary hits over substring noise
 * (e.g. `vial` never picks `Asfaltovenator vialidadi`).
 */
export function rankCatalogCandidates<T extends RankableCatalogCandidate>(
  items: readonly T[],
  query: string,
  opts?: { preferIllustrated?: boolean }
): T | null {
  if (items.length === 0) return null;
  const preferIllustrated = opts?.preferIllustrated ?? true;
  const rawTokens = foldSearchText(query)
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2);
  const expandedTokens = new Set<string>();
  for (const t of rawTokens) {
    expandedTokens.add(t);
    for (const s of expandSearchToken(t)) {
      if (!s.includes(' ')) expandedTokens.add(s);
    }
  }

  let best: T = items[0]!;
  let bestScore = -1e9;

  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const title = foldSearchText(`${it.titleEn} ${it.titlePt ?? ''}`);
    const tags = foldSearchText([...(it.tagsEn ?? []), ...(it.tagsPt ?? [])].join(' '));
    const isPhylo = it.source.toLowerCase().includes('phylopic');

    let score = items.length - i;
    if (preferIllustrated && isPhylo) score -= 45;

    for (const tok of expandedTokens) {
      const isPrimary = rawTokens.includes(tok);
      const weight = isPrimary ? 1 : 0.45;
      const wordRe = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (wordRe.test(title)) score += 20 * weight;
      else if (title.startsWith(tok)) score += 16 * weight;
      else if (wordRe.test(tags)) score += 8 * weight;
      else if (isPrimary && title.includes(tok)) score -= 8; // penalize noisy substring matches like `vial` in `vialidadi`
    }

    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }

  return best;
}
