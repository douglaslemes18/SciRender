import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  BarChart3,
  Download,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderKanban,
  GitBranch,
  Grid,
  Grid3X3,
  HelpCircle,
  KeyRound,
  Maximize2,
  Moon,
  Palette,
  Plus,
  Ruler,
  ScanLine,
  ScanSearch,
  ScanText,
  Search,
  Sparkles,
  Sun,
  Type,
  Wand2,
  Waves
} from 'lucide-react';
import { PATH_BRUSH_DEFAULTS, SCIENTIFIC_TEMPLATES, type CatalogItem, type PathBrushKind } from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { useTheme } from '../lib/theme.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onOpenExport: () => void;
  onOpenProjects: () => void;
  onOpenNewFigure: () => void;
  onOpenShortcuts: () => void;
}

interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: typeof Search;
  run: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  onOpenExport,
  onOpenProjects,
  onOpenNewFigure,
  onOpenShortcuts
}: CommandPaletteModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const { theme, toggleTheme } = useTheme();
  const dialogRef = useModalA11y(open, onClose);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const doc = useEditorStore((s) => s.doc);
  const showRulers = useEditorStore((s) => s.showRulers);
  const setShowRulers = useEditorStore((s) => s.setShowRulers);
  const updateDocumentMeta = useEditorStore((s) => s.updateDocumentMeta);
  const loadScifigDocument = useEditorStore((s) => s.loadScifigDocument);
  const addText = useEditorStore((s) => s.addText);
  const addShape = useEditorStore((s) => s.addShape);
  const addScaleBar = useEditorStore((s) => s.addScaleBar);
  const addDemoPathBrush = useEditorStore((s) => s.addDemoPathBrush);
  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const harmonizeFigurePalette = useEditorStore((s) => s.harmonizeFigurePalette);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [query, setQuery] = useState('');
  const [iconHits, setIconHits] = useState<CatalogItem[]>([]);
  const [loadingIcons, setLoadingIcons] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setIconHits([]);
      return;
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // Live catalog search for quick icon insertion straight from Ctrl+K
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setIconHits([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingIcons(true);
      try {
        const res = await fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(trimmed)}&limit=8`));
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { items: CatalogItem[] };
          setIconHits(data.items ?? []);
          setLoadingIcons(false);
          return;
        }
      } catch {
        // Fallback to static catalog
      }
      try {
        const res = await searchStaticCatalog({ q: trimmed, limit: 8 });
        if (!cancelled) setIconHits(res.items);
      } catch {
        if (!cancelled) setIconHits([]);
      } finally {
        if (!cancelled) setLoadingIcons(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query]);

  const actions = useMemo<PaletteAction[]>(() => {
    const brushList = (Object.keys(PATH_BRUSH_DEFAULTS) as PathBrushKind[]).map((k) => {
      const def = PATH_BRUSH_DEFAULTS[k];
      return {
        id: `brush-${k}`,
        label: en ? `Insert ${def.labelEn}` : `Inserir ${def.labelPt}`,
        group: en ? 'Insert' : 'Inserir',
        icon: Waves,
        run: () => addDemoPathBrush(k)
      };
    });

    return [
      {
        id: 'act-chem',
        label: en ? 'ChemRender-lite: search 2D molecules (ChEMBL)' : 'ChemRender-lite: buscar moléculas 2D (ChEMBL)',
        group: en ? 'Insert' : 'Inserir',
        icon: Atom,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-chem'))
      },
      {
        id: 'act-microplate',
        label: en ? 'Microplate & assay designer (6–96 wells · ELISA / IC50)' : 'Designer de microplacas (6–96 poços · ELISA / IC50)',
        group: en ? 'Insert' : 'Inserir',
        icon: Grid3X3,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-microplate'))
      },
      {
        id: 'act-charts',
        label: en ? 'Insert scientific chart (CSV / Bar / R² / Boxplot)' : 'Inserir gráfico científico (CSV / Barras / R² / Boxplot)',
        group: en ? 'Insert' : 'Inserir',
        icon: BarChart3,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-charts'))
      },
      {
        id: 'act-flow',
        label: en ? 'Generate protocol flowchart (text → magnetic arrows)' : 'Gerar fluxograma de protocolo (texto → setas magnéticas)',
        group: en ? 'Insert' : 'Inserir',
        icon: GitBranch,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-flow-wizard'))
      },
      {
        id: 'act-visual-search',
        label: en ? 'AI Visual Search (upload/camera photo)' : 'Busca Visual IA (foto / câmera)',
        group: en ? 'Actions' : 'Ações',
        icon: ScanSearch,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-visual-search'))
      },
      {
        id: 'act-preflight',
        label: en ? 'Journal preflight & auto-caption (LaTeX/PT/EN)' : 'Preflight editorial & legenda automática (LaTeX/PT/EN)',
        group: en ? 'Actions' : 'Ações',
        icon: FileCheck2,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-preflight'))
      },
      {
        id: 'act-font-picker',
        label: en ? 'Typography Explorer (200+ fonts, pairings, PC fonts)' : 'Tipografia: Explorar 200+ fontes, pares e fontes do PC',
        group: en ? 'Actions' : 'Ações',
        icon: Type,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-font-picker'))
      },
      {
        id: 'act-polish',
        label: en ? 'Polish layout / visual review (0 MB)' : 'Polir layout / revisor visual (0 MB)',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: Sparkles,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-polish'))
      },
      {
        id: 'act-text-draft',
        label: en ? 'Methods / Abstract → Figure draft (0 MB)' : 'Texto (Methods/Abstract) → Rascunho de figura (0 MB)',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: FileText,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-text-draft'))
      },
      {
        id: 'act-svg-studio',
        label: en ? 'SVG Studio: AI icon generator & local vectorizer' : 'Estúdio SVG: gerador IA e vetorizador local (0 MB)',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: Wand2,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-svg-studio'))
      },
      {
        id: 'act-byok-settings',
        label: en ? 'My APIs & Routing (BYOK): Gemini, Groq, DeepSeek, Grok, OpenRouter, Cerebras, Local' : 'Minhas APIs e Roteamento (BYOK): Gemini, Groq, DeepSeek, Grok, OpenRouter, Cerebras, Local',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: KeyRound,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-byok'))
      },
      {
        id: 'act-digitizer',
        label: en ? 'Plot Digitizer: image → editable chart (0 MB)' : 'Digitalizador de gráficos: imagem → vetor (0 MB)',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: ScanLine,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-digitizer'))
      },
      {
        id: 'act-ocr',
        label: en ? 'Local OCR (Tesseract.js, ~10–14 MB on demand)' : 'OCR científico local (Tesseract.js, ~10–14 MB sob demanda)',
        group: en ? 'AI & Automation' : 'IA e Automação',
        icon: ScanText,
        run: () => window.dispatchEvent(new CustomEvent('scirender:open-ocr'))
      },
      {
        id: 'act-harm-okabe',
        label: en ? 'Harmonize figure colors: Okabe-Ito (CVD-safe)' : 'Harmonizar cores da figura: Okabe-Ito (Daltônico)',
        group: en ? 'Actions' : 'Ações',
        icon: Palette,
        run: () => harmonizeFigurePalette('okabe-ito')
      },
      {
        id: 'act-harm-teal',
        label: en ? 'Harmonize figure colors: Nature Teal & Slate' : 'Harmonizar cores da figura: Nature Teal & Slate',
        group: en ? 'Actions' : 'Ações',
        icon: Palette,
        run: () => harmonizeFigurePalette('nature-teal')
      },
      {
        id: 'act-harm-gray',
        label: en ? 'Harmonize figure colors: Grayscale (Print)' : 'Harmonizar cores da figura: Escala de cinza (Impressão)',
        group: en ? 'Actions' : 'Ações',
        icon: Palette,
        run: () => harmonizeFigurePalette('grayscale')
      },
      {
        id: 'act-export',
        label: en ? 'Export figure (SVG / PNG / TIFF / EPS / PDF)' : 'Exportar figura (SVG / PNG / TIFF / EPS / PDF)',
        group: en ? 'Actions' : 'Ações',
        icon: Download,
        run: onOpenExport
      },
      {
        id: 'act-new',
        label: en ? 'New figure / size preset' : 'Nova figura / tamanho',
        group: en ? 'Actions' : 'Ações',
        icon: FilePlus2,
        run: onOpenNewFigure
      },
      {
        id: 'act-projects',
        label: en ? 'My local projects & backup' : 'Meus projetos e backup local',
        group: en ? 'Actions' : 'Ações',
        icon: FolderKanban,
        run: onOpenProjects
      },
      {
        id: 'act-fit',
        label: en ? 'Fit artboard to screen' : 'Ajustar prancheta à tela',
        hint: 'Ctrl+0',
        group: en ? 'View' : 'Visualização',
        icon: Maximize2,
        run: () => window.dispatchEvent(new CustomEvent('scirender:fit'))
      },
      {
        id: 'act-rulers',
        label: showRulers ? (en ? 'Hide rulers' : 'Ocultar réguas') : en ? 'Show rulers' : 'Mostrar réguas',
        group: en ? 'View' : 'Visualização',
        icon: Ruler,
        run: () => setShowRulers(!showRulers)
      },
      {
        id: 'act-grid',
        label: doc.document.grid.enabled ? (en ? 'Hide support grid' : 'Ocultar grade de apoio') : en ? 'Show support grid' : 'Mostrar grade de apoio',
        group: en ? 'View' : 'Visualização',
        icon: Grid,
        run: () => updateDocumentMeta({ gridEnabled: !doc.document.grid.enabled })
      },
      {
        id: 'act-theme',
        label: theme === 'dark' ? (en ? 'Switch to light mode' : 'Mudar para modo claro') : en ? 'Switch to night mode' : 'Mudar para modo noturno',
        group: en ? 'View' : 'Visualização',
        icon: theme === 'dark' ? Sun : Moon,
        run: toggleTheme
      },
      {
        id: 'act-shortcuts',
        label: en ? 'Keyboard shortcuts guide' : 'Guia de atalhos de teclado',
        hint: '?',
        group: en ? 'View' : 'Visualização',
        icon: HelpCircle,
        run: onOpenShortcuts
      },
      {
        id: 'ins-text',
        label: en ? 'Insert scientific text (H₂O → Ca²⁺)' : 'Inserir texto científico (H₂O → Ca²⁺)',
        hint: 'T',
        group: en ? 'Insert' : 'Inserir',
        icon: Type,
        run: () => addText('H_{2}O → Ca^{2+}')
      },
      {
        id: 'ins-rect',
        label: en ? 'Insert rounded rectangle' : 'Inserir retângulo arredondado',
        group: en ? 'Insert' : 'Inserir',
        icon: Plus,
        run: () => addShape('roundedRect')
      },
      {
        id: 'ins-ellipse',
        label: en ? 'Insert ellipse / cell' : 'Inserir elipse / célula',
        group: en ? 'Insert' : 'Inserir',
        icon: Plus,
        run: () => addShape('ellipse')
      },
      {
        id: 'ins-scale',
        label: en ? 'Insert scale bar (10 µm)' : 'Inserir barra de escala (10 µm)',
        group: en ? 'Insert' : 'Inserir',
        icon: Ruler,
        run: addScaleBar
      },
      ...brushList
    ];
  }, [
    en,
    theme,
    showRulers,
    doc.document.grid.enabled,
    onOpenExport,
    onOpenNewFigure,
    onOpenProjects,
    onOpenShortcuts,
    setShowRulers,
    updateDocumentMeta,
    toggleTheme,
    addText,
    addShape,
    addScaleBar,
    addDemoPathBrush,
    harmonizeFigurePalette
  ]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredActions = actions.filter(
    (a) => !q || a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q)
  );
  const filteredTemplates = SCIENTIFIC_TEMPLATES.filter(
    (t) =>
      !q ||
      t.namePt.toLowerCase().includes(q) ||
      t.nameEn.toLowerCase().includes(q) ||
      t.descPt.toLowerCase().includes(q) ||
      t.descEn.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
  ).slice(0, q ? 8 : 5);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 px-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={en ? 'Quick command palette' : 'Busca rápida e comandos'}
        tabIndex={-1}
        className="flex max-h-[76vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              en
                ? 'Search icons (HPLC, cell…), templates, or actions…'
                : 'Busque ícones (HPLC, célula…), templates ou ações…'
            }
            className="sf-bare-input min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
          />
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
            Esc
          </kbd>
        </div>

        <div className="sf-scroll flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
          {/* Quick Scientific Icon Matches */}
          {q.length >= 2 && (
            <section>
              <div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <span>{en ? 'Scientific Icons' : 'Ícones Científicos'}</span>
                {loadingIcons && <span className="font-normal normal-case">{en ? 'Searching…' : 'Buscando…'}</span>}
              </div>
              {iconHits.length === 0 && !loadingIcons ? (
                <div className="px-2 py-1.5 text-[11px] text-slate-400">
                  {en ? 'No icon matches found.' : 'Nenhum ícone encontrado para este termo.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {iconHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        void addIconToCanvas(item);
                        onClose();
                      }}
                      className="sf-focus flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50/70 p-2 text-center hover:border-teal-500 hover:bg-teal-50/40"
                    >
                      <div className="flex h-10 w-full items-center justify-center rounded-md bg-slate-50/90 p-1">
                        <img
                          src={apiUrl(item.thumbnailUrl)}
                          alt={item.titleEn}
                          width={32}
                          height={32}
                          className="max-h-8 max-w-full object-contain"
                        />
                      </div>
                      <span className="mt-1 w-full truncate text-[10px] font-medium text-slate-800">
                        {item.titleEn}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Templates */}
          {filteredTemplates.length > 0 && (
            <section>
              <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {en ? 'Templates' : 'Templates Científicos'}
              </div>
              <div className="space-y-0.5">
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      loadScifigDocument(tpl.build());
                      setStatus(en ? `Template “${tpl.nameEn}” loaded.` : `Template “${tpl.namePt}” carregado.`);
                      onClose();
                    }}
                    className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-teal-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                      {en ? tpl.nameEn : tpl.namePt}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {en ? 'Template' : 'Abrir'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Commands & Actions */}
          {filteredActions.length > 0 && (
            <section>
              <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {en ? 'Actions & Tools' : 'Ações e Ferramentas'}
              </div>
              <div className="space-y-0.5">
                {filteredActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        act.run();
                      }}
                      className="sf-focus flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-100"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
                        {act.label}
                      </span>
                      {act.hint && (
                        <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
                          {act.hint}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
