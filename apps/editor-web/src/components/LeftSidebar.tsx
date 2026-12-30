import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Atom,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Clock,
  CopyPlus,
  Database,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  GitBranch,
  GripVertical,
  Layers,
  LayoutGrid,
  Lock,
  Plus,
  ScanSearch,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  Upload,
  X
} from 'lucide-react';
import {
  JOURNAL_PRESETS,
  PANEL_LAYOUT_TEMPLATES,
  SCIENTIFIC_TEMPLATES,
  TEMPLATE_CATEGORIES,
  type ScientificTemplateCategory
} from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { processUploadedImageFile, processUploadedSvgFile } from '../lib/upload-sanitizer.js';
import { useEditorStore } from '../store/editor-store.js';
import { TemplatePreview } from './TemplatePreview.js';

type LeftTab = 'library' | 'templates' | 'layers';
const QUICK_TERMS_PT: ReadonlyArray<{ q: string; label: string }> = [
  { q: 'célula', label: 'Célula' },
  { q: 'mitocôndria', label: 'Mitocôndria' },
  { q: 'dna', label: 'DNA' },
  { q: 'hplc', label: 'HPLC' },
  { q: 'atp', label: 'ATP' },
  { q: 'vírus', label: 'Vírus' }
];
const QUICK_TERMS_EN: ReadonlyArray<{ q: string; label: string }> = [
  { q: 'cell', label: 'Cell' },
  { q: 'mitochondria', label: 'Mitochondria' },
  { q: 'dna', label: 'DNA' },
  { q: 'hplc', label: 'HPLC' },
  { q: 'atp', label: 'ATP' },
  { q: 'virus', label: 'Virus' }
];

interface CategoryPreset {
  id: string;
  label: string;
  labelEn: string;
  category?: string;
  query?: string;
}

const CATEGORY_GROUPS: ReadonlyArray<{ group: string; groupEn: string; items: readonly CategoryPreset[] }> = [
  {
    group: 'Química Analítica & Instrumentação',
    groupEn: 'Analytical Chemistry & Instruments',
    items: [
      { id: 'cat:lcms', label: 'LC-MS, Orbitrap & UHPLC (LabIcons)', labelEn: 'LC-MS, Orbitrap & UHPLC (LabIcons)', category: 'LC-MS & Proteômica (LabIcons)' },
      { id: 'cat:analitica', label: 'Química Analítica & HPLC', labelEn: 'Analytical Chemistry & HPLC', query: 'hplc | uhplc | gc | chromatograph | agilent | orbitrap | column | analytical | spectrometer | burette | titration | vial | syringe' },
      { id: 'q:hplc', label: 'HPLC, GC & Cromatografia', labelEn: 'HPLC, GC & Chromatography', query: 'hplc | uhplc | gc | chromatograph | agilent | column | vial | syringe | nlc' },
      { id: 'q:ms', label: 'Espectrometria de Massa / UV-Vis', labelEn: 'Mass Spec & Spectroscopy', query: 'orbitrap | maldi | timstof | ft-icr | mass spectrometer | spectrophotometer | uv-vis | nmr' },
      { id: 'cat:moleculas', label: 'Moléculas Químicas 2D (ChEMBL)', labelEn: '2D Chemical Molecules (ChEMBL)', category: 'Moléculas Químicas' },
      { id: 'cat:quimica', label: 'Química Geral', labelEn: 'General Chemistry', category: 'Química' },
      { id: 'cat:ghs', label: 'Segurança Química (GHS / ADR)', labelEn: 'Chemical Safety (GHS / ADR)', category: 'Segurança Química (GHS)' }
    ]
  },
  {
    group: 'Farmacologia & Bioquímica',
    groupEn: 'Pharmacology & Biochemistry',
    items: [
      { id: 'cat:farmacos', label: 'Fármacos Aprovados (ChEMBL)', labelEn: 'Approved Drugs (ChEMBL)', category: 'Fármacos Aprovados (ChEMBL)' },
      { id: 'cat:meds', label: 'Medicamentos & Farmácia', labelEn: 'Medications & Pharmacy', category: 'Medicamentos & Farmácia' },
      { id: 'q:farmacologia', label: 'Receptores, Agonistas & Inibidores', labelEn: 'Receptors, Agonists & Inhibitors', query: 'receptor | agonist | antagonist | inhibitor | gpcr | antibody | kinase | enzyme' },
      { id: 'cat:amino', label: 'Aminoácidos', labelEn: 'Amino Acids', category: 'Amino Acids' },
      { id: 'cat:compound', label: 'Compostos (Reactome)', labelEn: 'Compounds (Reactome)', category: 'compound' },
      { id: 'cat:pathway', label: 'Vias Metabólicas & Bioquímica', labelEn: 'Pathways & Biochemistry', category: 'pathway' },
      { id: 'q:metabolismo', label: 'Glicólise, Krebs & ATP', labelEn: 'Glycolysis, Krebs & ATP', query: 'glycolysis | krebs | citric | atp | nadh | metabol | mitochondr' }
    ]
  },
  {
    group: 'Laboratório, Vidrarias & Ensaios',
    groupEn: 'Laboratory, Glassware & Assays',
    items: [
      { id: 'cat:labeqx', label: 'Vidrarias Técnicas (LabEqx)', labelEn: 'Lab Glassware (LabEqx)', category: 'Vidrarias LabEqx' },
      { id: 'q:vidraria', label: 'Vidrarias (béquer, balão, funil…)', labelEn: 'Glassware (beaker, flask, funnel…)', query: 'beaker | flask | funnel | burette | cylinder | tube | vial | condenser | mortar | pestle | spatula' },
      { id: 'cat:equip', label: 'Equipamentos de Laboratório', labelEn: 'Lab Apparatus & Equipment', category: 'Equipamentos de Laboratório' },
      { id: 'cat:proc', label: 'Procedimentos & Protocolos', labelEn: 'Procedures & Protocols', category: 'Procedures' },
      { id: 'q:ensaios', label: 'ELISA, Western Blot, PCR & Citometria', labelEn: 'ELISA, Western Blot, PCR & Flow', query: 'elisa | western | blot | pcr | qpcr | gel | electrophoresis | cytometr | plate | 96 well' },
      { id: 'cat:graphs', label: 'Gráficos Científicos', labelEn: 'Scientific Graphs', category: 'Scientific graphs' },
      { id: 'cat:imaging', label: 'Microscopia & Imagem', labelEn: 'Microscopy & Imaging', category: 'Imaging' },
      { id: 'cat:safety', label: 'Símbolos de Segurança', labelEn: 'Safety Symbols', category: 'Safety symbols' },
      { id: 'cat:epi', label: 'EPIs & Biossegurança', labelEn: 'PPE & Biosafety', category: 'EPIs & Biossegurança' }
    ]
  },
  {
    group: 'Anatomia, Sistemas & Saúde',
    groupEn: 'Anatomy, Systems & Health',
    items: [
      { id: 'cat:fisio', label: 'Fisiologia Humana & Órgãos', labelEn: 'Human Physiology & Organs', category: 'Fisiologia Humana' },
      { id: 'cat:anat_hi', label: 'Anatomia & Corpo Humano', labelEn: 'Anatomy & Human Body', category: 'Anatomia & Corpo Humano' },
      { id: 'q:neuro', label: 'Sistema Nervoso / Neurociência', labelEn: 'Nervous System / Neuro', query: 'neuron | brain | synapse | axon | nerve | glial | cerebellum | cortex | astrocyte' },
      { id: 'q:cardio', label: 'Sistema Cardiovascular', labelEn: 'Cardiovascular System', query: 'heart | artery | vein | vessel | capillary | aorta | erythrocyte' },
      { id: 'q:resp', label: 'Sistema Respiratório', labelEn: 'Respiratory System', query: 'lung | trachea | bronchus | alveoli | respiratory | pulmonary' },
      { id: 'q:digest', label: 'Sistema Digestório', labelEn: 'Digestive System', query: 'stomach | liver | intestine | pancreas | colon | esophagus | hepatocyte' },
      { id: 'q:renal', label: 'Sistema Renal / Urinário', labelEn: 'Renal / Urinary System', query: 'kidney | nephron | bladder | renal | glomerulus | ureter' },
      { id: 'q:reprodutivo', label: 'Aparelho Reprodutivo', labelEn: 'Reproductive System', query: 'ovary | uterus | testis | sperm | oocyte | embryo | placenta | fetus | mammary | prostate | reproductive | vagina | fallopian | contraceptive' },
      { id: 'cat:imuno', label: 'Imunologia & Sangue', labelEn: 'Immunology & Blood', category: 'Blood Immunology' },
      { id: 'cat:saude', label: 'Saúde & Medicina (Health Icons)', labelEn: 'Health & Medicine (Health Icons)', category: 'Saúde & Medicina' },
      { id: 'cat:diag', label: 'Diagnósticos & Exames', labelEn: 'Diagnostics & Tests', category: 'Diagnósticos & Exames' }
    ]
  },
  {
    group: 'Biologia Celular, Micro & Molecular',
    groupEn: 'Cell Biology, Micro & Molecular',
    items: [
      { id: 'cat:organelas', label: 'Organelas & Intracelular', labelEn: 'Organelles & Intracellular', category: 'Componentes Intracelulares' },
      { id: 'cat:membrana', label: 'Membrana Celular', labelEn: 'Cell Membrane', category: 'Membrana Celular' },
      { id: 'cat:receptores', label: 'Receptores e Canais', labelEn: 'Receptors & Channels', category: 'Receptores e Canais' },
      { id: 'cat:cultura', label: 'Cultura Celular', labelEn: 'Cell Culture', category: 'Cell culture' },
      { id: 'cat:tipos', label: 'Tipos Celulares', labelEn: 'Cell Types', category: 'Tipos Celulares' },
      { id: 'cat:tecidos', label: 'Tecidos', labelEn: 'Tissues', category: 'Tecidos' },
      { id: 'cat:micro', label: 'Microbiologia & Bactérias', labelEn: 'Microbiology & Bacteria', category: 'Microbiologia' },
      { id: 'cat:virus', label: 'Vírus & Virologia', labelEn: 'Viruses & Virology', category: 'Viruses' },
      { id: 'cat:parasitas', label: 'Parasitas', labelEn: 'Parasites', category: 'Parasites' },
      { id: 'cat:dna', label: 'Ácidos Nucleicos / DNA / RNA', labelEn: 'Nucleic Acids / DNA / RNA', category: 'Ácidos Nucleicos' },
      { id: 'cat:genetica', label: 'Genética & Biologia Molecular', labelEn: 'Genetics & Molecular Biology', category: 'Genética' },
      { id: 'cat:sbol', label: 'Biologia Sintética (SBOL)', labelEn: 'Synthetic Biology (SBOL)', category: 'Biologia Sintética (SBOL)' },
      { id: 'cat:bioinfo', label: 'Bioinformática & Genômica', labelEn: 'Bioinformatics & Genomics', category: 'Bioinformática & Genômica' },
      { id: 'cat:onco', label: 'Oncologia', labelEn: 'Oncology', category: 'Oncologia' },
      { id: 'cat:labanim', label: 'Animais de Lab & Anatomia', labelEn: 'Lab Animals & Anatomy', category: 'Animais de Lab & Anatomia' },
      { id: 'cat:animais', label: 'Modelos Animais', labelEn: 'Animal Models', category: 'Modelos Animais' },
      { id: 'cat:organismos', label: 'Silhuetas / Organismos (PhyloPic)', labelEn: 'Silhouettes / Organisms (PhyloPic)', category: 'Organismos' },
      { id: 'cat:plantas', label: 'Plantas e Algas', labelEn: 'Plants & Algae', category: 'Plantas e Algas' }
    ]
  }
];

const ALL_CATEGORY_PRESETS: readonly CategoryPreset[] = CATEGORY_GROUPS.flatMap((g) => g.items);
const DISABLED_SOURCES_KEY = 'scirender-disabled-sources-v1';

function foldText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((curr[j - 1] ?? 0) + 1, (prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j] ?? 0;
  }
  return prev[n] ?? 0;
}

