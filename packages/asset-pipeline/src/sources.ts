import type { SourceId } from '@scifig/editor-core';

export interface SourceDescriptor {
  id: SourceId;
  name: string;
  homeUrl: string;
  defaultLicense: string;
  shareAlike: boolean;
  format: 'svg' | 'png' | '3d-tool';
  mode: 'online-api' | 'online-catalog' | 'companion-tool';
  attributionNote: string;
  description: string;
}

/**
 * Registry of the 7 user-selected scientific illustration sources.
 * Licenses verified directly from each project's published documentation.
 */
export const REGISTERED_SOURCES: readonly SourceDescriptor[] = [
  {
    id: 'bioicons',
    name: 'Bioicons',
    homeUrl: 'https://bioicons.com/',
    defaultLicense: 'CC0-1.0 / CC-BY-4.0 / MIT',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Licença individual preservada por ícone (CC0, CC-BY ou MIT) conforme icons.json oficial.',
    description: 'Biblioteca aberta de ícones SVG de biologia, química e bioinformática (GitHub duerrsimon/bioicons).'
  },
  {
    id: 'servier',
    name: 'Servier Medical Art (SMART)',
    homeUrl: 'https://smart.servier.com/',
    defaultLicense: 'CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-catalog',
    attributionNote: 'Atribuição obrigatória: Servier Medical Art (https://smart.servier.com/), CC-BY 4.0.',
    description: 'Coleção médica, anatômica e celular indexada via Bioicons com atribuição.'
  },
  {
    id: 'scidraw',
    name: 'SciDraw',
    homeUrl: 'https://www.scidraw.io/',
    defaultLicense: 'CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição CC-BY 4.0 com DOI Zenodo individual quando disponível.',
    description: 'Ilustrações vetoriais acadêmicas revisadas com citação formal via DOI (API pública Zenodo).'
  },
  {
    id: 'reactome',
    name: 'Reactome Icon Library',
    homeUrl: 'https://reactome.org/icon-lib',
    defaultLicense: 'CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição Reactome (CSHL, OICR e EBI), CC-BY 4.0.',
    description: 'Mais de 2.500 símbolos SVG padronizados de vias metabólicas, sinalização e entidades celulares (GitHub reactome/reactome_illustrations).'
  },
  {
    id: 'phylopic',
    name: 'PhyloPic (Silhuetas)',
    homeUrl: 'https://www.phylopic.org/',
    defaultLicense: 'CC0-1.0 / CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Silhuetas científicas com licença individual CC0 ou CC-BY (API pública PhyloPic v2).',
    description: 'Alternativa aberta ao BioDraws: silhuetas vetoriais SVG de organismos, animais, plantas, bactérias e fungos.'
  },
  {
    id: 'chembl',
    name: 'ChEMBL (Moléculas 2D)',
    homeUrl: 'https://www.ebi.ac.uk/chembl/',
    defaultLicense: 'CC-BY-SA-3.0',
    shareAlike: true,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição EMBL-EBI ChEMBL (CC-BY-SA 3.0). Estruturas químicas vetoriais 2D geradas via API pública ChEMBL.',
    description: 'Estruturas químicas vetoriais 2D (aminoácidos, nucleobases, metabólitos, neurotransmissores, vitaminas e fármacos) via EMBL-EBI ChEMBL.'
  },
  {
    id: 'lab-equipment',
    name: 'Analítica & Lab (HPLC/Vidraria)',
    homeUrl: 'https://github.com/KYU49/SvgCollectionOfLabEquipment',
    defaultLicense: 'CC-BY-4.0 / CC-BY-SA-3.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Combina KYU49 SvgCollectionOfLabEquipment (CC-BY 4.0) e diagramas analíticos Wikimedia Commons (licença individual preservada).',
    description: 'Coluna de HPLC, sistema HPLC, colunas empacotadas/afinidade, vials, seringas, bureta, voltameria cíclica e vidrarias analíticas.'
  },
  {
    id: 'labicons',
    name: 'LabIcons (LC-MS / Orbitrap / UHPLC)',
    homeUrl: 'https://github.com/Center-for-Proteomics-and-Metabolomics/LabIcons',
    defaultLicense: 'CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição obrigatória: Center for Proteomics and Metabolomics — LabIcons (CC-BY 4.0).',
    description: 'Ilustrações científicas profissionais de espectrômetros de massa e cromatógrafos (Astral, Exploris 480, Lumos, timsTOF, Vanquish Neo UHPLC, Ultimate 3000 HPLC, easy-nLC, rapifleX, solariX, centrífuga e placa 96 poços).'
  },
  {
    id: 'wikimedia-sci',
    name: 'Wikimedia / DBCLS TogoTV / LabEqx',
    homeUrl: 'https://commons.wikimedia.org/',
    defaultLicense: 'CC0-1.0 / CC-BY-4.0 / CC-BY-SA-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Cada arquivo preserva autor individual, licença verificada (CC0, CC-BY, CC-BY-SA ou Domínio Público) e URL original no Wikimedia Commons.',
    description: 'Vetores SVG puros verificados (sem rasters falsos) de equipamentos de laboratório (LabEqx), biologia celular, anatomia, microbiologia, bioquímica, biologia molecular, química e DBCLS TogoTV.'
  },
  {
    id: 'healthicons',
    name: 'Health Icons (Saúde/Clínico)',
    homeUrl: 'https://healthicons.org/',
    defaultLicense: 'CC0-1.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Domínio público (CC0 1.0 Universal) — ícones de saúde, anatomia, reprodutivo, diagnósticos, sangue, EPIs e medicamentos.',
    description: 'Coleção aberta global com 775 ícones SVG clínicos, médicos, anatômicos, contraceptivos/reprodutivos, diagnósticos e laboratoriais.'
  },
  {
    id: 'colony-care',
    name: 'Colony-Care (Lab & Anatomia)',
    homeUrl: 'https://github.com/Colony-Care/lab-icons',
    defaultLicense: 'CC-BY-4.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição Colony-Care Lab Icons (CC-BY 4.0).',
    description: 'Ícones vetoriais de animais de laboratório, espécies modelo, vistas anatômicas e equipamentos.'
  },
  {
    id: 'sbol',
    name: 'SBOL Visual (Biologia Sintética)',
    homeUrl: 'https://sbolstandard.org/visual/',
    defaultLicense: 'CC0-1.0',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Glifos SBOL Visual em domínio público (CC0 1.0).',
    description: 'Padrão internacional de símbolos para circuitos genéticos, promotores, genes, terminadores, plasmídeos e interações.'
  },
  {
    id: 'ghs-safety',
    name: 'GHS & ADR (Segurança Química)',
    homeUrl: 'https://github.com/karlnorling/ghs-hazard-pictograms',
    defaultLicense: 'MIT',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Pictogramas GHS e ADR/ONU de perigo químico e transporte (licença MIT).',
    description: 'Símbolos oficiais de risco químico: inflamável, tóxico, corrosivo, explosivo, perigo ambiental e classes ADR/ONU.'
  },
  {
    id: 'scisvg',
    name: 'SciSVG (Ciência & Bioinfo)',
    homeUrl: 'https://saveenasolanki.github.io/SciSVG/',
    defaultLicense: 'MIT',
    shareAlike: false,
    format: 'svg',
    mode: 'online-api',
    attributionNote: 'Atribuição SciSVG (Saveena Solanki, MIT).',
    description: 'Gráficos vetoriais padronizados 512×512 para biologia, química, bioinformática, genômica e laboratório.'
  }
];
