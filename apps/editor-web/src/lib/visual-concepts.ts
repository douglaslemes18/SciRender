/**
 * Curated scientific taxonomy used by:
 * 1) Open-source SigLIP (`Xenova/siglip-base-patch16-224`) multi-prompt ensembling
 * 2) Consensus validation against SciRender's precomputed visual database index
 * 3) Semantic search expansion into SciRender's 20,218+ catalog & Wikimedia Commons
 */

export interface ScientificVisualConcept {
  id: string;
  labelPt: string;
  labelEn: string;
  prompt: string;
  /** Additional diverse phrasings averaged into one robust SigLIP text embedding. */
  prompts?: readonly string[];
  searchQuery: string;
  wikimediaQuery: string;
  categoryGroup: 'analytical' | 'glassware' | 'biology' | 'molecules' | 'anatomy' | 'microbiology' | 'organisms' | 'safety';
}

export const SCIENTIFIC_VISUAL_CONCEPTS: readonly ScientificVisualConcept[] = [
  // Analytical & Lab Equipment
  {
    id: 'hplc',
    labelPt: 'HPLC / Cromatógrafo Líquido',
    labelEn: 'HPLC Liquid Chromatograph',
    prompt: 'a photo or diagram of an HPLC high performance liquid chromatography instrument system with stacked modular boxes and solvent bottles',
    searchQuery: 'Agilent HPLC | UHPLC | HPLC System | chromatograph',
    wikimediaQuery: 'HPLC chromatography diagram',
    categoryGroup: 'analytical'
  },
  {
    id: 'hplc-column',
    labelPt: 'Coluna Cromatográfica',
    labelEn: 'Chromatography Column',
    prompt: 'a metallic cylindrical HPLC chromatography column tube with fittings',
    searchQuery: 'column | chromatography | hplc column',
    wikimediaQuery: 'HPLC column',
    categoryGroup: 'analytical'
  },
  {
    id: 'gc-ms',
    labelPt: 'Cromatógrafo a Gás (GC-MS)',
    labelEn: 'Gas Chromatograph (GC-MS)',
    prompt: 'a gas chromatograph GC-MS laboratory benchtop analytical instrument with autosampler turret',
    searchQuery: 'gc | gas chromatograph | mass spec | spectrometer',
    wikimediaQuery: 'gas chromatograph',
    categoryGroup: 'analytical'
  },
  {
    id: 'spectrophotometer',
    labelPt: 'Espectrofotômetro UV-Vis / Massa',
    labelEn: 'Spectrophotometer / Mass Spec',
    prompt: 'a UV-Vis spectrophotometer or mass spectrometer laboratory machine with cuvette chamber',
    searchQuery: 'spectrometer | spectrophotometer | uv | detector',
    wikimediaQuery: 'spectrophotometer',
    categoryGroup: 'analytical'
  },
  {
    id: 'microscope',
    labelPt: 'Microscópio',
    labelEn: 'Microscope',
    prompt: 'an optical compound laboratory microscope with eyepiece and objective lenses',
    searchQuery: 'microscope | microscopy | objective',
    wikimediaQuery: 'optical microscope',
    categoryGroup: 'analytical'
  },
  {
    id: 'centrifuge',
    labelPt: 'Centrífuga',
    labelEn: 'Centrifuge',
    prompt: 'a laboratory benchtop centrifuge or microcentrifuge machine with rotor lid',
    searchQuery: 'centrifuge | microcentrifuge | rotor',
    wikimediaQuery: 'laboratory centrifuge',
    categoryGroup: 'analytical'
  },
  {
    id: 'balance',
    labelPt: 'Balança Analítica',
    labelEn: 'Analytical Balance',
    prompt: 'an analytical laboratory precision scale balance inside a glass draft shield',
    searchQuery: 'balance | scale | analytical balance',
    wikimediaQuery: 'analytical balance',
    categoryGroup: 'analytical'
  },
  {
    id: 'thermocycler',
    labelPt: 'Termociclador PCR / qPCR',
    labelEn: 'PCR Thermocycler',
    prompt: 'a PCR thermocycler or real-time qPCR machine on a lab bench',
    searchQuery: 'pcr | qpcr | thermocycler | thermal cycler',
    wikimediaQuery: 'PCR thermocycler',
    categoryGroup: 'analytical'
  },
  {
    id: 'electrophoresis',
    labelPt: 'Cuba de Eletroforese (Gel / Blot)',
    labelEn: 'Gel Electrophoresis Apparatus',
    prompt: 'a DNA or protein gel electrophoresis tank chamber with power supply and bands',
    searchQuery: 'electrophoresis | western blot | gel | sds-page',
    wikimediaQuery: 'gel electrophoresis',
    categoryGroup: 'analytical'
  },
  {
    id: 'pipette',
    labelPt: 'Micropipeta / Pipeta',
    labelEn: 'Micropipette / Pipette',
    prompt: 'a handheld laboratory micropipette with disposable plastic tip',
    searchQuery: 'pipette | micropipette | tip | dropper',
    wikimediaQuery: 'micropipette',
    categoryGroup: 'analytical'
  },
  {
    id: 'syringe',
    labelPt: 'Seringa',
    labelEn: 'Syringe',
    prompt: 'a medical or glass laboratory syringe with plunger and needle',
    searchQuery: 'syringe | needle | injection',
    wikimediaQuery: 'syringe',
    categoryGroup: 'analytical'
  },
  {
    id: 'microplate',
    labelPt: 'Microplaca (96 poços)',
    labelEn: '96-Well Microplate',
    prompt: 'a 96-well or 12-well laboratory ELISA microplate tray filled with colored liquid wells',
    searchQuery: 'plate | microplate | plaque | well | elisa',
    wikimediaQuery: 'microtiter plate',
    categoryGroup: 'analytical'
  },
  {
    id: 'incubator',
    labelPt: 'Incubadora / Estufa / Autoclave',
    labelEn: 'Incubator / Oven / Autoclave',
    prompt: 'a laboratory incubator oven or autoclave chamber with glass door',
    searchQuery: 'incubator | oven | autoclave | chamber | cabinet',
    wikimediaQuery: 'laboratory incubator',
    categoryGroup: 'analytical'
  },
  {
    id: 'biosensor',
    labelPt: 'Eletrodo / Sensor Eletroquímico',
    labelEn: 'Electrode / Biosensor',
    prompt: 'an electrochemical electrode sensor, pH probe, or voltammetry chip',
    searchQuery: 'electrode | sensor | ph meter | voltmeter | chip',
    wikimediaQuery: 'electrochemical cell electrode',
    categoryGroup: 'analytical'
  },

  // Glassware
  {
    id: 'syringe-filter',
    labelPt: 'Filtro de Seringa / Membrana (PTFE/Nylon)',
    labelEn: 'Syringe Filter / Membrane Filter',
    prompt: 'a small round plastic disc syringe filter or membrane filter cartridge with luer lock inlet and outlet ports on white background',
    prompts: [
      'a blue or red circular disc syringe filter for HPLC sample filtration isolated on white',
      'a laboratory nylon PTFE PVDF syringe membrane filter disc illustration',
      'circular disc filtration cartridge with short nozzle tips'
    ],
    searchQuery: 'filtration | syringe filter | filter | membrane filter',
    wikimediaQuery: 'syringe filter',
    categoryGroup: 'glassware'
  },
  {
    id: 'kitasato',
    labelPt: 'Kitasato / Frasco de Filtração a Vácuo',
    labelEn: 'Kitasato / Vacuum Filtration Flask',
    prompt: 'an empty transparent glass filtering flask (Büchner or Kitasato flask) with a side arm tube near the neck on a white background',
    prompts: [
      'a conical glass vacuum filtration flask with sidearm hose barb',
      'a kitasato flask buchner filtering flask side arm laboratory glassware',
      'clear glass conical flask with side outlet tube empty white background'
    ],
    searchQuery: 'erlenmeyer | flask | filter | filtration | buchner | buechner | vacuum',
    wikimediaQuery: 'Büchner flask',
    categoryGroup: 'glassware'
  },
  {
    id: 'erlenmeyer',
    labelPt: 'Erlenmeyer / Frasco Cônico',
    labelEn: 'Erlenmeyer / Conical Flask',
    prompt: 'a clear glass conical erlenmeyer laboratory flask with graduations on a white background',
    prompts: [
      'an empty transparent glass erlenmeyer conical flask isolated on white',
      'a conical erlenmeyer flask containing colored liquid chemistry icon',
      'a flat vector illustration of a scientific conical flask'
    ],
    searchQuery: 'erlenmeyer | conical flask | flask',
    wikimediaQuery: 'erlenmeyer flask',
    categoryGroup: 'glassware'
  },
  {
    id: 'beaker',
    labelPt: 'Béquer',
    labelEn: 'Beaker',
    prompt: 'a cylindrical clear glass laboratory beaker with volume graduations on a white background',
    prompts: [
      'an empty transparent glass chemistry beaker with pouring spout',
      'a glass laboratory beaker filled with liquid illustration'
    ],
    searchQuery: 'beaker | cylinder | cup',
    wikimediaQuery: 'laboratory beaker',
    categoryGroup: 'glassware'
  },
  {
    id: 'round-flask',
    labelPt: 'Balão de Fundo Redondo / Volumétrico',
    labelEn: 'Volumetric / Round-Bottom Flask',
    prompt: 'a round-bottom or pear-shaped volumetric glass chemistry flask with long neck on white background',
    prompts: [
      'an empty clear glass volumetric flask with narrow long neck and calibration mark',
      'a round bottom boiling flask laboratory glassware photo or icon'
    ],
    searchQuery: 'flask | volumetric | round bottom | distillation | condenser',
    wikimediaQuery: 'volumetric flask',
    categoryGroup: 'glassware'
  },
  {
    id: 'graduated-cylinder',
    labelPt: 'Proveta Graduada',
    labelEn: 'Graduated Cylinder',
    prompt: 'a tall narrow cylindrical glass graduated measuring cylinder with wide base on white background',
    prompts: [
      'a clear glass measuring cylinder with printed scale lines for laboratory volume'
    ],
    searchQuery: 'cylinder | graduated | measuring | burette',
    wikimediaQuery: 'graduated cylinder',
    categoryGroup: 'glassware'
  },
  {
    id: 'test-tube',
    labelPt: 'Tubo de Ensaio / Vial / Eppendorf',
    labelEn: 'Test Tube / Vial / Microtube',
    prompt: 'a laboratory glass test tube, HPLC autosampler vial, or plastic Eppendorf microtube',
    prompts: [
      'an empty clear glass test tube isolated on white background',
      'a conical centrifuge tube falcon tube or microcentrifuge eppendorf tube'
    ],
    searchQuery: 'tube | vial | eppendorf | centrifuge tube | ampoule | falcon',
    wikimediaQuery: 'test tube',
    categoryGroup: 'glassware'
  },
  {
    id: 'funnel-burette',
    labelPt: 'Funil de Büchner / Separação / Bureta',
    labelEn: 'Büchner Funnel / Separatory Funnel / Burette',
    prompt: 'a glass or porcelain filtration funnel, separatory funnel, or titration burette on a white background',
    prompts: [
      'a white ceramic buchner vacuum filtration funnel with perforated plate',
      'a glass laboratory funnel with filter paper or conical stem',
      'a glass separatory funnel with stopcock valve'
    ],
    searchQuery: 'funnel | burette | titration | filter | filtration | buechner',
    wikimediaQuery: 'separatory funnel',
    categoryGroup: 'glassware'
  },
  {
    id: 'wash-bottle',
    labelPt: 'Pisseta / Frasco Lavador',
    labelEn: 'Wash Bottle / Reagent Bottle',
    prompt: 'a plastic laboratory squeeze wash bottle with curved nozzle or glass media reagent bottle with screw cap',
    prompts: [
      'a clear glass GL45 laboratory reagent bottle with blue screw cap on white background'
    ],
    searchQuery: 'bottle | reagent | media | wash bottle | jar',
    wikimediaQuery: 'reagent bottle',
    categoryGroup: 'glassware'
  },
  {
    id: 'stirrer-hotplate',
    labelPt: 'Agitador Magnético / Chapa Aquecedora',
    labelEn: 'Magnetic Stirrer / Hot Plate',
    prompt: 'a laboratory magnetic stirrer hot plate benchtop unit with control knobs and flat ceramic top',
    prompts: [
      'a vortex mixer or orbital shaker laboratory apparatus on white background'
    ],
    searchQuery: 'stirrer | hotplate | hot plate | shaker | vortex | mixer',
    wikimediaQuery: 'magnetic stirrer',
    categoryGroup: 'analytical'
  },
  {
    id: 'rotavap',
    labelPt: 'Rotavaporador / Destilação',
    labelEn: 'Rotary Evaporator / Distillation',
    prompt: 'a rotary evaporator rotavap chemistry distillation apparatus with condenser coil and water bath',
    prompts: [
      'a glass laboratory condenser coil distillation setup'
    ],
    searchQuery: 'evaporator | distillation | condenser | rotavap | reflux',
    wikimediaQuery: 'rotary evaporator',
    categoryGroup: 'analytical'
  },
  {
    id: 'desiccator',
    labelPt: 'Dessecador / Vidraria de Vácuo',
    labelEn: 'Desiccator / Vacuum Jar',
    prompt: 'a round clear glass laboratory vacuum desiccator jar with domed lid and stopcock',
    searchQuery: 'desiccator | vacuum | jar | glassware',
    wikimediaQuery: 'laboratory desiccator',
    categoryGroup: 'glassware'
  },
  {
    id: 'petri-dish',
    labelPt: 'Placa de Petri',
    labelEn: 'Petri Dish',
    prompt: 'a round transparent petri dish with agar gel and bacterial colonies',
    prompts: [
      'an empty clear round glass or plastic petri dish lid isolated on white'
    ],
    searchQuery: 'petri | dish | agar | colony | culture',
    wikimediaQuery: 'petri dish',
    categoryGroup: 'glassware'
  },

  // Molecules & Chemistry
  {
    id: 'molecule-2d',
    labelPt: 'Estrutura Química / Molécula 2D',
    labelEn: 'Chemical Structure / 2D Molecule',
    prompt: 'a 2D skeletal chemical formula diagram with benzene hexagon rings and bonds',
    searchQuery: 'benzene | molecule | chemical | ring | compound | drug',
    wikimediaQuery: 'skeletal formula molecule',
    categoryGroup: 'molecules'
  },
  {
    id: 'dna-helix',
    labelPt: 'Dupla Hélice de DNA / RNA',
    labelEn: 'DNA / RNA Helix',
    prompt: 'a twisted DNA double helix strand or RNA molecular illustration',
    searchQuery: 'dna | rna | helix | nucleic | plasmid | mrna',
    wikimediaQuery: 'DNA double helix',
    categoryGroup: 'molecules'
  },
  {
    id: 'plasmid',
    labelPt: 'Plasmídeo / Vetor Circular',
    labelEn: 'Plasmid / Circular DNA',
    prompt: 'a circular DNA plasmid vector ring map with arrows',
    searchQuery: 'plasmid | vector | circular | sbol | promoter',
    wikimediaQuery: 'plasmid map',
    categoryGroup: 'molecules'
  },
  {
    id: 'protein',
    labelPt: 'Proteína / Enzima / Receptor',
    labelEn: 'Protein / Enzyme / Receptor',
    prompt: 'a 3D folded protein ribbon structure, enzyme, or transmembrane receptor',
    searchQuery: 'protein | enzyme | receptor | channel | ribbon',
    wikimediaQuery: 'protein structure',
    categoryGroup: 'molecules'
  },
  {
    id: 'antibody',
    labelPt: 'Anticorpo (IgG)',
    labelEn: 'Antibody (IgG)',
    prompt: 'a Y-shaped antibody immunoglobulin molecular diagram',
    searchQuery: 'antibody | igg | immunoglobulin | antigen',
    wikimediaQuery: 'antibody IgG',
    categoryGroup: 'molecules'
  },
  {
    id: 'lipid-bilayer',
    labelPt: 'Membrana / Bicamada Lipídica',
    labelEn: 'Cell Membrane / Lipid Bilayer',
    prompt: 'a phospholipid bilayer cell membrane diagram with round heads and tails',
    searchQuery: 'membrane | bilayer | phospholipid | liposome | micelle',
    wikimediaQuery: 'lipid bilayer membrane',
    categoryGroup: 'molecules'
  },

  // Biology & Cell
  {
    id: 'animal-cell',
    labelPt: 'Célula / Embrião / Organela',
    labelEn: 'Cell / Embryo / Organelle',
    prompt: 'a spherical biological cell, embryo, zygote, or nucleus cross section diagram',
    searchQuery: 'cell | embryo | nucleus | organelle | oocyte',
    wikimediaQuery: 'animal cell diagram',
    categoryGroup: 'biology'
  },
  {
    id: 'mitochondria',
    labelPt: 'Mitocôndria',
    labelEn: 'Mitochondrion',
    prompt: 'an oval bean-shaped mitochondrion organelle with folded inner cristae membrane',
    searchQuery: 'mitochondria | mitochondrion | cristae | atp',
    wikimediaQuery: 'mitochondrion',
    categoryGroup: 'biology'
  },
  {
    id: 'neuron',
    labelPt: 'Neurônio / Sinapse',
    labelEn: 'Neuron / Synapse',
    prompt: 'a branched biological neuron nerve cell with dendrites, axon, and myelin sheath',
    searchQuery: 'neuron | axon | synapse | nerve | dendrite',
    wikimediaQuery: 'neuron diagram',
    categoryGroup: 'biology'
  },
  {
    id: 'blood-cell',
    labelPt: 'Hemácia / Célula Sanguínea',
    labelEn: 'Blood Cell / Erythrocyte',
    prompt: 'red biconcave erythrocyte blood cells or white leukocyte immune cells',
    searchQuery: 'blood | erythrocyte | leukocyte | platelet | lymphocyte | macrophage',
    wikimediaQuery: 'red blood cell',
    categoryGroup: 'biology'
  },
  {
    id: 'chromosome',
    labelPt: 'Cromossomo',
    labelEn: 'Chromosome',
    prompt: 'an X-shaped condensed chromosome diagram',
    searchQuery: 'chromosome | chromatin | karyotype | mitosis',
    wikimediaQuery: 'chromosome',
    categoryGroup: 'biology'
  },

  // Microbiology
  {
    id: 'virus',
    labelPt: 'Vírus / Coronavírus / Bacteriófago',
    labelEn: 'Virus / Coronavirus / Phage',
    prompt: 'a spiky spherical virus particle, coronavirus, or bacteriophage diagram',
    searchQuery: 'virus | viral | coronavirus | phage | capsid',
    wikimediaQuery: 'virus diagram',
    categoryGroup: 'microbiology'
  },
  {
    id: 'bacteria',
    labelPt: 'Bactéria / Microrganismo',
    labelEn: 'Bacterium / Microbe',
    prompt: 'a rod-shaped bacillus or coccus bacterium with flagella or pili',
    searchQuery: 'bacteria | bacterium | bacillus | microbe | e coli | coccus',
    wikimediaQuery: 'bacteria diagram',
    categoryGroup: 'microbiology'
  },

  // Anatomy & Organs
  {
    id: 'heart',
    labelPt: 'Coração / Vascular',
    labelEn: 'Heart / Cardiovascular',
    prompt: 'an anatomical human heart illustration with arteries and veins',
    searchQuery: 'heart | cardiac | artery | vein | vessel',
    wikimediaQuery: 'human heart anatomy',
    categoryGroup: 'anatomy'
  },
  {
    id: 'lungs',
    labelPt: 'Pulmões / Sistema Respiratório',
    labelEn: 'Lungs / Respiratory System',
    prompt: 'anatomical human lungs with trachea and bronchi airway tree',
    searchQuery: 'lung | trachea | bronchus | alveoli | respiratory | pulmonary',
    wikimediaQuery: 'human lungs anatomy',
    categoryGroup: 'anatomy'
  },
  {
    id: 'brain',
    labelPt: 'Cérebro',
    labelEn: 'Brain',
    prompt: 'an anatomical human brain side or top view showing folded cortex',
    searchQuery: 'brain | cortex | cerebellum | cerebral',
    wikimediaQuery: 'human brain anatomy',
    categoryGroup: 'anatomy'
  },
  {
    id: 'liver',
    labelPt: 'Fígado',
    labelEn: 'Liver',
    prompt: 'an anatomical human liver organ diagram',
    searchQuery: 'liver | hepatic | hepatocyte',
    wikimediaQuery: 'human liver anatomy',
    categoryGroup: 'anatomy'
  },
  {
    id: 'kidney',
    labelPt: 'Rim / Sistema Renal',
    labelEn: 'Kidney / Renal System',
    prompt: 'a bean-shaped anatomical kidney organ cross section with nephron or ureter',
    searchQuery: 'kidney | renal | nephron | bladder',
    wikimediaQuery: 'human kidney anatomy',
    categoryGroup: 'anatomy'
  },
  {
    id: 'gut',
    labelPt: 'Estômago / Intestino',
    labelEn: 'Stomach / Intestine',
    prompt: 'an anatomical stomach or digestive intestine tract illustration',
    searchQuery: 'stomach | intestine | colon | gut | digestive',
    wikimediaQuery: 'digestive system anatomy',
    categoryGroup: 'anatomy'
  },

  // Model Organisms & Plants
  {
    id: 'mouse',
    labelPt: 'Camundongo / Rato de Lab',
    labelEn: 'Lab Mouse / Rat',
    prompt: 'a laboratory mouse or rat rodent animal silhouette or illustration',
    searchQuery: 'mouse | mice | rat | rodent | mus musculus',
    wikimediaQuery: 'laboratory mouse',
    categoryGroup: 'organisms'
  },
  {
    id: 'plant',
    labelPt: 'Planta / Folha / Botânica',
    labelEn: 'Plant / Leaf / Botany',
    prompt: 'a green plant, leaf, flower, root, or arabidopsis botanical diagram',
    searchQuery: 'plant | leaf | flower | root | chloroplast | algae | arabidopsis',
    wikimediaQuery: 'plant leaf diagram',
    categoryGroup: 'organisms'
  },
  {
    id: 'fish-fly',
    labelPt: 'Organismo / Silhueta Animal (PhyloPic)',
    labelEn: 'Animal / Organism Silhouette',
    prompt: 'an animal silhouette such as a fish, bird, insect, fly, zebrafish, or mammal',
    searchQuery: 'fish | zebrafish | insect | drosophila | bird | mammal | animal',
    wikimediaQuery: 'organism silhouette',
    categoryGroup: 'organisms'
  },

  // Safety & GHS
  {
    id: 'ghs-hazard',
    labelPt: 'Pictograma de Segurança (GHS)',
    labelEn: 'GHS Safety Hazard Symbol',
    prompt: 'a red diamond GHS chemical hazard warning safety pictogram sign such as flammable, skull toxic, or corrosive',
    searchQuery: 'ghs | hazard | toxic | flammable | corrosive | warning | safety | adr',
    wikimediaQuery: 'GHS hazard pictogram',
    categoryGroup: 'safety'
  },
  {
    id: 'graph-chart',
    labelPt: 'Gráfico / Cromatograma / Curva',
    labelEn: 'Graph / Chromatogram / Plot',
    prompt: 'a scientific chart, chromatogram peaks plot, spectrum curve, or bar graph',
    searchQuery: 'gauss curve | density plot | qPCR plot | graph | chart',
    wikimediaQuery: 'chromatogram plot',
    categoryGroup: 'analytical'
  }
];

