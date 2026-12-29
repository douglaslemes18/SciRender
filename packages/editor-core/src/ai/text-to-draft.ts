/**
 * Pure heuristic bilingual scientific text (Methods / Abstract) -> editable draft graph parser.
 * Zero LLMs, zero downloads, runs instantaneously in any browser.
 */

export type DraftRelationKind = 'activate' | 'inhibit' | 'convert' | 'process';

export interface DraftEntity {
  id: string;
  key: string;
  label: string;
  searchQuery: string;
  categoryHint: 'instrument' | 'cell' | 'molecule' | 'assay' | 'organism' | 'general';
}

export interface DraftRelation {
  fromId: string;
  toId: string;
  kind: DraftRelationKind;
  verb: string;
}

export interface ScientificDraftPlan {
  entities: DraftEntity[];
  relations: DraftRelation[];
}

interface DictEntry {
  key: string;
  patterns: RegExp;
  labelPt: string;
  labelEn: string;
  searchQuery: string;
  categoryHint: DraftEntity['categoryHint'];
}

const SCIENTIFIC_DICT: readonly DictEntry[] = [
  { key: 'uhplc', patterns: /\b(uhplc|uplc)\b/i, labelPt: 'UHPLC', labelEn: 'UHPLC', searchQuery: 'uhplc hplc', categoryHint: 'instrument' },
  { key: 'hplc', patterns: /\b(hplc|clae|cromatograf\w* l[ií]quid\w*|liquid chromatograph\w*)\b/i, labelPt: 'HPLC', labelEn: 'HPLC', searchQuery: 'Agilent HPLC', categoryHint: 'instrument' },
  { key: 'gc-ms', patterns: /\b(gc[- ]?ms|cromatograf\w* gasos\w*|gas chromatograph\w*)\b/i, labelPt: 'GC-MS', labelEn: 'GC-MS', searchQuery: 'Gas Chromatograph', categoryHint: 'instrument' },
  { key: 'lc-ms', patterns: /\b(lc[- ]?ms|orbitrap|maldi|espectrometr\w* de mass\w*|mass spectrom\w*)\b/i, labelPt: 'LC-MS', labelEn: 'LC-MS', searchQuery: 'Orbitrap', categoryHint: 'instrument' },
  { key: 'uv-vis', patterns: /\b(uv[- ]?vis|espectrofot[oô]metr\w*|spectrophotometer|detector uv|uv detector)\b/i, labelPt: 'Detector UV', labelEn: 'UV Detector', searchQuery: 'spectrophotometer', categoryHint: 'instrument' },
  { key: 'column', patterns: /\b(coluna c18|c18 column|coluna anal[ií]tic\w*|chromatograph\w* column|coluna)\b/i, labelPt: 'Coluna C18', labelEn: 'C18 Column', searchQuery: 'HPLC Column', categoryHint: 'instrument' },
  { key: 'centrifuge', patterns: /\b(centr[ií]fug\w*|centrifugation|centrifuged)\b/i, labelPt: 'Centrífuga', labelEn: 'Centrifuge', searchQuery: 'Centrifuge', categoryHint: 'instrument' },
  { key: 'microscope', patterns: /\b(microsc[oó]p\w*|confocal|fluorescence microscop\w*)\b/i, labelPt: 'Microscópio', labelEn: 'Microscope', searchQuery: 'microscope', categoryHint: 'instrument' },
  { key: 'syringe', patterns: /\b(seringa|filtro de seringa|syringe|syringe filter)\b/i, labelPt: 'Seringa / Filtro', labelEn: 'Syringe / Filter', searchQuery: 'syringe', categoryHint: 'instrument' },
  { key: 'pipette', patterns: /\b(pipet\w*|micropipet\w*)\b/i, labelPt: 'Pipeta', labelEn: 'Pipette', searchQuery: 'pipette', categoryHint: 'instrument' },
  { key: 'vial', patterns: /\b(vial|frasco|amostra|sample|extrato|extract)\b/i, labelPt: 'Amostra / Vial', labelEn: 'Sample / Vial', searchQuery: 'VialClosed', categoryHint: 'instrument' },
  { key: 'beaker', patterns: /\b(b[eé]quer|beaker|erlenmeyer|bal[aã]o|flask|tamp[aã]o|buffer)\b/i, labelPt: 'Frasco / Tampão', labelEn: 'Flask / Buffer', searchQuery: 'erlenmeyer', categoryHint: 'instrument' },
  { key: 'elisa', patterns: /\b(elisa|placa de 96|96[- ]well|microplaca|microplate)\b/i, labelPt: 'Placa ELISA', labelEn: 'ELISA Plate', searchQuery: 'plate', categoryHint: 'assay' },
  { key: 'qpcr', patterns: /\b(rt[- ]?qpcr|qpcr|rt[- ]?pcr|pcr|termociclador|thermocycler)\b/i, labelPt: 'PCR / qPCR', labelEn: 'PCR / qPCR', searchQuery: 'pcr', categoryHint: 'assay' },
  { key: 'western', patterns: /\b(western blot|sds[- ]?page|eletroforese|electrophoresis|gel)\b/i, labelPt: 'Western Blot', labelEn: 'Western Blot', searchQuery: 'gel', categoryHint: 'assay' },
  { key: 'rtk', patterns: /\b(rtk|egfr|receptor tirosina|receptor\w*)\b/i, labelPt: 'Receptor RTK', labelEn: 'RTK Receptor', searchQuery: 'receptor', categoryHint: 'molecule' },
  { key: 'ligand', patterns: /\b(ligante|ligand|egf|agonista|agonist|est[ií]mulo|stimulus)\b/i, labelPt: 'Ligante', labelEn: 'Ligand', searchQuery: 'ligand', categoryHint: 'molecule' },
  { key: 'inhibitor', patterns: /\b(inibidor\w*|inhibitor\w*|antagonista|antagonist|f[aá]rmaco|drug|tratamento|treatment)\b/i, labelPt: 'Inibidor / Fármaco', labelEn: 'Inhibitor / Drug', searchQuery: 'drug', categoryHint: 'molecule' },
  { key: 'antibody', patterns: /\b(anticorp\w*|antibod\w*|igg|imunoglobulina)\b/i, labelPt: 'Anticorpo', labelEn: 'Antibody', searchQuery: 'antibody', categoryHint: 'molecule' },
  { key: 'kinase', patterns: /\b(ras|raf|mek|erk|mapk|pi3k|akt|mtor|quinase|kinase)\b/i, labelPt: 'Via MAPK / Quinase', labelEn: 'MAPK / Kinase', searchQuery: 'kinase', categoryHint: 'molecule' },
  { key: 'protein', patterns: /\b(prote[ií]n\w*|enzim\w*|enzyme|pept[ií]d\w*|peptide)\b/i, labelPt: 'Proteína / Enzima', labelEn: 'Protein / Enzyme', searchQuery: 'protein', categoryHint: 'molecule' },
  { key: 'dna', patterns: /\b(dna|adn|plasm[ií]deo|plasmid|gene|gen[oô]m\w*)\b/i, labelPt: 'DNA', labelEn: 'DNA', searchQuery: 'dna', categoryHint: 'molecule' },
  { key: 'rna', patterns: /\b(mrna|rna|arn|transcri[cç][aã]o|transcription)\b/i, labelPt: 'RNA / mRNA', labelEn: 'RNA / mRNA', searchQuery: 'rna', categoryHint: 'molecule' },
  { key: 'atp', patterns: /\b(atp|adp|nadh|energia|energy|metabolit\w*)\b/i, labelPt: 'ATP', labelEn: 'ATP', searchQuery: 'atp', categoryHint: 'molecule' },
  { key: 'cytokine', patterns: /\b(citocin\w*|cytokin\w*|il[- ]?\d+|tnf|ifn|inflama[cç][aã]o|inflammation)\b/i, labelPt: 'Citocina', labelEn: 'Cytokine', searchQuery: 'cytokine', categoryHint: 'molecule' },
  { key: 'mitochondria', patterns: /\b(mitoc[oô]ndri\w*|mitochondri\w*)\b/i, labelPt: 'Mitocôndria', labelEn: 'Mitochondria', searchQuery: 'mitochondria', categoryHint: 'cell' },
  { key: 'nucleus', patterns: /\b(n[uú]cleo|nucleus|nuclear)\b/i, labelPt: 'Núcleo', labelEn: 'Nucleus', searchQuery: 'nucleus', categoryHint: 'cell' },
  { key: 'membrane', patterns: /\b(membran\w*|bicamada|bilayer|pvdf)\b/i, labelPt: 'Membrana', labelEn: 'Membrane', searchQuery: 'membrane', categoryHint: 'cell' },
  { key: 'neuron', patterns: /\b(neur[oô]ni\w*|neuron\w*|sinaps\w*|synaps\w*|c[eé]rebro|brain)\b/i, labelPt: 'Neurônio', labelEn: 'Neuron', searchQuery: 'neuron', categoryHint: 'cell' },
  { key: 'tcell', patterns: /\b(linf[oó]cit\w*|c[eé]lula t|t[- ]?cell|macr[oó]fag\w*|macrophag\w*|neutr[oó]fil\w*|neutrophil)\b/i, labelPt: 'Célula Imune', labelEn: 'Immune Cell', searchQuery: 'macrophage', categoryHint: 'cell' },
  { key: 'cell', patterns: /\b(c[eé]lul\w*|cell\w*|cultura celular|hepat[oó]cit\w*|tumor|c[aâ]ncer|cancer)\b/i, labelPt: 'Célula', labelEn: 'Cell', searchQuery: 'cell', categoryHint: 'cell' },
  { key: 'mouse', patterns: /\b(camundong\w*|rat[oa]s?|mouse|mice|rodent|modelo animal|animal model)\b/i, labelPt: 'Modelo Animal', labelEn: 'Mouse Model', searchQuery: 'mouse', categoryHint: 'organism' },
  { key: 'bacteria', patterns: /\b(bact[eé]ri\w*|e\.?\s*coli|escherichia|microbi\w*|biofilm\w*)\b/i, labelPt: 'Bactéria', labelEn: 'Bacteria', searchQuery: 'bacteria', categoryHint: 'organism' },
  { key: 'virus', patterns: /\b(v[ií]rus|viral|sars|pat[oó]gen\w*|pathogen)\b/i, labelPt: 'Vírus', labelEn: 'Virus', searchQuery: 'virus', categoryHint: 'organism' },
  { key: 'blood', patterns: /\b(sangu\w*|plasma|soro|serum|blood|hem[aá]ci\w*)\b/i, labelPt: 'Sangue / Plasma', labelEn: 'Blood / Plasma', searchQuery: 'blood sample tube', categoryHint: 'cell' },
  { key: 'liver', patterns: /\b(f[ií]gado|hep[aá]tic\w*|liver)\b/i, labelPt: 'Fígado', labelEn: 'Liver', searchQuery: 'liver', categoryHint: 'organism' },
  { key: 'lung', patterns: /\b(pulm[aã]o|pulmon\w*|lung|respirat\w*|asma|asthma)\b/i, labelPt: 'Pulmão', labelEn: 'Lung', searchQuery: 'lung', categoryHint: 'organism' },
  { key: 'heart', patterns: /\b(cora[cç][aã]o|card[ií]ac\w*|heart|vascular)\b/i, labelPt: 'Coração', labelEn: 'Heart', searchQuery: 'heart', categoryHint: 'organism' },
  { key: 'kidney', patterns: /\b(rim|rins|renal|kidney)\b/i, labelPt: 'Rim', labelEn: 'Kidney', searchQuery: 'kidney', categoryHint: 'organism' },
  { key: 'chromatogram', patterns: /\b(cromatogram\w*|chromatogram\w*|pico|peak|espectro|spectrum|resultado|dados|data)\b/i, labelPt: 'Cromatograma / Dados', labelEn: 'Chromatogram / Data', searchQuery: 'gauss curve', categoryHint: 'assay' }
];

