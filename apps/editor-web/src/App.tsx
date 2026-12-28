import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Circle,
  CloudOff,
  Download,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  Hand,
  HardDrive,
  Layers,
  MessageSquarePlus,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Redo2,
  Ruler,
  Square,
  Type,
  Undo2,
  Waves
} from 'lucide-react';
import { PATH_BRUSH_DEFAULTS, type PathBrushKind } from '@scifig/editor-core';
import { HybridViewport } from './canvas/HybridViewport.js';
import { ExportModal } from './components/ExportModal.js';
import { ImageBgRemoverModal } from './components/ImageBgRemoverModal.js';
import { InspectorPanel } from './components/InspectorPanel.js';
import { LeftSidebar } from './components/LeftSidebar.js';
import { NewFigureModal, SKIP_WELCOME_KEY } from './components/NewFigureModal.js';
import { PanelResizeHandle } from './components/PanelResizeHandle.js';
import { ProjectsModal } from './components/ProjectsModal.js';
import { SciRenderLogo, SciRenderWordmark } from './components/SciRenderLogo.js';
import { readScifigFile } from './export/exporters.js';
import { hydrateCustomFonts } from './lib/fonts.js';
import { LanguageToggle, useI18n } from './lib/i18n.js';
import { ThemeToggle } from './lib/theme.js';
import { processUploadedImageFile, processUploadedSvgFile } from './lib/upload-sanitizer.js';
import { useEditorStore } from './store/editor-store.js';

const LAYOUT_STORAGE_KEY = 'scifig-panel-layout-v1';
const DEFAULT_LIBRARY_WIDTH = 304;
const DEFAULT_INSPECTOR_WIDTH = 296;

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

