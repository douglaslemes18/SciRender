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
    trigger: /filtro|filter|filtration|filtracao|funil|funnel|seringa|syringe/i,
    suggestions: [
      { query: 'filtration', labelPt: 'Filtração', labelEn: 'Filtration', reasonPt: 'Etapa de filtração', reasonEn: 'Filtration step' },
      { query: 'syringe', labelPt: 'Seringa', labelEn: 'Syringe', reasonPt: 'Filtração em seringa', reasonEn: 'Syringe filtration' },
      { query: 'centrifuge', labelPt: 'Centrífuga', labelEn: 'Centrifuge', reasonPt: 'Clarificação de amostra', reasonEn: 'Sample clarification' },
      { query: 'hplc', labelPt: 'HPLC', labelEn: 'HPLC', reasonPt: 'Análise após preparo', reasonEn: 'Post-prep analysis' }
    ]
  },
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
  },
  {
    trigger: /bequer|beaker|erlenmeyer|flask|balao|vidrar|glassware|buret|pipet|provet/i,
    suggestions: [
      { query: 'pipette', labelPt: 'Pipeta', labelEn: 'Pipette', reasonPt: 'Transferência de volume', reasonEn: 'Volume transfer' },
      { query: 'funnel', labelPt: 'Funil / Filtro', labelEn: 'Funnel / Filter', reasonPt: 'Separação e filtração', reasonEn: 'Filtration step' },
      { query: 'tube', labelPt: 'Tubo', labelEn: 'Tube', reasonPt: 'Coleta de amostra', reasonEn: 'Sample collection' },
      { query: 'centrifuge', labelPt: 'Centrífuga', labelEn: 'Centrifuge', reasonPt: 'Separação de fases', reasonEn: 'Phase separation' }
    ]
  },
  {
    trigger: /neuron|brain|cerebro|sinaps|synaps|axon|heart|coracao|lung|pulmao|liver|figado|kidney|rim/i,
    suggestions: [
      { query: 'blood', labelPt: 'Sangue', labelEn: 'Blood', reasonPt: 'Perfusão / coleta', reasonEn: 'Perfusion / sampling' },
      { query: 'syringe', labelPt: 'Seringa', labelEn: 'Syringe', reasonPt: 'Administração / coleta', reasonEn: 'Injection / sampling' },
      { query: 'microscope', labelPt: 'Microscópio', labelEn: 'Microscope', reasonPt: 'Histologia / imagem', reasonEn: 'Histology / imaging' },
      { query: 'drug', labelPt: 'Fármaco', labelEn: 'Drug', reasonPt: 'Intervenção terapêutica', reasonEn: 'Therapeutic intervention' }
    ]
  },
  {
    trigger: /virus|bacter|ecoli|escherichia|microb|biofilm|fung|yeast|levedur/i,
    suggestions: [
      { query: 'plate', labelPt: 'Placa de cultura', labelEn: 'Culture plate', reasonPt: 'Cultivo / crescimento', reasonEn: 'Growth assay' },
      { query: 'microscope', labelPt: 'Microscópio', labelEn: 'Microscope', reasonPt: 'Morfologia e contagem', reasonEn: 'Morphology / count' },
      { query: 'antibody', labelPt: 'Anticorpo', labelEn: 'Antibody', reasonPt: 'Resposta imune', reasonEn: 'Immune response' },
      { query: 'drug', labelPt: 'Antimicrobiano', labelEn: 'Drug', reasonPt: 'Teste de inibição', reasonEn: 'Inhibition test' }
    ]
  }
];

const DEFAULT_LAB_FALLBACK: readonly NextSuggestionChip[] = [
  { query: 'pipette', labelPt: 'Pipeta', labelEn: 'Pipette', reasonPt: 'Fluxo laboratorial', reasonEn: 'Lab workflow' },
  { query: 'filtration', labelPt: 'Filtração', labelEn: 'Filtration', reasonPt: 'Preparo de amostra', reasonEn: 'Sample prep' },
  { query: 'centrifuge', labelPt: 'Centrífuga', labelEn: 'Centrifuge', reasonPt: 'Separação', reasonEn: 'Separation' },
  { query: 'microscope', labelPt: 'Microscópio', labelEn: 'Microscope', reasonPt: 'Análise visual', reasonEn: 'Visual analysis' }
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

  // Fallback so adding ANY scientific element still surfaces helpful lab next-steps
  if (picked.length < limit) {
    for (const chip of DEFAULT_LAB_FALLBACK) {
      if (seenQueries.has(chip.query)) continue;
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
