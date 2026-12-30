import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Atom,
  BarChart3,
  ChevronDown,
  Circle,
  CloudOff,
  Download,
  FileCheck2,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  FileText,
  GitBranch,
  Grid3X3,
  Hand,
  HardDrive,
  HelpCircle,
  KeyRound,
  Layers,
  MessageSquarePlus,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PanelTop,
  Plus,
  Redo2,
  Ruler,
  ScanLine,
  ScanSearch,
  ScanText,
  Search,
  Sparkles,
  Square,
  Table2,
  Type,
  Undo2,
  Wand2,
  Waves
} from 'lucide-react';
import { PATH_BRUSH_DEFAULTS, SCIENTIFIC_TEMPLATES, type PathBrushKind, type ScientificChartType } from '@scifig/editor-core';
import { HybridViewport } from './canvas/HybridViewport.js';
import { CommandPaletteModal } from './components/CommandPaletteModal.js';
import {
  FloatingQuickToolbar,
  getQuickToolbarStorageKey,
  loadQuickToolbarState,
  saveQuickToolbarState
} from './components/FloatingQuickToolbar.js';
import { ImageBgRemoverModal } from './components/ImageBgRemoverModal.js';
import { InspectorPanel } from './components/InspectorPanel.js';
import { LeftSidebar } from './components/LeftSidebar.js';
import { MobileStudioShell, type MobileSheetMode } from './components/MobileStudioShell.js';
import { NewFigureModal, SKIP_WELCOME_KEY } from './components/NewFigureModal.js';
import { PanelResizeHandle } from './components/PanelResizeHandle.js';
import { SciRenderLogo, SciRenderWordmark } from './components/SciRenderLogo.js';
import { ShortcutsModal } from './components/ShortcutsModal.js';
import { ToastHost } from './components/ToastHost.js';

// Code-split heavy on-demand studio modals for faster initial /editor load
const ChartBuilderModal = lazy(() =>
  import('./components/ChartBuilderModal.js').then((m) => ({ default: m.ChartBuilderModal }))
);
const FlowWizardModal = lazy(() =>
  import('./components/FlowWizardModal.js').then((m) => ({ default: m.FlowWizardModal }))
);
const ChemDrawQuickModal = lazy(() =>
  import('./components/ChemDrawQuickModal.js').then((m) => ({ default: m.ChemDrawQuickModal }))
);
const VisualSearchModal = lazy(() =>
  import('./components/VisualSearchModal.js').then((m) => ({ default: m.VisualSearchModal }))
);
const ExportModal = lazy(() =>
  import('./components/ExportModal.js').then((m) => ({ default: m.ExportModal }))
);
const ProjectsModal = lazy(() =>
  import('./components/ProjectsModal.js').then((m) => ({ default: m.ProjectsModal }))
);
const CaptionPreflightModal = lazy(() =>
  import('./components/CaptionPreflightModal.js').then((m) => ({ default: m.CaptionPreflightModal }))
);
const MicroplateModal = lazy(() =>
  import('./components/MicroplateModal.js').then((m) => ({ default: m.MicroplateModal }))
);
const LayoutPolishModal = lazy(() =>
  import('./components/LayoutPolishModal.js').then((m) => ({ default: m.LayoutPolishModal }))
);
const TextToDraftModal = lazy(() =>
  import('./components/TextToDraftModal.js').then((m) => ({ default: m.TextToDraftModal }))
);
const PlotDigitizerModal = lazy(() =>
  import('./components/PlotDigitizerModal.js').then((m) => ({ default: m.PlotDigitizerModal }))
);
const OcrSketchModal = lazy(() =>
  import('./components/OcrSketchModal.js').then((m) => ({ default: m.OcrSketchModal }))
);
const FontPickerModal = lazy(() =>
  import('./components/FontPickerModal.js').then((m) => ({ default: m.FontPickerModal }))
);
const ScientificElementsModal = lazy(() =>
  import('./components/ScientificElementsModal.js').then((m) => ({ default: m.ScientificElementsModal }))
);
const AiSvgStudioModal = lazy(() =>
  import('./components/AiSvgStudioModal.js').then((m) => ({ default: m.AiSvgStudioModal }))
);
const ByokSettingsModal = lazy(() =>
  import('./components/ByokSettingsModal.js').then((m) => ({ default: m.ByokSettingsModal }))
);
const ReplaceItemModal = lazy(() =>
  import('./components/ReplaceItemModal.js').then((m) => ({ default: m.ReplaceItemModal }))
);
import { getByokVaultSummaryLabel, useByokVault } from './lib/ai-client.js';
import { readScifigFile } from './export/exporters.js';
import { hydrateCustomFonts } from './lib/fonts.js';
import { LanguageToggle, useI18n } from './lib/i18n.js';
import { decodeSharePayloadFromHash, fetchSharedPayloadById } from './lib/share-link.js';
import { matchesShortcut, shortcutsEqual, useShortcuts } from './lib/shortcuts.js';
import { ThemeToggle } from './lib/theme.js';
import { processUploadedImageFile, processUploadedSvgFile } from './lib/upload-sanitizer.js';
import { useEditorStore } from './store/editor-store.js';

const LAYOUT_STORAGE_KEY = 'scifig-panel-layout-v1';
const DEFAULT_LIBRARY_WIDTH = 340;
const DEFAULT_INSPECTOR_WIDTH = 288;

interface PanelLayoutState {
  libraryWidth: number;
  inspectorWidth: number;
  libraryCollapsed: boolean;
  inspectorCollapsed: boolean;
  swapped: boolean;
}

const DEFAULT_LAYOUT: PanelLayoutState = {
  libraryWidth: DEFAULT_LIBRARY_WIDTH,
  inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
  libraryCollapsed: false,
  inspectorCollapsed: false,
  swapped: false
};

function clampWidth(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function isExternalFileDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types ?? []);
  if (
    types.includes('application/x-scirender-icon') ||
    types.includes('application/x-scifig-icon')
  ) {
    return false;
  }
  return types.includes('Files');
}

