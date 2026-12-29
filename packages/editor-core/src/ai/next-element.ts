import type { SceneGraph } from '../schema/scene-graph.js';

export interface NextSuggestionChip {
  query: string;
  labelPt: string;
  labelEn: string;
  reasonPt: string;
  reasonEn: string;
}

interface PairingRule {
  trigger: RegExp;
  suggestions: readonly NextSuggestionChip[];
}

/**
 * Lightweight co-occurrence & domain-pairing graph derived from SciRender's
 * scientific templates (HPLC, ELISA, PCR, signaling pathway, western blot, vascular).
 */
const PAIRING_RULES: readonly PairingRule[] = [
  {
    trigger: /hplc|uhplc|cromatograf|chromatograph|agilent|orbitrap|lc[- ]?ms/i,
    suggestions: [
      { query: 'syringe', labelPt: 'Seringa', labelEn: 'Syringe', reasonPt: 'Preparo de amostra HPLC', reasonEn: 'HPLC sample prep' },
      { query: 'column', labelPt: 'Coluna C18', labelEn: 'C18 Column', reasonPt: 'Separação cromatográfica', reasonEn: 'Chromatographic separation' },
      { query: 'vial', labelPt: 'Vial', labelEn: 'Vial', reasonPt: 'Injeção no autosampler', reasonEn: 'Autosampler injection' },
      { query: 'spectrophotometer', labelPt: 'Detector UV', labelEn: 'UV Detector', reasonPt: 'Detecção UV-Vis', reasonEn: 'UV-Vis detection' }
    ]
  },
  {
    trigger: /rtk|receptor|ligante|ligand|mapk|erk|ras|raf|sinaliza|signaling|membran|bilayer/i,
    suggestions: [
      { query: 'dna', labelPt: 'DNA', labelEn: 'DNA', reasonPt: 'Transcrição nuclear', reasonEn: 'Nuclear transcription' },
      { query: 'nucleus', labelPt: 'Núcleo', labelEn: 'Nucleus', reasonPt: 'Alvo da cascata', reasonEn: 'Cascade target' },
      { query: 'drug', labelPt: 'Inibidor', labelEn: 'Inhibitor', reasonPt: 'Bloqueio farmacológico', reasonEn: 'Pharmacological block' },
      { query: 'atp', labelPt: 'ATP', labelEn: 'ATP', reasonPt: 'Fosforilação', reasonEn: 'Phosphorylation' }
    ]
  },
  {
    trigger: /elisa|plate|microplaca|anticorp|antibody|ensaio|assay/i,
    suggestions: [
      { query: 'pipette', labelPt: 'Pipeta', labelEn: 'Pipette', reasonPt: 'Pipetagem da placa', reasonEn: 'Plate pipetting' },
      { query: 'antibody', labelPt: 'Anticorpo', labelEn: 'Antibody', reasonPt: 'Detecção específica', reasonEn: 'Specific detection' },
      { query: 'serum', labelPt: 'Amostra/Soro', labelEn: 'Serum sample', reasonPt: 'Matriz biológica', reasonEn: 'Biological matrix' },
      { query: 'beaker', labelPt: 'Tampão', labelEn: 'Buffer', reasonPt: 'Lavagem / bloqueio', reasonEn: 'Wash / block' }
    ]
  },
  {
    trigger: /pcr|qpcr|dna|rna|mrna|plasmid|gene|crispr|gel|western/i,
    suggestions: [
      { query: 'rna', labelPt: 'RNA', labelEn: 'RNA', reasonPt: 'Fluxo molecular', reasonEn: 'Molecular workflow' },
      { query: 'protein', labelPt: 'Proteína', labelEn: 'Protein', reasonPt: 'Tradução / expressão', reasonEn: 'Translation / readout' },
      { query: 'tube', labelPt: 'Microtubo', labelEn: 'Microtube', reasonPt: 'Preparo de reação', reasonEn: 'Reaction setup' },
      { query: 'centrifuge', labelPt: 'Centrífuga', labelEn: 'Centrifuge', reasonPt: 'Extração e spin', reasonEn: 'Extraction & spin' }
    ]
  },
  {
    trigger: /celula|cell|mitocondria|mitochondria|macrophag|neutrophil|blood|sangue|vaso|vessel/i,
    suggestions: [
      { query: 'mitochondria', labelPt: 'Mitocôndria', labelEn: 'Mitochondria', reasonPt: 'Metabolismo celular', reasonEn: 'Cell metabolism' },
      { query: 'nucleus', labelPt: 'Núcleo', labelEn: 'Nucleus', reasonPt: 'Organela central', reasonEn: 'Core organelle' },
      { query: 'microscope', labelPt: 'Microscópio', labelEn: 'Microscope', reasonPt: 'Imagem celular', reasonEn: 'Cell imaging' },
      { query: 'antibody', labelPt: 'Marcador', labelEn: 'Marker Ab', reasonPt: 'Imunofenotipagem', reasonEn: 'Immunostaining' }
    ]
  }
];

/**
 * Computes up to 4 contextual next-element suggestions based on the names/texts
 * currently present in `doc` (0 MB, instant).
 */
export function getContextualNextSuggestions(doc: SceneGraph, limit = 4): NextSuggestionChip[] {
  const parts: string[] = [doc.document.title];
  for (const id of doc.nodeOrder) {
    const n = doc.nodes[id];
    if (!n || !n.visible) continue;
    if (n.name) parts.push(n.name);
    if (n.type === 'text') parts.push(n.text);
  }
  const corpus = parts.join(' ').toLowerCase();
  if (corpus.trim().length < 2) return [];

  const picked: NextSuggestionChip[] = [];
  const seenQueries = new Set<string>();

  for (const rule of PAIRING_RULES) {
    if (!rule.trigger.test(corpus)) continue;
    for (const chip of rule.suggestions) {
      if (seenQueries.has(chip.query)) continue;
      // Avoid suggesting something whose exact label/query is already clearly placed in the scene
      if (corpus.includes(chip.labelPt.toLowerCase()) || corpus.includes(chip.labelEn.toLowerCase())) {
        continue;
      }
      seenQueries.add(chip.query);
      picked.push(chip);
      if (picked.length >= limit) return picked;
    }
  }
  return picked;
}
