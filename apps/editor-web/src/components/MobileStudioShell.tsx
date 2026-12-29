import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Atom,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Circle,
  Database,
  Eraser,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderKanban,
  FolderOpen,
  GitBranch,
  Globe,
  Grid3X3,
  HardDrive,
  HelpCircle,
  Home,
  KeyRound,
  Layers,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  Plus,
  Ruler,
  ScanLine,
  ScanSearch,
  ScanText,
  Search,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Table2,
  Type,
  Upload,
  Wand2,
  Waves,
  X
} from 'lucide-react';
import { PATH_BRUSH_DEFAULTS, type PathBrushKind } from '@scifig/editor-core';
import { LanguageToggle, useI18n } from '../lib/i18n.js';
import { useTheme } from '../lib/theme.js';
import { useEditorStore } from '../store/editor-store.js';
import { FloatingQuickToolbar } from './FloatingQuickToolbar.js';
import { InspectorPanel } from './InspectorPanel.js';
import { LeftSidebar } from './LeftSidebar.js';

export type MobileSheetMode =
  | 'none'
  | 'icons'
  | 'templates'
  | 'uploads'
  | 'layers'
  | 'inspector'
  | 'insert'
  | 'more';

interface MobileStudioShellProps {
  sheet: MobileSheetMode;
  setSheet: (mode: MobileSheetMode) => void;
  isLandscape: boolean;
  onOpenNewFigure: () => void;
  onOpenProjects: () => void;
  onOpenFilePicker: () => void;
  onOpenPalette: () => void;
  onOpenShortcuts: () => void;
  onOpenCharts: () => void;
  onOpenFlow: () => void;
  onOpenChem: () => void;
  onOpenMicroplate: () => void;
  onOpenVisualSearch: () => void;
  onOpenPreflight: () => void;
  onUploadFile: () => void;
  onBackToLanding?: () => void;
}

/**
 * Native-quality bottom navigation bar + expandable bottom sheets for smartphones.
 * Mounted ONLY when `viewportWidth < 768px` — desktop layout stays 100% untouched.
 */