function loadLayout(): PanelLayoutState {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<PanelLayoutState>;
    return {
      libraryWidth: typeof parsed.libraryWidth === 'number' ? clampWidth(parsed.libraryWidth, 308, 620) : DEFAULT_LIBRARY_WIDTH,
      inspectorWidth: typeof parsed.inspectorWidth === 'number' ? clampWidth(parsed.inspectorWidth, 220, 520) : DEFAULT_INSPECTOR_WIDTH,
      libraryCollapsed: Boolean(parsed.libraryCollapsed),
      inspectorCollapsed: Boolean(parsed.inspectorCollapsed),
      swapped: Boolean(parsed.swapped)
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

interface AppProps {
  onBackToLanding?: () => void;
  initialTemplateId?: string | null;
}

export function App({ onBackToLanding, initialTemplateId }: AppProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const { shortcuts } = useShortcuts();
  const doc = useEditorStore((s) => s.doc);
  const savedProjectsCount = useEditorStore((s) => s.savedProjects.length);
  const history = useEditorStore((s) => s.history);
  const tool = useEditorStore((s) => s.tool);
  const activeBrushKind = useEditorStore((s) => s.activeBrushKind);
  const saveState = useEditorStore((s) => s.saveState);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const statusMessage = useEditorStore((s) => s.statusMessage);

  const hydrateWorkspace = useEditorStore((s) => s.hydrateWorkspace);
  const flushAutoSave = useEditorStore((s) => s.flushAutoSave);
  const loadScifigDocument = useEditorStore((s) => s.loadScifigDocument);
  const updateDocumentMeta = useEditorStore((s) => s.updateDocumentMeta);
  const fetchSources = useEditorStore((s) => s.fetchSources);
  const setTool = useEditorStore((s) => s.setTool);
  const setActiveBrushKind = useEditorStore((s) => s.setActiveBrushKind);
  const selectNode = useEditorStore((s) => s.selectNode);
  const selectAll = useEditorStore((s) => s.selectAll);
  const addShape = useEditorStore((s) => s.addShape);
  const addText = useEditorStore((s) => s.addText);
  const addDemoPathBrush = useEditorStore((s) => s.addDemoPathBrush);
  const addScaleBar = useEditorStore((s) => s.addScaleBar);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const copySelected = useEditorStore((s) => s.copySelected);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const copyStyleSelected = useEditorStore((s) => s.copyStyleSelected);
  const pasteStyleSelected = useEditorStore((s) => s.pasteStyleSelected);
  const nudgeSelection = useEditorStore((s) => s.nudgeSelection);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const ungroupSelected = useEditorStore((s) => s.ungroupSelected);
  const moveNodeOrder = useEditorStore((s) => s.moveNodeOrder);
  const toggleNodeSizeLock = useEditorStore((s) => s.toggleNodeSizeLock);
  const autoConnectNodes = useEditorStore((s) => s.autoConnectNodes);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setStatus = useEditorStore((s) => s.setStatus);
  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const bgEditor = useEditorStore((s) => s.bgEditor);
  const closeBgEditor = useEditorStore((s) => s.closeBgEditor);
  const keepOriginalFromBgEditor = useEditorStore((s) => s.keepOriginalFromBgEditor);
  const applyBgEditorResult = useEditorStore((s) => s.applyBgEditorResult);

  const [exportOpen, setExportOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [visualSearchOpen, setVisualSearchOpen] = useState(false);
  const [chartsOpen, setChartsOpen] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false);
  const [chemOpen, setChemOpen] = useState(false);
  const [arrowMenuOpen, setArrowMenuOpen] = useState(false);
  const arrowMenuRef = useRef<HTMLDivElement | null>(null);
  const arrowPressTimerRef = useRef<number | null>(null);
  const arrowLongPressedRef = useRef(false);
  const arrowOpenedAtRef = useRef(0);

  useEffect(() => {
    if (!arrowMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (arrowMenuRef.current && !arrowMenuRef.current.contains(e.target as Node)) {
        setArrowMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArrowMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [arrowMenuOpen]);
  const desktopCanvasWrapRef = useRef<HTMLDivElement | null>(null);
  const desktopQuickBarKey = getQuickToolbarStorageKey('desktop');
  const [desktopQuickBarOpen, setDesktopQuickBarOpen] = useState<boolean>(
    () => loadQuickToolbarState(desktopQuickBarKey, 'desktop').visibleDesktop
  );
  const toggleDesktopQuickBar = (next?: boolean) => {
    setDesktopQuickBarOpen((prev) => {
      const val = typeof next === 'boolean' ? next : !prev;
      const cur = loadQuickToolbarState(desktopQuickBarKey, 'desktop');
      saveQuickToolbarState(desktopQuickBarKey, { ...cur, visibleDesktop: val });
      return val;
    });
  };
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [plateOpen, setPlateOpen] = useState(false);
  const [polishOpen, setPolishOpen] = useState(false);
  const [textDraftOpen, setTextDraftOpen] = useState(false);
  const [svgStudioOpen, setSvgStudioOpen] = useState(false);
  const [svgStudioTab, setSvgStudioTab] = useState<'generate' | 'vectorize'>('generate');
  const [svgStudioPrefill, setSvgStudioPrefill] = useState<{
    prompt?: string;
    refDataUrl?: string | null;
    refFileName?: string | null;
  }>({});
  const [svgReplaceNodeId, setSvgReplaceNodeId] = useState<string | null>(null);
  const [replaceItemNodeId, setReplaceItemNodeId] = useState<string | null>(null);
  const [byokOpen, setByokOpen] = useState(false);
  const byokVault = useByokVault();
  const hasByokRoute = Object.values(byokVault.routes).some((t) => t !== 'site');
  const [digitizerOpen, setDigitizerOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [fontPickerNodeId, setFontPickerNodeId] = useState<string | null>(null);
  const [sciElemOpen, setSciElemOpen] = useState(false);
  const [sciElemTab, setSciElemTab] = useState<'table' | 'colorbar' | 'legend'>('table');
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [aiMenuPos, setAiMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [genMenuOpen, setGenMenuOpen] = useState(false);
  const [genMenuPos, setGenMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [chartImport, setChartImport] = useState<{ type: ScientificChartType; csv: string; title?: string } | null>(null);
  const [newFigureOpen, setNewFigureOpen] = useState(false);
  const [newFigureIsWelcome, setNewFigureIsWelcome] = useState(false);
  const [brushMenuOpen, setBrushMenuOpen] = useState(false);
  const [exportReport, setExportReport] = useState<string | null>(null);
  const [layout, setLayout] = useState<PanelLayoutState>(loadLayout);
  const [viewportW, setViewportW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1440));
  const [viewportH, setViewportH] = useState(() => (typeof window !== 'undefined' ? window.innerHeight : 900));
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>('none');
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const brushMenuRef = useRef<HTMLDivElement | null>(null);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);
  const genMenuRef = useRef<HTMLDivElement | null>(null);
  const scifigInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const appliedTemplateRef = useRef<string | null>(null);

  const isMobile = viewportW < 768 || (viewportH < 520 && viewportW < 960);
  const isLandscape = isMobile && viewportH < 520;
  const isTablet = !isMobile && viewportW < 1200;

  useEffect(() => {
    const onResize = () => {
      setViewportW(window.innerWidth);
      setViewportH(window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // On tablet/laptop widths (<1200px), keep canvas generous by collapsing sidebars automatically
  useEffect(() => {
    if (isTablet && !layout.libraryCollapsed && !layout.inspectorCollapsed) {
      setLayout((l) => ({
        ...l,
        libraryWidth: Math.max(308, Math.min(l.libraryWidth, 316)),
        inspectorCollapsed: true
      }));
    }
    if (!isMobile && viewportW < 920 && !layout.libraryCollapsed) {
      setLayout((l) => ({ ...l, libraryCollapsed: true, inspectorCollapsed: true }));
    }
  }, [isTablet, isMobile, viewportW]);

  // Close brush / AI / generators dropdowns on outside click or Escape
  useEffect(() => {
    if (!brushMenuOpen && !aiMenuOpen && !genMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (brushMenuRef.current && !brushMenuRef.current.contains(e.target as Node)) {
        setBrushMenuOpen(false);
      }
      if (aiMenuRef.current && !aiMenuRef.current.contains(e.target as Node)) {
        setAiMenuOpen(false);
      }
      if (genMenuRef.current && !genMenuRef.current.contains(e.target as Node)) {
        setGenMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBrushMenuOpen(false);
        setAiMenuOpen(false);
        setGenMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [brushMenuOpen, aiMenuOpen, genMenuOpen]);

  const importIncomingFile = async (file: File) => {
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.scifig') || lower.endsWith('.json')) {
        const loaded = await readScifigFile(file);
        loadScifigDocument(loaded);
        return;
      }
      if (lower.endsWith('.svg') || file.type === 'image/svg+xml') {
        const processed = await processUploadedSvgFile(file);
        addUserUpload(processed);
        return;
      }
      if (/\.(png|jpe?g|webp)$/.test(lower) || /^image\/(png|jpeg|webp)$/i.test(file.type)) {
        const processed = await processUploadedImageFile(file);
        const match = /href="(data:image\/[^"]+)"/.exec(processed.svg);
        addUserUpload(processed, match?.[1] ? { originalDataUrl: match[1] } : undefined);
        setStatus(
          en
            ? `Image “${processed.title}” added. Click it to remove or edit the background.`
            : `Imagem “${processed.title}” adicionada. Clique nela para remover ou editar o fundo.`
        );
        return;
      }
      setStatus(`Formato não suportado: ${file.name}. Use SVG, PNG, JPG, WebP ou .scifig.`);
    } catch (err) {
      setStatus(`Erro ao importar arquivo: ${String(err)}`);
    }
  };

  // Support Ctrl+V / Cmd+V paste for images & SVGs directly from clipboard
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const dt = e.clipboardData;
      if (!dt) return;
      const items = Array.from(dt.items);
      const fileItem = items.find(
        (it) => it.kind === 'file' && (it.type.startsWith('image/') || it.type === 'image/svg+xml')
      );
      if (fileItem) {
        const file = fileItem.getAsFile();
        if (file) {
          e.preventDefault();
          const named = file.name
            ? file
            : new File([file], `imagem-colada.${file.type.includes('svg') ? 'svg' : 'png'}`, {
                type: file.type || 'image/png'
              });
          void importIncomingFile(named);
          return;
        }
      }
      // Do not hijack Ctrl+V while typing in any input/textarea/select!
      const isEditableTarget =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable);
      if (isEditableTarget) return;

      // Also support Ctrl+V paste of internal copied nodes (including magnetic arrows!)
      if (useEditorStore.getState().clipboardNodes.length > 0 && !dt.types.includes('Files')) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      const text = dt.getData('text/plain').trim();
      if (text.startsWith('<svg') && text.includes('</svg>')) {
        e.preventDefault();
        const svgFile = new File([text], 'svg-colado.svg', { type: 'image/svg+xml' });
        void importIncomingFile(svgFile);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore storage quota errors
    }
  }, [layout]);

  useEffect(() => {
    void hydrateCustomFonts();
    void fetchSources();
    void hydrateWorkspace().then(async () => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const shareId = params.get('share');
        if (shareId) {
          const shared = await fetchSharedPayloadById(shareId);
          params.delete('share');
          const nextSearch = params.toString();
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
          );
          if (shared) {
            setNewFigureOpen(false);
            setTool('select');
            loadScifigDocument(shared.doc, shared.assets);
            setStatus(
              document.documentElement.lang === 'en'
                ? `Shared figure “${shared.doc.document.title}” loaded.`
                : `Figura compartilhada “${shared.doc.document.title}” aberta.`
            );
            return;
          }
          setStatus(
            document.documentElement.lang === 'en'
              ? 'Shared link not found or expired.'
              : 'Link compartilhado não encontrado ou expirado.'
          );
        }
        if (window.location.hash.startsWith('#fig=')) {
          const shared = await decodeSharePayloadFromHash(window.location.hash);
          if (shared) {
            setNewFigureOpen(false);
            setTool('select');
            loadScifigDocument(shared.doc, shared.assets);
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
            setStatus(
              document.documentElement.lang === 'en'
                ? `Shared figure “${shared.doc.document.title}” loaded locally.`
                : `Figura compartilhada “${shared.doc.document.title}” aberta localmente.`
            );
            return;
          }
        }
      }
      if (initialTemplateId && appliedTemplateRef.current !== initialTemplateId) {
        const match = SCIENTIFIC_TEMPLATES.find((tpl) => tpl.id === initialTemplateId);
        if (match) {
          appliedTemplateRef.current = initialTemplateId;
          loadScifigDocument(match.build());
          setStatus(
            document.documentElement.lang === 'en'
              ? `Template “${match.nameEn}” loaded.`
              : `Template “${match.namePt}” carregado.`
          );
          return;
        }
      }
      try {
        const skip = localStorage.getItem(SKIP_WELCOME_KEY) === '1';
        if (!skip) {
          setNewFigureIsWelcome(true);
          setNewFigureOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    });
  }, [fetchSources, hydrateWorkspace, initialTemplateId, loadScifigDocument]);

  // Flush any pending autosave when closing or reloading the tab
  useEffect(() => {
    const onUnload = () => {
      void flushAutoSave();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [flushAutoSave]);

  // Allow Left Rail quick search & AI Visual Search buttons to open modals
  useEffect(() => {
    const onOpenPalette = () => setPaletteOpen(true);
    const onOpenVisual = () => setVisualSearchOpen(true);
    const onOpenCharts = () => setChartsOpen(true);
    const onOpenFlow = () => setFlowOpen(true);
    const onOpenChem = () => setChemOpen(true);
    const onOpenPreflight = () => setPreflightOpen(true);
    const onOpenPlate = () => setPlateOpen(true);
    const onOpenPolish = () => setPolishOpen(true);
    const onOpenTextDraft = () => setTextDraftOpen(true);
    const onOpenSvgStudio = (e: Event) => {
      const ce = e as CustomEvent<{
        replaceNodeId?: string;
        initialTab?: 'generate' | 'vectorize';
        initialPrompt?: string;
        initialRefDataUrl?: string | null;
        initialRefFileName?: string | null;
      } | undefined>;
      setSvgReplaceNodeId(ce.detail?.replaceNodeId ?? null);
      setSvgStudioTab(ce.detail?.initialTab ?? 'generate');
      setSvgStudioPrefill({
        prompt: ce.detail?.initialPrompt,
        refDataUrl: ce.detail?.initialRefDataUrl ?? null,
        refFileName: ce.detail?.initialRefFileName ?? null
      });
      setSvgStudioOpen(true);
    };
    const onOpenReplaceItem = (e: Event) => {
      const ce = e as CustomEvent<{ nodeId?: string } | undefined>;
      if (ce.detail?.nodeId) setReplaceItemNodeId(ce.detail.nodeId);
    };
    const onOpenByok = () => setByokOpen(true);
    const onOpenDigitizer = () => setDigitizerOpen(true);
    const onOpenOcr = () => setOcrOpen(true);
    const onOpenFontPicker = (e: Event) => {
      const ce = e as CustomEvent<{ nodeId?: string }>;
      setFontPickerNodeId(ce.detail?.nodeId ?? null);
      setFontPickerOpen(true);
    };
    const onOpenSciElem = (e: Event) => {
      const ce = e as CustomEvent<{ tab?: 'table' | 'colorbar' | 'legend' }>;
      setSciElemTab(ce.detail?.tab ?? 'table');
      setSciElemOpen(true);
    };
    const onOpenMobileInspector = () => setMobileSheet('inspector');
    window.addEventListener('scirender:open-palette', onOpenPalette);
    window.addEventListener('scirender:open-visual-search', onOpenVisual);
    window.addEventListener('scirender:open-charts', onOpenCharts);
    window.addEventListener('scirender:open-flow-wizard', onOpenFlow);
    window.addEventListener('scirender:open-chem', onOpenChem);
    window.addEventListener('scirender:open-preflight', onOpenPreflight);
    window.addEventListener('scirender:open-microplate', onOpenPlate);
    window.addEventListener('scirender:open-polish', onOpenPolish);
    window.addEventListener('scirender:open-text-draft', onOpenTextDraft);
    window.addEventListener('scirender:open-svg-studio', onOpenSvgStudio);
    window.addEventListener('scirender:open-replace-item', onOpenReplaceItem);
    window.addEventListener('scirender:open-byok', onOpenByok);
    window.addEventListener('scirender:open-digitizer', onOpenDigitizer);
    window.addEventListener('scirender:open-ocr', onOpenOcr);
    window.addEventListener('scirender:open-font-picker', onOpenFontPicker);
    window.addEventListener('scirender:open-sci-elements', onOpenSciElem);
    window.addEventListener('scirender:open-mobile-inspector', onOpenMobileInspector);
    return () => {
      window.removeEventListener('scirender:open-palette', onOpenPalette);
      window.removeEventListener('scirender:open-visual-search', onOpenVisual);
      window.removeEventListener('scirender:open-charts', onOpenCharts);
      window.removeEventListener('scirender:open-flow-wizard', onOpenFlow);
      window.removeEventListener('scirender:open-chem', onOpenChem);
      window.removeEventListener('scirender:open-preflight', onOpenPreflight);
      window.removeEventListener('scirender:open-microplate', onOpenPlate);
      window.removeEventListener('scirender:open-polish', onOpenPolish);
      window.removeEventListener('scirender:open-text-draft', onOpenTextDraft);
      window.removeEventListener('scirender:open-svg-studio', onOpenSvgStudio);
      window.removeEventListener('scirender:open-replace-item', onOpenReplaceItem);
      window.removeEventListener('scirender:open-byok', onOpenByok);
      window.removeEventListener('scirender:open-digitizer', onOpenDigitizer);
      window.removeEventListener('scirender:open-ocr', onOpenOcr);
      window.removeEventListener('scirender:open-font-picker', onOpenFontPicker);
      window.removeEventListener('scirender:open-sci-elements', onOpenSciElem);
      window.removeEventListener('scirender:open-mobile-inspector', onOpenMobileInspector);
    };
  }, []);

  // Global customizable keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const isEditable =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable);

      if (matchesShortcut(e, shortcuts.commandPalette) && (!isEditable || mod)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (exportOpen || projectsOpen || newFigureOpen || shortcutsOpen || paletteOpen || visualSearchOpen || chartsOpen || flowOpen || chemOpen || preflightOpen || plateOpen || polishOpen || textDraftOpen || svgStudioOpen || replaceItemNodeId || byokOpen || digitizerOpen || ocrOpen || fontPickerOpen || sciElemOpen || bgEditor?.open) {
        return;
      }
      if (isEditable) {
        return;
      }
      const isCustomBound = (combo: string) =>
        Object.values(shortcuts).some((v) => shortcutsEqual(v, combo));

      if (matchesShortcut(e, shortcuts.toggleSizeLock)) {
        e.preventDefault();
        toggleNodeSizeLock();
      } else if (matchesShortcut(e, shortcuts.saveNow)) {
        e.preventDefault();
        void flushAutoSave().then(() =>
          setStatus(en ? 'Saved locally in this browser.' : 'Salvo localmente neste navegador.')
        );
      } else if (matchesShortcut(e, shortcuts.selectAll)) {
        e.preventDefault();
        selectAll();
      } else if (matchesShortcut(e, shortcuts.fitScreen)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('scirender:fit'));
      } else if (matchesShortcut(e, shortcuts.zoom100)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('scirender:zoom-100'));
      } else if (matchesShortcut(e, shortcuts.undo)) {
        e.preventDefault();
        undo();
      } else if (
        matchesShortcut(e, shortcuts.redo) ||
        (mod && key === 'z' && e.shiftKey && !isCustomBound('Ctrl+Shift+z'))
      ) {
        e.preventDefault();
        redo();
      } else if (matchesShortcut(e, shortcuts.copyStyle)) {
        e.preventDefault();
        copyStyleSelected();
      } else if (matchesShortcut(e, shortcuts.pasteStyle)) {
        e.preventDefault();
        pasteStyleSelected();
      } else if (matchesShortcut(e, shortcuts.copy)) {
        if (useEditorStore.getState().selectedNodeIds.length > 0) {
          copySelected();
        }
      } else if (
        !shortcutsEqual(shortcuts.paste, 'Ctrl+v') &&
        matchesShortcut(e, shortcuts.paste)
      ) {
        if (useEditorStore.getState().clipboardNodes.length > 0) {
          e.preventDefault();
          pasteClipboard();
        }
      } else if (matchesShortcut(e, shortcuts.duplicate)) {
        e.preventDefault();
        duplicateSelected();
      } else if (matchesShortcut(e, shortcuts.ungroup)) {
        e.preventDefault();
        ungroupSelected();
      } else if (matchesShortcut(e, shortcuts.group)) {
        e.preventDefault();
        groupSelected();
      } else if (e.key === 'Escape') {
        if (mobileSheet !== 'none') setMobileSheet('none');
        else if (tool !== 'select') setTool('select');
        else selectNode(null);
      } else if (matchesShortcut(e, shortcuts.openShortcuts)) {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (matchesShortcut(e, shortcuts.sendBackward) || matchesShortcut(e, shortcuts.bringForward)) {
        const selId = useEditorStore.getState().selectedNodeId;
        if (selId) {
          e.preventDefault();
          moveNodeOrder(selId, matchesShortcut(e, shortcuts.bringForward) ? 'up' : 'down');
        }
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (useEditorStore.getState().selectedNodeIds.length > 0 || useEditorStore.getState().activeEndpoint) {
          e.preventDefault();
          nudgeSelection(dx, dy);
        }
      } else if (matchesShortcut(e, shortcuts.toolSelect)) {
        setTool('select');
      } else if (matchesShortcut(e, shortcuts.toolHand)) {
        setTool('pan');
      } else if (matchesShortcut(e, shortcuts.toolText)) {
        setTool('text');
      } else if (
        matchesShortcut(e, shortcuts.deleteSelected) ||
        (!mod && key === 'backspace' && shortcutsEqual(shortcuts.deleteSelected, 'Delete') && !isCustomBound('Backspace'))
      ) {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    shortcuts,
    toggleNodeSizeLock,
    pasteClipboard,
    exportOpen,
    projectsOpen,
    newFigureOpen,
    shortcutsOpen,
    paletteOpen,
    visualSearchOpen,
    chartsOpen,
    flowOpen,
    chemOpen,
    preflightOpen,
    plateOpen,
    polishOpen,
    textDraftOpen,
    svgStudioOpen,
    replaceItemNodeId,
    byokOpen,
    digitizerOpen,
    ocrOpen,
    fontPickerOpen,
    bgEditor?.open,
    mobileSheet,
    tool,
    en,
    flushAutoSave,
    setStatus,
    selectAll,
    selectNode,
    undo,
    redo,
    copySelected,
    copyStyleSelected,
    pasteStyleSelected,
    duplicateSelected,
    nudgeSelection,
    groupSelected,
    ungroupSelected,
    moveNodeOrder,
    setTool,
    deleteSelected
  ]);

  const handleOpenScifig = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await readScifigFile(file);
      loadScifigDocument(loaded);
    } catch (err) {
      setStatus(`Arquivo .scifig inválido: ${String(err)}`);
    }
  };

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#eef2f5] text-slate-900"
      onDragEnter={(e) => {
        if (!isExternalFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragOver(true);
      }}
      onDragOver={(e) => {
        if (!isExternalFileDrag(e.dataTransfer)) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          dragDepthRef.current = 0;
          setDragOver(false);
          return;
        }
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragOver(false);
      }}
      onDragEnd={() => {
        dragDepthRef.current = 0;
        setDragOver(false);
      }}
      onDrop={(e) => {
        dragDepthRef.current = 0;
        setDragOver(false);
        if (!isExternalFileDrag(e.dataTransfer) || !e.dataTransfer.files?.length) return;
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) void importIncomingFile(file);
      }}
    >
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-teal-950/35 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-teal-400 bg-white/95 px-8 py-6 text-center shadow-2xl">
            <p className="text-sm font-semibold text-teal-900">
              {t('drop.title')}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {t('drop.subtitle')}
            </p>
          </div>
        </div>
      )}
      {/* Zone 1: Top Studio Bar (compact native header on smartphones; desktop untouched) */}
      <header
        className={`sf-safe-t sf-safe-x relative z-40 flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-white px-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:gap-2 sm:px-3 ${
          isLandscape ? 'h-10' : isMobile ? 'h-12' : 'h-13'
        }`}
      >
        {/* Left: Logo + Editable Title */}
        <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onBackToLanding}
            title={en ? 'Back to home' : 'Voltar para a página inicial'}
            className="sf-focus flex shrink-0 items-center gap-1.5 rounded-md p-0.5 hover:bg-slate-50"
          >
            <SciRenderLogo size={26} />
            <span className="hidden lg:inline-flex">
              <SciRenderWordmark size="sm" />
            </span>
          </button>

          <div className="hidden h-5 w-px bg-slate-200 lg:block" aria-hidden="true" />

          <div className="hidden min-w-0 items-center lg:flex">
            <label htmlFor="doc-title-input" className="sr-only">
              {en ? 'Figure title' : 'Título da figura'}
            </label>
            <input
              id="doc-title-input"
              type="text"
              value={doc.document.title}
              onChange={(e) => updateDocumentMeta({ title: e.target.value })}
              className="sf-focus w-24 truncate rounded-md border border-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-900 hover:border-slate-200 focus:border-teal-500 focus:bg-white 2xl:w-44"
            />
          </div>
        </div>

        {/* Center: Primary Scientific Drawing Tools (desktop & tablet; phones use native bottom + hub) */}
        <div
          role="toolbar"
          aria-label={en ? 'Creation tools' : 'Ferramentas de criação'}
          className={`${isMobile ? 'hidden' : 'sf-scroll hidden min-w-0 shrink items-center gap-1 overflow-x-auto md:flex'}`}
        >
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setTool('select')}
              aria-label={locale === 'en' ? 'Select (V)' : 'Selecionar (V)'}
              aria-pressed={tool === 'select'}
              title={locale === 'en' ? 'Select and move (V)' : 'Selecionar e mover (V)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                tool === 'select' ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setTool('pan')}
              aria-label={locale === 'en' ? 'Pan canvas (H or Space)' : 'Mover canvas (H ou Espaço)'}
              aria-pressed={tool === 'pan'}
              title={locale === 'en' ? 'Pan canvas (H or Space)' : 'Mover canvas (H ou Espaço)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                tool === 'pan' ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => addShape('roundedRect')}
              aria-label={locale === 'en' ? 'Add rectangle' : 'Adicionar retângulo'}
              title={locale === 'en' ? 'Rounded rectangle' : 'Retângulo arredondado'}
              className="sf-focus flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-teal-800"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => addShape('ellipse')}
              aria-label={locale === 'en' ? 'Add ellipse or cell' : 'Adicionar elipse ou célula'}
              title={locale === 'en' ? 'Ellipse / cell' : 'Elipse / célula'}
              className="sf-focus flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-teal-800"
            >
              <Circle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => addText('H_{2}O → Ca^{2+}')}
              aria-label={locale === 'en' ? 'Add scientific text' : 'Adicionar texto científico'}
              title={locale === 'en' ? 'Scientific text (supports H_{2}O and Ca^{2+})' : 'Texto científico (suporta H_{2}O e Ca^{2+})'}
              className="sf-focus flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-teal-800"
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <div
              ref={arrowMenuRef}
              className={`relative flex items-center rounded-md transition-colors ${
                tool === 'connector' || arrowMenuOpen
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-400'
                  : 'text-slate-600 hover:bg-white hover:text-teal-800'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (arrowLongPressedRef.current || Date.now() - arrowOpenedAtRef.current < 650) {
                    arrowLongPressedRef.current = false;
                    return;
                  }
                  setTool(tool === 'connector' ? 'select' : 'connector');
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  arrowOpenedAtRef.current = Date.now();
                  setArrowMenuOpen(true);
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  arrowLongPressedRef.current = false;
                  if (arrowPressTimerRef.current) window.clearTimeout(arrowPressTimerRef.current);
                  arrowPressTimerRef.current = window.setTimeout(() => {
                    arrowLongPressedRef.current = true;
                    arrowOpenedAtRef.current = Date.now();
                    setArrowMenuOpen(true);
                  }, 380);
                }}
                style={{ WebkitTouchCallout: 'none', userSelect: 'none' }}
                onPointerUp={() => {
                  if (arrowPressTimerRef.current) {
                    window.clearTimeout(arrowPressTimerRef.current);
                    arrowPressTimerRef.current = null;
                  }
                }}
                onPointerLeave={() => {
                  if (arrowPressTimerRef.current) {
                    window.clearTimeout(arrowPressTimerRef.current);
                    arrowPressTimerRef.current = null;
                  }
                }}
                aria-label={
                  locale === 'en'
                    ? 'Magnetic arrow (click to draw, hold or right-click for auto-connect options)'
                    : 'Seta magnética (clique p/ desenhar, segure ou botão direito p/ auto-conectar)'
                }
                aria-pressed={tool === 'connector'}
                aria-haspopup="menu"
                aria-expanded={arrowMenuOpen}
                title={
                  locale === 'en'
                    ? 'Arrow · Hold or right-click for auto-connect (horizontal, vertical, circular…)'
                    : 'Seta · Segure ou botão direito p/ auto-conectar SVGs (horizontal, vertical, circular…)'
                }
                className="sf-focus flex h-7 w-6 items-center justify-center rounded-l-md pl-1"
              >
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setArrowMenuOpen((v) => !v)}
                aria-label={locale === 'en' ? 'More arrow & auto-connect options' : 'Mais opções de seta e auto-conexão'}
                title={locale === 'en' ? 'Auto-connect arrows (horizontal, vertical, circular…)' : 'Auto-conectar setas (horizontal, vertical, circular…)'}
                aria-expanded={arrowMenuOpen}
                className="sf-focus flex h-7 w-3.5 items-center justify-center rounded-r-md pr-0.5 text-current opacity-70 hover:opacity-100"
              >
                <ChevronDown className="h-2.5 w-2.5 stroke-[2.5]" aria-hidden="true" />
              </button>

              {arrowMenuOpen && (
                <div
                  role="menu"
                  aria-label={locale === 'en' ? 'Auto-connect arrows' : 'Conectar setas automaticamente'}
                  className="fixed top-[50px] left-1/2 z-50 w-60 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl md:left-auto md:translate-x-0"
                  style={{
                    left: arrowMenuRef.current
                      ? Math.max(8, Math.min(window.innerWidth - 248, arrowMenuRef.current.getBoundingClientRect().left))
                      : undefined
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setTool('connector');
                      setArrowMenuOpen(false);
                    }}
                    className="sf-focus flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <ArrowRight className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    <span>{en ? 'Draw manual arrow' : 'Desenhar seta manual'}</span>
                  </button>
                  <div className="my-1 h-px bg-slate-100" />
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {en ? 'Auto-connect SVGs / items' : 'Auto-conectar SVGs / itens'}
                  </div>
                  {(
                    [
                      { id: 'horizontal' as const, icon: '→', pt: 'Horizontal (esq. → dir.)', en: 'Horizontal (left → right)' },
                      { id: 'vertical' as const, icon: '↓', pt: 'Vertical (cima → baixo)', en: 'Vertical (top → bottom)' },
                      { id: 'snake' as const, icon: '↳', pt: '2 linhas (Serpente)', en: '2 rows (Snake)' },
                      { id: 'circular' as const, icon: '↻', pt: 'Circular (Ciclo fechado)', en: 'Circular (Closed loop)' },
                      { id: 'order' as const, icon: '⛓', pt: 'Ordem de inserção / seleção', en: 'Insertion / selection order' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        autoConnectNodes(opt.id);
                        setArrowMenuOpen(false);
                      }}
                      className="sf-focus flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                    >
                      <span className="w-4 text-center font-mono text-xs text-teal-700">{opt.icon}</span>
                      <span>{en ? opt.en : opt.pt}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div ref={brushMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setBrushMenuOpen((v) => !v)}
                aria-label={locale === 'en' ? 'Scientific path brushes' : 'Pincéis científicos paramétricos'}
                aria-expanded={brushMenuOpen}
                title={locale === 'en' ? 'Path brushes (membrane, DNA, RNA, vessel, chain)' : 'Pincéis paramétricos (membrana, DNA, RNA, vaso, cadeia)'}
                className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                  tool === 'pathBrush' || brushMenuOpen
                    ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-400'
                    : 'text-slate-600 hover:bg-white hover:text-teal-800'
                }`}
              >
                <Waves className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {brushMenuOpen && (
                <div className="absolute top-9 left-0 z-40 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {locale === 'en' ? 'Scientific Path Brushes' : 'Pincéis Científicos'}
                  </div>
                  {(Object.keys(PATH_BRUSH_DEFAULTS) as PathBrushKind[]).map((k) => {
                    const def = PATH_BRUSH_DEFAULTS[k];
                    const active = tool === 'pathBrush' && activeBrushKind === k;
                    return (
                      <div key={k} className="flex items-center gap-1 rounded-lg px-1 py-0.5 hover:bg-slate-50">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBrushKind(k);
                            setTool('pathBrush');
                            setBrushMenuOpen(false);
                          }}
                          className={`sf-focus flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left text-[11px] ${
                            active ? 'font-semibold text-teal-800' : 'text-slate-700'
                          }`}
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: def.fill, borderColor: def.stroke, borderWidth: 1.5 }}
                          />
                          <span className="truncate">{locale === 'en' ? def.labelEn : def.labelPt}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            addDemoPathBrush(k);
                            setBrushMenuOpen(false);
                          }}
                          title={locale === 'en' ? 'Insert ready curve' : 'Inserir exemplo pronto'}
                          className="sf-focus shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-medium text-slate-600 hover:border-teal-400 hover:text-teal-800"
                        >
                          {locale === 'en' ? '+ Insert' : '+ Inserir'}
                        </button>
                      </div>
                    );
                  })}
                  <div className="mt-1 border-t border-slate-100 px-2 pt-1.5 pb-0.5 text-[9px] text-slate-400">
                    {locale === 'en'
                      ? 'Click a brush to draw freely on the canvas.'
                      : 'Clique no pincel para desenhar livremente no canvas.'}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={addScaleBar}
              aria-label={locale === 'en' ? 'Add scale bar' : 'Adicionar barra de escala'}
              title={locale === 'en' ? 'Scale bar (10 µm)' : 'Barra de escala (10 µm)'}
              className="sf-focus flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-teal-800"
            >
              <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {/* Grouped Scientific Generators dropdown (replaces 4 cluttered icons) */}
            <div ref={genMenuRef} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setGenMenuPos({
                    top: rect.bottom + 6,
                    left: Math.max(8, Math.min(window.innerWidth - 268, rect.left))
                  });
                  setGenMenuOpen((v) => !v);
                  setAiMenuOpen(false);
                }}
                aria-expanded={genMenuOpen}
                aria-label={en ? 'Insert scientific generators' : 'Inserir geradores científicos'}
                title={en ? 'Charts, Flowcharts, 2D Molecules, Microplates & Visual Search' : 'Gráficos, Fluxograma, Moléculas 2D, Microplaca e Busca Visual'}
                className={`sf-focus flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold transition-colors ${
                  genMenuOpen
                    ? 'bg-slate-200/80 text-slate-900 ring-1 ring-slate-300'
                    : 'text-slate-700 hover:bg-white hover:text-teal-800'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden 2xl:inline">{en ? 'Insert' : 'Gerar'}</span>
              </button>
              {genMenuOpen && genMenuPos && (
                <div
                  style={{ top: genMenuPos.top, left: genMenuPos.left }}
                  className="fixed z-50 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_14px_38px_rgba(15,23,42,0.18)]"
                >
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {en ? 'Scientific Generators' : 'Geradores Científicos'}
                  </div>
                  {(
                    [
                      { label: en ? 'Charts (CSV / R²)' : 'Gráficos (CSV / R²)', sub: en ? 'Bar, HPLC curve, Boxplot' : 'Barras, curva HPLC, boxplot', Icon: BarChart3, run: () => setChartsOpen(true) },
                      { label: en ? 'Protocol Flowchart' : 'Fluxograma de protocolo', sub: en ? 'Text → magnetic arrows' : 'Texto → setas magnéticas', Icon: GitBranch, run: () => setFlowOpen(true) },
                      { label: en ? '2D Molecules (ChEMBL)' : 'Moléculas 2D (ChEMBL)', sub: en ? 'Free 2.4M+ chemical structures' : 'Estruturas químicas gratuitas', Icon: Atom, run: () => setChemOpen(true) },
                      { label: en ? 'Microplate (6–96 wells)' : 'Microplaca (6–96 poços)', sub: en ? 'ELISA, IC50 & serial dilution' : 'ELISA, IC50 e diluição seriada', Icon: Grid3X3, run: () => setPlateOpen(true) },
                      { label: en ? 'Table / Colorbar / Legend' : 'Tabela / Colorbar / Legenda', sub: en ? 'Booktabs, colormaps & vector legend' : 'Tabelas, escalas de cor e legendas', Icon: Table2, run: () => { setSciElemTab('table'); setSciElemOpen(true); } }
                    ] as const
                  ).map(({ label, sub, Icon, run }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setGenMenuOpen(false);
                        run();
                      }}
                      className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-teal-50"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold text-slate-900">{label}</div>
                        <div className="truncate text-[9px] text-slate-500">{sub}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div ref={aiMenuRef} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setAiMenuPos({
                    top: rect.bottom + 6,
                    left: Math.max(8, Math.min(window.innerWidth - 268, rect.left))
                  });
                  setAiMenuOpen((v) => !v);
                  setGenMenuOpen(false);
                }}
                aria-expanded={aiMenuOpen}
                aria-label={en ? 'Smart & Local AI Tools' : 'Ferramentas inteligentes e IA local'}
                title={en ? 'Smart & Local AI Tools (0 MB instant + optional on-demand)' : 'Recursos inteligentes e IA local gratuita'}
                className={`sf-focus flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold transition-colors ${
                  aiMenuOpen
                    ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-300'
                    : 'text-teal-700 hover:bg-white hover:text-teal-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden 2xl:inline">{en ? 'AI' : 'IA'}</span>
              </button>
              {aiMenuOpen && aiMenuPos && (
                <div
                  style={{ top: aiMenuPos.top, left: Math.max(8, Math.min(window.innerWidth - 304, aiMenuPos.left)) }}
                  className="fixed z-50 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_14px_38px_rgba(15,23,42,0.18)]"
                >
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                    {en ? 'Local + Optional Online AI' : 'Local + IA Online opcional'}
                  </div>
                  {(
                    [
                      { label: en ? 'Photo Visual Search' : 'Busca visual por foto', sub: en ? 'SigLIP local or Cloud AI' : 'SigLIP local ou IA online', badge: en ? 'LOCAL+CLOUD' : 'LOCAL+ONLINE', Icon: ScanSearch, run: () => setVisualSearchOpen(true) },
                      { label: en ? 'Text → Figure draft' : 'Texto → Rascunho de figura', sub: en ? '0 MB parser or Cloud AI' : 'Parser 0 MB ou IA online', badge: en ? 'LOCAL+CLOUD' : 'LOCAL+ONLINE', Icon: FileText, run: () => setTextDraftOpen(true) },
                      { label: en ? 'SVG Studio' : 'Estúdio SVG', sub: en ? '0 MB vectorizer or Cloud AI' : 'Vetorizador 0 MB ou IA online', badge: en ? 'LOCAL+CLOUD' : 'LOCAL+ONLINE', Icon: Wand2, run: () => setSvgStudioOpen(true) },
                      { label: en ? 'Scientific OCR' : 'OCR Científico', sub: en ? 'Tesseract (~10–14 MB) or Cloud AI' : 'Tesseract (~10–14 MB) ou IA online', badge: en ? 'LOCAL+CLOUD' : 'LOCAL+ONLINE', Icon: ScanText, run: () => setOcrOpen(true) }
                    ] as const
                  ).map(({ label, sub, badge, Icon, run }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setAiMenuOpen(false);
                        run();
                      }}
                      className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-sky-50/70"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[11px] font-semibold text-slate-900">{label}</span>
                          <span className="shrink-0 rounded bg-sky-100 px-1 py-0.5 text-[7.5px] font-bold tracking-wide text-sky-800">
                            {badge}
                          </span>
                        </div>
                        <div className="truncate text-[9px] text-slate-500">{sub}</div>
                      </div>
                    </button>
                  ))}

                  <div className="mt-1 border-t border-slate-100 px-2 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                    {en ? '100% Local (Never leaves browser)' : '100% Local (não sai do navegador)'}
                  </div>
                  {(
                    [
                      { label: en ? 'Polish layout' : 'Polir layout', sub: en ? 'Fix overlaps & alignment' : 'Corrigir sobreposição e alinhar', Icon: Sparkles, run: () => setPolishOpen(true) },
                      { label: en ? 'Plot Digitizer' : 'Digitalizar gráfico', sub: en ? 'PNG/JPG curve → CSV/SVG' : 'Imagem PNG/JPG → CSV/SVG', Icon: ScanLine, run: () => setDigitizerOpen(true) }
                    ] as const
                  ).map(({ label, sub, Icon, run }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setAiMenuOpen(false);
                        run();
                      }}
                      className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-emerald-50/70"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[11px] font-semibold text-slate-900">{label}</span>
                          <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.5 text-[7.5px] font-bold tracking-wide text-emerald-800">
                            LOCAL
                          </span>
                        </div>
                        <div className="truncate text-[9px] text-slate-500">{sub}</div>
                      </div>
                    </button>
                  ))}
                  <div className="mt-1 border-t border-slate-100 px-1.5 pt-1.5 pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAiMenuOpen(false);
                        setByokOpen(true);
                      }}
                      className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-teal-50"
                    >
                      <KeyRound className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold text-slate-900">
                          {en ? 'My API (BYOK)' : 'Minha API (BYOK)'}
                        </div>
                        <div className="mt-0.5">
                          <span
                            className={`inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${
                              hasByokRoute
                                ? 'border-teal-300 bg-teal-50 text-teal-900'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${hasByokRoute ? 'bg-teal-600' : 'bg-slate-400'}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{getByokVaultSummaryLabel(byokVault, en)}</span>
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setTool(tool === 'comment' ? 'select' : 'comment')}
              aria-label={locale === 'en' ? 'Drop review note pin' : 'Fixar nota de revisão'}
              aria-pressed={tool === 'comment'}
              title={locale === 'en' ? 'Review notes (click canvas to pin)' : 'Notas de revisão (clique no canvas para fixar)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                tool === 'comment'
                  ? 'bg-amber-50 text-amber-700 shadow-xs ring-1 ring-amber-400'
                  : 'text-slate-600 hover:bg-white hover:text-teal-800'
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={undo}
              disabled={history.undoCount === 0}
              aria-label={locale === 'en' ? 'Undo (Ctrl+Z)' : 'Voltar / Desfazer (Ctrl+Z)'}
              title={locale === 'en' ? `Undo (Ctrl+Z) · ${history.undoCount}` : `Voltar / Desfazer (Ctrl+Z) · ${history.undoCount}`}
              className="sf-focus flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-slate-700 hover:bg-white hover:text-teal-700 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">{locale === 'en' ? 'Undo' : 'Voltar'}</span>
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={history.redoCount === 0}
              aria-label={locale === 'en' ? 'Redo (Ctrl+Y)' : 'Avançar / Refazer (Ctrl+Y)'}
              title={locale === 'en' ? `Redo (Ctrl+Y) · ${history.redoCount}` : `Avançar / Refazer (Ctrl+Y) · ${history.redoCount}`}
              className="sf-focus flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-slate-700 hover:bg-white hover:text-teal-700 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">{locale === 'en' ? 'Redo' : 'Avançar'}</span>
            </button>
          </div>
        </div>

        {/* Right: File Actions + Panel Controls + Help + Export (clean minimal row on smartphones) */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {isMobile && (
            <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={undo}
                disabled={history.undoCount === 0}
                aria-label={en ? 'Undo' : 'Desfazer'}
                className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={history.redoCount === 0}
                aria-label={en ? 'Redo' : 'Refazer'}
                className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {!isMobile && (
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setLayout((l) => ({ ...l, libraryCollapsed: !l.libraryCollapsed }))}
              aria-label={t('topbar.toggleLibrary')}
              aria-pressed={!layout.libraryCollapsed}
              title={t('topbar.toggleLibrary')}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                !layout.libraryCollapsed
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setLayout((l) => ({ ...l, swapped: !l.swapped }))}
              aria-label={en ? 'Swap sidebars position' : 'Inverter posição dos painéis laterais'}
              aria-pressed={layout.swapped}
              title={en ? 'Swap Library ↔ Inspector' : 'Mover / inverter lados dos painéis (Biblioteca ↔ Inspetor)'}
              className={`sf-focus hidden h-7 w-7 items-center justify-center rounded-md lg:flex ${
                layout.swapped ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200' : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setLayout((l) => ({ ...l, inspectorCollapsed: !l.inspectorCollapsed }))}
              aria-label={t('topbar.toggleInspector')}
              aria-pressed={!layout.inspectorCollapsed}
              title={t('topbar.toggleInspector')}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                !layout.inspectorCollapsed
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => toggleDesktopQuickBar()}
              aria-label={en ? 'Toggle floating quick toolbar' : 'Ativar/ocultar barra flutuante'}
              aria-pressed={desktopQuickBarOpen}
              title={en ? 'Floating quick toolbar (draggable)' : 'Barra flutuante rápida (arrastável)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                desktopQuickBarOpen
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <PanelTop className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          )}

          <button
            type="button"
            onClick={() => {
              setNewFigureIsWelcome(false);
              setNewFigureOpen(true);
            }}
            aria-label={t('topbar.newFigure')}
            title={t('topbar.newFigure')}
            className="sf-focus hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 sm:flex"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => scifigInputRef.current?.click()}
            aria-label={t('topbar.openProject')}
            title={t('topbar.openProject')}
            className="sf-focus hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 xl:flex"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <input
            ref={scifigInputRef}
            type="file"
            accept=".scifig,.json,application/json"
            onChange={(e) => void handleOpenScifig(e)}
            className="hidden"
          />
          <input
            ref={uploadInputRef}
            type="file"
            accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importIncomingFile(file);
            }}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            title={en ? 'My saved projects (local)' : 'Meus projetos salvos (local)'}
            className={`${isMobile ? 'hidden' : 'sf-focus hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 sm:px-2.5 md:flex'}`}
          >
            <FolderKanban className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span className="hidden 2xl:inline">{en ? 'Projects' : 'Projetos'}</span>
            {savedProjectsCount > 0 && (
              <span className="rounded-full bg-teal-100 px-1.5 text-[9px] font-semibold text-teal-800 tabular-nums">
                {savedProjectsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={en ? 'Quick search and commands (Ctrl+K)' : 'Busca rápida e comandos (Ctrl+K)'}
            title={en ? 'Search icons, templates & actions (Ctrl+K)' : 'Buscar ícones, templates e ações (Ctrl+K)'}
            className={`${isMobile ? 'hidden' : 'sf-focus hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 md:flex'}`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label={en ? 'Keyboard shortcuts and help (?)' : 'Atalhos de teclado e ajuda (?)'}
            title={en ? 'Shortcuts & guide (?)' : 'Atalhos e guia (?)'}
            className={`${isMobile ? 'hidden' : 'sf-focus hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 xl:flex'}`}
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div className={`${isMobile ? 'hidden' : 'hidden items-center gap-1 md:flex'}`}>
            <ThemeToggle />
            <LanguageToggle />
          </div>

          <button
            type="button"
            onClick={() => setPreflightOpen(true)}
            aria-label={en ? 'Journal preflight & auto-caption' : 'Preflight editorial e legenda automática'}
            title={en ? 'Preflight & Auto-Caption (Nature/Cell/LaTeX)' : 'Preflight Editorial & Legenda (Nature/Cell/LaTeX)'}
            className={`${isMobile ? 'hidden' : 'sf-focus hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 lg:flex'}`}
          >
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={en ? 'Quick search' : 'Busca rápida'}
              className="sf-focus flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className={`sf-focus flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0b6e66] text-xs font-medium text-white shadow-[0_1px_2px_rgba(11,110,102,0.28)] transition-colors hover:bg-[#085952] sm:h-8 sm:gap-1.5 sm:px-3 ${
              isMobile ? 'h-9 px-3' : 'h-8 px-2.5'
            }`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className={isMobile ? 'inline' : 'hidden sm:inline'}>{t('topbar.export')}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace (3-column on desktop/laptop; full-screen touch canvas on smartphones) */}
      <main
        className={`relative flex min-h-0 flex-1 overflow-hidden ${
          isMobile ? 'flex-col' : 'flex-row'
        }`}
      >
        {isMobile ? (
          <>
            <HybridViewport compactMobile />
            <MobileStudioShell
              sheet={mobileSheet}
              setSheet={setMobileSheet}
              isLandscape={isLandscape}
              onOpenNewFigure={() => {
                setNewFigureIsWelcome(false);
                setNewFigureOpen(true);
              }}
              onOpenProjects={() => setProjectsOpen(true)}
              onOpenFilePicker={() => scifigInputRef.current?.click()}
              onOpenPalette={() => setPaletteOpen(true)}
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onOpenCharts={() => setChartsOpen(true)}
              onOpenFlow={() => setFlowOpen(true)}
              onOpenChem={() => setChemOpen(true)}
              onOpenMicroplate={() => setPlateOpen(true)}
              onOpenVisualSearch={() => setVisualSearchOpen(true)}
              onOpenPreflight={() => setPreflightOpen(true)}
              onUploadFile={() => uploadInputRef.current?.click()}
              onBackToLanding={onBackToLanding}
            />
          </>
        ) : (() => {
          const libSide: 'left' | 'right' = layout.swapped ? 'right' : 'left';
          const inspSide: 'left' | 'right' = layout.swapped ? 'left' : 'right';

          const libraryPane = (
            <div
              key="library-slot"
              className={`flex h-full shrink-0 ${libSide === 'left' ? 'flex-row' : 'flex-row-reverse'}`}
            >
              {!layout.libraryCollapsed && (
                <div style={{ width: layout.libraryWidth }} className="h-full shrink-0 overflow-hidden">
                  <LeftSidebar />
                </div>
              )}
              <PanelResizeHandle
                side={libSide}
                label={locale === 'en' ? 'Library' : 'Biblioteca'}
                collapsed={layout.libraryCollapsed}
                onResizeDelta={(dx) =>
                  setLayout((l) => ({
                    ...l,
                    libraryWidth: clampWidth(l.libraryWidth + dx, 308, 620)
                  }))
                }
                onToggleCollapse={() =>
                  setLayout((l) => ({ ...l, libraryCollapsed: !l.libraryCollapsed }))
                }
                onResetWidth={() =>
                  setLayout((l) => ({ ...l, libraryWidth: DEFAULT_LIBRARY_WIDTH }))
                }
              />
            </div>
          );

          const inspectorPane = (
            <div
              key="inspector-slot"
              className={`flex h-full shrink-0 ${inspSide === 'left' ? 'flex-row' : 'flex-row-reverse'}`}
            >
              {!layout.inspectorCollapsed && (
                <div style={{ width: layout.inspectorWidth }} className="h-full shrink-0 overflow-hidden">
                  <InspectorPanel />
                </div>
              )}
              <PanelResizeHandle
                side={inspSide}
                label={locale === 'en' ? 'Inspector' : 'Inspetor'}
                collapsed={layout.inspectorCollapsed}
                onResizeDelta={(dx) =>
                  setLayout((l) => ({
                    ...l,
                    inspectorWidth: clampWidth(l.inspectorWidth + dx, 220, 520)
                  }))
                }
                onToggleCollapse={() =>
                  setLayout((l) => ({ ...l, inspectorCollapsed: !l.inspectorCollapsed }))
                }
                onResetWidth={() =>
                  setLayout((l) => ({ ...l, inspectorWidth: DEFAULT_INSPECTOR_WIDTH }))
                }
              />
            </div>
          );

          const viewportSlot = (
            <div ref={desktopCanvasWrapRef} className="relative flex min-w-0 flex-1 overflow-hidden">
              <HybridViewport />
              {!isMobile && (
                <FloatingQuickToolbar
                  variant="desktop"
                  visible={desktopQuickBarOpen}
                  onHide={() => toggleDesktopQuickBar(false)}
                  boundsRef={desktopCanvasWrapRef}
                  topSafeOffsetPx={44}
                  bottomSafeOffsetPx={56}
                  activeTool={tool}
                  actions={{
                    onOpenAi: () => setTextDraftOpen(true),
                    onOpenSearch: () => setPaletteOpen(true),
                    onUpload: () => uploadInputRef.current?.click(),
                    onAddText: () => addText('H_{2}O → Ca^{2+}'),
                    onToggleArrow: () => setTool(tool === 'connector' ? 'select' : 'connector'),
                    onAddShape: () => addShape('roundedRect'),
                    onOpenCharts: () => setChartsOpen(true),
                    onOpenVisual: () => setVisualSearchOpen(true),
                    onOpenFlow: () => setFlowOpen(true),
                    onOpenPlate: () => setPlateOpen(true),
                    onOpenChem: () => setChemOpen(true)
                  }}
                />
              )}
            </div>
          );

          return layout.swapped ? (
            <>
              {inspectorPane}
              {viewportSlot}
              {libraryPane}
            </>
          ) : (
            <>
              {libraryPane}
              {viewportSlot}
              {inspectorPane}
            </>
          );
        })()}
      </main>

      {/* Footer Status (desktop & tablet only; phones show feedback via ToastHost below header) */}
      <footer
        aria-live="polite"
        className={`${isMobile ? 'hidden' : 'hidden h-7 shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-3.5 text-[11px] text-slate-600 md:flex'}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="h-3 w-3 shrink-0 text-teal-700" aria-hidden="true" />
          <span className="truncate">{statusMessage}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {exportReport && (
            <div className="rounded bg-teal-50 px-2 py-0.5 font-mono text-[10px] text-teal-900 tabular-nums">
              {exportReport}
            </div>
          )}
          <button
            type="button"
            onClick={() => void flushAutoSave()}
            className="sf-focus inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition-colors hover:border-teal-400 hover:text-teal-700"
            title={
              locale === 'en'
                ? 'Auto-saved in this browser (IndexedDB). Click to save now.'
                : 'Salvamento automático ativo neste navegador (IndexedDB). Clique para salvar agora.'
            }
          >
            {saveState === 'error' ? (
              <CloudOff className="h-2.5 w-2.5 text-amber-500" aria-hidden="true" />
            ) : (
              <HardDrive className={`h-2.5 w-2.5 ${saveState === 'saving' ? 'animate-pulse text-amber-500' : 'text-teal-600'}`} aria-hidden="true" />
            )}
            <span className="tabular-nums">
              {saveState === 'saving'
                ? t('common.saving')
                : saveState === 'error'
                ? t('common.localError')
                : lastSavedAt
                ? `${locale === 'en' ? 'Saved' : 'Salvo'} ${new Date(lastSavedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`
                : locale === 'en'
                ? 'Auto-save'
                : 'Auto-salvo'}
            </span>
          </button>
        </div>
      </footer>

      <CommandPaletteModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenExport={() => setExportOpen(true)}
        onOpenProjects={() => setProjectsOpen(true)}
        onOpenNewFigure={() => {
          setNewFigureIsWelcome(false);
          setNewFigureOpen(true);
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <Suspense fallback={null}>
        {visualSearchOpen && (
          <VisualSearchModal
            open={visualSearchOpen}
            onClose={() => setVisualSearchOpen(false)}
          />
        )}

        {chartsOpen && (
          <ChartBuilderModal
            open={chartsOpen}
            initialImport={chartImport}
            onClose={() => {
              setChartsOpen(false);
              setChartImport(null);
            }}
          />
        )}

        {flowOpen && (
          <FlowWizardModal
            open={flowOpen}
            onClose={() => setFlowOpen(false)}
          />
        )}

        {chemOpen && (
          <ChemDrawQuickModal
            open={chemOpen}
            onClose={() => setChemOpen(false)}
          />
        )}

        {preflightOpen && (
          <CaptionPreflightModal
            open={preflightOpen}
            onClose={() => setPreflightOpen(false)}
          />
        )}

        {plateOpen && (
          <MicroplateModal
            open={plateOpen}
            onClose={() => setPlateOpen(false)}
          />
        )}

        {polishOpen && (
          <LayoutPolishModal
            open={polishOpen}
            onClose={() => setPolishOpen(false)}
          />
        )}

        {textDraftOpen && (
          <TextToDraftModal
            open={textDraftOpen}
            onClose={() => setTextDraftOpen(false)}
          />
        )}

        {svgStudioOpen && (
          <AiSvgStudioModal
            open={svgStudioOpen}
            initialTab={svgStudioTab}
            replaceNodeId={svgReplaceNodeId}
            initialPrompt={svgStudioPrefill.prompt}
            initialRefDataUrl={svgStudioPrefill.refDataUrl}
            initialRefFileName={svgStudioPrefill.refFileName}
            onClose={() => {
              setSvgStudioOpen(false);
              setSvgReplaceNodeId(null);
              setSvgStudioPrefill({});
            }}
          />
        )}

        {replaceItemNodeId && (
          <ReplaceItemModal
            open={Boolean(replaceItemNodeId)}
            nodeId={replaceItemNodeId}
            onClose={() => setReplaceItemNodeId(null)}
            onOpenSvgStudio={(nodeId, tab) => {
              setSvgReplaceNodeId(nodeId);
              setSvgStudioTab(tab);
              setSvgStudioOpen(true);
            }}
          />
        )}

        {byokOpen && (
          <ByokSettingsModal
            open={byokOpen}
            onClose={() => setByokOpen(false)}
          />
        )}

        {digitizerOpen && (
          <PlotDigitizerModal
            open={digitizerOpen}
            onClose={() => setDigitizerOpen(false)}
            onSendToChartBuilder={(payload) => {
              setChartImport(payload);
              setChartsOpen(true);
            }}
          />
        )}

        {ocrOpen && (
          <OcrSketchModal
            open={ocrOpen}
            onClose={() => setOcrOpen(false)}
          />
        )}

        {fontPickerOpen && (
          <FontPickerModal
            open={fontPickerOpen}
            targetNodeId={fontPickerNodeId}
            onClose={() => {
              setFontPickerOpen(false);
              setFontPickerNodeId(null);
            }}
          />
        )}

        {sciElemOpen && (
          <ScientificElementsModal
            open={sciElemOpen}
            initialTab={sciElemTab}
            onClose={() => setSciElemOpen(false)}
          />
        )}

        {projectsOpen && (
          <ProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />
        )}

        {exportOpen && (
          <ExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            onExportSummary={(s) => setExportReport(s)}
          />
        )}
      </Suspense>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <NewFigureModal
        open={newFigureOpen}
        isWelcome={newFigureIsWelcome}
        onClose={() => setNewFigureOpen(false)}
      />

      <ImageBgRemoverModal
        open={Boolean(bgEditor?.open)}
        mode={bgEditor?.mode ?? 'insert'}
        title={bgEditor?.title ?? ''}
        sourceDataUrl={bgEditor?.sourceDataUrl ?? ''}
        onCancel={closeBgEditor}
        onKeepOriginal={keepOriginalFromBgEditor}
        onApply={applyBgEditorResult}
      />

      <ToastHost />
    </div>
  );
}
