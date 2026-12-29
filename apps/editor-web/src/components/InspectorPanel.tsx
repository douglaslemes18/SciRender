import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bold,
  Check,
  Copy,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Group,
  History,
  Italic,
  Link2,
  MessageSquare,
  Palette,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Ungroup,
  Unlink2,
  Upload,
  Waves
} from 'lucide-react';
import {
  buildCreditsReport,
  COLORBLIND_PALETTES,
  CVD_MODES,
  extractColorsFromSvg,
  fromCssPx,
  HARMONIZE_PALETTES,
  JOURNAL_THEMES,
  PATH_BRUSH_DEFAULTS,
  SCIENTIFIC_SYMBOL_GROUPS,
  toCssPx,
  type ConnectorNode,
  type CvdMode,
  type IconNode,
  type PathBrushKind,
  type PathBrushNode,
  type PhysicalUnit,
  type ScaleBarNode,
  type ShapeNode,
  type TextNode
} from '@scifig/editor-core';
import {
  deleteCustomFont,
  importCustomFontFile,
  isFontWeightBold,
  isLocalOnlyFontFamily,
  listCustomFonts,
  loadGoogleFontIfNeeded,
  SCIENTIFIC_FONT_PRESETS,
  type CustomFontRecord
} from '../lib/fonts.js';
import { useI18n } from '../lib/i18n.js';
import { SKIP_WELCOME_KEY } from './NewFigureModal.js';
import { useEditorStore } from '../store/editor-store.js';

