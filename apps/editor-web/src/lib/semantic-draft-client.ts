/**
 * Optional on-demand lightweight semantic AI for Text-to-Draft (~23 MB q8 model, cached locally).
 * Uses `Xenova/all-MiniLM-L6-v2` via Transformers.js CDN (@vite-ignore) so:
 * - Initial bundle size stays 0 KB heavier
 * - Zero paid APIs, keys, or subscriptions
 * - No giant multi-GB local LLMs
 * - Always asks/warns before first download and gracefully falls back to fast heuristic mode
 */

import type { DraftEntity, DraftRelation, DraftRelationKind } from '@scifig/editor-core';

const TRANSFORMERS_CDN =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js';
const SEMANTIC_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

export const SEMANTIC_MODEL_SIZE_LABEL = '~23 MB';

interface SemanticConceptAnchor {
  key: string;
  labelPt: string;
  labelEn: string;
  searchQuery: string;
  categoryHint: DraftEntity['categoryHint'];
  description: string;
}

const CONCEPT_ANCHORS: readonly SemanticConceptAnchor[] = [
  { key: 'hplc', labelPt: 'HPLC', labelEn: 'HPLC', searchQuery: 'hplc', categoryHint: 'instrument', description: 'liquid chromatography analytical separation HPLC UHPLC mobile phase column retention peak' },
  { key: 'column', labelPt: 'Coluna C18', labelEn: 'C18 Column', searchQuery: 'hplc column', categoryHint: 'instrument', description: 'stationary phase silica purification cartridge chromatographic column separation C18' },
  { key: 'filtration', labelPt: 'Filtração / Filtro', labelEn: 'Filtration / Filter', searchQuery: 'filtration', categoryHint: 'instrument', description: 'membrane filtration syringe filter funnel purification clarify remove particles filtrate' },
  { key: 'centrifuge', labelPt: 'Centrífuga', labelEn: 'Centrifuge', searchQuery: 'centrifuge', categoryHint: 'instrument', description: 'centrifugation spin pellet supernatant rpm phase separation precipitate' },
  { key: 'vial', labelPt: 'Amostra / Vial', labelEn: 'Sample / Vial', searchQuery: 'vial', categoryHint: 'instrument', description: 'biological specimen sample extract vial tube aliquot solution preparation' },
  { key: 'uv-vis', labelPt: 'Detector UV', labelEn: 'UV Detector', searchQuery: 'spectrophotometer', categoryHint: 'instrument', description: 'absorbance UV-Vis spectrophotometry wavelength optical detection signal intensity' },
  { key: 'microscope', labelPt: 'Microscópio', labelEn: 'Microscope', searchQuery: 'microscope', categoryHint: 'instrument', description: 'imaging microscopy fluorescence confocal morphology histology visualization magnification' },
  { key: 'elisa', labelPt: 'Placa ELISA', labelEn: 'ELISA Plate', searchQuery: 'plate', categoryHint: 'assay', description: 'microplate 96-well immunoassay ELISA absorbance colorimetric quantification assay' },
  { key: 'qpcr', labelPt: 'PCR / qPCR', labelEn: 'PCR / qPCR', searchQuery: 'pcr', categoryHint: 'assay', description: 'polymerase chain reaction amplification thermocycler gene expression primers CT' },
  { key: 'western', labelPt: 'Western Blot', labelEn: 'Western Blot', searchQuery: 'gel', categoryHint: 'assay', description: 'gel electrophoresis SDS-PAGE blotting protein bands immunodetection transfer' },
  { key: 'cell', labelPt: 'Célula', labelEn: 'Cell', searchQuery: 'cell', categoryHint: 'cell', description: 'living cells cell culture tumor cancer epithelial hepatocytes viability proliferation' },
  { key: 'nucleus', labelPt: 'Núcleo', labelEn: 'Nucleus', searchQuery: 'nucleus', categoryHint: 'cell', description: 'cell nucleus nuclear genome gene transcription chromatin expression' },
  { key: 'mitochondria', labelPt: 'Mitocôndria', labelEn: 'Mitochondria', searchQuery: 'mitochondria', categoryHint: 'cell', description: 'mitochondria oxidative phosphorylation respiration ATP energy metabolism ROS' },
  { key: 'membrane', labelPt: 'Membrana', labelEn: 'Membrane', searchQuery: 'membrane', categoryHint: 'cell', description: 'plasma membrane lipid bilayer permeability barrier receptor surface transport' },
  { key: 'inhibitor', labelPt: 'Inibidor / Fármaco', labelEn: 'Inhibitor / Drug', searchQuery: 'drug', categoryHint: 'molecule', description: 'drug compound pharmacological inhibitor antagonist cytotoxic chemotherapy treatment therapy' },
  { key: 'antibody', labelPt: 'Anticorpo', labelEn: 'Antibody', searchQuery: 'antibody', categoryHint: 'molecule', description: 'antibody immunoglobulin IgG monoclonal binding immune recognition immunostaining' },
  { key: 'protein', labelPt: 'Proteína / Enzima', labelEn: 'Protein / Enzyme', searchQuery: 'protein', categoryHint: 'molecule', description: 'protein enzyme peptide catalytic activity substrate cleavage binding folding' },
  { key: 'dna', labelPt: 'DNA', labelEn: 'DNA', searchQuery: 'dna', categoryHint: 'molecule', description: 'DNA double helix plasmid genome sequence mutation cloning genetic material' },
  { key: 'rna', labelPt: 'RNA / mRNA', labelEn: 'RNA / mRNA', searchQuery: 'rna', categoryHint: 'molecule', description: 'mRNA transcript RNA expression synthesis ribonucleic acid translation' },
  { key: 'bacteria', labelPt: 'Bactéria', labelEn: 'Bacteria', searchQuery: 'bacteria', categoryHint: 'organism', description: 'bacteria microbial strain E. coli colony biofilm infection antimicrobial' },
  { key: 'virus', labelPt: 'Vírus', labelEn: 'Virus', searchQuery: 'virus', categoryHint: 'organism', description: 'virus viral infection pathogen capsid replication neutralization vaccine' },
  { key: 'blood', labelPt: 'Sangue / Plasma', labelEn: 'Blood / Plasma', searchQuery: 'blood', categoryHint: 'cell', description: 'whole blood plasma serum erythrocytes leukocytes circulation biomarker' },
  { key: 'chromatogram', labelPt: 'Cromatograma / Dados', labelEn: 'Chromatogram / Data', searchQuery: 'chromatogram', categoryHint: 'assay', description: 'chromatogram retention peak curve spectrum readout quantitative result data plot' }
];