const FILENAME_STOPWORDS = new Set([
  'lab', 'laboratory', 'laboratorio', 'photo', 'foto', 'image', 'imagem', 'img', 'pic',
  'picture', 'unknown', 'file', 'icon', 'icone', 'svg', 'png', 'jpg', 'jpeg', 'webp',
  'system', 'sistema', 'de', 'da', 'do', 'das', 'dos', 'para', 'com', 'por', 'the', 'and',
  'unit', 'sample', 'amostra', 'test', 'teste', 'new', 'old', 'bench', 'benchtop', 'view',
  'model', 'type', 'tipo', 'high', 'low', 'gas', 'cell'
]);

/**
 * Extracts filename/hint concept matches if the image filename contains recognizable scientific terms
 * (e.g. `hplc-agilent-1260.jpg` -> `hplc`). Transparently reported as a filename hint.
 */
export function matchConceptsByFilenameHint(filename: string): ScientificVisualConcept[] {
  const clean = filename
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!clean) return [];
  const words = new Set(clean.split(/\s+/).filter((w) => w.length >= 2));

  const hits: ScientificVisualConcept[] = [];
  for (const c of SCIENTIFIC_VISUAL_CONCEPTS) {
    const tokens = `${c.id} ${c.searchQuery} ${c.labelEn} ${c.labelPt}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !FILENAME_STOPWORDS.has(t));

    const matched = tokens.some((tok) => {
      if (words.has(tok)) return true;
      return tok.length >= 5 && clean.includes(tok);
    });
    if (matched) hits.push(c);
  }
  return hits;
}