function categoryFuzzyScore(queryFold: string, label: string, group: string): number {
  const lf = foldText(label);
  const gf = foldText(group);
  if (lf.includes(queryFold) || gf.includes(queryFold)) return 0; // Exact substring match
  const words = `${lf} ${gf}`.split(/[\s/&(),.-]+/).filter((w) => w.length >= 2);
  let best = Infinity;
  for (const w of words) {
    if (w.startsWith(queryFold) || queryFold.startsWith(w)) {
      best = Math.min(best, 0.25);
    } else {
      const dist = levenshtein(queryFold, w.slice(0, Math.max(queryFold.length + 2, 4)));
      const norm = dist / Math.max(queryFold.length, 1);
      if (norm < best) best = norm;
    }
  }
  return best;
}

function loadDisabledSources(): string[] {
  try {
    const raw = localStorage.getItem(DISABLED_SOURCES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const CATALOG_FILTERS_KEY = 'scirender-catalog-filters-v1';
const CATEGORY_PREFS_KEY = 'scirender-category-prefs-v1';

interface SavedCategoryPrefs {
  favCategories: string[];
  favGroups: string[];
  customOrder: Record<string, string[]>;
  expandedGroups: string[];
  collapsedGroups: string[];
  defaultExpanded: boolean;
}

function loadCategoryPrefs(): SavedCategoryPrefs {
  try {
    const raw = localStorage.getItem(CATEGORY_PREFS_KEY);
    if (!raw) {
      return {
        favCategories: [],
        favGroups: [],
        customOrder: {},
        expandedGroups: [],
        collapsedGroups: [],
        defaultExpanded: false
      };
    }
    const p = JSON.parse(raw) as Partial<SavedCategoryPrefs>;
    return {
      favCategories: Array.isArray(p.favCategories) ? p.favCategories.filter((x): x is string => typeof x === 'string') : [],
      favGroups: Array.isArray(p.favGroups) ? p.favGroups.filter((x): x is string => typeof x === 'string') : [],
      customOrder: p.customOrder && typeof p.customOrder === 'object' ? p.customOrder : {},
      expandedGroups: Array.isArray(p.expandedGroups) ? p.expandedGroups.filter((x): x is string => typeof x === 'string') : [],
      collapsedGroups: Array.isArray(p.collapsedGroups) ? p.collapsedGroups.filter((x): x is string => typeof x === 'string') : [],
      defaultExpanded: Boolean(p.defaultExpanded)
    };
  } catch {
    return {
      favCategories: [],
      favGroups: [],
      customOrder: {},
      expandedGroups: [],
      collapsedGroups: [],
      defaultExpanded: false
    };
  }
}

interface SavedCatalogFilters {
  tab: LeftTab;
  librarySubTab: 'catalog' | 'uploads';
  query: string;
  selectedSource: string;
  selectedCategoryPresets: string[];
  excludeShareAlike: boolean;
}

const DEFAULT_FILTERS: SavedCatalogFilters = {
  tab: 'library',
  librarySubTab: 'catalog',
  query: '',
  selectedSource: 'all',
  selectedCategoryPresets: [],
  excludeShareAlike: false
};

function loadCatalogFilters(): SavedCatalogFilters {
  try {
    const raw = localStorage.getItem(CATALOG_FILTERS_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const p = JSON.parse(raw) as Partial<SavedCatalogFilters>;
    return {
      tab: p.tab === 'templates' || p.tab === 'layers' ? p.tab : 'library',
      librarySubTab: p.librarySubTab === 'uploads' ? 'uploads' : 'catalog',
      query: typeof p.query === 'string' ? p.query : '',
      selectedSource: typeof p.selectedSource === 'string' ? p.selectedSource : 'all',
      selectedCategoryPresets: Array.isArray(p.selectedCategoryPresets)
        ? p.selectedCategoryPresets.filter((x): x is string => typeof x === 'string')
        : [],
      excludeShareAlike: Boolean(p.excludeShareAlike)
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

const SOURCE_NAME_EN: Readonly<Record<string, string>> = {
  phylopic: 'PhyloPic (Silhouettes)',
  chembl: 'ChEMBL (2D Molecules)',
  'lab-equipment': 'Analytical & Lab (HPLC/Glassware)',
  labicons: 'LabIcons (LC-MS / Orbitrap / UHPLC)',
  'wikimedia-sci': 'Wikimedia / DBCLS TogoTV / LabEqx',
  healthicons: 'Health Icons (Clinical)',
  'colony-care': 'Colony-Care (Lab & Anatomy)',
  sbol: 'SBOL Visual (Synthetic Biology)',
  'ghs-safety': 'GHS & ADR (Chemical Safety)',
  scisvg: 'SciSVG (Science & Bioinfo)'
};

const JOURNAL_PRESET_EN: Readonly<Record<string, { name: string; desc: string }>> = {
  'single-col-85': { name: 'Single column (85 mm)', desc: 'Classic scientific journal standard (Nature/Science/Cell)' },
  'double-col-180': { name: 'Double column (180 mm)', desc: 'Wide multi-part figure (panels A, B, C)' },
  'a4-landscape': { name: 'A4 Landscape', desc: 'Full horizontal sheet for posters and reports' },
  'a4-portrait': { name: 'A4 Portrait', desc: 'Vertical page for theses and dissertations' },
  'slide-16-9': { name: 'Slide 16:9', desc: 'Presentations in PowerPoint, Keynote, and Google Slides' }
};

const PANEL_LAYOUT_EN: Readonly<Record<string, { name: string; desc: string }>> = {
  single: { name: '1 Panel (A)', desc: 'Single centered frame' },
  'two-col': { name: '2 Panels (A | B)', desc: 'Side-by-side comparison' },
  'three-col': { name: '3 Panels (A | B | C)', desc: '3-step experimental sequence' },
  'four-grid': { name: '4 Panels (2×2)', desc: 'Editorial grid A, B, C, D' }
};

interface LeftSidebarProps {
  mobileMode?: boolean;
  requestedTab?: LeftTab;
  requestedSubTab?: 'catalog' | 'uploads';
  onMobileSectionChange?: (section: 'icons' | 'templates' | 'uploads' | 'layers') => void;
  onInserted?: () => void;
}

export function LeftSidebar({ mobileMode = false, requestedTab, requestedSubTab, onMobileSectionChange, onInserted }: LeftSidebarProps = {}) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const [initialFilters] = useState<SavedCatalogFilters>(loadCatalogFilters);
  const [tab, setTab] = useState<LeftTab>(requestedTab ?? initialFilters.tab);
  const [librarySubTab, setLibrarySubTab] = useState<'catalog' | 'uploads'>(requestedSubTab ?? initialFilters.librarySubTab);

  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
    if (requestedSubTab) setLibrarySubTab(requestedSubTab);
  }, [requestedTab, requestedSubTab]);
  const [query, setQuery] = useState(initialFilters.query);
  const [selectedSource, setSelectedSource] = useState(initialFilters.selectedSource);
  const [selectedLicense, setSelectedLicense] = useState<string>('all');
  const [disabledSources, setDisabledSources] = useState<string[]>(loadDisabledSources);
  const [selectedCategoryPresets, setSelectedCategoryPresets] = useState<string[]>(initialFilters.selectedCategoryPresets);
  const [excludeShareAlike, setExcludeShareAlike] = useState(initialFilters.excludeShareAlike);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [catPrefs, setCatPrefs] = useState<SavedCategoryPrefs>(loadCategoryPrefs);
  const [draggedCat, setDraggedCat] = useState<{ scope: string; id: string } | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
  const [showSourcePicker, setShowSourcePicker] = useState(false);

  // Close category/source pickers cleanly with Escape
  useEffect(() => {
    if (!showCategoryPicker && !showSourcePicker) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCategoryPicker(false);
        setShowSourcePicker(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [showCategoryPicker, showSourcePicker]);

  useEffect(() => {
    try {
      localStorage.setItem(CATEGORY_PREFS_KEY, JSON.stringify(catPrefs));
    } catch {
      // Ignore storage errors
    }
  }, [catPrefs]);

  const toggleFavCategory = (id: string) => {
    setCatPrefs((prev) => ({
      ...prev,
      favCategories: prev.favCategories.includes(id)
        ? prev.favCategories.filter((x) => x !== id)
        : [...prev.favCategories, id]
    }));
  };

  const toggleFavGroup = (groupKey: string) => {
    setCatPrefs((prev) => ({
      ...prev,
      favGroups: prev.favGroups.includes(groupKey)
        ? prev.favGroups.filter((x) => x !== groupKey)
        : [...prev.favGroups, groupKey]
    }));
  };

  const toggleGroupExpanded = (groupKey: string) => {
    setCatPrefs((prev) => {
      if (prev.defaultExpanded) {
        return {
          ...prev,
          collapsedGroups: prev.collapsedGroups.includes(groupKey)
            ? prev.collapsedGroups.filter((x) => x !== groupKey)
            : [...prev.collapsedGroups, groupKey]
        };
      }
      return {
        ...prev,
        expandedGroups: prev.expandedGroups.includes(groupKey)
          ? prev.expandedGroups.filter((x) => x !== groupKey)
          : [...prev.expandedGroups, groupKey]
      };
    });
  };

  const expandAllGroups = (allKeys: string[]) => {
    setCatPrefs((prev) => ({
      ...prev,
      expandedGroups: allKeys,
      collapsedGroups: []
    }));
  };

  const collapseAllGroups = (allKeys: string[]) => {
    setCatPrefs((prev) => ({
      ...prev,
      expandedGroups: [],
      collapsedGroups: allKeys
    }));
  };

  const toggleDefaultExpanded = () => {
    setCatPrefs((prev) => ({
      ...prev,
      defaultExpanded: !prev.defaultExpanded,
      expandedGroups: [],
      collapsedGroups: []
    }));
  };

  const reorderCategoryInScope = (scope: string, orderedIds: string[], fromId: string, toId: string) => {
    if (fromId === toId) return;
    const fromIdx = orderedIds.indexOf(fromId);
    const toIdx = orderedIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...orderedIds];
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) return;
    next.splice(toIdx, 0, moved);
    setCatPrefs((prev) => ({
      ...prev,
      customOrder: { ...prev.customOrder, [scope]: next }
    }));
  };

  const hasCustomOrder = Object.keys(catPrefs.customOrder).length > 0;

  useEffect(() => {
    try {
      const payload: SavedCatalogFilters = {
        tab,
        librarySubTab,
        query,
        selectedSource,
        selectedCategoryPresets,
        excludeShareAlike
      };
      localStorage.setItem(CATALOG_FILTERS_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [tab, librarySubTab, query, selectedSource, selectedCategoryPresets, excludeShareAlike]);

  useEffect(() => {
    try {
      localStorage.setItem(DISABLED_SOURCES_KEY, JSON.stringify(disabledSources));
    } catch {
      // Ignore storage errors
    }
  }, [disabledSources]);

  const toggleSourceEnabled = (sourceId: string) => {
    setDisabledSources((prev) => {
      const next = prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId];
      if (selectedSource === sourceId && next.includes(sourceId)) {
        setSelectedSource('all');
      }
      return next;
    });
  };
  const [showSourcesDrawer, setShowSourcesDrawer] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customName, setCustomName] = useState('');
  const [importingSource, setImportingSource] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const draggedLayerIdRef = useRef<string | null>(null);
  const [layerDropTarget, setLayerDropTarget] = useState<{ id: string; above: boolean } | null>(null);
  const [editingLayerName, setEditingLayerName] = useState('');
  const [tplFilter, setTplFilter] = useState<'all' | ScientificTemplateCategory | 'mine'>('all');
  const [tplSubTab, setTplSubTab] = useState<'models' | 'panels'>('models');
  const [tplShowAll, setTplShowAll] = useState(false);
  const [showSaveTplForm, setShowSaveTplForm] = useState(false);
  const [tplSearch, setTplSearch] = useState('');
  const [newTplName, setNewTplName] = useState('');
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);
  const [confirmDeleteUploadId, setConfirmDeleteUploadId] = useState<string | null>(null);
  const [uploadsFilter, setUploadsFilter] = useState<'all' | 'favorites' | 'svg' | 'image'>('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const doc = useEditorStore((s) => s.doc);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const catalogTotal = useEditorStore((s) => s.catalogTotal);
  const recentIcons = useEditorStore((s) => s.recentIcons);
  const favIcons = useEditorStore((s) => s.favIcons);
  const toggleFavIcon = useEditorStore((s) => s.toggleFavIcon);
  const sources = useEditorStore((s) => s.sources);
  const loadingCatalog = useEditorStore((s) => s.loadingCatalog);
  const loadingMoreCatalog = useEditorStore((s) => s.loadingMoreCatalog);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);

  const searchCatalog = useEditorStore((s) => s.searchCatalog);
  const fetchSources = useEditorStore((s) => s.fetchSources);
  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const userUploads = useEditorStore((s) => s.userUploads);
  const insertSavedUserUpload = useEditorStore((s) => s.insertSavedUserUpload);
  const toggleFavoriteUserUpload = useEditorStore((s) => s.toggleFavoriteUserUpload);
  const deleteSavedUserUpload = useEditorStore((s) => s.deleteSavedUserUpload);
  const setStatus = useEditorStore((s) => s.setStatus);
  const applyJournalPresetAction = useEditorStore((s) => s.applyJournalPresetAction);
  const applyPanelTemplateAction = useEditorStore((s) => s.applyPanelTemplateAction);
  const duplicatePanelAction = useEditorStore((s) => s.duplicatePanelAction);
  const updatePanel = useEditorStore((s) => s.updatePanel);
  const deletePanelAction = useEditorStore((s) => s.deletePanelAction);
  const movePanelOrder = useEditorStore((s) => s.movePanelOrder);
  const renumberPanelsAction = useEditorStore((s) => s.renumberPanelsAction);

  // Allow empty-canvas onboarding pill or Ctrl+K to jump straight to any rail section
  useEffect(() => {
    const onOpenTab = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === 'templates') setTab('templates');
      else if (detail === 'layers') setTab('layers');
      else if (detail === 'uploads') {
        setTab('library');
        setLibrarySubTab('uploads');
      } else {
        setTab('library');
        setLibrarySubTab('catalog');
      }
    };
    window.addEventListener('scirender:open-tab', onOpenTab);
    return () => window.removeEventListener('scirender:open-tab', onOpenTab);
  }, []);
  const loadScifigDocument = useEditorStore((s) => s.loadScifigDocument);
  const userTemplates = useEditorStore((s) => s.userTemplates);
  const saveCurrentAsTemplate = useEditorStore((s) => s.saveCurrentAsTemplate);
  const openUserTemplate = useEditorStore((s) => s.openUserTemplate);
  const deleteUserTemplate = useEditorStore((s) => s.deleteUserTemplate);
  const selectNode = useEditorStore((s) => s.selectNode);
  const renameNode = useEditorStore((s) => s.renameNode);
  const toggleNodeVisibility = useEditorStore((s) => s.toggleNodeVisibility);
  const toggleNodeLock = useEditorStore((s) => s.toggleNodeLock);
  const moveNodeOrder = useEditorStore((s) => s.moveNodeOrder);
  const reorderLayer = useEditorStore((s) => s.reorderLayer);

  const activePresets = ALL_CATEGORY_PRESETS.filter((p) => selectedCategoryPresets.includes(p.id));
  const selectedCats = activePresets.map((p) => p.category).filter((c): c is string => Boolean(c));
  const selectedPresetQueries = activePresets.map((p) => p.query).filter((q): q is string => Boolean(q));
  // When mixing query-based topic presets (e.g. HPLC/Analytical) with category presets,
  // avoid intersecting them so cross-source equipment (like Agilent HPLC in Bioicons) isn't hidden.
  const effectiveCategory =
    selectedCats.length > 0 && selectedPresetQueries.length === 0 ? selectedCats.join('|') : 'all';
  const effectiveQuery = query.trim()
    ? query.trim()
    : selectedPresetQueries.length > 0
    ? selectedPresetQueries.join(' | ')
    : '';
  const hasAnyFilter =
    Boolean(query.trim()) ||
    selectedSource !== 'all' ||
    selectedLicense !== 'all' ||
    selectedCategoryPresets.length > 0 ||
    excludeShareAlike ||
    disabledSources.length > 0;

  const toggleCategoryPreset = (id: string) => {
    setSelectedCategoryPresets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasMoreCatalog = catalogItems.length < catalogTotal;
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (gridRef.current) gridRef.current.scrollTop = 0;
      void searchCatalog({
        q: effectiveQuery,
        source: selectedSource,
        excludeSources: disabledSources,
        category: effectiveCategory,
        license: selectedLicense,
        excludeShareAlike,
        limit: 60,
        offset: 0,
        append: false
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [effectiveQuery, selectedSource, disabledSources, effectiveCategory, selectedLicense, excludeShareAlike, searchCatalog]);

  const loadMoreCatalog = () => {
    if (!hasMoreCatalog || loadingCatalog || loadingMoreCatalog) return;
    void searchCatalog({
      q: effectiveQuery,
      source: selectedSource,
      excludeSources: disabledSources,
      category: effectiveCategory,
      license: selectedLicense,
      excludeShareAlike,
      limit: 60,
      offset: catalogItems.length,
      append: true
    });
  };

  const handleGridScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 260) {
      loadMoreCatalog();
    }
  };

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      const mime = (file.type || '').toLowerCase();
      if (lower.endsWith('.svg') || mime === 'image/svg+xml') {
        const processed = await processUploadedSvgFile(file);
        addUserUpload(processed);
      } else if (
        /\.(png|jpe?g|webp)$/.test(lower) ||
        mime === 'image/png' ||
        mime === 'image/jpeg' ||
        mime === 'image/webp'
      ) {
        const processed = await processUploadedImageFile(file);
        const match = /href="(data:image\/[^"]+)"/.exec(processed.svg);
        addUserUpload(processed, match?.[1] ? { originalDataUrl: match[1] } : undefined);
        setStatus(
          en
            ? `Image “${processed.title}” added. Click it to remove or edit the background.`
            : `Imagem “${processed.title}” adicionada. Clique nela para remover ou editar o fundo.`
        );
      } else {
        setStatus(
          en
            ? 'Unsupported format. Upload SVG, PNG, JPG, or WebP files.'
            : 'Formato não suportado. Envie arquivos SVG, PNG, JPG ou WebP.'
        );
      }
    } catch (err) {
      setStatus(`${en ? 'Failed to import file' : 'Erro ao importar arquivo'}: ${String(err)}`);
    }
  };

  const activeCount = sources.filter((s) => s.itemCount > 0 && !disabledSources.includes(s.id)).length;
  const reversedLayers = [...doc.nodeOrder].reverse();

  return (
    <aside
      aria-label={en ? 'Resources sidebar' : 'Painel lateral de recursos'}
      className={`flex h-full w-full min-w-0 bg-white ${mobileMode ? 'flex-col' : 'flex-row'}`}
    >
      {/* Mobile compact non-truncating scrollable tab strip (desktop rail stays untouched below) */}
      {mobileMode ? (
        <nav
          role="tablist"
          aria-label={en ? 'Mobile library navigation' : 'Navegação da biblioteca móvel'}
          className="sf-scroll-touch flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-2.5 py-1.5"
          style={{ scrollbarWidth: 'none' }}
        >
          {(
            [
              {
                key: 'icons',
                label: en ? 'Icons' : 'Ícones',
                Icon: Database,
                active: tab === 'library' && librarySubTab === 'catalog',
                onClick: () => {
                  setTab('library');
                  setLibrarySubTab('catalog');
                  onMobileSectionChange?.('icons');
                }
              },
              {
                key: 'templates',
                label: 'Templates',
                Icon: Sparkles,
                active: tab === 'templates',
                onClick: () => {
                  setTab('templates');
                  onMobileSectionChange?.('templates');
                }
              },
              {
                key: 'uploads',
                label: 'Uploads',
                Icon: Upload,
                active: tab === 'library' && librarySubTab === 'uploads',
                onClick: () => {
                  setTab('library');
                  setLibrarySubTab('uploads');
                  onMobileSectionChange?.('uploads');
                }
              },
              {
                key: 'layers',
                label: en ? 'Layers' : 'Camadas',
                Icon: Layers,
                active: tab === 'layers',
                onClick: () => {
                  setTab('layers');
                  onMobileSectionChange?.('layers');
                }
              }
            ] as const
          ).map(({ key, label, Icon, active, onClick }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={onClick}
              className={`sf-focus flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200/80'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      ) : (
      /* BioRender-style Primary Vertical Icon Rail (single-click access, zero nested clutter) */
      <nav
        role="tablist"
        aria-orientation="vertical"
        aria-label={en ? 'Studio library navigation' : 'Navegação da biblioteca'}
        className="flex w-[58px] shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-slate-50 py-2"
      >
        {(
          [
            {
              key: 'icons',
              label: en ? 'Icons' : 'Ícones',
              Icon: Database,
              active: tab === 'library' && librarySubTab === 'catalog',
              onClick: () => {
                setTab('library');
                setLibrarySubTab('catalog');
              }
            },
            {
              key: 'templates',
              label: 'Templates',
              Icon: Sparkles,
              active: tab === 'templates',
              onClick: () => setTab('templates')
            },
            {
              key: 'uploads',
              label: 'Uploads',
              Icon: Upload,
              badge: userUploads.length > 0 ? userUploads.length : undefined,
              active: tab === 'library' && librarySubTab === 'uploads',
              onClick: () => {
                setTab('library');
                setLibrarySubTab('uploads');
              }
            },
            {
              key: 'layers',
              label: en ? 'Layers' : 'Camadas',
              Icon: Layers,
              badge: doc.nodeOrder.length > 0 ? doc.nodeOrder.length : undefined,
              active: tab === 'layers',
              onClick: () => setTab('layers')
            }
          ] as const
        ).map((item) => {
          const { key, label, Icon, active, onClick } = item;
          const badge = 'badge' in item ? item.badge : undefined;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={onClick}
              className={`sf-focus relative flex w-[48px] flex-col items-center justify-center gap-1 rounded-xl py-2 text-[9px] font-semibold transition-colors ${
                active
                  ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200/80'
                  : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : ''}`} aria-hidden="true" />
              <span className="max-w-full truncate leading-none">{label}</span>
              {badge !== undefined && (
                <span className="absolute top-1 right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-teal-600 px-1 text-[8px] font-bold text-white tabular-nums">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </button>
          );
        })}
        <div className="mt-auto space-y-0.5 pt-1.5">
          <button
            type="button"
            title={en ? 'AI Visual Search (photo/image)' : 'Busca Visual IA (foto/imagem)'}
            onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-visual-search'))}
            className="sf-focus flex w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl bg-teal-50/80 py-1.5 text-[9px] font-semibold text-teal-800 ring-1 ring-teal-200/70 hover:bg-teal-100"
          >
            <ScanSearch className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span className="leading-none">{en ? 'Photo' : 'Foto IA'}</span>
          </button>
        </div>
      </nav>
      )}

      {/* Content Drawer */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">

      {/* TAB 1: Library */}
      {tab === 'library' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Sub-header (hidden on mobile catalog so icons start immediately above the fold) */}
          {(!mobileMode || librarySubTab === 'uploads') && (
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <span className="text-[11px] font-semibold text-slate-900">
                {librarySubTab === 'uploads'
                  ? `${t('sidebar.sub.uploads')} (${userUploads.length})`
                  : en ? 'Scientific Icons' : 'Ícones Científicos'}
              </span>
            </div>
          )}

          <div
            className={`flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 px-2.5 py-2 ${
              mobileMode && librarySubTab === 'catalog' ? 'hidden' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="sf-focus flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition-colors hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
            >
              <Upload className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t('sidebar.uploadBtn')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp"
              onChange={(e) => void handleUploadChange(e)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setShowSourcesDrawer((v) => !v)}
              aria-expanded={showSourcesDrawer}
              className="sf-focus flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${activeCount > 0 ? 'bg-teal-600' : 'bg-slate-400'}`}
              />
              <span className="tabular-nums">{activeCount}/{sources.length} {t('sidebar.sourcesCount')}</span>
              <ChevronDown
                className={`h-2.5 w-2.5 transition-transform ${showSourcesDrawer ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {showSourcesDrawer && (
            <div className="sf-scroll max-h-80 overflow-y-auto overscroll-contain border-b border-slate-200 bg-slate-50 p-3">
              {/* Custom Source Importer by URL */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!customUrl.trim() || importingSource) return;
                  setImportingSource(true);
                  setImportFeedback(null);
                  try {
                    const res = await fetch(apiUrl('/api/catalog/sources/import'), {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        url: customUrl.trim(),
                        name: customName.trim() || undefined
                      })
                    });
                    const data = (await res.json()) as {
                      ok: boolean;
                      sourceId?: string;
                      message: string;
                    };
                    setImportFeedback({ ok: Boolean(data.ok), message: data.message });
                    if (data.ok && data.sourceId) {
                      setCustomUrl('');
                      setCustomName('');
                      await fetchSources();
                      setSelectedSource(data.sourceId);
                      setSelectedCategoryPresets([]);
                      setQuery('');
                      setStatus(data.message);
                    }
                  } catch (err) {
                    setImportFeedback({ ok: false, message: `Erro ao conectar na API: ${String(err)}` });
                  } finally {
                    setImportingSource(false);
                  }
                }}
                className="mb-3 space-y-1.5 rounded-lg border border-teal-200 bg-teal-50/60 p-2.5"
              >
                <div className="text-[10px] font-semibold text-teal-900">
                  {en ? '+ Add source by URL' : '+ Adicionar fonte por link'}
                </div>
                <input
                  type="url"
                  required
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder={en ? 'https://github.com/user/repo or .json/.svg' : 'https://github.com/usuario/repo ou .json/.svg'}
                  className="sf-focus w-full rounded-md border border-teal-200 bg-white px-2 py-1 text-[11px] text-slate-900 placeholder:text-slate-400"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder={en ? 'Name (optional)' : 'Nome (opcional)'}
                    className="sf-focus min-w-0 flex-1 rounded-md border border-teal-200 bg-white px-2 py-1 text-[10px] text-slate-900 placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={importingSource}
                    className="sf-focus shrink-0 rounded-md bg-[#0b6e66] px-2.5 py-1 text-[10px] font-medium text-white hover:bg-[#085952] disabled:opacity-50"
                  >
                    {importingSource ? t('sidebar.adding') : t('sidebar.add')}
                  </button>
                </div>
                <p className="text-[9px] leading-snug text-teal-900/75">
                  {en
                    ? 'Accepts public GitHub repo, JSON feed, or direct .svg URL.'
                    : 'Aceita repositório GitHub público, feed JSON ou link direto .svg.'}
                </p>
                {importFeedback && (
                  <div
                    className={`rounded px-2 py-1 text-[10px] ${
                      importFeedback.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    {importFeedback.message}
                  </div>
                )}
              </form>

              <div className="mb-2 flex items-center justify-between text-[10px] text-slate-500">
                <span className="font-semibold text-slate-800">
                  {en ? `Active sources (${activeCount}/${sources.length})` : `Fontes ativas (${activeCount}/${sources.length})`}
                </span>
                {disabledSources.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setDisabledSources([])}
                    className="sf-focus rounded px-1.5 py-0.5 font-medium text-teal-700 hover:bg-teal-50"
                  >
                    {t('sidebar.reactivateAll')}
                  </button>
                ) : (
                  <span>{en ? 'Check to use' : 'Marque p/ usar'}</span>
                )}
              </div>
              <div className="space-y-1.5">
                {sources.map((src) => {
                  const isActive = src.itemCount > 0;
                  const isEnabled = !disabledSources.includes(src.id);
                  const displayName = en ? SOURCE_NAME_EN[src.id] ?? src.name : src.name;
                  return (
                    <div
                      key={src.id}
                      className={`rounded-lg border p-2 text-[11px] transition-opacity ${
                        isEnabled ? 'border-slate-200 bg-white' : 'border-slate-200/70 bg-slate-100/70 opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <input
                            type="checkbox"
                            aria-label={en ? `Enable source ${displayName}` : `Ativar fonte ${displayName}`}
                            checked={isEnabled}
                            onChange={() => toggleSourceEnabled(src.id)}
                            className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-teal-700"
                          />
                          <a
                            href={src.homeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`sf-focus flex min-w-0 items-center gap-1 rounded font-medium hover:text-teal-700 ${
                              isEnabled ? 'text-slate-900' : 'text-slate-500 line-through'
                            }`}
                          >
                            <span className="truncate">{displayName}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-400" aria-hidden="true" />
                          </a>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tabular-nums ${
                            isActive && isEnabled
                              ? 'bg-teal-50 text-teal-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isActive ? src.itemCount.toLocaleString(locale) : '0'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">{src.defaultLicense}</div>
                      {!isActive && src.mode !== 'companion-tool' && (
                        <div className="mt-1 text-[9px] text-slate-500">
                          {en ? 'No open API — download SVG and use “Upload SVG/PNG”.' : 'Sem API aberta — baixe SVG no portal e use “Upload SVG/PNG”.'}
                        </div>
                      )}
                      {src.shareAlike && (
                        <div className="mt-1 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-medium text-amber-800">
                          {en ? 'Requires ShareAlike attribution (CC-BY-SA)' : 'Exige atribuição ShareAlike (CC-BY-SA)'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {librarySubTab === 'uploads' ? (() => {
            const svgUploads = userUploads.filter((r) => r.kind === 'svg');
            const imgUploads = userUploads.filter((r) => r.kind === 'image');
            const favUploads = userUploads.filter((r) => Boolean(r.favorite));
            const filteredUploads =
              uploadsFilter === 'favorites'
                ? favUploads
                : uploadsFilter === 'svg'
                ? svgUploads
                : uploadsFilter === 'image'
                ? imgUploads
                : userUploads;
            // Show favorites first inside "all" tab while preserving recency within each group
            const orderedUploads = [...filteredUploads].sort(
              (a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite))
            );
            const getUploadFormatLabel = (rec: (typeof userUploads)[number]): string => {
              if (rec.kind === 'svg') return 'SVG';
              const src = rec.originalDataUrl || rec.svg;
              const m = /data:image\/(jpeg|jpg|png|webp|gif)/i.exec(src);
              if (m?.[1]) {
                const fmt = m[1].toUpperCase();
                return fmt === 'JPEG' ? 'JPG' : fmt;
              }
              return 'IMG';
            };

            return (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {userUploads.length > 0 && (
                  <div
                    role="tablist"
                    aria-label={en ? 'Filter uploads by type' : 'Filtrar uploads por tipo'}
                    className="sf-scroll flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-2.5 py-2"
                  >
                    {(
                      [
                        { id: 'all', label: en ? 'All' : 'Todos', count: userUploads.length },
                        { id: 'svg', label: 'SVG', count: svgUploads.length },
                        { id: 'image', label: en ? 'Images' : 'JPG / PNG', count: imgUploads.length },
                        { id: 'favorites', label: en ? 'Favorites' : 'Favoritos', count: favUploads.length, star: true }
                      ] as const
                    ).map((f) => {
                      const active = uploadsFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setUploadsFilter(f.id)}
                          className={`sf-focus inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                            active
                              ? f.id === 'favorites'
                                ? 'border-amber-500 bg-amber-500 text-white shadow-xs'
                                : 'border-teal-600 bg-teal-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-800'
                          }`}
                        >
                          {'star' in f && f.star && (
                            <Star
                              className={`h-2.5 w-2.5 ${active ? 'fill-white text-white' : 'fill-amber-400 text-amber-500'}`}
                              aria-hidden="true"
                            />
                          )}
                          <span>{f.label}</span>
                          <span className={`tabular-nums ${active ? 'opacity-90' : 'text-slate-400'}`}>
                            {f.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="sf-scroll sf-scroll-touch grid flex-1 grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start gap-2 overflow-y-auto p-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                  {userUploads.length === 0 ? (
                    <div className="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center">
                      <Upload className="mx-auto mb-2 h-5 w-5 text-slate-400" aria-hidden="true" />
                      <p className="text-xs font-medium text-slate-700">{t('sidebar.emptyUploadsTitle')}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {en
                          ? <>Upload SVG/PNG/JPG above, drag files, or paste with <b>Ctrl+V</b>. Everything stays saved in this browser!</>
                          : <>Envie SVG/PNG/JPG pelo botão acima, arraste arquivos ou cole com <b>Ctrl+V</b>. Tudo fica salvo neste navegador!</>}
                      </p>
                    </div>
                  ) : orderedUploads.length === 0 ? (
                    <div className="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center">
                      <p className="text-xs font-medium text-slate-600">
                        {uploadsFilter === 'favorites'
                          ? en
                            ? 'No favorites yet. Click the star on any upload to pin it here.'
                            : 'Nenhum favorito ainda. Toque na estrela de qualquer item para fixar aqui.'
                          : uploadsFilter === 'svg'
                          ? en
                            ? 'No SVG files saved yet.'
                            : 'Nenhum arquivo SVG salvo ainda.'
                          : en
                          ? 'No raster images (JPG/PNG/WebP) saved yet.'
                          : 'Nenhuma imagem (JPG/PNG/WebP) salva ainda.'}
                      </p>
                    </div>
                  ) : (
                    orderedUploads.map((rec) => {
                      const thumbSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rec.svg)}`;
                      const confirmingDel = confirmDeleteUploadId === rec.assetId;
                      const isFav = Boolean(rec.favorite);
                      return (
                        <div
                          key={rec.assetId}
                          className={`group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white p-1.5 sm:p-2 transition-colors hover:border-teal-500 hover:shadow-[0_4px_12px_rgba(11,110,102,0.10)] ${
                            isFav ? 'border-amber-300/90 ring-1 ring-amber-100' : 'border-slate-200/90'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              insertSavedUserUpload(rec);
                              onInserted?.();
                            }}
                            title={en ? `Click to insert “${rec.title}” onto canvas` : `Clique para inserir “${rec.title}” na prancheta`}
                            className="sf-focus flex min-w-0 flex-col text-left"
                          >
                            <div className="relative flex h-[68px] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50/90 p-1.5 sm:h-[72px]">
                              <img
                                src={thumbSrc}
                                alt={rec.title}
                                draggable={false}
                                className="max-h-14 max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                              />
                            </div>
                            <div className="mt-1.5 w-full truncate text-[10.5px] font-medium text-slate-800 sm:mt-2 sm:text-[11px]">{rec.title}</div>
                            <div className="mt-0.5 flex w-full items-center justify-between gap-1 text-[9px] text-slate-500">
                              <span className="truncate">Local</span>
                              <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 font-medium uppercase text-slate-600">
                                {getUploadFormatLabel(rec)}
                              </span>
                            </div>
                          </button>
                          {/* Clean non-overlapping action footer: fits desktop sidebar & narrow phones */}
                          <div className="mt-1.5 flex w-full min-w-0 items-center justify-between gap-1 border-t border-slate-100 pt-1.5">
                            <button
                              type="button"
                              aria-pressed={isFav}
                              onClick={() => void toggleFavoriteUserUpload(rec.assetId)}
                              aria-label={
                                isFav
                                  ? en ? `Remove ${rec.title} from favorites` : `Remover ${rec.title} dos favoritos`
                                  : en ? `Favorite ${rec.title}` : `Favoritar ${rec.title}`
                              }
                              title={isFav ? (en ? 'Unfavorite' : 'Desfavoritar') : en ? 'Favorite' : 'Favoritar'}
                              className={`sf-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                isFav
                                  ? 'border-amber-300 bg-amber-50 text-amber-500 hover:bg-amber-100'
                                  : 'border-slate-200 bg-white text-slate-400 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-500'
                              }`}
                            >
                              <Star className={`h-3 w-3 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
                            </button>
                            <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
                              {rec.kind === 'image' && !confirmingDel && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    insertSavedUserUpload(rec);
                                    const state = useEditorStore.getState();
                                    const insertedId = state.selectedNodeIds[0];
                                    if (insertedId) state.openBgEditorForNode(insertedId);
                                    onInserted?.();
                                  }}
                                  aria-label={en ? `Remove background from ${rec.title}` : `Remover fundo de ${rec.title}`}
                                  title={en ? 'Insert & edit background' : 'Inserir e editar fundo'}
                                  className="sf-focus flex h-6 min-w-0 flex-1 items-center justify-center gap-0.5 overflow-hidden rounded-md border border-teal-200 bg-teal-50/70 px-1 text-[9.5px] font-semibold text-teal-800 hover:bg-teal-100"
                                >
                                  <Eraser className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{en ? 'BG' : 'Fundo'}</span>
                                </button>
                              )}
                              {confirmingDel ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteUploadId(null);
                                    void deleteSavedUserUpload(rec.assetId);
                                  }}
                                  onBlur={() => setConfirmDeleteUploadId(null)}
                                  className="sf-focus flex h-6 min-w-0 flex-1 items-center justify-center truncate rounded-md bg-red-600 px-1.5 text-[9.5px] font-semibold text-white hover:bg-red-700"
                                >
                                  {en ? 'Confirm' : 'Apagar'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUploadId(rec.assetId)}
                                  aria-label={en ? `Delete upload ${rec.title}` : `Excluir upload ${rec.title}`}
                                  title={en ? 'Remove from My Uploads' : 'Remover de Meus Uploads'}
                                  className="sf-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })() : (
            <>
          <div className={`space-y-1.5 border-b border-slate-100 ${mobileMode ? 'px-2.5 py-2' : 'p-3'}`}>
            {(() => {
              const activeFilterCount =
                (selectedCategoryPresets.length > 0 ? 1 : 0) +
                (selectedSource !== 'all' || disabledSources.length > 0 ? 1 : 0) +
                (selectedLicense !== 'all' ? 1 : 0) +
                (excludeShareAlike ? 1 : 0);
              return (
                <>
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <label htmlFor="catalog-search" className="sr-only">
                  Buscar ícones científicos em português ou inglês
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="catalog-search"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={mobileMode ? (en ? 'Search icons (PT/EN)…' : 'Buscar ícones…') : t('sidebar.searchPlaceholder')}
                  className={`sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 pr-12 pl-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-teal-600 focus:bg-white ${
                    mobileMode ? 'py-2.5' : 'py-2'
                  }`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Limpar busca"
                    className="sf-focus absolute top-1/2 right-7 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-visual-search'))}
                  aria-label={en ? 'Search by photo (AI Visual Search)' : 'Buscar por foto (IA visual)'}
                  title={en ? 'Search by photo (free local AI)' : 'Buscar por foto (IA local gratuita)'}
                  className="sf-focus absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-teal-700 hover:bg-teal-50"
                >
                  <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {mobileMode && (
                <button
                  type="button"
                  onClick={() => setShowMobileFilters((v) => !v)}
                  aria-expanded={showMobileFilters}
                  className={`sf-focus flex h-[40px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    showMobileFilters || activeFilterCount > 0
                      ? 'border-teal-500 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{en ? 'Filters' : 'Filtros'}</span>
                  {activeFilterCount > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal-700 px-1 text-[9px] font-bold text-white tabular-nums">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              )}
            </div>

            <div
              className={mobileMode ? 'sf-scroll flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5' : 'flex flex-wrap gap-1'}
              aria-label={en ? 'Quick search terms' : 'Sugestões rápidas de busca'}
            >
              {(en ? QUICK_TERMS_EN : QUICK_TERMS_PT).map((item) => {
                const active = query.toLowerCase() === item.q;
                return (
                  <button
                    key={item.q}
                    type="button"
                    onClick={() => setQuery(active ? '' : item.q)}
                    className={`sf-focus shrink-0 rounded-full font-medium transition-colors ${
                      mobileMode ? 'px-2.5 py-1 text-[11px]' : 'px-2 py-0.5 text-[10px]'
                    } ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className={mobileMode && !showMobileFilters ? 'hidden' : 'space-y-2'}>

            {/* Multi-select Categories */}
            <div className="relative space-y-1.5">
              <button
                type="button"
                onClick={() => setShowCategoryPicker((v) => !v)}
                aria-expanded={showCategoryPicker}
                className={`sf-focus flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  selectedCategoryPresets.length > 0
                    ? 'border-teal-500 bg-teal-50/70 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400'
                }`}
              >
                <span className="truncate">
                  {selectedCategoryPresets.length === 0
                    ? t('sidebar.allCategories')
                    : `${selectedCategoryPresets.length} ${t('sidebar.categoriesSelected')}`}
                </span>
                <ChevronDown
                  className={`h-3 w-3 shrink-0 transition-transform ${showCategoryPicker ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {selectedCategoryPresets.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {activePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => toggleCategoryPreset(preset.id)}
                      title="Remover categoria"
                      className="sf-focus inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[9px] font-medium text-teal-900 hover:bg-teal-200"
                    >
                      <span className="max-w-[140px] truncate">{en ? preset.labelEn : preset.label}</span>
                      <X className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}

              {showCategoryPicker && (() => {
                const qFold = foldText(categorySearch);
                const applyOrder = (scope: string, items: readonly CategoryPreset[]): CategoryPreset[] => {
                  const custom = catPrefs.customOrder[scope];
                  const sortedAlpha = [...items].sort((a, b) =>
                    (en ? a.labelEn : a.label).localeCompare(en ? b.labelEn : b.label, locale)
                  );
                  if (!custom || custom.length === 0) return sortedAlpha;
                  const rank = new Map(custom.map((id, i) => [id, i]));
                  return [...sortedAlpha].sort((a, b) => {
                    const ra = rank.get(a.id) ?? 9999;
                    const rb = rank.get(b.id) ?? 9999;
                    if (ra !== rb) return ra - rb;
                    return (en ? a.labelEn : a.label).localeCompare(en ? b.labelEn : b.label, locale);
                  });
                };

                const sortedGroupsBase = [...CATEGORY_GROUPS]
                  .sort((a, b) => {
                    const aFav = catPrefs.favGroups.includes(a.group) ? 0 : 1;
                    const bFav = catPrefs.favGroups.includes(b.group) ? 0 : 1;
                    if (aFav !== bFav) return aFav - bFav;
                    return (en ? a.groupEn : a.group).localeCompare(en ? b.groupEn : b.group, locale);
                  })
                  .map((grp) => ({
                    key: grp.group,
                    group: en ? grp.groupEn : grp.group,
                    isFavGroup: catPrefs.favGroups.includes(grp.group),
                    items: applyOrder(grp.group, grp.items)
                  }));

                const exactGroups = qFold
                  ? sortedGroupsBase
                      .map((grp) => ({
                        ...grp,
                        items: grp.items.filter(
                          (it) =>
                            foldText(it.label).includes(qFold) ||
                            foldText(it.labelEn).includes(qFold) ||
                            foldText(grp.group).includes(qFold) ||
                            (it.query ? foldText(it.query).includes(qFold) : false)
                        )
                      }))
                      .filter((g) => g.items.length > 0)
                  : sortedGroupsBase;

                const isFuzzyFallback = qFold.length > 0 && exactGroups.length === 0;
                const fuzzyItems = isFuzzyFallback
                  ? CATEGORY_GROUPS.flatMap((grp) =>
                      grp.items.map((item) => ({
                        item,
                        score: Math.min(
                          categoryFuzzyScore(qFold, item.label, grp.group),
                          categoryFuzzyScore(qFold, item.labelEn, grp.groupEn)
                        )
                      }))
                    )
                      .sort((a, b) => a.score - b.score)
                      .slice(0, 6)
                  : [];

                // Pinned Favorites section at the top when not searching
                const favItemsList = !qFold
                  ? applyOrder(
                      '__favorites__',
                      ALL_CATEGORY_PRESETS.filter((it) => catPrefs.favCategories.includes(it.id))
                    )
                  : [];

                const renderCategoryRow = (item: CategoryPreset, scope: string, scopeIds: string[]) => {
                  const checked = selectedCategoryPresets.includes(item.id);
                  const isFav = catPrefs.favCategories.includes(item.id);
                  const isOver = dragOverCatId === `${scope}:${item.id}`;
                  return (
                    <div
                      key={`${scope}:${item.id}`}
                      draggable={!qFold}
                      onDragStart={() => setDraggedCat({ scope, id: item.id })}
                      onDragOver={(e) => {
                        if (!draggedCat || draggedCat.scope !== scope) return;
                        e.preventDefault();
                        setDragOverCatId(`${scope}:${item.id}`);
                      }}
                      onDragLeave={() => {
                        if (dragOverCatId === `${scope}:${item.id}`) setDragOverCatId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedCat && draggedCat.scope === scope) {
                          reorderCategoryInScope(scope, scopeIds, draggedCat.id, item.id);
                        }
                        setDraggedCat(null);
                        setDragOverCatId(null);
                      }}
                      onDragEnd={() => {
                        setDraggedCat(null);
                        setDragOverCatId(null);
                      }}
                      className={`group flex items-center gap-1 rounded px-1 py-1 text-[11px] transition-colors ${
                        isOver
                          ? 'border-t-2 border-teal-500 bg-teal-50'
                          : checked
                          ? 'bg-teal-50 font-medium text-teal-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {!qFold && (
                        <GripVertical
                          className="h-3 w-3 shrink-0 cursor-grab text-slate-300 opacity-60 group-hover:text-slate-500 group-hover:opacity-100 active:cursor-grabbing"
                          aria-hidden="true"
                        />
                      )}
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategoryPreset(item.id)}
                          className="h-3.5 w-3.5 shrink-0 accent-teal-700"
                        />
                        <span className="truncate">{en ? item.labelEn : item.label}</span>
                      </label>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavCategory(item.id);
                        }}
                        aria-label={isFav ? (en ? 'Remove from favorites' : 'Remover dos favoritos') : (en ? 'Add to favorites' : 'Favoritar categoria')}
                        title={isFav ? (en ? 'Remove from favorites' : 'Remover dos favoritos') : (en ? 'Add to favorites' : 'Favoritar categoria')}
                        className={`sf-focus shrink-0 rounded p-0.5 transition-colors ${
                          isFav
                            ? 'text-amber-500 hover:bg-amber-50'
                            : 'text-slate-300 opacity-0 hover:bg-slate-100 hover:text-amber-500 group-hover:opacity-100'
                        }`}
                      >
                        <Star className={`h-3 w-3 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                  );
                };

                const sectionsToRender = isFuzzyFallback
                  ? [{ key: '__fuzzy__', group: en ? 'Closest matches' : 'Mais próximos', isFavGroup: false, items: fuzzyItems.map((f) => f.item) }]
                  : exactGroups;

                const allCollapsibleKeys = [
                  ...(favItemsList.length > 0 ? ['__favorites__'] : []),
                  ...sectionsToRender.map((grp) => grp.key)
                ];

                const isGroupExpanded = (groupKey: string) =>
                  qFold.length > 0 ||
                  (catPrefs.defaultExpanded
                    ? !catPrefs.collapsedGroups.includes(groupKey)
                    : catPrefs.expandedGroups.includes(groupKey));

                return (
                  <div className="flex max-h-[440px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                    {/* Pinned Search Input & Expand/Collapse Controls */}
                    <div className="shrink-0 space-y-1.5 border-b border-slate-100 bg-slate-50/70 p-2">
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          autoFocus
                          value={categorySearch}
                          onChange={(e) => setCategorySearch(e.target.value)}
                          placeholder={en ? 'Type to filter categories…' : 'Digite p/ buscar categoria…'}
                          className="sf-focus w-full rounded-md border border-slate-200 bg-white py-1.5 pr-6 pl-7 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
                        />
                        {categorySearch && (
                          <button
                            type="button"
                            onClick={() => setCategorySearch('')}
                            aria-label={t('common.clear')}
                            className="sf-focus absolute top-1/2 right-1 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => expandAllGroups(allCollapsibleKeys)}
                            className="sf-focus rounded border border-slate-200 bg-white px-1.5 py-0.5 font-medium text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                          >
                            {en ? 'Expand all' : 'Expandir todos'}
                          </button>
                          <button
                            type="button"
                            onClick={() => collapseAllGroups(allCollapsibleKeys)}
                            className="sf-focus rounded border border-slate-200 bg-white px-1.5 py-0.5 font-medium text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                          >
                            {en ? 'Collapse all' : 'Recolher todos'}
                          </button>
                        </div>
                        <label className="flex cursor-pointer items-center gap-1 text-slate-600 select-none">
                          <input
                            type="checkbox"
                            checked={catPrefs.defaultExpanded}
                            onChange={toggleDefaultExpanded}
                            className="h-3 w-3 accent-teal-700"
                          />
                          <span>{en ? 'Expanded by default' : 'Expandido por padrão'}</span>
                        </label>
                      </div>
                    </div>

                    {/* Tall Scrollable List */}
                    <div className="sf-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5">
                      {isFuzzyFallback && (
                        <div className="rounded-md bg-amber-50 px-2 py-1 text-[10px] text-amber-900 ring-1 ring-amber-200/70">
                          {en
                            ? `No exact match for “${categorySearch}” — showing closest:`
                            : `Nenhum exato para “${categorySearch}” — mais próximos:`}
                        </div>
                      )}

                      {/* Pinned Favorites Section */}
                      {favItemsList.length > 0 && (() => {
                        const favExpanded = isGroupExpanded('__favorites__');
                        const favSelectedCount = favItemsList.filter((x) => selectedCategoryPresets.includes(x.id)).length;
                        return (
                          <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-1">
                            <button
                              type="button"
                              onClick={() => toggleGroupExpanded('__favorites__')}
                              aria-expanded={favExpanded}
                              className="sf-focus flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[10px] font-semibold uppercase tracking-wide text-amber-800 hover:bg-amber-100/60"
                            >
                              {favExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                              )}
                              <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-500" aria-hidden="true" />
                              <span className="truncate">{en ? 'Favorites' : 'Favoritos'}</span>
                              <span className="ml-auto flex shrink-0 items-center gap-1">
                                {favSelectedCount > 0 && (
                                  <span className="rounded-full bg-teal-600 px-1.5 py-0.2 text-[9px] font-semibold text-white tabular-nums">
                                    {favSelectedCount}
                                  </span>
                                )}
                                <span className="font-normal text-amber-700/80 tabular-nums">({favItemsList.length})</span>
                              </span>
                            </button>
                            {favExpanded && (
                              <div className="mt-0.5 space-y-0.5 pl-1">
                                {favItemsList.map((item) =>
                                  renderCategoryRow(item, '__favorites__', favItemsList.map((x) => x.id))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {sectionsToRender.map((grp) => {
                        const scopeIds = grp.items.map((x) => x.id);
                        const grpExpanded = isGroupExpanded(grp.key);
                        const grpSelectedCount = grp.items.filter((x) => selectedCategoryPresets.includes(x.id)).length;
                        return (
                          <div key={grp.key} className="rounded-lg border border-slate-100 bg-slate-50/30">
                            <div className="flex items-center justify-between gap-1 px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => toggleGroupExpanded(grp.key)}
                                aria-expanded={grpExpanded}
                                className="sf-focus flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-1 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                              >
                                {grpExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                                )}
                                <span className="truncate">{grp.group}</span>
                                <span className="ml-auto flex shrink-0 items-center gap-1">
                                  {grpSelectedCount > 0 && (
                                    <span className="rounded-full bg-teal-600 px-1.5 py-0.2 text-[9px] font-semibold text-white tabular-nums">
                                      {grpSelectedCount}
                                    </span>
                                  )}
                                  <span className="font-normal text-slate-400 tabular-nums">({grp.items.length})</span>
                                </span>
                              </button>
                              {!isFuzzyFallback && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFavGroup(grp.key);
                                  }}
                                  title={grp.isFavGroup ? (en ? 'Unpin topic' : 'Desfavoritar tópico') : (en ? 'Pin topic to top' : 'Favoritar tópico (topo)')}
                                  className={`sf-focus shrink-0 rounded p-0.5 ${
                                    grp.isFavGroup ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'
                                  }`}
                                >
                                  <Star className={`h-2.5 w-2.5 ${grp.isFavGroup ? 'fill-amber-400' : ''}`} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            {grpExpanded && (
                              <div className="space-y-0.5 border-t border-slate-100 bg-white px-1 py-1">
                                {grp.items.map((item) => renderCategoryRow(item, grp.key, scopeIds))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Pinned Footer */}
                    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[10px]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategoryPresets([]);
                            setCategorySearch('');
                          }}
                          className="sf-focus rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                        >
                          {t('sidebar.clearSelection')}
                        </button>
                        {hasCustomOrder && (
                          <button
                            type="button"
                            onClick={() => setCatPrefs((p) => ({ ...p, customOrder: {} }))}
                            title={en ? 'Restore alphabetical order' : 'Restaurar ordem alfabética A–Z'}
                            className="sf-focus rounded px-1.5 py-0.5 font-medium text-teal-700 hover:bg-teal-50"
                          >
                            A–Z
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCategoryPicker(false)}
                        className="sf-focus rounded bg-[#0b6e66] px-3 py-1 font-medium text-white hover:bg-[#085952]"
                      >
                        {t('common.done')}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="relative space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowSourcePicker((v) => !v)}
                  aria-expanded={showSourcePicker}
                  className={`sf-focus flex min-w-0 flex-1 items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    disabledSources.length > 0 || selectedSource !== 'all'
                      ? 'border-teal-500 bg-teal-50/70 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                  }`}
                >
                  <span className="truncate tabular-nums">
                    {selectedSource !== 'all'
                      ? en
                        ? SOURCE_NAME_EN[selectedSource] ?? sources.find((s) => s.id === selectedSource)?.name ?? selectedSource
                        : sources.find((s) => s.id === selectedSource)?.name ?? selectedSource
                      : disabledSources.length > 0
                      ? `${en ? 'Sources' : 'Fontes'}: ${activeCount}/${sources.length} ${t('sidebar.sourcesActive')}`
                      : `${t('sidebar.allSources')} (${sources.length})`}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform ${showSourcePicker ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSelectedSource('all');
                      setSelectedLicense('all');
                      setSelectedCategoryPresets([]);
                      setExcludeShareAlike(false);
                    }}
                    title={en ? 'Clear search and filters' : 'Limpar busca e filtros'}
                    className="sf-focus shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] font-medium text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                  >
                    {t('common.clear')}
                  </button>
                )}
              </div>

              {showSourcePicker && (
                <div className="sf-scroll max-h-60 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="mb-1 flex items-center justify-between border-b border-slate-100 pb-1.5 text-[10px]">
                    <span className="font-semibold text-slate-700">
                      {en ? `Sources (${activeCount}/${sources.length})` : `Fontes (${activeCount}/${sources.length})`}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSource('all');
                          setDisabledSources([]);
                        }}
                        className="sf-focus rounded px-1.5 py-0.5 font-medium text-teal-700 hover:bg-teal-50"
                      >
                        {t('common.all')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSource('all');
                          setDisabledSources(sources.map((s) => s.id));
                        }}
                        className="sf-focus rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        {t('common.none')}
                      </button>
                    </div>
                  </div>

                  {sources.map((s) => {
                    const checked = !disabledSources.includes(s.id) && (selectedSource === 'all' || selectedSource === s.id);
                    return (
                      <div
                        key={s.id}
                        className="group flex items-center justify-between gap-1.5 rounded px-1.5 py-1 hover:bg-slate-50"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              if (selectedSource !== 'all') {
                                setSelectedSource('all');
                                setDisabledSources(
                                  checked
                                    ? sources.filter((x) => x.id !== s.id).map((x) => x.id)
                                    : sources.filter((x) => x.id !== selectedSource && x.id !== s.id).map((x) => x.id)
                                );
                              } else {
                                toggleSourceEnabled(s.id);
                              }
                            }}
                            className="h-3.5 w-3.5 shrink-0 accent-teal-700"
                          />
                          <span className={`truncate ${checked ? 'font-medium text-slate-800' : 'text-slate-400 line-through'}`}>
                            {en ? SOURCE_NAME_EN[s.id] ?? s.name : s.name}
                          </span>
                        </label>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSource('all');
                              setDisabledSources(sources.filter((x) => x.id !== s.id).map((x) => x.id));
                            }}
                            title={`Mostrar apenas ${s.name}`}
                            className="sf-focus rounded px-1 py-0.5 text-[9px] font-medium text-teal-700 opacity-0 hover:bg-teal-50 group-hover:opacity-100"
                          >
                            {t('common.only')}
                          </button>
                          <span className="w-10 text-right text-[9px] text-slate-400 tabular-nums">
                            {s.itemCount.toLocaleString(locale)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  <div className="sticky bottom-0 flex justify-end border-t border-slate-100 bg-white pt-1.5">
                    <button
                      type="button"
                      onClick={() => setShowSourcePicker(false)}
                      className="sf-focus rounded bg-[#0b6e66] px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-[#085952]"
                    >
                      {t('common.done')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap gap-1 text-[9px]" role="group" aria-label={en ? 'License filter' : 'Filtro de licença'}>
                {(
                  [
                    { id: 'all', label: en ? 'All lic.' : 'Todas' },
                    { id: 'CC0', label: 'CC0' },
                    { id: 'CC-BY', label: 'CC-BY' },
                    { id: 'MIT', label: 'MIT' }
                  ] as const
                ).map((lic) => (
                  <button
                    key={lic.id}
                    type="button"
                    aria-pressed={selectedLicense === lic.id}
                    onClick={() => setSelectedLicense(lic.id)}
                    className={`sf-focus rounded-full border px-1.5 py-0.5 font-semibold transition-colors ${
                      selectedLicense === lic.id
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-800'
                    }`}
                  >
                    {lic.label}
                  </button>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-600">
                <input
                  type="checkbox"
                  checked={excludeShareAlike}
                  onChange={(e) => setExcludeShareAlike(e.target.checked)}
                  className="h-3 w-3 shrink-0 accent-teal-700"
                />
                <span>{t('sidebar.noShareAlike')}</span>
              </label>
            </div>

            {disabledSources.length > 0 && (
              <div className="flex items-center justify-between rounded-md bg-amber-50 px-2 py-1 text-[10px] text-amber-900 ring-1 ring-amber-200/70">
                <span>{disabledSources.length} {t('sidebar.sourcesDisabled')}</span>
                <button
                  type="button"
                  onClick={() => setDisabledSources([])}
                  className="sf-focus rounded font-semibold text-amber-900 underline hover:text-amber-700"
                >
                  {t('sidebar.reactivate')}
                </button>
              </div>
            )}
            {mobileMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="sf-focus inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('sidebar.uploadBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSourcesDrawer((v) => !v)}
                    aria-expanded={showSourcesDrawer}
                    className="sf-focus inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${activeCount > 0 ? 'bg-teal-600' : 'bg-slate-400'}`}
                    />
                    <span className="tabular-nums">{activeCount}/{sources.length}</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSource('all');
                        setSelectedLicense('all');
                        setSelectedCategoryPresets([]);
                        setExcludeShareAlike(false);
                        setDisabledSources([]);
                      }}
                      className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600"
                    >
                      {t('common.clear')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMobileFilters(false)}
                    className="sf-focus rounded-lg bg-[#0b6e66] px-3.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    {en ? 'View icons' : 'Ver ícones'}
                  </button>
                </div>
              </div>
            )}
            </div>
                </>
              );
            })()}
          </div>

          <div className="flex items-center justify-between px-3 py-1 text-[10px] font-medium text-slate-500 tabular-nums">
            <span>
              {loadingCatalog
                ? t('sidebar.searching')
                : `${catalogItems.length.toLocaleString(locale)} ${t('sidebar.ofItems')} ${catalogTotal.toLocaleString(locale)} ${t('sidebar.items')}`}
            </span>
            <span className="text-slate-400">{mobileMode ? (en ? 'Tap to insert' : 'Toque p/ inserir') : t('sidebar.clickToInsert')}</span>
          </div>

          {/* BioRender-style Pinned Favorites & Recently Used Icon Shelves (desktop pinned; mobile scrolls inside grid) */}
          {!mobileMode && (favIcons.length > 0 || recentIcons.length > 0) && !query.trim() && selectedCategoryPresets.length === 0 && (
            <div className="space-y-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
              {favIcons.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-amber-700">
                    <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                    <span>{en ? 'Pinned icons' : 'Ícones favoritos'} ({favIcons.length})</span>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 sf-scroll">
                    {favIcons.slice(0, 12).map((item) => (
                      <button
                        key={`fav-${item.id}`}
                        type="button"
                        onClick={() => {
                      void addIconToCanvas(item);
                      onInserted?.();
                    }}
                        title={item.titleEn}
                        className="sf-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-slate-50/90 p-1 hover:border-teal-500"
                      >
                        <img src={apiUrl(item.thumbnailUrl)} alt={item.titleEn} width={32} height={32} draggable={false} className="max-h-8 max-w-full object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {recentIcons.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                    <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{en ? 'Recently used' : 'Usados recentemente'}</span>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 sf-scroll">
                    {recentIcons.slice(0, 10).map((item) => (
                      <button
                        key={`rec-${item.id}`}
                        type="button"
                        onClick={() => {
                      void addIconToCanvas(item);
                      onInserted?.();
                    }}
                        title={item.titleEn}
                        className="sf-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50/90 p-1 hover:border-teal-500"
                      >
                        <img src={apiUrl(item.thumbnailUrl)} alt={item.titleEn} width={28} height={28} draggable={false} className="max-h-7 max-w-full object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div
            ref={gridRef}
            onScroll={handleGridScroll}
            className="sf-scroll sf-scroll-touch grid flex-1 grid-cols-[repeat(auto-fill,minmax(108px,1fr))] content-start gap-2 overflow-y-auto px-2.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
          >
            {/* On mobile, scroll Favorites & Recent inside the grid so icons dominate viewport height */}
            {mobileMode && (favIcons.length > 0 || recentIcons.length > 0) && !query.trim() && selectedCategoryPresets.length === 0 && (
              <div className="col-span-full space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2">
                {favIcons.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sf-scroll-touch">
                    <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {favIcons.slice(0, 10).map((item) => (
                      <button
                        key={`mfav-${item.id}`}
                        type="button"
                        onClick={() => {
                          void addIconToCanvas(item);
                          onInserted?.();
                        }}
                        title={en ? item.titleEn : item.titlePt || item.titleEn}
                        className="sf-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white p-1"
                      >
                        <img src={apiUrl(item.thumbnailUrl)} alt={en ? item.titleEn : item.titlePt || item.titleEn} width={28} height={28} draggable={false} className="max-h-7 max-w-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
                {recentIcons.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sf-scroll-touch">
                    <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                    {recentIcons.slice(0, 10).map((item) => (
                      <button
                        key={`mrec-${item.id}`}
                        type="button"
                        onClick={() => {
                          void addIconToCanvas(item);
                          onInserted?.();
                        }}
                        title={en ? item.titleEn : item.titlePt || item.titleEn}
                        className="sf-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1"
                      >
                        <img src={apiUrl(item.thumbnailUrl)} alt={en ? item.titleEn : item.titlePt || item.titleEn} width={28} height={28} draggable={false} className="max-h-7 max-w-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {loadingCatalog && catalogItems.length === 0 &&
              Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-28 animate-pulse rounded-xl border border-slate-100 bg-slate-100/80" aria-hidden="true" />
              ))}

            {catalogItems.map((item) => {
              const isFav = favIcons.some((x) => x.id === item.id);
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-scirender-icon', JSON.stringify(item));
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="group relative flex cursor-grab flex-col rounded-xl border border-slate-200/85 bg-white p-1.5 text-left transition-[color,border-color,box-shadow] hover:border-teal-500 hover:shadow-[0_4px_14px_rgba(11,110,102,0.12)] active:cursor-grabbing"
                >
                  <button
                    type="button"
                    onClick={() => {
                      void addIconToCanvas(item);
                      onInserted?.();
                    }}
                    title={`${en ? item.titleEn : item.titlePt || item.titleEn}\n${item.source} · ${item.author} · ${item.license}`}
                    className="sf-focus flex flex-col text-left"
                  >
                    <div className="relative flex h-[66px] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50/90 p-1.5">
                      <img
                        src={apiUrl(item.thumbnailUrl)}
                        alt={en ? item.titleEn : item.titlePt || item.titleEn}
                        width={56}
                        height={56}
                        loading="lazy"
                        draggable={false}
                        className="max-h-12 max-w-full object-contain transition-transform duration-150 group-hover:scale-110"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-teal-700 text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                      >
                        <Plus className="h-3 w-3" />
                      </span>
                    </div>
                    <div className="mt-1.5 w-full truncate text-[10px] font-medium text-slate-800">{en ? item.titleEn : item.titlePt || item.titleEn}</div>
                    <div className="mt-0.5 flex w-full items-center justify-between gap-1 text-[8.5px] text-slate-500">
                      <span className="truncate">{item.source}</span>
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 font-medium ${
                          item.shareAlike ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.license}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavIcon(item);
                    }}
                    aria-label={isFav ? (en ? 'Remove favorite icon' : 'Remover dos favoritos') : en ? 'Pin icon to favorites' : 'Favoritar ícone'}
                    className={`sf-focus absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-white/95 shadow-xs transition-opacity ${
                      isFav ? 'text-amber-500 opacity-100' : 'text-slate-300 opacity-0 hover:text-amber-500 group-hover:opacity-100'
                    }`}
                  >
                    <Star className={`h-3 w-3 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
                  </button>
                </div>
              );
            })}

            {!loadingCatalog && catalogItems.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center">
                <p className="text-xs font-medium text-slate-700">{t('sidebar.noIconsTitle')}</p>
                <p className="mt-1 text-[11px] text-slate-500">{t('sidebar.noIconsHint')}</p>
              </div>
            )}

            {hasMoreCatalog && (
              <div className="col-span-full flex flex-col items-center gap-1.5 pt-2 pb-1">
                <button
                  type="button"
                  disabled={loadingMoreCatalog || loadingCatalog}
                  onClick={loadMoreCatalog}
                  className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-teal-800 transition-colors hover:border-teal-400 hover:bg-teal-50 disabled:opacity-50"
                >
                  {loadingMoreCatalog
                    ? t('sidebar.searching')
                    : `${t('sidebar.loadMore')} (+${Math.min(60, catalogTotal - catalogItems.length)}) · ${t('sidebar.remaining')} ${(catalogTotal - catalogItems.length).toLocaleString(locale)}`}
                </button>
              </div>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Templates & Panels */}
      {tab === 'templates' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden text-xs">
          {/* Compact pinned header so templates grid dominates mobile viewport */}
          <div className={`shrink-0 border-b border-slate-100 bg-slate-50/70 ${mobileMode ? 'space-y-1.5 px-2.5 py-1.5' : 'space-y-2 px-3 pt-2.5 pb-2'}`}>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setTplSubTab('models')}
                aria-pressed={tplSubTab === 'models'}
                className={`sf-focus flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  tplSubTab === 'models'
                    ? 'bg-[#0b6e66] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {en ? `Templates (${SCIENTIFIC_TEMPLATES.length + userTemplates.length})` : `Modelos (${SCIENTIFIC_TEMPLATES.length + userTemplates.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTplSubTab('panels')}
                aria-pressed={tplSubTab === 'panels'}
                className={`sf-focus flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  tplSubTab === 'panels'
                    ? 'bg-[#0b6e66] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {en ? 'Panels' : 'Painéis'}
                </span>
                {doc.panels.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[9px] font-bold tabular-nums ${
                      tplSubTab === 'panels' ? 'bg-white/25 text-white' : 'bg-teal-100 text-teal-800'
                    }`}
                  >
                    {doc.panels.length}
                  </span>
                )}
              </button>
            </div>

            {tplSubTab === 'models' && (
              <>
                <div className="flex items-center gap-1.5">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input
                      type="text"
                      value={tplSearch}
                      onChange={(e) => setTplSearch(e.target.value)}
                      placeholder={en ? 'Search templates…' : 'Buscar templates…'}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-6 pl-7 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
                    />
                    {tplSearch && (
                      <button
                        type="button"
                        onClick={() => setTplSearch('')}
                        aria-label="Limpar busca"
                        className="absolute top-1/2 right-1.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSaveTplForm((v) => !v)}
                    aria-expanded={showSaveTplForm}
                    title={en ? 'Save current figure as a reusable template' : 'Salvar figura atual como template'}
                    className={`sf-focus flex h-[30px] shrink-0 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition-colors ${
                      showSaveTplForm
                        ? 'border-teal-500 bg-teal-50 text-teal-900'
                        : 'border-slate-200 bg-white text-teal-800 hover:border-teal-400 hover:bg-teal-50'
                    }`}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>{en ? 'Save' : 'Salvar'}</span>
                  </button>
                </div>

                {showSaveTplForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveCurrentAsTemplate(newTplName.trim() || doc.document.title);
                      setNewTplName('');
                      setShowSaveTplForm(false);
                    }}
                    className="flex gap-1.5 rounded-lg border border-teal-200 bg-teal-50/60 p-1.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      placeholder={en ? 'Template name…' : 'Nome do novo template…'}
                      className="sf-focus min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px]"
                    />
                    <button
                      type="submit"
                      className="sf-focus shrink-0 rounded bg-[#0b6e66] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                    >
                      {en ? 'Save' : 'OK'}
                    </button>
                  </form>
                )}

                {/* Compact single-row horizontal scrollable category chips */}
                <div className="sf-scroll flex flex-nowrap gap-1 overflow-x-auto pb-0.5 text-[10px]">
                  {[
                    { id: 'all' as const, label: en ? 'All' : 'Todos' },
                    { id: 'mine' as const, label: en ? `Mine (${userTemplates.length})` : `Meus (${userTemplates.length})` },
                    ...TEMPLATE_CATEGORIES.map((c) => ({
                      id: c.id,
                      label: en ? c.labelEn : c.labelPt
                    }))
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        setTplFilter(chip.id);
                        setTplShowAll(false);
                      }}
                      className={`sf-focus shrink-0 rounded-full border px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
                        tplFilter === chip.id
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-800'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {tplSubTab === 'models' ? (
            <div className="sf-scroll flex-1 space-y-2.5 overflow-y-auto p-3">
              {/* User-saved templates */}
              {(tplFilter === 'all' || tplFilter === 'mine') && userTemplates.length > 0 && (
                <div className="space-y-1.5">
                  {userTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/40 px-2.5 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          openUserTemplate(tpl);
                          onInserted?.();
                        }}
                        className="sf-focus min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-semibold text-slate-900">{tpl.title}</div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {en ? 'Local template' : 'Template local'} · {tpl.panelCount}P · {tpl.nodeCount} {en ? 'items' : 'itens'}
                        </div>
                      </button>
                      {confirmDeleteTplId === tpl.id ? (
                        <div className="flex shrink-0 items-center gap-1 rounded border border-red-200 bg-red-50 px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              void deleteUserTemplate(tpl.id);
                              setConfirmDeleteTplId(null);
                            }}
                            className="sf-focus rounded px-1 py-0.5 text-[9px] font-semibold text-red-700 hover:bg-red-100"
                          >
                            {en ? 'Yes' : 'Sim'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTplId(null)}
                            className="sf-focus rounded px-1 py-0.5 text-[9px] text-slate-600 hover:bg-white"
                          >
                            {en ? 'No' : 'Não'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTplId(tpl.id)}
                          aria-label={en ? `Delete template ${tpl.title}` : `Remover template ${tpl.title}`}
                          className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Built-in scientific templates in compact 2-column grid with Show All toggle */}
              {tplFilter !== 'mine' && (() => {
                const matching = SCIENTIFIC_TEMPLATES.filter((tItem) => {
                  if (tplFilter !== 'all' && tItem.category !== tplFilter) return false;
                  const q = tplSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    tItem.namePt.toLowerCase().includes(q) ||
                    tItem.nameEn.toLowerCase().includes(q) ||
                    tItem.descPt.toLowerCase().includes(q) ||
                    tItem.descEn.toLowerCase().includes(q)
                  );
                });
                const isFiltering = tplFilter !== 'all' || tplSearch.trim().length > 0;
                const INITIAL_CAP = 8;
                const visibleTpls = isFiltering || tplShowAll ? matching : matching.slice(0, INITIAL_CAP);
                const hiddenCount = matching.length - visibleTpls.length;

                if (matching.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-[11px] text-slate-500">
                      {en ? 'No templates match this search.' : 'Nenhum template encontrado.'}
                    </div>
                  );
                }

                return (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      {visibleTpls.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          title={en ? `${tpl.nameEn} — ${tpl.descEn}` : `${tpl.namePt} — ${tpl.descPt}`}
                          onClick={() => {
                            loadScifigDocument(tpl.build());
                            setStatus(
                              en
                                ? `Template “${tpl.nameEn}” loaded.`
                                : `Template “${tpl.namePt}” carregado.`
                            );
                            onInserted?.();
                          }}
                          className="sf-focus group flex flex-col rounded-xl border border-slate-200 bg-white p-1.5 text-left transition-[border-color,box-shadow] hover:border-teal-500 hover:bg-teal-50/30 hover:shadow-sm"
                        >
                          <TemplatePreview
                            templateId={tpl.id}
                            buildDoc={tpl.build}
                            alt={en ? tpl.nameEn : tpl.namePt}
                            className="h-[68px] w-full group-hover:border-teal-200"
                          />
                          <div className="mt-1.5 flex items-center gap-1">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: tpl.accent }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-[10px] font-semibold leading-tight text-slate-900">
                              {en ? tpl.nameEn : tpl.namePt}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>

                    {!isFiltering && matching.length > INITIAL_CAP && (
                      <button
                        type="button"
                        onClick={() => setTplShowAll((v) => !v)}
                        className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-teal-800 transition-colors hover:border-teal-400 hover:bg-teal-50"
                      >
                        {tplShowAll
                          ? en ? 'Show fewer templates' : 'Mostrar menos templates'
                          : en ? `Show all templates (+${hiddenCount})` : `Ver todos os templates (+${hiddenCount})`}
                      </button>
                    )}
                  </div>
                );
              })()}

              {tplFilter === 'mine' && userTemplates.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-500">
                  {en
                    ? 'No saved templates yet. Tap “+ Save” above to save your current figure.'
                    : 'Nenhum template salvo ainda. Clique em “+ Salvar” acima para guardar a figura atual.'}
                </p>
              )}

              {/* Quick shortcut jump to Journal Presets / Panels */}
              <button
                type="button"
                onClick={() => setTplSubTab('panels')}
                className="sf-focus flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-left text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900"
              >
                <span className="flex items-center gap-1.5">
                  <LayoutGrid className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  {en ? 'Journal sizes & A/B/C panels' : 'Tamanhos de periódico e painéis A/B/C'}
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="sf-scroll flex-1 space-y-5 overflow-y-auto p-3.5">
              <section>
                <h3 className="mb-2 text-[11px] font-semibold text-slate-900">{t('sidebar.journalPresets')}</h3>
                <div className="space-y-1.5">
                  {JOURNAL_PRESETS.map((preset) => {
                    const active =
                      doc.document.unit === preset.unit &&
                      Math.abs(doc.document.width - preset.width) < 0.5 &&
                      Math.abs(doc.document.height - preset.height) < 0.5;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyJournalPresetAction(preset.id)}
                        className={`sf-focus flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900">
                            {en ? JOURNAL_PRESET_EN[preset.id]?.name ?? preset.name : preset.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {en ? JOURNAL_PRESET_EN[preset.id]?.desc ?? preset.description : preset.description}
                          </div>
                        </div>
                        <span className="shrink-0 pl-2 text-[10px] text-slate-600 tabular-nums">
                          {Math.round(preset.width)}×{Math.round(preset.height)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section>
                <h3 className="mb-2 text-[11px] font-semibold text-slate-900">{t('sidebar.panelLayouts')}</h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {PANEL_LAYOUT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyPanelTemplateAction(tpl.id)}
                      className="sf-focus rounded-lg border border-slate-200 bg-white p-2 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/40"
                    >
                      <div className="text-[11px] font-semibold text-slate-900">
                        {en ? PANEL_LAYOUT_EN[tpl.id]?.name ?? tpl.name : tpl.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {en ? PANEL_LAYOUT_EN[tpl.id]?.desc ?? tpl.description : tpl.description}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold text-slate-900">
                    {t('sidebar.activePanels')} ({doc.panels.length})
                  </h3>
                  {doc.panels.length > 0 && (
                    <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5">
                      {(['A', 'a', '1A', 'Fig. 1A'] as const).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => renumberPanelsAction(style)}
                          title={en ? `Auto-renumber as ${style}` : `Renumerar automaticamente como ${style}`}
                          className="sf-focus rounded px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 hover:bg-white hover:text-teal-800"
                        >
                          {style === 'Fig. 1A' ? 'Fig.' : style}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {doc.panels.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-3 text-[11px] text-slate-500">
                    {en ? 'Choose a layout above to create panels A, B, C.' : 'Escolha um layout acima para criar painéis A, B, C.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {doc.panels.map((panel, pIdx) => (
                      <div
                        key={panel.id}
                        className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2"
                      >
                        <div className="flex items-center gap-1">
                          <input
                            type="color"
                            aria-label={en ? `Panel ${panel.label} background` : `Fundo do painel ${panel.label}`}
                            title={en ? 'Panel tint color' : 'Cor de fundo do painel'}
                            value={panel.backgroundColor && panel.backgroundColor.startsWith('#') ? panel.backgroundColor : '#f8fafc'}
                            onChange={(e) => updatePanel(panel.id, { backgroundColor: e.target.value })}
                            className="h-5 w-5 shrink-0 cursor-pointer"
                          />
                          <input
                            type="text"
                            aria-label={en ? 'Panel label' : 'Rótulo do painel'}
                            value={panel.label}
                            onChange={(e) => updatePanel(panel.id, { label: e.target.value || 'A' })}
                            className="sf-focus min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-900 focus:border-teal-500"
                          />
                          <button
                            type="button"
                            disabled={pIdx === 0}
                            onClick={() => movePanelOrder(panel.id, -1)}
                            aria-label={en ? 'Move panel up & renumber' : 'Subir painel e renumerar'}
                            title={en ? 'Move up & auto-renumber' : 'Subir e renumerar'}
                            className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-white hover:text-teal-700 disabled:opacity-25"
                          >
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={pIdx === doc.panels.length - 1}
                            onClick={() => movePanelOrder(panel.id, 1)}
                            aria-label={en ? 'Move panel down & renumber' : 'Descer painel e renumerar'}
                            title={en ? 'Move down & auto-renumber' : 'Descer e renumerar'}
                            className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-white hover:text-teal-700 disabled:opacity-25"
                          >
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePanelAction(panel.id)}
                            aria-label={en ? `Remove panel ${panel.label}` : `Remover painel ${panel.label}`}
                            className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[9.5px] text-slate-500 tabular-nums">
                            {Math.round(panel.width)}×{Math.round(panel.height)} px
                          </span>
                          <button
                            type="button"
                            onClick={() => duplicatePanelAction(panel.id)}
                            title={en ? 'Clones this panel and all its contents in the same relative position' : 'Clona este painel e todo o seu conteúdo na mesma posição relativa'}
                            className="sf-focus flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-medium text-teal-800 transition-colors hover:bg-teal-50"
                          >
                            <CopyPlus className="h-3 w-3" aria-hidden="true" />
                            <span>{t('sidebar.duplicateStage')}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Layers */}
      {tab === 'layers' && (
        <div className="sf-scroll flex-1 overflow-y-auto p-2.5 text-xs">
          {reversedLayers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-[11px] text-slate-500">
              {t('sidebar.emptyLayers')}
            </div>
          ) : (
            <div className="space-y-1">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-slate-400">
                <span>{en ? 'Drag handle to reorder' : 'Arraste para reordenar'}</span>
                <span className="tabular-nums">{reversedLayers.length}</span>
              </div>
              {reversedLayers.map((id) => {
                const node = doc.nodes[id];
                if (!node) return null;
                const selected = selectedNodeIds.includes(id);
                const isEditing = editingLayerId === id;
                const isDragging = draggedLayerId === id;
                const dropHere = layerDropTarget?.id === id;
                return (
                  <div
                    key={id}
                    draggable={!isEditing}
                    onDragStart={(e) => {
                      draggedLayerIdRef.current = id;
                      setDraggedLayerId(id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                    }}
                    onDragOver={(e) => {
                      const activeId = draggedLayerIdRef.current || e.dataTransfer.getData('text/plain');
                      if (!activeId || activeId === id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      const rect = e.currentTarget.getBoundingClientRect();
                      const above = e.clientY < rect.top + rect.height / 2;
                      if (layerDropTarget?.id !== id || layerDropTarget.above !== above) {
                        setLayerDropTarget({ id, above });
                      }
                    }}
                    onDragLeave={(e) => {
                      // Ignore dragleave when moving onto a child button/icon inside the same row
                      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                      if (layerDropTarget?.id === id) setLayerDropTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const activeId = draggedLayerIdRef.current || e.dataTransfer.getData('text/plain');
                      if (activeId && activeId !== id) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const above = e.clientY < rect.top + rect.height / 2;
                        reorderLayer(activeId, id, above);
                      }
                      draggedLayerIdRef.current = null;
                      setDraggedLayerId(null);
                      setLayerDropTarget(null);
                    }}
                    onDragEnd={() => {
                      draggedLayerIdRef.current = null;
                      setDraggedLayerId(null);
                      setLayerDropTarget(null);
                    }}
                    className={`group flex items-center gap-1 rounded-lg border px-1.5 py-1.5 transition-colors ${
                      dropHere && layerDropTarget.above
                        ? 'border-t-2 border-t-teal-500 border-x-slate-200 border-b-slate-200 bg-teal-50/40'
                        : dropHere && !layerDropTarget.above
                        ? 'border-b-2 border-b-teal-500 border-x-slate-200 border-t-slate-200 bg-teal-50/40'
                        : selected
                        ? 'border-teal-400 bg-teal-50/70'
                        : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50'
                    } ${isDragging ? 'opacity-45' : ''}`}
                  >
                    {!isEditing && (
                      <GripVertical
                        className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 group-hover:text-slate-500 active:cursor-grabbing"
                        aria-hidden="true"
                      />
                    )}
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editingLayerName}
                        onChange={(e) => setEditingLayerName(e.target.value)}
                        onBlur={() => {
                          if (editingLayerName.trim()) renameNode(id, editingLayerName.trim());
                          setEditingLayerId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (editingLayerName.trim()) renameNode(id, editingLayerName.trim());
                            setEditingLayerId(null);
                          } else if (e.key === 'Escape') {
                            setEditingLayerId(null);
                          }
                        }}
                        className="sf-focus min-w-0 flex-1 rounded border border-teal-400 bg-white px-1.5 py-0.5 text-[11px]"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => selectNode(id, e.shiftKey)}
                        onDoubleClick={() => {
                          setEditingLayerId(id);
                          setEditingLayerName(node.name ?? node.id);
                        }}
                        className="sf-focus min-w-0 flex-1 truncate rounded text-left text-[11px] font-medium text-slate-800"
                        title={en ? 'Click to select · Shift+Click multi-select · Double-click to rename' : 'Clique p/ selecionar · Shift+Clique multi-seleção · Duplo clique p/ renomear'}
                      >
                        <span className="mr-1.5 text-[9px] uppercase text-slate-400">{node.type}</span>
                        {node.name ?? node.id}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => moveNodeOrder(id, 'up')}
                      aria-label={en ? 'Bring forward' : 'Trazer para frente'}
                      className="sf-focus rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveNodeOrder(id, 'down')}
                      aria-label={en ? 'Send backward' : 'Enviar para trás'}
                      className="sf-focus rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <ArrowDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleNodeVisibility(id)}
                      aria-label={node.visible ? (en ? 'Hide layer' : 'Ocultar camada') : (en ? 'Show layer' : 'Mostrar camada')}
                      className="sf-focus rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      {node.visible ? (
                        <Eye className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3 w-3 text-slate-300" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleNodeLock(id)}
                      aria-label={node.locked ? (en ? 'Unlock layer' : 'Desbloquear camada') : (en ? 'Lock layer' : 'Bloquear camada')}
                      className="sf-focus rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      {node.locked ? (
                        <Lock className="h-3 w-3 text-amber-600" aria-hidden="true" />
                      ) : (
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div>
    </aside>
  );
}