const RELATION_ANCHORS: ReadonlyArray<{ kind: DraftRelationKind; description: string }> = [
  { kind: 'inhibit', description: 'inhibits blocks suppresses reduces antagonizes decreases downregulates cytotoxic' },
  { kind: 'activate', description: 'activates stimulates induces promotes triggers binds phosphorylates increases upregulates' },
  { kind: 'convert', description: 'converts transforms synthesizes produces generates transcribes metabolizes degrades' },
  { kind: 'process', description: 'filtered centrifuged injected separated incubated mixed washed diluted purified analyzed' }
];

type ExtractorFn = (text: string, opts?: Record<string, unknown>) => Promise<{ data: Float32Array | number[] }>;

let extractorPromise: Promise<ExtractorFn> | null = null;
let anchorVecs: Map<string, number[]> | null = null;
let relationVecs: Array<{ kind: DraftRelationKind; vec: number[] }> | null = null;

function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function isSemanticDraftLoaded(): boolean {
  return anchorVecs !== null && relationVecs !== null;
}

export async function loadSemanticDraftModel(
  onProgress?: (label: string) => void
): Promise<void> {
  if (isSemanticDraftLoaded()) return;

  if (!extractorPromise) {
    extractorPromise = (async () => {
      onProgress?.('Carregando runtime de IA leve…');
      // @vite-ignore — loaded on-demand from jsDelivr CDN, never bundled into dist
      const mod = (await import(/* @vite-ignore */ TRANSFORMERS_CDN)) as {
        env?: { allowLocalModels?: boolean; useBrowserCache?: boolean };
        pipeline: (
          task: string,
          model: string,
          opts?: Record<string, unknown>
        ) => Promise<ExtractorFn>;
      };
      if (mod.env) {
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
      }
      onProgress?.(`Baixando modelo compacto (${SEMANTIC_MODEL_SIZE_LABEL})…`);
      return mod.pipeline('feature-extraction', SEMANTIC_MODEL_ID, {
        dtype: 'q8',
        progress_callback: (info: { status?: string; progress?: number }) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            onProgress?.(`Baixando modelo (${Math.round(info.progress)}%)…`);
          }
        }
      });
    })();
  }

  let extractor: ExtractorFn;
  try {
    extractor = await extractorPromise;
  } catch (err) {
    extractorPromise = null;
    throw err;
  }

  onProgress?.('Indexando conceitos científicos…');
  const nextAnchors = new Map<string, number[]>();
  for (const anc of CONCEPT_ANCHORS) {
    const out = await extractor(anc.description, { pooling: 'mean', normalize: true });
    nextAnchors.set(anc.key, Array.from(out.data));
  }
  const nextRels: Array<{ kind: DraftRelationKind; vec: number[] }> = [];
  for (const r of RELATION_ANCHORS) {
    const out = await extractor(r.description, { pooling: 'mean', normalize: true });
    nextRels.push({ kind: r.kind, vec: Array.from(out.data) });
  }
  anchorVecs = nextAnchors;
  relationVecs = nextRels;
}