export function InspectorPanel() {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const svgAssets = useEditorStore((s) => s.svgAssets);
  const extractedColorsByAsset = useEditorStore((s) => s.extractedColorsByAsset);
  const history = useEditorStore((s) => s.history);
  const showRulers = useEditorStore((s) => s.showRulers);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const connectorInsertMode = useEditorStore((s) => s.connectorInsertMode);
  const cvdMode = useEditorStore((s) => s.cvdMode);
  const showAnnotations = useEditorStore((s) => s.showAnnotations);
  const activeAnnotationId = useEditorStore((s) => s.activeAnnotationId);
  const toggleShowAnnotations = useEditorStore((s) => s.toggleShowAnnotations);
  const setActiveAnnotationId = useEditorStore((s) => s.setActiveAnnotationId);
  const updateAnnotation = useEditorStore((s) => s.updateAnnotation);
  const deleteAnnotation = useEditorStore((s) => s.deleteAnnotation);

  const setShowRulers = useEditorStore((s) => s.setShowRulers);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const setConnectorInsertMode = useEditorStore((s) => s.setConnectorInsertMode);
  const setCvdMode = useEditorStore((s) => s.setCvdMode);
  const harmonizeFigurePalette = useEditorStore((s) => s.harmonizeFigurePalette);
  const applyJournalThemeAction = useEditorStore((s) => s.applyJournalThemeAction);
  const updateDocumentMeta = useEditorStore((s) => s.updateDocumentMeta);
  const updateNode = useEditorStore((s) => s.updateNode);
  const setIconColorOverride = useEditorStore((s) => s.setIconColorOverride);
  const setIconColorOverridesBatch = useEditorStore((s) => s.setIconColorOverridesBatch);
  const resetIconColors = useEditorStore((s) => s.resetIconColors);
  const openBgEditorForNode = useEditorStore((s) => s.openBgEditorForNode);
  const restoreOriginalImageForNode = useEditorStore((s) => s.restoreOriginalImageForNode);
  const originalRasterDataByAsset = useEditorStore((s) => s.originalRasterDataByAsset);
  const toggleNodeSizeLock = useEditorStore((s) => s.toggleNodeSizeLock);
  const updateTextFontSizePt = useEditorStore((s) => s.updateTextFontSizePt);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const alignSelected = useEditorStore((s) => s.alignSelected);
  const distributeSelected = useEditorStore((s) => s.distributeSelected);
  const flipConnectorDirection = useEditorStore((s) => s.flipConnectorDirection);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const ungroupSelected = useEditorStore((s) => s.ungroupSelected);

  const [copiedCredits, setCopiedCredits] = useState(false);
  const [showSymbols, setShowSymbols] = useState(false);
  const [customFonts, setCustomFonts] = useState<CustomFontRecord[]>([]);
  const [fontMsg, setFontMsg] = useState<string | null>(null);
  const [showWelcomeOnStart, setShowWelcomeOnStart] = useState(() => {
    try {
      return localStorage.getItem(SKIP_WELCOME_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const bumpBitmapVersion = useEditorStore((s) => s.bumpBitmapVersion);

  useEffect(() => {
    void listCustomFonts().then(setCustomFonts);
  }, []);

  const handleImportFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedNode || selectedNode.type !== 'text') return;
    try {
      const rec = await importCustomFontFile(file);
      setCustomFonts((prev) => [...prev.filter((f) => f.id !== rec.id), rec].sort((a, b) => a.name.localeCompare(b.name)));
      updateNode(
        selectedNode.id,
        (n) => {
          if (n.type === 'text') n.fontFamily = rec.family;
        },
        'Aplicar fonte importada'
      );
      bumpBitmapVersion();
      setFontMsg(en ? `Font "${rec.name}" imported!` : `Fonte “${rec.name}” importada!`);
      setTimeout(() => setFontMsg(null), 2400);
    } catch (err) {
      setFontMsg(String(err));
    }
  };

  const selectedNode = selectedNodeId ? doc.nodes[selectedNodeId] ?? null : null;
  const credits = useMemo(() => buildCreditsReport(doc), [doc]);

  const iconPalette = useMemo(() => {
    if (!selectedNode || selectedNode.type !== 'icon') return [];
    const ic = selectedNode as IconNode;
    const cached = extractedColorsByAsset[ic.assetId];
    if (cached && cached.length > 0) return cached;
    const raw = svgAssets[ic.assetId];
    return raw ? extractColorsFromSvg(raw) : [];
  }, [selectedNode, extractedColorsByAsset, svgAssets]);

  const smallTexts = useMemo(
    () =>
      doc.nodeOrder
        .map((id) => doc.nodes[id])
        .filter((n): n is TextNode => Boolean(n && n.type === 'text' && n.fontSizePt < 6)),
    [doc]
  );

  const copyCredits = async () => {
    try {
      await navigator.clipboard.writeText(credits.plainText);
      setCopiedCredits(true);
      setTimeout(() => setCopiedCredits(false), 1800);
    } catch {
      setCopiedCredits(false);
    }
  };

  const insertTextToken = (token: string) => {
    if (!selectedNode || selectedNode.type !== 'text') return;
    updateNode(
      selectedNode.id,
      (n) => {
        if (n.type === 'text') n.text = `${n.text}${token}`;
      },
      'Inserir símbolo científico'
    );
  };

  return (
    <aside
      aria-label={en ? 'Properties inspector' : 'Inspetor contextual de propriedades'}
      className="sf-scroll flex h-full w-full min-w-0 flex-col overflow-y-auto bg-white text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
        <h2 className="text-[12px] font-semibold text-slate-900">
          {selectedNodeIds.length > 1
            ? `${t('inspector.selection')} (${selectedNodeIds.length})`
            : selectedNode
            ? t('inspector.properties')
            : t('inspector.artboard')}
        </h2>
        {selectedNode && selectedNodeIds.length === 1 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
            {selectedNode.type === 'icon'
              ? en ? 'Icon' : 'Ícone'
              : selectedNode.type === 'text'
              ? en ? 'Text' : 'Texto'
              : selectedNode.type === 'connector'
              ? en ? 'Arrow' : 'Seta'
              : selectedNode.type === 'pathBrush'
              ? en ? 'Brush' : 'Pincel'
              : selectedNode.type === 'scaleBar'
              ? en ? 'Scale' : 'Escala'
              : selectedNode.type === 'group'
              ? en ? 'Group' : 'Grupo'
              : en ? 'Shape' : 'Forma'}
          </span>
        )}
      </div>

      {/* Multi-selection Align & Group */}
      {selectedNodeIds.length > 1 && (
        <div className="space-y-3 border-b border-slate-100 p-3.5">
          <div className="text-[10px] font-semibold text-slate-600">{t('inspector.align')}</div>
          <div className="grid grid-cols-6 gap-1">
            {(
              [
                { mode: 'left', Icon: AlignStartVertical, label: 'Alinhar à esquerda' },
                { mode: 'centerX', Icon: AlignCenterVertical, label: 'Centralizar horizontalmente' },
                { mode: 'right', Icon: AlignEndVertical, label: 'Alinhar à direita' },
                { mode: 'top', Icon: AlignStartHorizontal, label: 'Alinhar ao topo' },
                { mode: 'centerY', Icon: AlignCenterHorizontal, label: 'Centralizar verticalmente' },
                { mode: 'bottom', Icon: AlignEndHorizontal, label: 'Alinhar à base' }
              ] as const
            ).map(({ mode, Icon, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => alignSelected(mode)}
                aria-label={label}
                title={label}
                className="sf-focus flex h-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))}
          </div>
          {selectedNodeIds.length >= 3 && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => distributeSelected('horizontal')}
                className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                <AlignHorizontalSpaceAround className="h-3 w-3" aria-hidden="true" />
                {en ? 'Distribute H' : 'Distribuir H'}
              </button>
              <button
                type="button"
                onClick={() => distributeSelected('vertical')}
                className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                <AlignVerticalSpaceAround className="h-3 w-3" aria-hidden="true" />
                {en ? 'Distribute V' : 'Distribuir V'}
              </button>
            </div>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={groupSelected}
              className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#085952]"
            >
              <Group className="h-3.5 w-3.5" aria-hidden="true" />
              {t('inspector.group')}
            </button>
            <button
              type="button"
              onClick={deleteSelected}
              aria-label="Excluir selecionados"
              className="sf-focus rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Single Node OR Artboard Properties */}
      {selectedNodeIds.length <= 1 && (
        <div className="border-b border-slate-100 p-3.5">
          {!selectedNode ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5 text-[11px] tabular-nums">
                <label className="block">
                  <span className="text-[10px] text-slate-500">{t('inspector.width')}</span>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    value={doc.document.width}
                    onChange={(e) => updateDocumentMeta({ width: parseFloat(e.target.value) || 180 })}
                    className="sf-focus mt-0.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">{t('inspector.height')}</span>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    value={doc.document.height}
                    onChange={(e) => updateDocumentMeta({ height: parseFloat(e.target.value) || 110 })}
                    className="sf-focus mt-0.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">{t('inspector.unit')}</span>
                  <select
                    value={doc.document.unit}
                    onChange={(e) => updateDocumentMeta({ unit: e.target.value as PhysicalUnit })}
                    className="sf-focus mt-0.5 w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 font-medium text-slate-900"
                  >
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                    <option value="in">in</option>
                    <option value="px">px</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600">{t('inspector.bgColor')}</span>
                <input
                  type="color"
                  aria-label={t('inspector.bgColor')}
                  value={doc.document.backgroundColor}
                  onChange={(e) => updateDocumentMeta({ backgroundColor: e.target.value })}
                  className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                />
              </div>

              <div className="space-y-1.5 pt-1 text-[11px]">
                <label className="flex cursor-pointer items-center justify-between text-slate-700">
                  <span>{t('inspector.rulers')}</span>
                  <input type="checkbox" checked={showRulers} onChange={(e) => setShowRulers(e.target.checked)} className="accent-teal-700" />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-slate-700">
                  <span>{t('inspector.grid')}</span>
                  <input
                    type="checkbox"
                    checked={doc.document.grid.enabled}
                    onChange={(e) => updateDocumentMeta({ gridEnabled: e.target.checked })}
                    className="accent-teal-700"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-slate-700">
                  <span>{t('inspector.snapping')}</span>
                  <input type="checkbox" checked={snapEnabled} onChange={(e) => setSnapEnabled(e.target.checked)} className="accent-teal-700" />
                </label>
                <div className="space-y-1 rounded-lg border border-teal-200/80 bg-teal-50/45 px-2 py-1.5 text-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{en ? 'Insert into arrows' : 'Inserir em setas'}</span>
                    <div className="flex shrink-0 rounded-md border border-teal-200 bg-white p-0.5 text-[9.5px]" role="group" aria-label={en ? 'Smart connector insertion mode' : 'Modo de inserção em setas'}>
                      <button
                        type="button"
                        aria-pressed={connectorInsertMode === 'auto'}
                        onClick={() => setConnectorInsertMode('auto')}
                        className={`sf-focus rounded px-1.5 py-0.5 font-semibold ${
                          connectorInsertMode === 'auto' ? 'bg-teal-600 text-white' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Auto
                      </button>
                      <button
                        type="button"
                        aria-pressed={connectorInsertMode === 'ctrl'}
                        onClick={() => setConnectorInsertMode('ctrl')}
                        className={`sf-focus rounded px-1.5 py-0.5 font-semibold ${
                          connectorInsertMode === 'ctrl' ? 'bg-teal-600 text-white' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Ctrl
                      </button>
                    </div>
                  </div>
                  <p className="text-[9.5px] leading-tight text-slate-600">
                    {connectorInsertMode === 'auto'
                      ? en ? 'Auto: drop an item onto an arrow to split it.' : 'Auto: solte sobre uma seta para inserir no meio.'
                      : en ? 'Ctrl: hold Ctrl while dragging to insert into arrows.' : 'Ctrl: segure Ctrl ao arrastar para inserir em setas.'}
                  </p>
                </div>
                <label className="flex cursor-pointer items-center justify-between text-slate-700">
                  <span>{en ? 'Startup menu on open' : 'Menu inicial ao abrir'}</span>
                  <input
                    type="checkbox"
                    checked={showWelcomeOnStart}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setShowWelcomeOnStart(next);
                      try {
                        if (next) localStorage.removeItem(SKIP_WELCOME_KEY);
                        else localStorage.setItem(SKIP_WELCOME_KEY, '1');
                      } catch {
                        // Ignore storage errors
                      }
                    }}
                    className="accent-teal-700"
                  />
                </label>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                  <Eye className="h-3 w-3 text-teal-700" aria-hidden="true" />
                  {en ? 'Colorblindness simulator' : 'Simulador de daltonismo'}
                </div>
                <select
                  aria-label={en ? 'Color vision simulation' : 'Simulação de visão de cores'}
                  value={cvdMode}
                  onChange={(e) => setCvdMode(e.target.value as CvdMode)}
                  className="sf-focus w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800"
                >
                  {CVD_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {en ? m.labelEn : m.labelPt}
                    </option>
                  ))}
                </select>
                <div className="space-y-1.5 border-t border-slate-100 pt-2">
                  <span className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                    <span>{en ? 'Journal Theme (1-click)' : 'Tema de periódico (1 clique)'}</span>
                    <span className="text-[9px] font-normal text-slate-400">
                      {en ? 'size + font + arrows + palette' : 'mm + fonte + seta + cor'}
                    </span>
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {JOURNAL_THEMES.map((jt) => (
                      <button
                        key={jt.id}
                        type="button"
                        onClick={() => applyJournalThemeAction(jt.id)}
                        title={en ? jt.subtitleEn : jt.subtitlePt}
                        className="sf-focus flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left transition-colors hover:border-teal-500 hover:bg-teal-50/40"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-900">{jt.name}</span>
                          <span className="rounded bg-slate-100 px-1 py-0.2 font-mono text-[8.5px] font-semibold text-slate-600">
                            ≥{jt.minFontPt}pt
                          </span>
                        </div>
                        <span className="truncate text-[9px] text-slate-500">
                          {jt.widthMm}×{jt.heightMm} mm · {jt.fontFamily}
                        </span>
                        <div className="flex gap-0.5 pt-0.5">
                          {jt.swatchColors.map((hex) => (
                            <span
                              key={hex}
                              className="h-1.5 flex-1 rounded-xs ring-1 ring-black/10"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5 pt-1.5">
                  <span className="flex items-center justify-between text-[10px] font-medium text-slate-600">
                    <span>{en ? 'One-click figure harmonizer' : 'Harmonizar cores da figura (1 clique)'}</span>
                  </span>
                  {HARMONIZE_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => harmonizeFigurePalette(pal.id)}
                      disabled={doc.nodeOrder.length === 0}
                      title={
                        en
                          ? `Recolor shapes, arrows & brushes to ${pal.nameEn} (undoable with Ctrl+Z)`
                          : `Recolorir cartões, setas e pincéis para ${pal.namePt} (desfazível com Ctrl+Z)`
                      }
                      className="sf-focus flex w-full items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2 py-1 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/40 disabled:opacity-40"
                    >
                      <span className="w-24 truncate text-[10px] font-medium text-slate-700">
                        {en ? pal.nameEn : pal.namePt}
                      </span>
                      <div className="flex flex-1 gap-0.5">
                        {pal.accents.map((hex) => (
                          <span
                            key={hex}
                            className="h-2.5 flex-1 rounded-xs ring-1 ring-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900">
                    {selectedNode.name ?? selectedNode.id}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {t('inspector.selectHint')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={deleteSelected}
                  aria-label={en ? 'Delete selected element' : 'Excluir elemento selecionado'}
                  title={en ? 'Delete (Del)' : 'Excluir (Del)'}
                  className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Group unwrap */}
              {selectedNode.type === 'group' && (
                <button
                  type="button"
                  onClick={ungroupSelected}
                  className="sf-focus flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                >
                  <Ungroup className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('inspector.ungroup')} ({selectedNode.childIds.length} {en ? 'items' : 'itens'})
                </button>
              )}

              {/* Geometry (editable exact mm inputs + rotation) */}
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                  <Ruler className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  {t('inspector.posSize')}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                  <label className="flex items-center justify-between gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-teal-500 focus-within:bg-white">
                    <span className="text-[10px] font-medium text-slate-500">X</span>
                    <input
                      type="number"
                      step={0.5}
                      aria-label="X (mm)"
                      value={Number(fromCssPx(selectedNode.x, 'mm').toFixed(1))}
                      onChange={(e) => {
                        const mm = parseFloat(e.target.value);
                        if (!Number.isFinite(mm)) return;
                        updateNode(selectedNode.id, (n) => {
                          const nextX = toCssPx(mm, 'mm');
                          const dx = nextX - n.x;
                          n.x = nextX;
                          if (n.type === 'connector') {
                            n.sourceAnchor.x += dx;
                            n.targetAnchor.x += dx;
                          } else if (n.type === 'pathBrush') {
                            n.points = n.points.map((p) => ({ x: p.x + dx, y: p.y }));
                          }
                        }, 'Mover X');
                      }}
                      className="sf-bare-input w-16 bg-transparent text-right font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-teal-500 focus-within:bg-white">
                    <span className="text-[10px] font-medium text-slate-500">Y</span>
                    <input
                      type="number"
                      step={0.5}
                      aria-label="Y (mm)"
                      value={Number(fromCssPx(selectedNode.y, 'mm').toFixed(1))}
                      onChange={(e) => {
                        const mm = parseFloat(e.target.value);
                        if (!Number.isFinite(mm)) return;
                        updateNode(selectedNode.id, (n) => {
                          const nextY = toCssPx(mm, 'mm');
                          const dy = nextY - n.y;
                          n.y = nextY;
                          if (n.type === 'connector') {
                            n.sourceAnchor.y += dy;
                            n.targetAnchor.y += dy;
                          } else if (n.type === 'pathBrush') {
                            n.points = n.points.map((p) => ({ x: p.x, y: p.y + dy }));
                          }
                        }, 'Mover Y');
                      }}
                      className="sf-bare-input w-16 bg-transparent text-right font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-teal-500 focus-within:bg-white">
                    <span className="text-[10px] font-medium text-slate-500">{en ? 'W' : 'L'}</span>
                    <input
                      type="number"
                      min={2}
                      step={0.5}
                      disabled={selectedNode.type === 'connector' || Boolean(selectedNode.sizeLocked)}
                      aria-label={en ? 'Width (mm)' : 'Largura (mm)'}
                      value={Number(fromCssPx(selectedNode.width, 'mm').toFixed(1))}
                      onChange={(e) => {
                        const mm = parseFloat(e.target.value);
                        if (!Number.isFinite(mm) || mm < 2) return;
                        updateNode(selectedNode.id, (n) => {
                          n.width = Math.max(16, toCssPx(mm, 'mm'));
                        }, 'Ajustar largura');
                      }}
                      className="sf-bare-input w-16 bg-transparent text-right font-semibold text-slate-900 outline-none disabled:opacity-50"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-teal-500 focus-within:bg-white">
                    <span className="text-[10px] font-medium text-slate-500">{en ? 'H' : 'A'}</span>
                    <input
                      type="number"
                      min={2}
                      step={0.5}
                      disabled={selectedNode.type === 'connector' || Boolean(selectedNode.sizeLocked)}
                      aria-label={en ? 'Height (mm)' : 'Altura (mm)'}
                      value={Number(fromCssPx(selectedNode.height, 'mm').toFixed(1))}
                      onChange={(e) => {
                        const mm = parseFloat(e.target.value);
                        if (!Number.isFinite(mm) || mm < 2) return;
                        updateNode(selectedNode.id, (n) => {
                          n.height = Math.max(12, toCssPx(mm, 'mm'));
                        }, 'Ajustar altura');
                      }}
                      className="sf-bare-input w-16 bg-transparent text-right font-semibold text-slate-900 outline-none disabled:opacity-50"
                    />
                  </label>
                </div>
                {selectedNode.type !== 'connector' && (
                  <button
                    type="button"
                    onClick={() => toggleNodeSizeLock(selectedNode.id)}
                    aria-pressed={Boolean(selectedNode.sizeLocked)}
                    className={`sf-focus mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[10px] font-semibold transition-colors ${
                      selectedNode.sizeLocked
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800'
                    }`}
                  >
                    {selectedNode.sizeLocked
                      ? en ? 'Size locked — click to unlock' : 'Tamanho travado — clique p/ destravar'
                      : en ? 'Lock size (prevent accidental resize)' : 'Travar tamanho (evitar redimensionar)'}
                  </button>
                )}
                {selectedNode.type !== 'connector' && (
                  <label className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] tabular-nums focus-within:border-teal-500 focus-within:bg-white">
                    <span className="font-medium text-slate-500">{en ? 'Rotation (°)' : 'Rotação (°)'}</span>
                    <input
                      type="number"
                      step={5}
                      min={-360}
                      max={360}
                      aria-label={en ? 'Rotation in degrees' : 'Rotação em graus'}
                      value={Math.round(selectedNode.rotation)}
                      onChange={(e) => {
                        const deg = parseFloat(e.target.value);
                        if (!Number.isFinite(deg)) return;
                        updateNode(selectedNode.id, (n) => {
                          n.rotation = deg;
                        }, 'Rotacionar');
                      }}
                      className="sf-bare-input w-16 bg-transparent text-right font-semibold text-slate-900 outline-none"
                    />
                  </label>
                )}
              </div>

              {/* Flip & Opacity */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => updateNode(selectedNode.id, (n) => { n.flipX = !n.flipX; }, 'Espelhar H')}
                    aria-label={en ? 'Flip horizontally' : 'Espelhar horizontalmente'}
                    className={`sf-focus rounded-md border p-1.5 ${selectedNode.flipX ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateNode(selectedNode.id, (n) => { n.flipY = !n.flipY; }, 'Espelhar V')}
                    aria-label={en ? 'Flip vertically' : 'Espelhar verticalmente'}
                    className={`sf-focus rounded-md border p-1.5 ${selectedNode.flipY ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <label className="flex flex-1 items-center gap-2 text-[10px] text-slate-600 tabular-nums">
                  <span>{en ? 'Opac.' : 'Opac.'}</span>
                  <input
                    type="range"
                    aria-label={en ? 'Opacity' : 'Opacidade'}
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={selectedNode.opacity}
                    onChange={(e) => updateNode(selectedNode.id, (n) => { n.opacity = parseFloat(e.target.value); }, 'Ajustar opacidade')}
                    className="flex-1 accent-teal-700"
                  />
                  <span>{Math.round(selectedNode.opacity * 100)}%</span>
                </label>
              </div>

              {/* Icon Palette & Raster Background Remover */}
              {selectedNode.type === 'icon' && (
                <div className="space-y-2">
                  {(selectedNode as IconNode).assetId.startsWith('upload_img_') && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openBgEditorForNode(selectedNode.id)}
                        className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/80 px-3 py-2 text-[11px] font-semibold text-teal-900 transition-colors hover:border-teal-500 hover:bg-teal-100"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                        {t('inspector.removeBg')}
                      </button>
                      {(() => {
                        const aid = (selectedNode as IconNode).assetId;
                        const origUrl = originalRasterDataByAsset[aid];
                        const curSvg = svgAssets[aid] ?? '';
                        const hasEditedBg = Boolean(origUrl && curSvg && !curSvg.includes(origUrl));
                        if (!hasEditedBg) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => restoreOriginalImageForNode(selectedNode.id)}
                            title={en ? 'Restore original image' : 'Restaurar imagem original'}
                            className="sf-focus flex shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{en ? 'Orig.' : 'Original'}</span>
                          </button>
                        );
                      })()}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                      <Palette className="h-3 w-3 text-teal-700" aria-hidden="true" />
                      {t('inspector.iconColors')}
                    </span>
                    <button
                      type="button"
                      onClick={() => resetIconColors(selectedNode.id)}
                      className="sf-focus flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-teal-700 hover:bg-teal-50"
                    >
                      <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                      {t('inspector.restore')}
                    </button>
                  </div>
                  {iconPalette.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">
                      {en ? 'No editable solid colors detected.' : 'Nenhuma cor sólida editável detectada.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {iconPalette.slice(0, 12).map((origHex) => {
                        const activeHex = (selectedNode as IconNode).colorOverrides[origHex] ?? origHex;
                        const isModified = activeHex.toLowerCase() !== origHex.toLowerCase();
                        return (
                          <label
                            key={origHex}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-[10px] tabular-nums ${
                              isModified ? 'border-teal-300 bg-teal-50/50' : 'border-slate-200 bg-white'
                            }`}
                          >
                            <input
                              type="color"
                              aria-label={en ? `Change color ${origHex}` : `Trocar cor ${origHex}`}
                              value={activeHex}
                              onChange={(e) => setIconColorOverride(selectedNode.id, origHex, e.target.value)}
                              className="h-5 w-5 shrink-0 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                            />
                            <span className="truncate font-mono text-[10px] text-slate-700">{activeHex}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {iconPalette.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/80 p-2">
                      <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                        {en ? 'Apply colorblind-safe palette' : 'Aplicar paleta p/ daltonismo'}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {COLORBLIND_PALETTES.map((pal) => (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() => {
                              const overrides: Record<string, string> = {};
                              iconPalette.slice(0, 12).forEach((origHex, i) => {
                                overrides[origHex] = pal.colors[i % pal.colors.length]!;
                              });
                              setIconColorOverridesBatch(selectedNode.id, overrides);
                            }}
                            className="sf-focus flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
                          >
                            <span className="flex gap-0.5">
                              {pal.colors.slice(0, 3).map((c) => (
                                <span key={c} className="h-2 w-2 rounded-xs" style={{ backgroundColor: c }} />
                              ))}
                            </span>
                            {en ? pal.nameEn : pal.namePt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Shape Controls */}
              {selectedNode.type === 'shape' && (
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">{en ? 'Fill' : 'Preenchimento'}</span>
                    <input
                      type="color"
                      value={(selectedNode as ShapeNode).fill}
                      onChange={(e) => updateNode(selectedNode.id, (n) => { if (n.type === 'shape') n.fill = e.target.value; }, 'Cor da forma')}
                      className="h-6 w-8 cursor-pointer rounded border border-slate-200"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">{en ? 'Stroke' : 'Contorno'}</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={(selectedNode as ShapeNode).strokeStyle}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => {
                            if (n.type === 'shape') n.strokeStyle = e.target.value as 'solid' | 'dashed';
                          }, 'Traço da forma')
                        }
                        className="sf-focus rounded border border-slate-200 px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="solid">{en ? 'Solid' : 'Sólido'}</option>
                        <option value="dashed">{en ? 'Dashed' : 'Tracejado'}</option>
                      </select>
                      <input
                        type="color"
                        value={(selectedNode as ShapeNode).stroke}
                        onChange={(e) => updateNode(selectedNode.id, (n) => { if (n.type === 'shape') n.stroke = e.target.value; }, 'Contorno da forma')}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-200"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {COLORBLIND_PALETTES[0]!.colors.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        title={`Okabe-Ito ${hex}`}
                        onClick={() =>
                          updateNode(selectedNode.id, (n) => {
                            if (n.type === 'shape') n.fill = hex;
                          }, 'Cor Okabe-Ito')
                        }
                        className="sf-focus h-4 w-4 rounded-xs ring-1 ring-black/15 hover:scale-110"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Scientific Text Controls */}
              {selectedNode.type === 'text' && (
                <div className="space-y-2.5 text-[11px]">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                    <Type className="h-3 w-3 text-teal-700" aria-hidden="true" />
                    {en ? 'Scientific text' : 'Texto científico'}
                  </div>
                  <textarea
                    rows={3}
                    value={(selectedNode as TextNode).text}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => { if (n.type === 'text') n.text = e.target.value; }, 'Editar texto')
                    }
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-900 focus:bg-white"
                    placeholder={en ? 'Use H_{2}O or Ca^{2+} for sub/superscript' : 'Use H_{2}O ou Ca^{2+} para sub/sobrescrito'}
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => insertTextToken('_{2}')}
                      title={en ? 'Insert subscript' : 'Inserir subscrito'}
                      className="sf-focus rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-teal-50 hover:text-teal-800"
                    >
                      x<sub>2</sub>
                    </button>
                    <button
                      type="button"
                      onClick={() => insertTextToken('^{2+}')}
                      title={en ? 'Insert superscript' : 'Inserir sobrescrito'}
                      className="sf-focus rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-teal-50 hover:text-teal-800"
                    >
                      x<sup>2+</sup>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSymbols((v) => !v)}
                      className="sf-focus rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-teal-50 hover:text-teal-800"
                    >
                      α β Δ →
                    </button>
                  </div>

                  {showSymbols && (
                    <div className="sf-scroll max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
                      {SCIENTIFIC_SYMBOL_GROUPS.map((grp) => (
                        <div key={grp.label}>
                          <div className="mb-1 text-[9px] font-semibold text-slate-500">{en ? grp.labelEn : grp.label}</div>
                          <div className="flex flex-wrap gap-1">
                            {grp.symbols.map((sym) => (
                              <button
                                key={sym}
                                type="button"
                                onClick={() => insertTextToken(sym)}
                                className="sf-focus rounded bg-white px-1.5 py-0.5 text-[11px] ring-1 ring-slate-200 hover:bg-teal-50 hover:text-teal-800"
                              >
                                {sym}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-medium text-slate-600">
                        {en ? 'Typography' : 'Tipografia'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-font-picker', { detail: { nodeId: selectedNode.id } }))}
                          className="sf-focus flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                        >
                          {en ? '200+ fonts' : '200+ fontes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => fontInputRef.current?.click()}
                          className="sf-focus flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-700 hover:border-teal-400 hover:bg-teal-50"
                        >
                          <Upload className="h-2.5 w-2.5" aria-hidden="true" />
                          {en ? 'Import' : 'Importar'}
                        </button>
                      </div>
                      <input
                        ref={fontInputRef}
                        type="file"
                        accept=".ttf,.otf,.woff,.woff2"
                        onChange={(e) => void handleImportFont(e)}
                        className="hidden"
                      />
                    </div>

                    <select
                      aria-label={en ? 'Font family' : 'Família da fonte'}
                      value={(selectedNode as TextNode).fontFamily}
                      onChange={(e) => {
                        const val = e.target.value;
                        loadGoogleFontIfNeeded(val);
                        updateNode(selectedNode.id, (n) => { if (n.type === 'text') n.fontFamily = val; }, 'Trocar tipografia');
                        setTimeout(() => bumpBitmapVersion(), 250);
                      }}
                      className="sf-focus w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800"
                    >
                      {customFonts.length > 0 && (
                        <optgroup label={en ? 'Imported fonts (local)' : 'Fontes importadas (locais)'}>
                          {customFonts.map((f) => (
                            <option key={f.id} value={f.family}>{f.name}</option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Sans-serif">
                        {SCIENTIFIC_FONT_PRESETS.filter((p) => p.group === 'sans').map((p) => (
                          <option key={p.family} value={p.family}>{p.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Serif">
                        {SCIENTIFIC_FONT_PRESETS.filter((p) => p.group === 'serif').map((p) => (
                          <option key={p.family} value={p.family}>{p.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label={en ? 'Monospace (Sequences)' : 'Monoespaçada (Sequências)'}>
                        {SCIENTIFIC_FONT_PRESETS.filter((p) => p.group === 'mono').map((p) => (
                          <option key={p.family} value={p.family}>{p.label}</option>
                        ))}
                      </optgroup>
                    </select>

                    {fontMsg && (
                      <div className="rounded bg-teal-50 px-2 py-0.5 text-[10px] text-teal-800">{fontMsg}</div>
                    )}

                    {customFonts.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {customFonts.map((f) => (
                          <span
                            key={f.id}
                            className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-700"
                          >
                            {f.name}
                            <button
                              type="button"
                              title={en ? 'Remove imported font' : 'Remover fonte importada'}
                              onClick={() => {
                                void deleteCustomFont(f.id).then(() =>
                                  setCustomFonts((prev) => prev.filter((x) => x.id !== f.id))
                                );
                              }}
                              className="text-slate-400 hover:text-red-600"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {isLocalOnlyFontFamily((selectedNode as TextNode).fontFamily, customFonts) && (
                      <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[9.5px] text-amber-900">
                        {en
                          ? 'Local font: SVG may substitute on other PCs. Export PNG/PDF for exact look.'
                          : 'Fonte local: SVG pode substituir em outro PC. Exporte PNG/PDF para fidelidade.'}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => updateNode(selectedNode.id, (n) => {
                            if (n.type === 'text') n.fontWeight = isFontWeightBold(n.fontWeight) ? '400' : '700';
                          }, 'Negrito')}
                          aria-label={en ? 'Bold' : 'Negrito'}
                          className={`sf-focus rounded border p-1 ${
                            isFontWeightBold((selectedNode as TextNode).fontWeight)
                              ? 'border-teal-400 bg-teal-50 text-teal-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Bold className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateNode(selectedNode.id, (n) => {
                            if (n.type === 'text') n.fontStyle = n.fontStyle === 'italic' ? 'normal' : 'italic';
                          }, 'Itálico')}
                          aria-label={en ? 'Italic' : 'Itálico'}
                          className={`sf-focus rounded border p-1 ${
                            (selectedNode as TextNode).fontStyle === 'italic'
                              ? 'border-teal-400 bg-teal-50 text-teal-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Italic className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="flex gap-1">
                        {(
                          [
                            { id: 'left', Icon: AlignLeft, label: en ? 'Left' : 'Esquerda' },
                            { id: 'center', Icon: AlignCenter, label: en ? 'Center' : 'Centro' },
                            { id: 'right', Icon: AlignRight, label: en ? 'Right' : 'Direita' }
                          ] as const
                        ).map(({ id: alignId, Icon, label }) => (
                          <button
                            key={alignId}
                            type="button"
                            title={label}
                            onClick={() => updateNode(selectedNode.id, (n) => {
                              if (n.type === 'text') n.textAlign = alignId;
                            }, 'Alinhamento')}
                            className={`sf-focus rounded border p-1 ${
                              (selectedNode as TextNode).textAlign === alignId
                                ? 'border-teal-400 bg-teal-50 text-teal-800'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-slate-600">{en ? 'Size (pt)' : 'Tamanho (pt)'}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateTextFontSizePt(
                              selectedNode.id,
                              (selectedNode as TextNode).fontSizePt - ((selectedNode as TextNode).fontSizePt <= 8 ? 0.5 : 1)
                            )
                          }
                          aria-label={en ? 'Decrease font size' : 'Diminuir tamanho da letra'}
                          title={en ? 'Decrease font size' : 'Diminuir letra'}
                          className="sf-focus flex h-6 w-7 items-center justify-center rounded border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                        >
                          A−
                        </button>
                        <input
                          type="number"
                          min={2}
                          max={96}
                          step={0.5}
                          value={(selectedNode as TextNode).fontSizePt}
                          onChange={(e) => updateTextFontSizePt(selectedNode.id, parseFloat(e.target.value) || 8)}
                          className="sf-focus h-6 w-14 rounded border border-slate-300 px-1 text-center text-[11px] font-semibold tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateTextFontSizePt(
                              selectedNode.id,
                              (selectedNode as TextNode).fontSizePt + ((selectedNode as TextNode).fontSizePt < 8 ? 0.5 : 1)
                            )
                          }
                          aria-label={en ? 'Increase font size' : 'Aumentar tamanho da letra'}
                          title={en ? 'Increase font size' : 'Aumentar letra'}
                          className="sf-focus flex h-6 w-7 items-center justify-center rounded border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                        >
                          A+
                        </button>
                        <input
                          type="color"
                          aria-label={en ? 'Text color' : 'Cor do texto'}
                          value={(selectedNode as TextNode).fill}
                          onChange={(e) => updateNode(selectedNode.id, (n) => { if (n.type === 'text') n.fill = e.target.value; }, 'Cor do texto')}
                          className="h-6 w-7 cursor-pointer rounded border border-slate-200"
                        />
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label={en ? 'Font size slider' : 'Controle deslizante do tamanho da letra'}
                      min={4}
                      max={48}
                      step={0.5}
                      value={Math.min(48, Math.max(4, (selectedNode as TextNode).fontSizePt))}
                      onChange={(e) => updateTextFontSizePt(selectedNode.id, parseFloat(e.target.value))}
                      className="w-full accent-teal-700"
                    />
                  </div>
                  {(selectedNode as TextNode).fontSizePt < 6 && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
                      {en ? 'Recommended ≥ 6 pt for print legibility.' : 'Recomendado ≥ 6 pt para leitura em periódicos.'}
                    </p>
                  )}
                </div>
              )}

              {/* Connector Controls */}
              {selectedNode.type === 'connector' && (() => {
                const conn = selectedNode as ConnectorNode;
                const srcNode = conn.sourceAnchor.nodeId ? doc.nodes[conn.sourceAnchor.nodeId] : null;
                const tgtNode = conn.targetAnchor.nodeId ? doc.nodes[conn.targetAnchor.nodeId] : null;
                return (
                  <div className="space-y-2.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                        <ArrowRight className="h-3 w-3 text-teal-700" aria-hidden="true" />
                        {en ? 'Arrow / Scientific connector' : 'Seta / Conector científico'}
                      </span>
                      <button
                        type="button"
                        onClick={() => flipConnectorDirection(conn.id)}
                        title={en ? 'Reverse arrow direction' : 'Inverter direção da seta'}
                        className="sf-focus flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-medium text-slate-600 hover:border-teal-400 hover:text-teal-800"
                      >
                        <ArrowLeftRight className="h-2.5 w-2.5" aria-hidden="true" />
                        {en ? 'Flip' : 'Inverter'}
                      </button>
                    </div>
                    <div className="space-y-1 rounded-lg border border-slate-100 bg-slate-50/80 p-2 text-[10px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-1 text-slate-600">
                          <Link2 className={`h-3 w-3 shrink-0 ${srcNode ? 'text-amber-600' : 'text-slate-300'}`} aria-hidden="true" />
                          <span className="truncate">
                            {en ? 'Start:' : 'Origem:'}{' '}
                            <b className="text-slate-800">
                              {srcNode ? `${srcNode.name ?? srcNode.id} (${conn.sourceAnchor.side})` : en ? 'Free' : 'Livre'}
                            </b>
                          </span>
                        </span>
                        {srcNode && (
                          <button
                            type="button"
                            onClick={() => updateNode(conn.id, (n) => {
                              if (n.type === 'connector') {
                                n.sourceAnchor.nodeId = null;
                                n.sourceAnchor.side = 'custom';
                              }
                            }, 'Desancorar origem')}
                            title={en ? 'Detach start' : 'Desancorar origem'}
                            className="sf-focus rounded p-0.5 text-slate-400 hover:bg-white hover:text-red-600"
                          >
                            <Unlink2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-1 text-slate-600">
                          <Link2 className={`h-3 w-3 shrink-0 ${tgtNode ? 'text-amber-600' : 'text-slate-300'}`} aria-hidden="true" />
                          <span className="truncate">
                            {en ? 'End:' : 'Destino:'}{' '}
                            <b className="text-slate-800">
                              {tgtNode ? `${tgtNode.name ?? tgtNode.id} (${conn.targetAnchor.side})` : en ? 'Free' : 'Livre'}
                            </b>
                          </span>
                        </span>
                        {tgtNode && (
                          <button
                            type="button"
                            onClick={() => updateNode(conn.id, (n) => {
                              if (n.type === 'connector') {
                                n.targetAnchor.nodeId = null;
                                n.targetAnchor.side = 'custom';
                              }
                            }, 'Desancorar destino')}
                            title={en ? 'Detach end' : 'Desancorar destino'}
                            className="sf-focus rounded p-0.5 text-slate-400 hover:bg-white hover:text-red-600"
                          >
                            <Unlink2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="text-[9px] text-slate-400">
                        {en ? 'Drag endpoints onto element dots to anchor.' : 'Arraste as pontas sobre os pontos dos elementos.'}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">{en ? 'Curvature' : 'Curvatura'}</span>
                        <select
                          value={conn.curveStyle}
                          onChange={(e) =>
                            updateNode(conn.id, (n) => {
                              if (n.type === 'connector') n.curveStyle = e.target.value as ConnectorNode['curveStyle'];
                            }, 'Curvatura da seta')
                          }
                          className="sf-focus mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="straight">{en ? 'Straight' : 'Reta'}</option>
                          <option value="orthogonal">{en ? 'Orthogonal' : 'Ortogonal'}</option>
                          <option value="bezier">{en ? 'Bézier curve' : 'Curva Bézier'}</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">{en ? 'End marker' : 'Ponta final'}</span>
                        <select
                          value={conn.endMarker}
                          onChange={(e) =>
                            updateNode(conn.id, (n) => {
                              if (n.type === 'connector') n.endMarker = e.target.value as ConnectorNode['endMarker'];
                            }, 'Ponta final da seta')
                          }
                          className="sf-focus mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="arrow">{en ? 'Arrow (→)' : 'Seta (→)'}</option>
                          <option value="inhibitT">{en ? 'Inhibition (⊣)' : 'Inibição (⊣)'}</option>
                          <option value="double">{en ? 'Double (↠)' : 'Dupla (↠)'}</option>
                          <option value="none">{en ? 'None' : 'Nenhuma'}</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">{en ? 'Start marker' : 'Ponta inicial'}</span>
                        <select
                          value={conn.startMarker}
                          onChange={(e) =>
                            updateNode(conn.id, (n) => {
                              if (n.type === 'connector') n.startMarker = e.target.value as ConnectorNode['startMarker'];
                            }, 'Ponta inicial da seta')
                          }
                          className="sf-focus mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="none">{en ? 'None' : 'Nenhuma'}</option>
                          <option value="arrow">{en ? 'Arrow (←)' : 'Seta (←)'}</option>
                          <option value="inhibitT">{en ? 'Inhibition (⊢)' : 'Inibição (⊢)'}</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">{en ? 'Width (px)' : 'Espessura'}</span>
                        <input
                          type="number"
                          min={0.5}
                          max={12}
                          step={0.5}
                          value={conn.strokeWidth}
                          onChange={(e) =>
                            updateNode(conn.id, (n) => {
                              if (n.type === 'connector') n.strokeWidth = Math.max(0.5, parseFloat(e.target.value) || 1.5);
                            }, 'Espessura da seta')
                          }
                          className="sf-focus mt-0.5 w-full rounded border border-slate-200 px-1.5 py-1 text-[11px] tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between">
                      <select
                        value={conn.strokeStyle}
                        onChange={(e) =>
                          updateNode(conn.id, (n) => {
                            if (n.type === 'connector') n.strokeStyle = e.target.value as 'solid' | 'dashed';
                          }, 'Traço da seta')
                        }
                        className="sf-focus rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="solid">{en ? 'Solid line' : 'Linha contínua'}</option>
                        <option value="dashed">{en ? 'Dashed' : 'Tracejada'}</option>
                      </select>
                      <input
                        type="color"
                        aria-label={en ? 'Arrow color' : 'Cor da seta'}
                        value={conn.stroke}
                        onChange={(e) => updateNode(conn.id, (n) => { if (n.type === 'connector') n.stroke = e.target.value; }, 'Cor da seta')}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-200"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Parametric Scientific Path Brush Controls */}
              {selectedNode.type === 'pathBrush' && (() => {
                const pb = selectedNode as PathBrushNode;
                return (
                  <div className="space-y-2.5 text-[11px]">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
                      <Waves className="h-3 w-3 text-teal-700" aria-hidden="true" />
                      {en ? 'Scientific path brush' : 'Pincel paramétrico'}
                    </div>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">{en ? 'Structure type' : 'Tipo de estrutura'}</span>
                      <select
                        value={pb.brushKind}
                        onChange={(e) => {
                          const k = e.target.value as PathBrushKind;
                          const def = PATH_BRUSH_DEFAULTS[k];
                          updateNode(pb.id, (n) => {
                            if (n.type === 'pathBrush') {
                              n.brushKind = k;
                              n.stroke = def.stroke;
                              n.fill = def.fill;
                              n.spacing = def.spacing;
                              n.name = en ? def.labelEn : def.labelPt;
                            }
                          }, 'Trocar pincel científico');
                        }}
                        className="sf-focus mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      >
                        {(Object.keys(PATH_BRUSH_DEFAULTS) as PathBrushKind[]).map((k) => (
                          <option key={k} value={k}>
                            {en ? PATH_BRUSH_DEFAULTS[k].labelEn : PATH_BRUSH_DEFAULTS[k].labelPt}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[10px] text-slate-600 tabular-nums">
                      <div className="flex justify-between">
                        <span>{en ? 'Unit spacing / scale' : 'Espaçamento / escala'}</span>
                        <span className="font-semibold">{pb.spacing} px</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={28}
                        step={1}
                        value={pb.spacing}
                        onChange={(e) =>
                          updateNode(pb.id, (n) => {
                            if (n.type === 'pathBrush') n.spacing = parseFloat(e.target.value);
                          }, 'Espaçamento do pincel')
                        }
                        className="mt-1 w-full accent-teal-700"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-700">
                      <span>{en ? 'Closed curve (loop)' : 'Curva fechada (anel)'}</span>
                      <input
                        type="checkbox"
                        checked={pb.closed}
                        onChange={(e) =>
                          updateNode(pb.id, (n) => {
                            if (n.type === 'pathBrush') n.closed = e.target.checked;
                          }, 'Fechar curva')
                        }
                        className="accent-teal-700"
                      />
                    </label>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-600">
                        <input
                          type="color"
                          value={pb.stroke}
                          onChange={(e) => updateNode(pb.id, (n) => { if (n.type === 'pathBrush') n.stroke = e.target.value; }, 'Cor do contorno')}
                          className="h-6 w-7 cursor-pointer rounded border border-slate-200"
                        />
                        {en ? 'Stroke' : 'Traço'}
                      </label>
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-600">
                        <input
                          type="color"
                          value={pb.fill}
                          onChange={(e) => updateNode(pb.id, (n) => { if (n.type === 'pathBrush') n.fill = e.target.value; }, 'Cor de preenchimento')}
                          className="h-6 w-7 cursor-pointer rounded border border-slate-200"
                        />
                        {en ? 'Fill' : 'Preench.'}
                      </label>
                    </div>
                  </div>
                );
              })()}

              {/* Scale Bar Controls */}
              {selectedNode.type === 'scaleBar' && (
                <div className="space-y-2 text-[11px]">
                  <label className="block">
                    <span className="text-[10px] text-slate-500">{en ? 'Scale label' : 'Rótulo da escala'}</span>
                    <input
                      type="text"
                      value={(selectedNode as ScaleBarNode).label}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => {
                          if (n.type === 'scaleBar') n.label = e.target.value;
                        }, 'Editar escala')
                      }
                      className="sf-focus mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Editorial Warning */}
      {smallTexts.length > 0 && (
        <div className="border-b border-slate-100 p-3.5">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
            <div className="flex items-center gap-1.5 font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              {en ? 'Editorial warning' : 'Alerta editorial'} ({smallTexts.length})
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-amber-900/90">
              {en
                ? <>Text below <b>6 pt</b> may be illegible in print.</>
                : <>Texto abaixo de <b>6 pt</b> pode ficar ilegível na impressão.</>}
            </p>
          </div>
        </div>
      )}

      {/* Atomic History */}
      <div className="space-y-1.5 border-b border-slate-100 p-3.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-slate-800">
            <History className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {en ? 'Atomic history' : 'Histórico atômico'}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600 tabular-nums">
            {history.undoCount} undo · {history.redoCount} redo
          </span>
        </div>
        {history.undoLabels.length > 0 && (
          <div className="truncate rounded-md bg-slate-50 px-2 py-1 text-[10px] text-slate-500">
            {en ? 'Last:' : 'Última:'}{' '}
            <span className="font-medium text-slate-700">
              {history.undoLabels[history.undoLabels.length - 1]}
            </span>
          </div>
        )}
      </div>

      {/* Review Notes (Annotations) */}
      {(doc.annotations ?? []).length > 0 && (
        <div className="space-y-2 border-b border-slate-100 p-3.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-slate-800">
              <MessageSquare className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              {en ? 'Review notes' : 'Notas de revisão'} ({(doc.annotations ?? []).length})
            </span>
            <button
              type="button"
              onClick={toggleShowAnnotations}
              className="sf-focus rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-teal-400"
            >
              {showAnnotations ? (en ? 'Hide' : 'Ocultar') : en ? 'Show' : 'Mostrar'}
            </button>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto sf-scroll">
            {(doc.annotations ?? []).map((ann, idx) => (
              <div
                key={ann.id}
                className={`flex items-start gap-1.5 rounded-lg border p-1.5 text-[10px] ${
                  activeAnnotationId === ann.id
                    ? 'border-amber-400 bg-amber-50'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveAnnotationId(activeAnnotationId === ann.id ? null : ann.id)}
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${
                    ann.resolved ? 'bg-slate-400' : 'bg-amber-500'
                  }`}
                >
                  {idx + 1}
                </button>
                <div className="min-w-0 flex-1">
                  <div className={`truncate ${ann.resolved ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                    {ann.text || (en ? 'Empty note' : 'Nota vazia')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateAnnotation(ann.id, { resolved: !ann.resolved })}
                  title={ann.resolved ? (en ? 'Reopen' : 'Reabrir') : en ? 'Resolve' : 'Resolver'}
                  className="shrink-0 text-slate-400 hover:text-emerald-600"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteAnnotation(ann.id)}
                  title={en ? 'Delete' : 'Excluir'}
                  className="shrink-0 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Credits */}
      <div className="flex-1 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-slate-800">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>{en ? 'Credits' : 'Créditos'} ({credits.entries.length})</span>
          </span>
          <button
            type="button"
            onClick={() => void copyCredits()}
            aria-live="polite"
            className="sf-focus flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
          >
            {copiedCredits ? <Check className="h-2.5 w-2.5 text-teal-700" /> : <Copy className="h-2.5 w-2.5" />}
            <span>{copiedCredits ? t('common.copied') : t('common.copy')}</span>
          </button>
        </div>

        {credits.warnings.map((w, idx) => (
          <div key={idx} className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-950">
            {w}
          </div>
        ))}

        <div className="mt-2 space-y-1.5 text-[10px]">
          {credits.entries.slice(0, 8).map((entry) => (
            <div key={entry.assetId} className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2">
              <div className="truncate font-medium text-slate-800">{entry.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-slate-500">
                <span className="truncate">{entry.author}</span>
                <span>·</span>
                <span className="font-medium text-slate-700">{entry.license}</span>
                <span className="tabular-nums">(×{entry.usageCount})</span>
              </div>
            </div>
          ))}
          {credits.entries.length > 8 && (
            <div className="pt-0.5 text-center text-[10px] text-slate-500 tabular-nums">
              + {credits.entries.length - 8} {en ? 'in full report' : 'no relatório completo'}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
