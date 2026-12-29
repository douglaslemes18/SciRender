const EN_TO_PT_TERMS: ReadonlyArray<[RegExp, string[]]> = [
  [/\bcell(s)?\b/i, ['célula', 'celula', 'celular']],
  [/\bmitochondri(a|on)\b/i, ['mitocôndria', 'mitocondria', 'organela']],
  [/\bnucleus\b/i, ['núcleo', 'nucleo', 'organela']],
  [/\bribosom(e|es)\b/i, ['ribossomo', 'ribossoma']],
  [/\bgolgi\b/i, ['complexo de golgi', 'golgi']],
  [/\bendoplasmic\b/i, ['retículo endoplasmático', 'reticulo endoplasmatico']],
  [/\blysosom(e|es)\b/i, ['lisossomo']],
  [/\bmembrane\b/i, ['membrana', 'bicamada']],
  [/\bprotein(s)?\b/i, ['proteína', 'proteina']],
  [/\bantibody|antibodies\b/i, ['anticorpo', 'imunoglobulina']],
  [/\breceptor(s)?\b/i, ['receptor']],
  [/\benzyme(s)?\b/i, ['enzima']],
  [/\bdna\b/i, ['dna', 'ácido nucleico', 'dupla hélice']],
  [/\brna\b/i, ['rna', 'ácido nucleico', 'mensageiro']],
  [/\bvirus|viral|coronavirus|sars\b/i, ['vírus', 'virus', 'viral']],
  [/\bbacteri(a|um)\b/i, ['bactéria', 'bacteria', 'microorganismo']],
  [/\bmacrophage\b/i, ['macrófago', 'macrofago', 'imunidade']],
  [/\bneuron(s)?\b/i, ['neurônio', 'neuronio', 'sistema nervoso']],
  [/\bheart\b/i, ['coração', 'coracao', 'cardíaco']],
  [/\blung(s)?\b/i, ['pulmão', 'pulmao', 'respiratório']],
  [/\bliver\b/i, ['fígado', 'figado', 'hepático']],
  [/\bkidney(s)?\b/i, ['rim', 'rins', 'renal']],
  [/\bbrain\b/i, ['cérebro', 'cerebro', 'encefalo']],
  [/\bblood\b/i, ['sangue', 'sanguíneo']],
  [/\berythrocyte|red blood cell\b/i, ['hemácia', 'hemacia', 'eritrócito']],
  [/\bmicroscope\b/i, ['microscópio', 'microscopio', 'laboratório']],
  [/\bpipette\b/i, ['pipeta', 'laboratório']],
  [/\bflask|beaker\b/i, ['frasco', 'béquer', 'vidraria', 'laboratório']],
  [/\bmouse|mice\b/i, ['camundongo', 'rato', 'modelo animal']],
  [/\bplant|leaf\b/i, ['planta', 'folha', 'botânica']],
  [/\bvesicle\b/i, ['vesícula', 'vesicula']],
  [/\bchromosome\b/i, ['cromossomo']],
  [/\bplatelet\b/i, ['plaqueta']],
  [/\bt[- ]?cell\b/i, ['linfócito t', 'célula t']],
  [/\bb[- ]?cell\b/i, ['linfócito b', 'célula b']],
  [/\bdendritic\b/i, ['célula dendrítica']],
  [/\bneutrophil\b/i, ['neutrófilo']],
  [/\bsyringe\b/i, ['seringa', 'vacina', 'injeção']],
  [/\bpetri\b/i, ['placa de petri', 'cultura']],
  [/\bcentrifuge\b/i, ['centrífuga', 'centrifuga']],
  [/\bpcr|thermocycler\b/i, ['pcr', 'termociclador']],
  [/\btube|eppend(o)?rf\b/i, ['tubo', 'microtubo']],
  [/\bwell plate\b/i, ['microplaca', 'placa']],
  [/\bhplc|uhplc|nlc|chromatograph/i, ['hplc', 'uhplc', 'cromatografia', 'analítica']],
  [/\borbitrap|mass spec|maldi|timstof|ft-icr|spectrometer\b/i, ['espectrômetro de massa', 'lc-ms', 'proteômica', 'analítica']],
  [/\bspectrophotomet|uv-vis|nmr\b/i, ['espectrofotômetro', 'espectroscopia', 'analítica']],
  [/\bdistillation|titration|burette|condenser\b/i, ['destilação', 'titulação', 'bureta', 'vidraria', 'química']],
  [/\bmortar|pestle|spatula|crucible|clamp|watch glass\b/i, ['almofariz', 'espátula', 'vidraria', 'laboratório']],
  [/\bglycolysis|krebs|citric acid|metabol/i, ['glicólise', 'ciclo de krebs', 'metabolismo', 'bioquímica']],
  [/\bmitosis|meiosis|apoptosis|autophagy|endocytosis\b/i, ['mitose', 'apoptose', 'autofagia', 'processo celular']],
  [/\bcrispr|cas9|plasmid|promoter|terminator|operon\b/i, ['crispr', 'plasmídeo', 'promotor', 'biologia molecular']],
  [/\bpharmacolog|agonist|antagonist|inhibitor|drug|tablet|capsule\b/i, ['farmacologia', 'fármaco', 'inibidor', 'medicamento']],
  [/\bchloroplast|photosynthesis|xylem|phloem|stomata\b/i, ['cloroplasto', 'fotossíntese', 'botânica']],
  [/\bpelvis|femur|skull|skeleton|muscle|organ|stomach|intestine|pancreas|thyroid|spleen\b/i, ['anatomia', 'órgão', 'fisiologia']],
  [/\be\.?\s*coli|escherichia|biofilm|yeast|fungus|protozo|archaea\b/i, ['bactéria', 'microbiologia', 'biofilme', 'fungo']],
  [/\belectrophoresis|western blot|gel|elisa|cytometr/i, ['eletroforese', 'western blot', 'elisa', 'ensaio']],
  [/\bresearcher|professor|student|technician|scientist\b/i, ['pesquisador', 'cientista', 'pessoa', 'laboratório']]
];