const VERB_PATTERNS: ReadonlyArray<{ kind: DraftRelationKind; re: RegExp; defaultPt: string; defaultEn: string }> = [
  {
    kind: 'inhibit',
    re: /\b(inib\w*|inhibit\w*|bloque\w*|block\w*|suprim\w*|suppress\w*|antagoniz\w*|reduz\w*|reduc\w*|silenci\w*|silenc\w*|prevent\w*|evit\w*)\b/i,
    defaultPt: 'inibe',
    defaultEn: 'inhibits'
  },
  {
    kind: 'activate',
    re: /\b(ativ\w*|activat\w*|estimul\w*|stimulat\w*|induz\w*|induc\w*|promov\w*|promot\w*|fosforil\w*|phosphorylat\w*|aument\w*|increas\w*|desencad\w*|trigger\w*|bind\w*|lig\w*)\b/i,
    defaultPt: 'ativa',
    defaultEn: 'activates'
  },
  {
    kind: 'process',
    re: /\b(incub\w*|mistur\w*|mix\w*|centrifug\w*|filtr\w*|filter\w*|extra\w*|extract\w*|separ\w*|elu[ií]\w*|quantific\w*|analis\w*|analyz\w*|med[ie]\w*|measur\w*|injet\w*|inject\w*|detect\w*|transfer\w*|aquec\w*|heat\w*|lav\w*|wash\w*|dilu\w*|cor\w*|stain\w*|incubat\w*)\b/i,
    defaultPt: 'processa',
    defaultEn: 'processes'
  },
  {
    kind: 'convert',
    re: /\b(convert\w*|transform\w*|sintetiz\w*|synthesiz\w*|transcrev\w*|transcrib\w*|traduz\w*|translat\w*|cliv\w*|cleav\w*|degrad\w*|metaboliz\w*|produz\w*|produc\w*|ger(?:a|ou|am|ar|ando|e|ates?))\b/i,
    defaultPt: 'converte',
    defaultEn: 'converts'
  }
];

