import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CopyPlus,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  LayoutGrid,
  Lock,
  Plus,
  Search,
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
  type ScientificTemplateCategory
} from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { processUploadedImageFile, processUploadedSvgFile } from '../lib/upload-sanitizer.js';
import { useEditorStore } from '../store/editor-store.js';

type LeftTab = 'library' | 'templates' | 'layers';
const QUICK_TERMS_PT = ['célula', 'mitocôndria', 'dna', 'hplc', 'atp', 'vírus'];
const QUICK_TERMS_EN = ['cell', 'mitochondria', 'dna', 'hplc', 'atp', 'virus'];

interface CategoryPreset {
  id: string;
  label: string;
  labelEn: string;
  category?: string;
  query?: string;
}

const CATEGORY_GROUPS: ReadonlyArray<{ group: string; groupEn: string; items: readonly CategoryPreset[] }> = [
  {
    group: 'Química & Analítica',
    groupEn: 'Chemistry & Analytical',
    items: [
      { id: 'cat:analitica', label: 'Química Analítica & HPLC', labelEn: 'Analytical Chemistry & HPLC', query: 'hplc | gc | chromatograph | agilent | column | analytical | spectrometer | burette | titration | vial | syringe' },
      { id: 'q:hplc', label: 'HPLC, GC & Cromatografia', labelEn: 'HPLC, GC & Chromatography', query: 'hplc | gc | chromatograph | agilent | column | vial | syringe' },
      { id: 'cat:moleculas', label: 'Moléculas Químicas 2D (ChEMBL)', labelEn: '2D Chemical Molecules (ChEMBL)', category: 'Moléculas Químicas' },
      { id: 'cat:farmacos', label: 'Fármacos Aprovados (ChEMBL)', labelEn: 'Approved Drugs (ChEMBL)', category: 'Fármacos Aprovados (ChEMBL)' },
      { id: 'cat:quimica', label: 'Química Geral', labelEn: 'General Chemistry', category: 'Química' },
      { id: 'cat:amino', label: 'Aminoácidos', labelEn: 'Amino Acids', category: 'Amino Acids' },
      { id: 'cat:compound', label: 'Compostos (Reactome)', labelEn: 'Compounds (Reactome)', category: 'compound' },
      { id: 'cat:pathway', label: 'Vias Metabólicas & Bioquímica', labelEn: 'Pathways & Biochemistry', category: 'pathway' },
      { id: 'cat:ghs', label: 'Segurança Química (GHS / ADR)', labelEn: 'Chemical Safety (GHS / ADR)', category: 'Segurança Química (GHS)' }
    ]
  },
  {
    group: 'Laboratório & Vidrarias',
    groupEn: 'Laboratory & Glassware',
    items: [
      { id: 'q:vidraria', label: 'Vidrarias (béquer, balão, funil…)', labelEn: 'Glassware (beaker, flask, funnel…)', query: 'beaker | flask | funnel | burette | cylinder | tube | vial | condenser' },
      { id: 'cat:equip', label: 'Equipamentos de Laboratório', labelEn: 'Lab Apparatus & Equipment', category: 'Equipamentos de Laboratório' },
      { id: 'cat:proc', label: 'Procedimentos', labelEn: 'Procedures', category: 'Procedures' },
      { id: 'cat:graphs', label: 'Gráficos Científicos', labelEn: 'Scientific Graphs', category: 'Scientific graphs' },
      { id: 'cat:imaging', label: 'Microscopia & Imagem', labelEn: 'Microscopy & Imaging', category: 'Imaging' },
      { id: 'cat:safety', label: 'Símbolos de Segurança', labelEn: 'Safety Symbols', category: 'Safety symbols' },
      { id: 'cat:epi', label: 'EPIs & Biossegurança', labelEn: 'PPE & Biosafety', category: 'EPIs & Biossegurança' }
    ]
  },
  {
    group: 'Sistemas do Corpo & Saúde',
    groupEn: 'Body Systems & Health',
    items: [
      { id: 'q:reprodutivo', label: 'Aparelho Reprodutivo', labelEn: 'Reproductive System', query: 'ovary | uterus | testis | sperm | oocyte | embryo | placenta | fetus | mammary | prostate | reproductive | vagina | fallopian | contraceptive' },
      { id: 'q:neuro', label: 'Sistema Nervoso / Neuro', labelEn: 'Nervous System / Neuro', query: 'neuron | brain | synapse | axon | nerve | glial | cerebellum | cortex | astrocyte' },
      { id: 'q:cardio', label: 'Sistema Cardiovascular', labelEn: 'Cardiovascular System', query: 'heart | artery | vein | vessel | capillary | aorta | erythrocyte' },
      { id: 'q:resp', label: 'Sistema Respiratório', labelEn: 'Respiratory System', query: 'lung | trachea | bronchus | alveoli | respiratory | pulmonary' },
      { id: 'q:digest', label: 'Sistema Digestório', labelEn: 'Digestive System', query: 'stomach | liver | intestine | pancreas | colon | esophagus | hepatocyte' },
      { id: 'q:renal', label: 'Sistema Renal / Urinário', labelEn: 'Renal / Urinary System', query: 'kidney | nephron | bladder | renal | glomerulus | ureter' },
      { id: 'cat:saude', label: 'Saúde & Medicina (Health Icons)', labelEn: 'Health & Medicine (Health Icons)', category: 'Saúde & Medicina' },
      { id: 'cat:diag', label: 'Diagnósticos & Exames', labelEn: 'Diagnostics & Tests', category: 'Diagnósticos & Exames' },
      { id: 'cat:meds', label: 'Medicamentos & Farmácia', labelEn: 'Medications & Pharmacy', category: 'Medicamentos & Farmácia' }
    ]
  },
  {
    group: 'Biológicas, Genética & Bioinfo',
    groupEn: 'Biology, Genetics & Bioinfo',
    items: [
      { id: 'cat:fisio', label: 'Fisiologia Humana', labelEn: 'Human Physiology', category: 'Fisiologia Humana' },
      { id: 'cat:imuno', label: 'Imunologia & Sangue', labelEn: 'Immunology & Blood', category: 'Blood Immunology' },
      { id: 'cat:micro', label: 'Microbiologia', labelEn: 'Microbiology', category: 'Microbiologia' },
      { id: 'cat:virus', label: 'Vírus', labelEn: 'Viruses', category: 'Viruses' },
      { id: 'cat:parasitas', label: 'Parasitas', labelEn: 'Parasites', category: 'Parasites' },
      { id: 'cat:organelas', label: 'Organelas & Intracelular', labelEn: 'Organelles & Intracellular', category: 'Componentes Intracelulares' },
      { id: 'cat:membrana', label: 'Membrana Celular', labelEn: 'Cell Membrane', category: 'Membrana Celular' },
      { id: 'cat:receptores', label: 'Receptores e Canais', labelEn: 'Receptors & Channels', category: 'Receptores e Canais' },
      { id: 'cat:dna', label: 'Ácidos Nucleicos / DNA', labelEn: 'Nucleic Acids / DNA', category: 'Ácidos Nucleicos' },
      { id: 'cat:genetica', label: 'Genética', labelEn: 'Genetics', category: 'Genética' },
      { id: 'cat:sbol', label: 'Biologia Sintética (SBOL)', labelEn: 'Synthetic Biology (SBOL)', category: 'Biologia Sintética (SBOL)' },
      { id: 'cat:bioinfo', label: 'Bioinformática & Genômica', labelEn: 'Bioinformatics & Genomics', category: 'Bioinformática & Genômica' },
      { id: 'cat:tecidos', label: 'Tecidos', labelEn: 'Tissues', category: 'Tecidos' },
      { id: 'cat:cultura', label: 'Cultura Celular', labelEn: 'Cell Culture', category: 'Cell culture' },
      { id: 'cat:tipos', label: 'Tipos Celulares', labelEn: 'Cell Types', category: 'Tipos Celulares' },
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

export function LeftSidebar() {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const [initialFilters] = useState<SavedCatalogFilters>(loadCatalogFilters);
  const [tab, setTab] = useState<LeftTab>(initialFilters.tab);
  const [librarySubTab, setLibrarySubTab] = useState<'catalog' | 'uploads'>(initialFilters.librarySubTab);
  const [query, setQuery] = useState(initialFilters.query);
  const [selectedSource, setSelectedSource] = useState(initialFilters.selectedSource);
  const [disabledSources, setDisabledSources] = useState<string[]>(loadDisabledSources);
  const [selectedCategoryPresets, setSelectedCategoryPresets] = useState<string[]>(initialFilters.selectedCategoryPresets);
  const [excludeShareAlike, setExcludeShareAlike] = useState(initialFilters.excludeShareAlike);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [catPrefs, setCatPrefs] = useState<SavedCategoryPrefs>(loadCategoryPrefs);
  const [draggedCat, setDraggedCat] = useState<{ scope: string; id: string } | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
  const [showSourcePicker, setShowSourcePicker] = useState(false);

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
  const [editingLayerName, setEditingLayerName] = useState('');
  const [tplFilter, setTplFilter] = useState<'all' | ScientificTemplateCategory | 'mine'>('all');
  const [tplSearch, setTplSearch] = useState('');
  const [newTplName, setNewTplName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const doc = useEditorStore((s) => s.doc);
  const catalogItems = useEditorStore((s) => s.catalogItems);
  const catalogTotal = useEditorStore((s) => s.catalogTotal);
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
  const deleteSavedUserUpload = useEditorStore((s) => s.deleteSavedUserUpload);
  const openBgEditorForUpload = useEditorStore((s) => s.openBgEditorForUpload);
  const setStatus = useEditorStore((s) => s.setStatus);
  const applyJournalPresetAction = useEditorStore((s) => s.applyJournalPresetAction);
  const applyPanelTemplateAction = useEditorStore((s) => s.applyPanelTemplateAction);
  const duplicatePanelAction = useEditorStore((s) => s.duplicatePanelAction);
  const deletePanelAction = useEditorStore((s) => s.deletePanelAction);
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
        excludeShareAlike,
        limit: 60,
        offset: 0,
        append: false
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [effectiveQuery, selectedSource, disabledSources, effectiveCategory, excludeShareAlike, searchCatalog]);

  const loadMoreCatalog = () => {
    if (!hasMoreCatalog || loadingCatalog || loadingMoreCatalog) return;
    void searchCatalog({
      q: effectiveQuery,
      source: selectedSource,
      excludeSources: disabledSources,
      category: effectiveCategory,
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
      if (lower.endsWith('.svg')) {
        const processed = await processUploadedSvgFile(file);
        addUserUpload(processed);
      } else if (/\.(png|jpe?g|webp)$/.test(lower)) {
        const processed = await processUploadedImageFile(file);
        const match = /href="(data:image\/[^"]+)"/.exec(processed.svg);
        if (match?.[1]) {
          openBgEditorForUpload(processed, match[1]);
        } else {
          addUserUpload(processed);
        }
      } else {
        setStatus('Formato não suportado. Envie arquivos SVG, PNG, JPG ou WebP.');
      }
    } catch (err) {
      setStatus(`Erro ao importar arquivo: ${String(err)}`);
    }
  };

  const activeCount = sources.filter((s) => s.itemCount > 0 && !disabledSources.includes(s.id)).length;
  const reversedLayers = [...doc.nodeOrder].reverse();

  return (
    <aside
      aria-label={en ? 'Resources sidebar' : 'Painel lateral de recursos'}
      className="flex h-full w-full min-w-0 flex-col bg-white"
    >
      {/* 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label={en ? 'Left sidebar sections' : 'Seções do painel esquerdo'}
        className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1 text-[11px]"
      >
        {(
          [
            { id: 'library', label: t('sidebar.tab.library'), Icon: Database },
            { id: 'templates', label: t('sidebar.tab.panels'), Icon: LayoutGrid },
            { id: 'layers', label: `${t('sidebar.tab.layers')} (${doc.nodeOrder.length})`, Icon: Layers }
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`sf-focus flex items-center justify-center gap-1 rounded-md py-1.5 font-medium transition-colors ${
                active
                  ? 'bg-white text-teal-800 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Library */}
      {tab === 'library' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Sub-switcher: Catalog vs Meus Uploads */}
          <div className="grid grid-cols-2 gap-1 border-b border-slate-100 bg-slate-50/60 px-2.5 py-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setLibrarySubTab('catalog')}
              className={`sf-focus rounded-md py-1 font-medium transition-colors ${
                librarySubTab === 'catalog'
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('sidebar.sub.catalog')}
            </button>
            <button
              type="button"
              onClick={() => setLibrarySubTab('uploads')}
              className={`sf-focus rounded-md py-1 font-medium transition-colors tabular-nums ${
                librarySubTab === 'uploads'
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('sidebar.sub.uploads')} ({userUploads.length})
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="sf-focus flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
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
              className="sf-focus flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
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

          {librarySubTab === 'uploads' ? (
            <div className="sf-scroll grid flex-1 grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start gap-2 overflow-y-auto p-3">
              {userUploads.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center">
                  <Upload className="mx-auto mb-2 h-5 w-5 text-slate-400" aria-hidden="true" />
                  <p className="text-xs font-medium text-slate-700">{t('sidebar.emptyUploadsTitle')}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {en
                      ? <>Upload SVG/PNG above, drag files, or paste with <b>Ctrl+V</b>. Everything stays saved in this browser!</>
                      : <>Envie SVG/PNG pelo botão acima, arraste arquivos ou cole com <b>Ctrl+V</b>. Tudo fica salvo neste navegador!</>}
                  </p>
                </div>
              ) : (
                userUploads.map((rec) => {
                  const thumbSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rec.svg)}`;
                  return (
                    <div
                      key={rec.assetId}
                      className="group relative flex flex-col rounded-xl border border-slate-200/90 bg-white p-2 transition-colors hover:border-teal-500 hover:shadow-[0_4px_12px_rgba(11,110,102,0.10)]"
                    >
                      <button
                        type="button"
                        onClick={() => insertSavedUserUpload(rec)}
                        title={`Clique para inserir “${rec.title}” na prancheta`}
                        className="sf-focus flex flex-col text-left"
                      >
                        <div className="relative flex h-[72px] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50/90 p-1.5">
                          <img
                            src={thumbSrc}
                            alt={rec.title}
                            className="max-h-14 max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                          />
                        </div>
                        <div className="mt-2 w-full truncate text-[11px] font-medium text-slate-800">{rec.title}</div>
                        <div className="mt-0.5 flex w-full items-center justify-between text-[9px] text-slate-500">
                          <span>Local</span>
                          <span className="rounded bg-slate-100 px-1 py-0.5 font-medium uppercase text-slate-600">
                            {rec.kind === 'image' ? 'PNG' : 'SVG'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSavedUserUpload(rec.assetId)}
                        aria-label={`Excluir upload ${rec.title}`}
                        title="Remover de Meus Uploads"
                        className="sf-focus absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-white/90 text-slate-400 opacity-0 shadow-sm ring-1 ring-slate-200 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <>
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="relative">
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
                placeholder={t('sidebar.searchPlaceholder')}
                className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-teal-600 focus:bg-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpar busca"
                  className="sf-focus absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1" aria-label={en ? 'Quick search terms' : 'Sugestões rápidas de busca'}>
              {(en ? QUICK_TERMS_EN : QUICK_TERMS_PT).map((term) => {
                const active = query.toLowerCase() === term;
                return (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(active ? '' : term)}
                    className={`sf-focus rounded-full px-2 py-0.5 text-[10px] font-medium capitalize transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
                    }`}
                  >
                    {term}
                  </button>
                );
              })}
            </div>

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

            <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-600">
              <input
                type="checkbox"
                checked={excludeShareAlike}
                onChange={(e) => setExcludeShareAlike(e.target.checked)}
                className="h-3 w-3 shrink-0 accent-teal-700"
              />
              <span>{t('sidebar.noShareAlike')}</span>
            </label>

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
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-[10px] font-medium text-slate-500 tabular-nums">
            <span>
              {loadingCatalog
                ? t('sidebar.searching')
                : `${catalogItems.length.toLocaleString(locale)} ${t('sidebar.ofItems')} ${catalogTotal.toLocaleString(locale)} ${t('sidebar.items')}`}
            </span>
            <span className="text-slate-400">{t('sidebar.clickToInsert')}</span>
          </div>

          <div
            ref={gridRef}
            onScroll={handleGridScroll}
            className="sf-scroll grid flex-1 grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start gap-2 overflow-y-auto px-3 pb-3"
          >
            {loadingCatalog && catalogItems.length === 0 &&
              Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-28 animate-pulse rounded-xl border border-slate-100 bg-slate-100/80" aria-hidden="true" />
              ))}

            {catalogItems.map((item) => (
              <button
                key={item.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-scirender-icon', JSON.stringify(item));
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => void addIconToCanvas(item)}
                title={`${item.titlePt}\n${item.source} · ${item.author} · ${item.license}`}
                className="sf-focus group relative flex cursor-grab flex-col rounded-xl border border-slate-200/90 bg-white p-2 text-left transition-[color,border-color,box-shadow] hover:border-teal-500 hover:shadow-[0_4px_12px_rgba(11,110,102,0.10)] active:cursor-grabbing"
              >
                <div className="relative flex h-[72px] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50/90 p-1.5">
                  <img
                    src={apiUrl(item.thumbnailUrl)}
                    alt={item.titleEn}
                    width={64}
                    height={64}
                    loading="lazy"
                    className="max-h-14 max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-teal-700 text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                  >
                    <Plus className="h-3 w-3" />
                  </span>
                </div>
                <div className="mt-2 w-full truncate text-[11px] font-medium text-slate-800">{item.titleEn}</div>
                <div className="mt-0.5 flex w-full items-center justify-between gap-1 text-[9px] text-slate-500">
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
            ))}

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
        <div className="sf-scroll flex-1 space-y-5 overflow-y-auto p-3.5 text-xs">
          {/* Ready Scientific Templates Gallery */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold text-slate-900">
                {en ? 'Scientific Templates' : 'Templates Científicos'} ({SCIENTIFIC_TEMPLATES.length + userTemplates.length})
              </h3>
            </div>

            {/* Save current figure as reusable local template */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveCurrentAsTemplate(newTplName.trim() || doc.document.title);
                setNewTplName('');
              }}
              className="flex gap-1.5 rounded-lg border border-teal-200 bg-teal-50/50 p-1.5"
            >
              <input
                type="text"
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder={en ? 'Save current as template…' : 'Salvar figura como template…'}
                className="sf-focus min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px]"
              />
              <button
                type="submit"
                className="sf-focus shrink-0 rounded bg-[#0b6e66] px-2 py-1 text-[10px] font-medium text-white hover:bg-[#085952]"
              >
                {en ? 'Save' : 'Salvar'}
              </button>
            </form>

            {/* Search templates */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder={en ? 'Search templates…' : 'Buscar templates…'}
                className="sf-focus w-full rounded-md border border-slate-200 bg-white py-1 pr-6 pl-7 text-[10px]"
              />
              {tplSearch && (
                <button
                  type="button"
                  onClick={() => setTplSearch('')}
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Category filter chips */}
            <div className="flex flex-wrap gap-1 text-[10px]">
              {(
                [
                  { id: 'all', label: en ? 'All' : 'Todos' },
                  { id: 'biologia', label: en ? 'Biology' : 'Biologia' },
                  { id: 'analitica', label: en ? 'Analytical' : 'Analítica' },
                  { id: 'ensaios', label: en ? 'Assays' : 'Ensaios' },
                  { id: 'editorial', label: 'Editorial' },
                  { id: 'mine', label: en ? `Mine (${userTemplates.length})` : `Meus (${userTemplates.length})` }
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setTplFilter(chip.id)}
                  className={`sf-focus rounded-full border px-2 py-0.5 font-medium transition-colors ${
                    tplFilter === chip.id
                      ? 'border-teal-500 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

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
                      onClick={() => openUserTemplate(tpl)}
                      className="sf-focus min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-semibold text-slate-900">{tpl.title}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {en ? 'Local template' : 'Template local'} · {tpl.panelCount}P · {tpl.nodeCount} {en ? 'items' : 'itens'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteUserTemplate(tpl.id)}
                      aria-label={en ? `Delete template ${tpl.title}` : `Remover template ${tpl.title}`}
                      className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Built-in scientific templates */}
            {tplFilter !== 'mine' && (
              <div className="space-y-1.5">
                {SCIENTIFIC_TEMPLATES.filter((tItem) => {
                  if (tplFilter !== 'all' && tItem.category !== tplFilter) return false;
                  const q = tplSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    tItem.namePt.toLowerCase().includes(q) ||
                    tItem.nameEn.toLowerCase().includes(q) ||
                    tItem.descPt.toLowerCase().includes(q) ||
                    tItem.descEn.toLowerCase().includes(q)
                  );
                }).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => loadScifigDocument(tpl.build())}
                    className="sf-focus flex w-full items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/40"
                  >
                    <span
                      className="mt-0.5 h-3 w-3 shrink-0 rounded-full ring-2 ring-black/5"
                      style={{ backgroundColor: tpl.accent }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900">
                        {en ? tpl.nameEn : tpl.namePt}
                      </div>
                      <div className="mt-0.5 text-[10px] leading-snug text-slate-500">
                        {en ? tpl.descEn : tpl.descPt}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {tplFilter === 'mine' && userTemplates.length === 0 && (
              <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-500">
                {en
                  ? 'No saved templates yet. Use the field above to save your current figure.'
                  : 'Nenhum template salvo ainda. Use o campo acima para salvar a figura atual.'}
              </p>
            )}
          </section>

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
            <h3 className="mb-2 text-[11px] font-semibold text-slate-900">
              {t('sidebar.activePanels')} ({doc.panels.length})
            </h3>
            {doc.panels.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-3 text-[11px] text-slate-500">
                {en ? 'Choose a layout above to create panels A, B, C.' : 'Escolha um layout acima para criar painéis A, B, C.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {doc.panels.map((panel) => (
                  <div
                    key={panel.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        {en ? `Panel ${panel.label}` : `Painel ${panel.label}`}
                      </span>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {Math.round(panel.width)}×{Math.round(panel.height)} px
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => duplicatePanelAction(panel.id)}
                        title={en ? 'Clones this panel and all its contents in the same relative position' : 'Clona este painel e todo o seu conteúdo na mesma posição relativa'}
                        className="sf-focus flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2 py-1 text-[10px] font-medium text-teal-800 transition-colors hover:bg-teal-50"
                      >
                        <CopyPlus className="h-3 w-3" aria-hidden="true" />
                        <span>{t('sidebar.duplicateStage')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePanelAction(panel.id)}
                        aria-label={en ? `Remove panel ${panel.label}` : `Remover painel ${panel.label}`}
                        className="sf-focus rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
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
              {reversedLayers.map((id) => {
                const node = doc.nodes[id];
                if (!node) return null;
                const selected = selectedNodeIds.includes(id);
                const isEditing = editingLayerId === id;
                return (
                  <div
                    key={id}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                      selected
                        ? 'border-teal-400 bg-teal-50/70'
                        : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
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
    </aside>
  );
}