function loadLayout(): PanelLayoutState {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<PanelLayoutState>;
    return {
      libraryWidth: typeof parsed.libraryWidth === 'number' ? clampWidth(parsed.libraryWidth, 220, 620) : DEFAULT_LIBRARY_WIDTH,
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
}

export function App({ onBackToLanding }: AppProps) {
  const { locale, t } = useI18n();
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
  const addShape = useEditorStore((s) => s.addShape);
  const addText = useEditorStore((s) => s.addText);
  const addDemoPathBrush = useEditorStore((s) => s.addDemoPathBrush);
  const addScaleBar = useEditorStore((s) => s.addScaleBar);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const copySelected = useEditorStore((s) => s.copySelected);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const nudgeSelection = useEditorStore((s) => s.nudgeSelection);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setStatus = useEditorStore((s) => s.setStatus);
  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const openBgEditorForUpload = useEditorStore((s) => s.openBgEditorForUpload);
  const bgEditor = useEditorStore((s) => s.bgEditor);
  const closeBgEditor = useEditorStore((s) => s.closeBgEditor);
  const keepOriginalFromBgEditor = useEditorStore((s) => s.keepOriginalFromBgEditor);
  const applyBgEditorResult = useEditorStore((s) => s.applyBgEditorResult);

  const [exportOpen, setExportOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [newFigureOpen, setNewFigureOpen] = useState(false);
  const [newFigureIsWelcome, setNewFigureIsWelcome] = useState(false);
  const [brushMenuOpen, setBrushMenuOpen] = useState(false);
  const [exportReport, setExportReport] = useState<string | null>(null);
  const [layout, setLayout] = useState<PanelLayoutState>(loadLayout);
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const scifigInputRef = useRef<HTMLInputElement | null>(null);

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
        if (match?.[1]) {
          openBgEditorForUpload(processed, match[1]);
        } else {
          addUserUpload(processed);
        }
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
      // Also support Ctrl+V paste of internal copied nodes (including magnetic arrows!)
      if (useEditorStore.getState().clipboardNodes.length > 0 && !dt.types.includes('Files')) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      // Also support pasting raw SVG markup when not typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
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
    void hydrateWorkspace().then(() => {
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
  }, [fetchSources, hydrateWorkspace]);

  // Flush any pending autosave when closing or reloading the tab
  useEffect(() => {
    const onUnload = () => {
      void flushAutoSave();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [flushAutoSave]);

  // Global keyboard shortcuts matching spec Section 6
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (mod && key === 'c') {
        if (useEditorStore.getState().selectedNodeIds.length > 0) {
          copySelected();
        }
      } else if (mod && key === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if (mod && key === 'g') {
        e.preventDefault();
        groupSelected();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (useEditorStore.getState().selectedNodeIds.length > 0 || useEditorStore.getState().activeEndpoint) {
          e.preventDefault();
          nudgeSelection(dx, dy);
        }
      } else if (key === 'v') {
        setTool('select');
      } else if (key === 'h') {
        setTool('pan');
      } else if (key === 't') {
        setTool('text');
      } else if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, copySelected, duplicateSelected, nudgeSelection, groupSelected, setTool, deleteSelected]);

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
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#eef2f5] text-slate-900"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragOver(false);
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
      {/* Zone 1: Top Studio Bar */}
      <header className="relative z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {/* Left: Logo + Editable Title + Local Save Status */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLanding}
            title={locale === 'en' ? 'Back to home' : 'Voltar para a página inicial'}
            className="sf-focus flex items-center gap-1.5 rounded-md p-0.5 hover:bg-slate-50"
          >
            <SciRenderLogo size={28} />
            <SciRenderWordmark size="sm" />
          </button>

          <div className="h-5 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor="doc-title-input" className="sr-only">
              {locale === 'en' ? 'Figure title' : 'Título da figura'}
            </label>
            <input
              id="doc-title-input"
              type="text"
              value={doc.document.title}
              onChange={(e) => updateDocumentMeta({ title: e.target.value })}
              className="sf-focus w-24 truncate rounded-md border border-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-900 hover:border-slate-200 focus:border-teal-500 focus:bg-white lg:w-32 xl:w-44"
            />
          </div>
        </div>

        {/* Center: Primary Scientific Drawing Tools */}
        <div
          role="toolbar"
          aria-label={locale === 'en' ? 'Creation tools' : 'Ferramentas de criação'}
          className="flex items-center gap-1"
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
            <button
              type="button"
              onClick={() => setTool(tool === 'connector' ? 'select' : 'connector')}
              aria-label={locale === 'en' ? 'Anchored magnetic arrow' : 'Seta magnética ancorada'}
              aria-pressed={tool === 'connector'}
              title={locale === 'en' ? 'Magnetic arrow (drag between element dots)' : 'Seta magnética (arraste entre os pontos)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                tool === 'connector'
                  ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-400'
                  : 'text-slate-600 hover:bg-white hover:text-teal-800'
              }`}
            >
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <div className="relative">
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

        {/* Right: File Actions + Panel Controls + Export */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setLayout((l) => ({ ...l, libraryCollapsed: !l.libraryCollapsed }))}
              aria-label={t('topbar.toggleLibrary')}
              aria-pressed={!layout.libraryCollapsed}
              title={t('topbar.toggleLibrary')}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
                !layout.libraryCollapsed ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200' : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setLayout((l) => ({ ...l, swapped: !l.swapped }))}
              aria-label={locale === 'en' ? 'Swap sidebars position' : 'Inverter posição dos painéis laterais'}
              aria-pressed={layout.swapped}
              title={locale === 'en' ? 'Swap Library ↔ Inspector' : 'Mover / inverter lados dos painéis (Biblioteca ↔ Inspetor)'}
              className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md ${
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
                !layout.inspectorCollapsed ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200' : 'text-slate-500 hover:bg-slate-200/60'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setNewFigureIsWelcome(false);
              setNewFigureOpen(true);
            }}
            aria-label={t('topbar.newFigure')}
            title={t('topbar.newFigure')}
            className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => scifigInputRef.current?.click()}
            aria-label={t('topbar.openProject')}
            title={t('topbar.openProject')}
            className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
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

          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            title={locale === 'en' ? 'My saved projects (local)' : 'Meus projetos salvos (local)'}
            className="sf-focus flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
          >
            <FolderKanban className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span className="hidden sm:inline">{locale === 'en' ? 'Projects' : 'Projetos'}</span>
            {savedProjectsCount > 0 && (
              <span className="rounded-full bg-teal-100 px-1.5 text-[9px] font-semibold text-teal-800 tabular-nums">
                {savedProjectsCount}
              </span>
            )}
          </button>

          <ThemeToggle />

          <LanguageToggle />

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="sf-focus flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-xs font-medium text-white shadow-[0_1px_2px_rgba(11,110,102,0.28)] transition-colors hover:bg-[#085952]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('topbar.export')}</span>
          </button>
        </div>
      </header>

      {/* Main 3-column Customizable Workspace */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {(() => {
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
                    libraryWidth: clampWidth(l.libraryWidth + dx, 220, 620)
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

          return layout.swapped ? (
            <>
              {inspectorPane}
              <HybridViewport />
              {libraryPane}
            </>
          ) : (
            <>
              {libraryPane}
              <HybridViewport />
              {inspectorPane}
            </>
          );
        })()}
      </main>

      {/* Footer Status */}
      <footer
        aria-live="polite"
        className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-3.5 text-[11px] text-slate-600"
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

      <ProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />

      <NewFigureModal
        open={newFigureOpen}
        isWelcome={newFigureIsWelcome}
        onClose={() => setNewFigureOpen(false)}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExportSummary={(s) => setExportReport(s)}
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
    </div>
  );
}