export const DRAFT_SAMPLE_PT =
  'A amostra de sangue foi filtrada em seringa e centrifugada. Em seguida, o extrato foi injetado no HPLC equipado com coluna C18 e separado para análise no detector UV, gerando o cromatograma.';

export const DRAFT_SAMPLE_EN =
  'The ligand binds and activates the RTK receptor on the cell membrane, triggering the MAPK kinase cascade. The drug inhibitor blocks the kinase pathway, reducing mRNA transcription inside the nucleus.';

/**
 * Extracts structured entities & directed relations from a PT or EN Methods/Abstract snippet.
 */
export function parseScientificDraft(text: string, locale: 'pt-BR' | 'en' = 'pt-BR'): ScientificDraftPlan {
  const en = locale === 'en';
  const cleaned = text.trim();
  if (!cleaned) return { entities: [], relations: [] };

  // Split into ordered clauses/sentences
  const clauses = cleaned
    .split(/(?:[.!?;]+|\n+|,\s*(?:then|and then|followed by|em seguida|depois|logo|seguido por)\s+)/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4);

  const entityMap = new Map<string, DraftEntity>();
  const orderedIds: string[] = [];
  const relations: DraftRelation[] = [];
  const relSet = new Set<string>();

  const ensureEntity = (entry: DictEntry): DraftEntity => {
    const existing = entityMap.get(entry.key);
    if (existing) return existing;
    const ent: DraftEntity = {
      id: `draft_${entry.key}`,
      key: entry.key,
      label: en ? entry.labelEn : entry.labelPt,
      searchQuery: entry.searchQuery,
      categoryHint: entry.categoryHint
    };
    entityMap.set(entry.key, ent);
    orderedIds.push(ent.id);
    return ent;
  };

  let lastEntityId: string | null = null;

  for (const clause of clauses) {
    // Find all dictionary hits sorted by character position inside clause
    const hits: Array<{ pos: number; entry: DictEntry }> = [];
    for (const entry of SCIENTIFIC_DICT) {
      const m = entry.patterns.exec(clause);
      if (m) {
        hits.push({ pos: m.index, entry });
      }
    }
    hits.sort((a, b) => a.pos - b.pos);

    if (hits.length === 0) continue;

    const pickRelation = (snippet: string): { kind: DraftRelationKind; verb: string } => {
      for (const vp of VERB_PATTERNS) {
        const vm = vp.re.exec(snippet);
        if (vm) {
          return { kind: vp.kind, verb: vm[0].toLowerCase().slice(0, 14) };
        }
      }
      return { kind: 'process', verb: en ? 'next' : 'segue' };
    };

    const clauseEntities: Array<{ ent: DraftEntity; pos: number; isNew: boolean }> = [];
    for (const h of hits) {
      const existed = entityMap.has(h.entry.key);
      const ent = ensureEntity(h.entry);
      if (!clauseEntities.some((x) => x.ent.id === ent.id)) {
        clauseEntities.push({ ent, pos: h.pos, isNew: !existed });
      }
    }

    // Ignore anaphoric back-references at the start of a new clause (e.g. "o extrato foi injetado no HPLC")
    // so the flow stays a clean forward chain: Centrifuge -> HPLC instead of Centrifuge -> Sample -> HPLC!
    const forwardEntities: Array<{ ent: DraftEntity; pos: number; isNew: boolean }> =
      lastEntityId && clauseEntities.length > 1 && !clauseEntities[0]!.isNew && clauseEntities.some((x) => x.isNew)
        ? clauseEntities.filter((x) => x.isNew)
        : clauseEntities;

    const firstTarget = forwardEntities[0];
    if (lastEntityId && firstTarget && lastEntityId !== firstTarget.ent.id) {
      const lead = pickRelation(clause.slice(0, firstTarget.pos + 24));
      const pairKey = `${lastEntityId}->${firstTarget.ent.id}`;
      const revKey = `${firstTarget.ent.id}->${lastEntityId}`;
      if (!relSet.has(pairKey) && !relSet.has(revKey)) {
        relSet.add(pairKey);
        relations.push({
          fromId: lastEntityId,
          toId: firstTarget.ent.id,
          kind: lead.kind,
          verb: lead.verb
        });
      }
    }

    // Link sequential NEW entities in natural left-to-right reading order using the verb between them
    for (let i = 0; i < forwardEntities.length - 1; i++) {
      const a = forwardEntities[i]!;
      const b = forwardEntities[i + 1]!;
      if (a.ent.id === b.ent.id) continue;
      // Avoid creating accidental backward cycles (unless it's a genuine inhibition link)
      const between = clause.slice(a.pos, Math.max(a.pos + 1, b.pos));
      const rel = pickRelation(between);
      const pairKey = `${a.ent.id}->${b.ent.id}`;
      const revKey = `${b.ent.id}->${a.ent.id}`;
      if (!relSet.has(pairKey) && (rel.kind === 'inhibit' || !relSet.has(revKey))) {
        relSet.add(pairKey);
        relations.push({
          fromId: a.ent.id,
          toId: b.ent.id,
          kind: rel.kind,
          verb: rel.verb
        });
      }
    }

    if (forwardEntities.length > 0) {
      lastEntityId = forwardEntities[forwardEntities.length - 1]!.ent.id;
    }
  }

  // Cap at 8 clean nodes so draft stays readable on a standard figure
  const keptEntities = orderedIds.slice(0, 8).map((id) => [...entityMap.values()].find((e) => e.id === id)!).filter(Boolean);
  const keptIds = new Set(keptEntities.map((e) => e.id));
  const keptRelations = relations.filter((r) => keptIds.has(r.fromId) && keptIds.has(r.toId));

  return {
    entities: keptEntities,
    relations: keptRelations
  };
}