const CATEGORY_PT: Record<string, string> = {
  Cell_lines: 'Linhagens Celulares',
  Cell_types: 'Tipos Celulares',
  Intracellular_components: 'Componentes Intracelulares',
  Cell_membrane: 'Membrana Celular',
  Nucleic_acids: 'Ácidos Nucleicos',
  Genetics: 'Genética',
  Receptors_channels: 'Receptores e Canais',
  Immunology: 'Imunologia',
  Microbiology: 'Microbiologia',
  Virology: 'Virologia',
  Parasitology: 'Parasitologia',
  Human_physiology: 'Fisiologia Humana',
  Organs: 'Órgãos',
  Tissues: 'Tecidos',
  Oncology: 'Oncologia',
  Neuroscience: 'Neurociência',
  Lab_apparatus: 'Equipamentos de Laboratório',
  Animals: 'Modelos Animais',
  Plants_Algae: 'Plantas e Algas',
  Chemistry: 'Química',
  General_items: 'Itens Gerais',
  Machines: 'Instrumentos',
  Blood_immunology: 'Sangue e Imunologia'
};

export function humanizeSlug(raw: string): string {
  return raw
    .replace(/\.svg$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function derivePortugueseTags(textEn: string, categoryEn?: string): {
  titlePt: string;
  tagsPt: string[];
  categoryPt: string;
} {
  const tags = new Set<string>();
  const combined = `${textEn} ${categoryEn ?? ''}`;
  for (const [pattern, ptWords] of EN_TO_PT_TERMS) {
    if (pattern.test(combined)) {
      for (const word of ptWords) tags.add(word);
    }
  }
  const catHuman = categoryEn ? humanizeSlug(categoryEn) : 'Geral';
  const catPt = (categoryEn && CATEGORY_PT[categoryEn]) || catHuman;
  const firstTag = Array.from(tags)[0];
  const titlePt = firstTag ? `${humanizeSlug(textEn)} (${firstTag})` : humanizeSlug(textEn);
  return { titlePt, tagsPt: Array.from(tags), categoryPt: catPt };
}