export function MobileStudioShell({
  sheet,
  setSheet,
  isLandscape,
  onOpenNewFigure,
  onOpenProjects,
  onOpenFilePicker,
  onOpenPalette,
  onOpenShortcuts,
  onOpenCharts,
  onOpenFlow,
  onOpenChem,
  onOpenMicroplate,
  onOpenVisualSearch,
  onOpenPreflight,
  onUploadFile,
  onBackToLanding
}: MobileStudioShellProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const { theme, toggleTheme } = useTheme();
  const [snapPct, setSnapPct] = useState<number>(72);
  const [dragPct, setDragPct] = useState<number | null>(null);
  const [aiQuickOpen, setAiQuickOpen] = useState(false);
  const handleDragRef = useRef<{
    pointerId: number;
    startY: number;
    startPct: number;
  } | null>(null);

  const selectedCount = useEditorStore((s) => s.selectedNodeIds.length);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const docNodes = useEditorStore((s) => s.doc.nodes);
  const openBgEditorForNode = useEditorStore((s) => s.openBgEditorForNode);
  const nodeCount = useEditorStore((s) => s.doc.nodeOrder.length);
  const uploadsCount = useEditorStore((s) => s.userUploads.length);
  const savedProjectsCount = useEditorStore((s) => s.savedProjects.length);
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  const setActiveBrushKind = useEditorStore((s) => s.setActiveBrushKind);
  const addShape = useEditorStore((s) => s.addShape);
  const addText = useEditorStore((s) => s.addText);
  const addScaleBar = useEditorStore((s) => s.addScaleBar);
  const addDemoPathBrush = useEditorStore((s) => s.addDemoPathBrush);
  const flushAutoSave = useEditorStore((s) => s.flushAutoSave);
  const setStatus = useEditorStore((s) => s.setStatus);

  const selectedUploadImgNode =
    selectedNodeIds.length === 1
      ? (() => {
          const n = docNodes[selectedNodeIds[0]!];
          return n && n.type === 'icon' && n.assetId.startsWith('upload_img_') ? n : null;
        })()
      : null;

  const expanded = (dragPct ?? snapPct) >= 85;

  const close = () => {
    setSheet('none');
    setSnapPct(72);
    setDragPct(null);
    setAiQuickOpen(false);
  };

  const isLibrarySheet = sheet === 'icons' || sheet === 'templates' || sheet === 'uploads' || sheet === 'layers';
  const libTab = sheet === 'templates' ? 'templates' : sheet === 'layers' ? 'layers' : 'library';
  const libSubTab = sheet === 'uploads' ? 'uploads' : 'catalog';

  const sheetTitle =
    sheet === 'insert'
      ? en ? 'Add to figure' : 'Adicionar à figura'
      : sheet === 'more'
      ? en ? 'Studio menu' : 'Menu do estúdio'
      : sheet === 'inspector'
      ? en ? 'Edit & properties' : 'Editar e propriedades'
      : sheet === 'templates'
      ? en ? 'Editable templates' : 'Templates editáveis'
      : sheet === 'layers'
      ? en ? `Layers (${nodeCount})` : `Camadas (${nodeCount})`
      : sheet === 'uploads'
      ? en ? `My uploads (${uploadsCount})` : `Meus uploads (${uploadsCount})`
      : en ? 'Scientific library' : 'Biblioteca científica';

  const activePct = dragPct ?? snapPct;
  // Allow smooth downward drag in landscape (only apply min 82% when resting at a snap)
  const effectiveSheetHeight = dragPct !== null ? dragPct : isLandscape ? Math.max(activePct, 82) : activePct;

  useEffect(() => {
    if (!aiQuickOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAiQuickOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aiQuickOpen]);

  const toggleTab = (target: MobileSheetMode) => {
    if (sheet === target) {
      close();
      return;
    }
    setSheet(target);
    setSnapPct(target === 'icons' || target === 'templates' ? 72 : 70);
    setDragPct(null);
    setAiQuickOpen(false);
  };

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    handleDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startPct: snapPct,
    };
    setDragPct(snapPct);
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = handleDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const vh = Math.max(320, window.visualViewport?.height || window.innerHeight || 720);
    const deltaPct = ((drag.startY - e.clientY) / vh) * 100;
    setDragPct(Math.max(22, Math.min(95, drag.startPct + deltaPct)));
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = handleDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    handleDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const vh = Math.max(320, window.visualViewport?.height || window.innerHeight || 720);
    const deltaPct = ((drag.startY - e.clientY) / vh) * 100;
    const finalPct = Math.max(22, Math.min(95, drag.startPct + deltaPct));
    setDragPct(null);
    if (finalPct < 30) {
      close();
      return;
    }
    // Snap cleanly to ~45%, ~72%, or ~93%
    const snaps = [45, 72, 93];
    let best = snaps[1]!;
    for (const s of snaps) {
      if (Math.abs(finalPct - s) < Math.abs(finalPct - best)) best = s;
    }
    setSnapPct(best);
  };

  return (
    <>
      {/* Draggable & Customizable Floating Quick Toolbar (mobile) */}
      <FloatingQuickToolbar
        variant="mobile"
        visible={sheet === 'none'}
        bottomSafeOffsetPx={isLandscape ? 54 : 70}
        topSafeOffsetPx={58}
        activeTool={tool}
        actions={{
          onOpenAi: () => setAiQuickOpen((o) => !o),
          onOpenSearch: onOpenPalette,
          onUpload: onUploadFile,
          onAddText: () => addText('H_{2}O → Ca^{2+}'),
          onToggleArrow: () => setTool(tool === 'connector' ? 'select' : 'connector'),
          onAddShape: () => addShape('roundedRect'),
          onOpenCharts,
          onOpenVisual: onOpenVisualSearch,
          onOpenFlow,
          onOpenPlate: onOpenMicroplate,
          onOpenChem,
        }}
      />

      {/* Compact AI quick popover triggered from FloatingQuickToolbar (z-40 above bottom nav) */}
      {sheet === 'none' && aiQuickOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/35 p-3 pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"
          onClick={() => setAiQuickOpen(false)}
        >
          <div
            role="menu"
            aria-label={en ? 'Local AI Tools' : 'Recursos de IA local'}
            onClick={(e) => e.stopPropagation()}
            className="sf-sheet-in sf-scroll sf-scroll-touch max-h-[80dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {en ? 'Local AI (100% free)' : 'IA Local (100% gratuita)'}
              </span>
              <button
                type="button"
                onClick={() => setAiQuickOpen(false)}
                aria-label={en ? 'Close' : 'Fechar'}
                className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: en ? 'Photo search' : 'Busca por foto', Icon: ScanSearch, run: () => onOpenVisualSearch() },
                { label: en ? 'Polish layout' : 'Polir layout', Icon: Sparkles, run: () => window.dispatchEvent(new CustomEvent('scirender:open-polish')) },
                { label: en ? 'Text → Figure' : 'Texto → Figura', Icon: FileText, run: () => window.dispatchEvent(new CustomEvent('scirender:open-text-draft')) },
                { label: en ? 'SVG Studio' : 'Estúdio SVG', Icon: Wand2, run: () => window.dispatchEvent(new CustomEvent('scirender:open-svg-studio')) },
                { label: en ? 'My API (BYOK)' : 'Minha API (BYOK)', Icon: KeyRound, run: () => window.dispatchEvent(new CustomEvent('scirender:open-byok')) },
                { label: en ? 'Plot digitizer' : 'Ler gráfico', Icon: ScanLine, run: () => window.dispatchEvent(new CustomEvent('scirender:open-digitizer')) },
                { label: en ? 'Local OCR' : 'OCR local', Icon: ScanText, run: () => window.dispatchEvent(new CustomEvent('scirender:open-ocr')) },
                {
                  label: en ? 'Remove BG' : 'Remover fundo',
                  Icon: Eraser,
                  run: () => {
                    if (selectedUploadImgNode) {
                      openBgEditorForNode(selectedUploadImgNode.id);
                    } else {
                      onUploadFile();
                    }
                  },
                },
              ].map(({ label, Icon, run }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setAiQuickOpen(false);
                    run();
                  }}
                  className="sf-focus flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-left text-[11px] font-semibold text-slate-800 active:border-teal-500 active:bg-teal-50"
                >
                  <Icon className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                  <span className="leading-tight">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Expandable Bottom Sheet Overlay */}
      {sheet !== 'none' && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-slate-900/45 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheetTitle}
            style={
              sheet === 'insert' || sheet === 'more'
                ? { maxHeight: '88dvh' }
                : { height: `${effectiveSheetHeight}dvh`, maxHeight: '94dvh' }
            }
            className={`sf-bottom-sheet sf-sheet-in flex w-full flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-[0_-16px_48px_rgba(15,23,42,0.24)] ${
              dragPct === null ? 'transition-[height] duration-150 ease-out' : ''
            }`}
          >
            {/* Interactive Drag Handle & Compact Header */}
            <div
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
              onPointerCancel={onHandlePointerUp}
              style={{ touchAction: 'none' }}
              className="shrink-0 cursor-grab select-none border-b border-slate-100 px-3 pt-1.5 pb-1.5 active:cursor-grabbing"
            >
              <div
                className="mx-auto mb-1.5 h-1.5 w-12 rounded-full bg-slate-300 transition-colors hover:bg-slate-400"
                aria-hidden="true"
              />
              <div className="flex items-center justify-between gap-2">
                <h2 className="truncate pl-1 text-[13px] font-semibold text-slate-900">{sheetTitle}</h2>
                <div className="flex items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()}>
                  {sheet !== 'insert' && sheet !== 'more' && (
                    <button
                      type="button"
                      onClick={() => setSnapPct(expanded ? 45 : 93)}
                      aria-label={expanded ? (en ? 'Shrink panel' : 'Reduzir painel') : en ? 'Expand panel' : 'Expandir painel'}
                      className="sf-focus flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                    >
                      {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={close}
                    aria-label={en ? 'Close panel' : 'Fechar painel'}
                    className="sf-focus flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Sheet Body — scrollable directly for insert/more, flex-managed for library/inspector */}
            {isLibrarySheet || sheet === 'inspector' ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {isLibrarySheet && (
                  <LeftSidebar
                    mobileMode
                    requestedTab={libTab}
                    requestedSubTab={libSubTab}
                    onMobileSectionChange={(section) => setSheet(section)}
                    onInserted={close}
                  />
                )}
                {sheet === 'inspector' && (
                  <div className="sf-scroll-touch min-h-0 flex-1 overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                    <InspectorPanel />
                  </div>
                )}
              </div>
            ) : (
              <div className="sf-scroll sf-scroll-touch min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {sheet === 'insert' && (
                  <div className="space-y-4 p-3.5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))]">
                  {/* Direct 1-tap Upload CTA */}
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onUploadFile();
                    }}
                    className="sf-focus flex w-full items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-left active:bg-teal-100"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0b6e66] text-white shadow-xs">
                      <Upload className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold leading-tight text-teal-950">
                        {en ? 'Upload photo or SVG' : 'Enviar foto ou SVG'}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-teal-800/80">
                        {en ? 'PNG, JPG, WebP or vector SVG (tap image to remove BG)' : 'PNG, JPG, WebP ou SVG (toque na imagem p/ tirar fundo)'}
                      </div>
                    </div>
                  </button>

                  {selectedUploadImgNode && (
                    <button
                      type="button"
                      onClick={() => {
                        openBgEditorForNode(selectedUploadImgNode.id);
                        close();
                      }}
                      className="sf-focus flex w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-left active:bg-amber-100"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
                        <Eraser className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold leading-tight text-amber-950">
                          {en ? 'Remove / edit background' : 'Remover / editar fundo'}
                        </div>
                        <div className="mt-0.5 text-[10px] text-amber-800/80">
                          {en ? 'Edit the selected photo' : 'Editar a foto selecionada'}
                        </div>
                      </div>
                    </button>
                  )}

                  {/* Basic Elements */}
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Shapes, Text & Arrows' : 'Formas, Texto e Setas'}
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { label: en ? 'Rectangle' : 'Retângulo', Icon: Square, run: () => { addShape('roundedRect'); close(); } },
                          { label: en ? 'Ellipse' : 'Elipse', Icon: Circle, run: () => { addShape('ellipse'); close(); } },
                          { label: en ? 'Text H₂O' : 'Texto H₂O', Icon: Type, run: () => { addText('H_{2}O → Ca^{2+}'); close(); } },
                          {
                            label: en ? 'Arrow' : 'Seta',
                            Icon: ArrowRight,
                            active: tool === 'connector',
                            run: () => { setTool(tool === 'connector' ? 'select' : 'connector'); close(); }
                          },
                          { label: en ? 'Scale bar' : 'Escala', Icon: Ruler, run: () => { addScaleBar(); close(); } },
                          {
                            label: en ? 'Review note' : 'Nota',
                            Icon: MessageSquarePlus,
                            active: tool === 'comment',
                            run: () => { setTool(tool === 'comment' ? 'select' : 'comment'); close(); }
                          }
                        ] as ReadonlyArray<{ label: string; Icon: typeof Square; active?: boolean; run: () => void }>
                      ).map(({ label, Icon, active, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={run}
                          className={`sf-focus flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-teal-500 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-slate-50/70 text-slate-800 active:bg-teal-50'
                          }`}
                        >
                          <Icon className="h-5 w-5 text-teal-700" aria-hidden="true" />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Smart Scientific Generators */}
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Scientific Generators' : 'Geradores Científicos'}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { label: en ? 'AI Visual Search' : 'Busca por Foto IA', sub: en ? 'Camera / upload' : 'Câmera ou imagem', Icon: ScanSearch, run: () => { close(); onOpenVisualSearch(); } },
                          { label: en ? 'Charts & R²' : 'Gráficos & R²', sub: en ? 'CSV / Error bars' : 'CSV / Erro / Boxplot', Icon: BarChart3, run: () => { close(); onOpenCharts(); } },
                          { label: en ? 'Flowchart' : 'Fluxograma', sub: en ? 'Text → Arrows' : 'Texto → Setas', Icon: GitBranch, run: () => { close(); onOpenFlow(); } },
                          { label: en ? '2D Molecules' : 'Moléculas 2D', sub: 'ChEMBL API', Icon: Atom, run: () => { close(); onOpenChem(); } },
                          { label: en ? 'Microplate' : 'Microplaca', sub: en ? '6–96 wells' : '6–96 poços · IC₅₀', Icon: Grid3X3, run: () => { close(); onOpenMicroplate(); } },
                          { label: en ? 'Table / Legend' : 'Tabela / Legenda', sub: en ? 'Table, colorbar & legend' : 'Tabela, colorbar e legenda', Icon: Table2, run: () => { close(); window.dispatchEvent(new CustomEvent('scirender:open-sci-elements', { detail: { tab: 'table' } })); } },
                          { label: en ? 'Templates (32)' : 'Templates (32)', sub: en ? 'Ready figures' : 'Figuras editáveis', Icon: Sparkles, run: () => setSheet('templates') }
                        ] as const
                      ).map(({ label, sub, Icon, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={run}
                          className="sf-focus flex min-h-[62px] items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-left active:border-teal-500 active:bg-teal-50"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="line-clamp-2 text-[11.5px] font-semibold leading-tight text-slate-900">{label}</div>
                            <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">{sub}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Smart AI & Automation (Local + Optional Online) */}
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'AI Tools (Local + Online)' : 'IA & Automação (Local + Online)'}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { label: en ? 'Polish layout' : 'Polir layout', sub: en ? '100% local · 0 MB' : '100% local · 0 MB', mode: 'local', Icon: Sparkles, evt: 'scirender:open-polish' },
                          { label: en ? 'Plot Digitizer' : 'Ler gráfico', sub: en ? '100% local · CSV/SVG' : '100% local · CSV/SVG', mode: 'local', Icon: ScanLine, evt: 'scirender:open-digitizer' },
                          { label: en ? 'Text → Figure' : 'Texto → Figura', sub: en ? 'Local or Cloud AI' : 'Local ou IA online', mode: 'hybrid', Icon: FileText, evt: 'scirender:open-text-draft' },
                          { label: en ? 'SVG Studio' : 'Estúdio SVG', sub: en ? 'Vectorize or AI' : 'Vetorizar ou IA online', mode: 'hybrid', Icon: Wand2, evt: 'scirender:open-svg-studio' },
                          { label: en ? 'OCR → Figure' : 'OCR → Figura', sub: en ? 'Tesseract or Cloud' : 'Tesseract ou IA online', mode: 'hybrid', Icon: ScanText, evt: 'scirender:open-ocr' },
                          { label: en ? 'My API (BYOK)' : 'Minha API', sub: en ? 'Manage online keys' : 'Gerenciar chaves', mode: 'online', Icon: KeyRound, evt: 'scirender:open-byok' }
                        ] as const
                      ).map(({ label, sub, mode, Icon, evt }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => {
                            close();
                            window.dispatchEvent(new CustomEvent(evt));
                          }}
                          className="sf-focus flex min-h-[60px] items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-left active:border-teal-500 active:bg-teal-50"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                              mode === 'local'
                                ? 'bg-emerald-50 text-emerald-700'
                                : mode === 'online'
                                ? 'bg-teal-50 text-teal-700'
                                : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="line-clamp-1 text-[11.5px] font-semibold leading-tight text-slate-900">{label}</div>
                            <div className="mt-0.5 line-clamp-1 text-[9.5px] text-slate-500">{sub}</div>
                            <span
                              className={`mt-1 inline-block rounded px-1 py-px text-[7.5px] font-bold tracking-wide ${
                                mode === 'local'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : mode === 'online'
                                  ? 'bg-teal-100 text-teal-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {mode === 'local'
                                ? 'LOCAL'
                                : mode === 'online'
                                ? 'ONLINE'
                                : en ? 'LOCAL+CLOUD' : 'LOCAL+ONLINE'}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Parametric Path Brushes */}
                  <section className="space-y-2 pb-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Scientific Path Brushes' : 'Pincéis Científicos (Membrana / DNA / Vaso)'}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(PATH_BRUSH_DEFAULTS) as PathBrushKind[]).map((k) => {
                        const def = PATH_BRUSH_DEFAULTS[k];
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              addDemoPathBrush(k);
                              setActiveBrushKind(k);
                              close();
                            }}
                            className="sf-focus inline-flex min-h-[42px] items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 active:border-teal-500 active:bg-teal-50"
                          >
                            <Waves className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                            <span>{en ? def.labelEn : def.labelPt}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              {sheet === 'more' && (
                <div className="space-y-4 p-3.5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))]">
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Figure & files' : 'Figura e arquivos'}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { label: en ? `Layers (${nodeCount})` : `Camadas (${nodeCount})`, Icon: Layers, run: () => setSheet('layers') },
                          { label: en ? `Uploads (${uploadsCount})` : `Uploads (${uploadsCount})`, Icon: Upload, run: () => setSheet('uploads') },
                          { label: en ? `Projects (${savedProjectsCount})` : `Projetos (${savedProjectsCount})`, Icon: FolderKanban, run: () => { close(); onOpenProjects(); } },
                          { label: en ? 'New figure' : 'Nova figura', Icon: FilePlus2, run: () => { close(); onOpenNewFigure(); } },
                          { label: en ? 'Open .scifig' : 'Abrir .scifig', Icon: FolderOpen, run: () => { close(); onOpenFilePicker(); } },
                          {
                            label: en ? 'Save now' : 'Salvar agora',
                            Icon: HardDrive,
                            run: () => {
                              void flushAutoSave().then(() =>
                                setStatus(en ? 'Saved locally in this browser.' : 'Salvo localmente neste navegador.')
                              );
                              close();
                            }
                          }
                        ] as const
                      ).map(({ label, Icon, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={run}
                          className="sf-focus flex min-h-[48px] items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-medium text-slate-800 active:border-teal-500 active:bg-teal-50"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Review & search' : 'Revisão e busca'}
                    </h3>
                    <div className="space-y-2">
                      {(
                        [
                          {
                            label: en ? 'Quick search' : 'Busca rápida',
                            sub: en ? 'Find icons, templates & actions' : 'Ache ícones, templates e ações',
                            Icon: Search,
                            run: () => { close(); onOpenPalette(); }
                          },
                          {
                            label: en ? 'Preflight & Caption' : 'Preflight & Legenda',
                            sub: en ? 'Nature/Cell checks & LaTeX caption' : 'Checagem editorial e legenda LaTeX',
                            Icon: FileCheck2,
                            run: () => { close(); onOpenPreflight(); }
                          }
                        ] as const
                      ).map(({ label, sub, Icon, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={run}
                          className="sf-focus flex min-h-[54px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left active:border-teal-500 active:bg-teal-50"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-900">{label}</div>
                            <div className="truncate text-[10px] text-slate-500">{sub}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 pb-1">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Preferences' : 'Preferências'}
                    </h3>
                    {/* Explicit Language Row showing active language clearly in its own name */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
                        <Globe className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                        <span>{en ? 'Language' : 'Idioma'}</span>
                      </div>
                      <LanguageToggle variant="full" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { label: theme === 'dark' ? (en ? 'Light mode' : 'Modo claro') : en ? 'Dark mode' : 'Modo escuro', Icon: theme === 'dark' ? Sun : Moon, run: toggleTheme },
                          { label: en ? 'Shortcuts' : 'Atalhos', Icon: HelpCircle, run: () => { close(); onOpenShortcuts(); } },
                          ...(onBackToLanding
                            ? [{ label: en ? 'Home page' : 'Página inicial', Icon: Home, run: () => { close(); onBackToLanding(); } }]
                            : [])
                        ] as const
                      ).map(({ label, Icon, run }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={run}
                          className="sf-focus flex min-h-[48px] items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-medium text-slate-800 active:border-teal-500 active:bg-teal-50"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                          <span className="leading-tight">{label}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Native 5-Tab Bottom Navigation Bar (thumb-zone ergonomic) */}
      <nav
        aria-label={en ? 'Mobile studio navigation' : 'Navegação móvel do estúdio'}
        className={`sf-safe-b sf-safe-x relative z-30 w-full shrink-0 border-t border-slate-200 bg-white/95 backdrop-blur ${
          isLandscape ? 'h-[46px]' : 'h-[60px]'
        }`}
      >
        <div className="grid h-full grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => toggleTab('icons')}
            aria-pressed={sheet === 'icons'}
            className={`sf-focus flex h-full flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold ${
              sheet === 'icons' ? 'text-teal-800' : 'text-slate-500'
            }`}
          >
            <Database className="h-5 w-5" aria-hidden="true" />
            {!isLandscape && <span>{en ? 'Icons' : 'Ícones'}</span>}
          </button>

          <button
            type="button"
            onClick={() => toggleTab('templates')}
            aria-pressed={sheet === 'templates'}
            className={`sf-focus flex h-full flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold ${
              sheet === 'templates' ? 'text-teal-800' : 'text-slate-500'
            }`}
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            {!isLandscape && <span>Templates</span>}
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => toggleTab('insert')}
              aria-label={en ? 'Add element or scientific generator' : 'Adicionar elemento ou gerador científico'}
              aria-pressed={sheet === 'insert'}
              className={`sf-focus flex items-center justify-center rounded-2xl bg-[#0b6e66] text-white shadow-[0_6px_16px_rgba(11,110,102,0.32)] transition-transform active:scale-95 ${
                isLandscape ? 'h-9 w-12' : 'h-11 w-14'
              }`}
            >
              <Plus className={`h-6 w-6 transition-transform ${sheet === 'insert' ? 'rotate-45' : ''}`} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => toggleTab('inspector')}
            aria-pressed={sheet === 'inspector'}
            className={`sf-focus relative flex h-full flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold ${
              sheet === 'inspector' ? 'text-teal-800' : 'text-slate-500'
            }`}
          >
            <Sliders className="h-5 w-5" aria-hidden="true" />
            {selectedCount > 0 && (
              <span className="absolute top-1.5 right-[22%] h-2 w-2 rounded-full bg-teal-600 ring-2 ring-white" />
            )}
            {!isLandscape && <span>{en ? 'Edit' : 'Editar'}</span>}
          </button>

          <button
            type="button"
            onClick={() => toggleTab('more')}
            aria-pressed={sheet === 'more'}
            className={`sf-focus flex h-full flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold ${
              sheet === 'more' ? 'text-teal-800' : 'text-slate-500'
            }`}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            {!isLandscape && <span>{en ? 'More' : 'Mais'}</span>}
          </button>
        </div>
      </nav>
    </>
  );
}