export interface SemanticEnhancementResult {
  extraEntities: DraftEntity[];
  refinedRelations: DraftRelation[];
}

/**
 * Enhances a heuristic draft plan by detecting semantically implied scientific concepts
 * (e.g. "purificado em sílica" -> Coluna C18, "composto citotóxico" -> Inibidor / Fármaco)
 * and refining relation verb intent using cosine similarity.
 */
export async function enhanceDraftSemantically(
  text: string,
  baseEntities: readonly DraftEntity[],
  baseRelations: readonly DraftRelation[],
  locale: 'pt-BR' | 'en'
): Promise<SemanticEnhancementResult> {
  if (!extractorPromise || !anchorVecs || !relationVecs) {
    throw new Error('Semantic model not loaded');
  }
  const extractor = await extractorPromise;
  const en = locale === 'en';
  const existingKeys = new Set(baseEntities.map((e) => e.key));

  // Split text into sentences/clauses to catch concepts implied in specific steps
  const clauses = text
    .split(/(?:[.!?;]+|\n+)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  const scoredExtras = new Map<string, { anchor: SemanticConceptAnchor; score: number }>();
  for (const clause of clauses) {
    const emb = await extractor(clause, { pooling: 'mean', normalize: true });
    const vec = emb.data;
    for (const anc of CONCEPT_ANCHORS) {
      if (existingKeys.has(anc.key)) continue;
      const aVec = anchorVecs.get(anc.key);
      if (!aVec) continue;
      const sim = cosineSimilarity(vec, aVec);
      if (sim >= 0.34) {
        const prev = scoredExtras.get(anc.key);
        if (!prev || sim > prev.score) {
          scoredExtras.set(anc.key, { anchor: anc, score: sim });
        }
      }
    }
  }

  const maxExtras = Math.max(0, 8 - baseEntities.length);
  const topExtras = Array.from(scoredExtras.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxExtras)
    .map(
      ({ anchor }): DraftEntity => ({
        id: `draft_${anchor.key}`,
        key: anchor.key,
        label: en ? anchor.labelEn : anchor.labelPt,
        searchQuery: anchor.searchQuery,
        categoryHint: anchor.categoryHint
      })
    );

  // Refine relation kinds using semantic intent of the full paragraph/verb
  const refinedRelations: DraftRelation[] = [];
  for (const rel of baseRelations) {
    const emb = await extractor(`${rel.verb} ${text.slice(0, 140)}`, {
      pooling: 'mean',
      normalize: true
    });
    let bestKind: DraftRelationKind = rel.kind;
    let bestSim = -1;
    for (const r of relationVecs) {
      const s = cosineSimilarity(emb.data, r.vec);
      if (s > bestSim) {
        bestSim = s;
        bestKind = r.kind;
      }
    }
    // Only override neutral 'process' if semantic signal is clearly strong
    refinedRelations.push({
      ...rel,
      kind: rel.kind === 'process' && bestSim >= 0.36 ? bestKind : rel.kind
    });
  }

  return { extraEntities: topExtras, refinedRelations };
}
