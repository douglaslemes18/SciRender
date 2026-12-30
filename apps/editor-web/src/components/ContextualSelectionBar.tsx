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
  ArrowLeftRight,
  Bold,
  ChevronDown,
  CopyPlus,
  FlipHorizontal2,
  FlipVertical2,
  Group,
  Italic,
  Lock,
  Maximize2,
  Minimize2,
  Paintbrush,
  PaintRoller,
  PlusCircle,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Ungroup,
  Unlock,
  Unlink2
} from 'lucide-react';
import {
  countNodeAnchoredConnectors,
  extractColorsFromSvg,
  PATH_BRUSH_DEFAULTS,
  type ConnectorNode,
  type IconNode,
  type PathBrushKind,
  type PathBrushNode,
  type ScaleBarNode,
  type ShapeNode,
  type TextNode
} from '@scifig/editor-core';
import {
  getPrimaryFontName,
  isFontWeightBold,
  type CustomFontRecord
} from '../lib/fonts.js';
import { useI18n } from '../lib/i18n.js';
import { formatShortcutLabel, useShortcuts } from '../lib/shortcuts.js';
import { useEditorStore } from '../store/editor-store.js';

interface ContextualSelectionBarProps {
  customFonts: CustomFontRecord[];
  hidden?: boolean;
}

/**
 * Dynamic BioRender/Canva-style floating toolbar anchored at top-center
 * below the ruler. Adapts to every selection type (Text, Shape, Arrow,
 * Icon, PathBrush, ScaleBar, Group, and Multi-select) without ever
 * overlapping adjacent canvas elements or node label badges.
 */
export function ContextualSelectionBar({ customFonts, hidden = false }: ContextualSelectionBarProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const { shortcuts } = useShortcuts();

  const doc = useEditorStore((s) => s.doc);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const copiedStyle = useEditorStore((s) => s.copiedStyle);
  const copyStyleSelected = useEditorStore((s) => s.copyStyleSelected);
  const pasteStyleSelected = useEditorStore((s) => s.pasteStyleSelected);
  const svgAssets = useEditorStore((s) => s.svgAssets);
  const extractedColorsByAsset = useEditorStore((s) => s.extractedColorsByAsset);
  const updateNode = useEditorStore((s) => s.updateNode);
  const updateTextFontSizePt = useEditorStore((s) => s.updateTextFontSizePt);
  const setIconColorOverride = useEditorStore((s) => s.setIconColorOverride);
  const openBgEditorForNode = useEditorStore((s) => s.openBgEditorForNode);
  const flipConnectorDirection = useEditorStore((s) => s.flipConnectorDirection);
  const alignSelected = useEditorStore((s) => s.alignSelected);
  const distributeSelected = useEditorStore((s) => s.distributeSelected);
  const scaleSelected = useEditorStore((s) => s.scaleSelected);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const ungroupSelected = useEditorStore((s) => s.ungroupSelected);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const unlinkNodeConnectors = useEditorStore((s) => s.unlinkNodeConnectors);
  const toggleNodeSizeLock = useEditorStore((s) => s.toggleNodeSizeLock);
  const editingAnchorsNodeId = useEditorStore((s) => s.editingAnchorsNodeId);
  const setEditingAnchorsNodeId = useEditorStore((s) => s.setEditingAnchorsNodeId);
  const bumpBitmapVersion = useEditorStore((s) => s.bumpBitmapVersion);

  if (hidden || selectedNodeIds.length === 0) return null;

  const shellCls =
    'pointer-events-auto sf-scroll absolute top-7 left-1/2 z-30 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-200/95 bg-white/95 px-1.5 py-1 text-[11px] shadow-[0_8px_24px_rgba(15,23,42,0.12)] backdrop-blur-xs max-md:top-2 max-md:py-1.5 max-md:gap-1 max-md:[&_button]:min-h-[34px] max-md:[&_button]:min-w-[34px]';

  const mobileEditPill = (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-mobile-inspector'))}
      aria-label={en ? 'Open full editor panel' : 'Abrir painel completo de edição'}
      className="sf-focus flex h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 text-[11px] font-semibold text-white md:hidden"
    >
      <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{en ? 'Edit' : 'Editar'}</span>
    </button>
  );

  const singleNode = selectedNodeIds.length === 1 ? doc.nodes[selectedNodeIds[0]!] : undefined;
  const hasAnchoredConnectors = Boolean(
    singleNode && singleNode.type !== 'connector' && countNodeAnchoredConnectors(doc, singleNode.id) > 0
  );

  const sizeLockHint = formatShortcutLabel(shortcuts.toggleSizeLock);
  const sizeLockPill =
    singleNode && singleNode.type !== 'connector' ? (
      <button
        type="button"
        onClick={() => toggleNodeSizeLock(singleNode.id)}
        aria-pressed={Boolean(singleNode.sizeLocked)}
        aria-label={
          singleNode.sizeLocked
            ? en ? `Unlock size (${sizeLockHint})` : `Destravar tamanho (${sizeLockHint})`
            : en ? `Lock size (${sizeLockHint})` : `Travar tamanho (${sizeLockHint})`
        }
        title={
          singleNode.sizeLocked
            ? en
              ? `Unlock resizing (${sizeLockHint})`
              : `Destravar alteração de tamanho (${sizeLockHint})`
            : en
              ? `Lock size — prevents accidental resizing (${sizeLockHint})`
              : `Travar tamanho — impede alterar tamanho sem querer (${sizeLockHint})`
        }
        className={`sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors max-md:min-h-[34px] max-md:px-2.5 ${
          singleNode.sizeLocked
            ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
            : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800'
        }`}
      >
        {singleNode.sizeLocked ? (
          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <Unlock className="h-3 w-3 shrink-0" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">
          {singleNode.sizeLocked
            ? en ? 'Size locked' : 'Tam. travado'
            : en ? 'Lock size' : 'Travar tam.'}
        </span>
      </button>
    ) : null;

  const unlinkPill =
    singleNode && singleNode.type !== 'connector' ? (
      <>
        {hasAnchoredConnectors && (
          <button
            type="button"
            onClick={() => unlinkNodeConnectors(singleNode.id)}
            aria-label={
              en
                ? 'Unlink from flow (Ctrl + drag on desktop)'
                : 'Desvincular do fluxo (Ctrl + arrastar no desktop)'
            }
            title={
              en
                ? 'Unlink arrows from this element (reconnects A → C if in the middle) · Tip: Ctrl + drag'
                : 'Desvincular setas deste elemento (reconecta A → C se estiver no meio) · Dica: Ctrl + arrastar'
            }
            className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 max-md:min-h-[34px] max-md:px-2.5 max-md:py-1.5"
          >
            <Unlink2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{en ? 'Unlink' : 'Desvincular'}</span>
          </button>
        )}
        {sizeLockPill}
        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
      </>
    ) : null;

  const copyStyleHint = formatShortcutLabel(shortcuts.copyStyle, en);
  const pasteStyleHint = formatShortcutLabel(shortcuts.pasteStyle, en);
  const dupHint = formatShortcutLabel(shortcuts.duplicate, en);
  const delHint = formatShortcutLabel(shortcuts.deleteSelected, en);
  const groupHint = formatShortcutLabel(shortcuts.group, en);

  const commonTail = (
    <>
      <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
      <button
        type="button"
        onClick={copyStyleSelected}
        aria-label={en ? `Copy style (${copyStyleHint})` : `Copiar estilo (${copyStyleHint})`}
        title={en ? `Copy style (${copyStyleHint})` : `Copiar estilo (${copyStyleHint})`}
        className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-teal-800"
      >
        <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {copiedStyle && (
        <button
          type="button"
          onClick={pasteStyleSelected}
          aria-label={en ? `Paste style (${pasteStyleHint})` : `Colar estilo (${pasteStyleHint})`}
          title={en ? `Paste copied style (${pasteStyleHint})` : `Colar estilo copiado (${pasteStyleHint})`}
          className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-50 text-teal-800 ring-1 ring-teal-300 hover:bg-teal-100"
        >
          <PaintRoller className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={duplicateSelected}
        aria-label={en ? `Duplicate (${dupHint})` : `Duplicar (${dupHint})`}
        title={en ? `Duplicate (${dupHint})` : `Duplicar (${dupHint})`}
        className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-teal-800"
      >
        <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={deleteSelected}
        aria-label={en ? `Delete (${delHint})` : `Excluir (${delHint})`}
        title={en ? `Delete (${delHint})` : `Excluir (${delHint})`}
        className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </>
  );

  // Multi-selection bar (2+ nodes)
  if (selectedNodeIds.length > 1) {
    const anyUnlocked = selectedNodeIds.some((id) => {
      const n = doc.nodes[id];
      return Boolean(n && n.type !== 'connector' && !n.sizeLocked);
    });
    const allSizeLocked = !anyUnlocked;
    return (
      <div role="toolbar" aria-label={en ? 'Selection actions' : 'Ações da seleção'} className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        <span className="shrink-0 px-1.5 text-[10px] font-semibold text-teal-800 tabular-nums">
          {selectedNodeIds.length} {en ? 'sel.' : 'sel.'}
        </span>
        <button
          type="button"
          onClick={() => toggleNodeSizeLock()}
          aria-pressed={allSizeLocked}
          title={allSizeLocked ? (en ? `Unlock size (${sizeLockHint})` : `Destravar tamanho (${sizeLockHint})`) : (en ? `Lock size (${sizeLockHint})` : `Travar tamanho (${sizeLockHint})`)}
          className={`sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
            allSizeLocked
              ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800'
          }`}
        >
          {allSizeLocked ? <Lock className="h-3 w-3 shrink-0" aria-hidden="true" /> : <Unlock className="h-3 w-3 shrink-0" aria-hidden="true" />}
          <span className="whitespace-nowrap">{allSizeLocked ? (en ? 'Size locked' : 'Tam. travado') : (en ? 'Lock size' : 'Travar tam.')}</span>
        </button>
        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label={en ? 'Resize all selected' : 'Redimensionar todos'}>
          <button
            type="button"
            disabled={allSizeLocked}
            onClick={() => scaleSelected(1 / 1.12)}
            aria-label={en ? 'Shrink all selected (-10%)' : 'Diminuir todos os selecionados (-10%)'}
            title={
              allSizeLocked
                ? en ? 'Unlock size first' : 'Destrave o tamanho primeiro'
                : en ? 'Shrink all selected proportionally' : 'Diminuir todos proporcionalmente (mantém setas)'
            }
            className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-40"
          >
            <Minimize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">{en ? 'Shrink' : 'Diminuir'}</span>
          </button>
          <button
            type="button"
            disabled={allSizeLocked}
            onClick={() => scaleSelected(1.12)}
            aria-label={en ? 'Expand all selected (+12%)' : 'Expandir todos os selecionados (+12%)'}
            title={
              allSizeLocked
                ? en ? 'Unlock size first' : 'Destrave o tamanho primeiro'
                : en ? 'Expand all selected proportionally' : 'Expandir todos proporcionalmente (mantém setas)'
            }
            className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-40"
          >
            <Maximize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">{en ? 'Expand' : 'Expandir'}</span>
          </button>
        </div>
        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
        {(
          [
            { mode: 'left', Icon: AlignStartVertical, label: en ? 'Align left' : 'Alinhar esquerda' },
            { mode: 'centerX', Icon: AlignCenterVertical, label: en ? 'Align center X' : 'Centralizar horizontal' },
            { mode: 'right', Icon: AlignEndVertical, label: en ? 'Align right' : 'Alinhar direita' },
            { mode: 'top', Icon: AlignStartHorizontal, label: en ? 'Align top' : 'Alinhar topo' },
            { mode: 'centerY', Icon: AlignCenterHorizontal, label: en ? 'Align center Y' : 'Centralizar vertical' },
            { mode: 'bottom', Icon: AlignEndHorizontal, label: en ? 'Align bottom' : 'Alinhar base' }
          ] as const
        ).map(({ mode, Icon, label }) => (
          <button
            key={mode}
            type="button"
            onClick={() => alignSelected(mode)}
            aria-label={label}
            title={label}
            className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800"
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ))}

        {selectedNodeIds.length >= 3 && (
          <>
            <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => distributeSelected('horizontal')}
              aria-label={en ? 'Distribute horizontally' : 'Distribuir horizontalmente'}
              title={en ? 'Equal horizontal spacing' : 'Espaçamento horizontal igual'}
              className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800"
            >
              <AlignHorizontalSpaceAround className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => distributeSelected('vertical')}
              aria-label={en ? 'Distribute vertically' : 'Distribuir verticalmente'}
              title={en ? 'Equal vertical spacing' : 'Espaçamento vertical igual'}
              className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800"
            >
              <AlignVerticalSpaceAround className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        )}

        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />
        <button
          type="button"
          onClick={groupSelected}
          title={en ? `Group (${groupHint})` : `Agrupar (${groupHint})`}
          className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md bg-teal-50 px-2 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
        >
          <Group className="h-3 w-3" aria-hidden="true" />
          <span>{en ? 'Group' : 'Agrupar'}</span>
        </button>
        {commonTail}
      </div>
    );
  }

  const node = doc.nodes[selectedNodeIds[0]!];
  if (!node) return null;

  // Text bar
  if (node.type === 'text') {
    const t = node as TextNode;
    const isBoldActive = isFontWeightBold(t.fontWeight);
    const activeFontLabel = getPrimaryFontName(t.fontFamily);
    void customFonts;
    void bumpBitmapVersion;
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        {unlinkPill}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-font-picker', { detail: { nodeId: t.id } }))}
          aria-label={en ? 'Choose font family (200+ fonts)' : 'Escolher tipografia (200+ fontes)'}
          title={en ? 'Open Typography Explorer (200+ fonts, favorites, pairings)' : 'Abrir Explorador de Tipografia (200+ fontes, favoritas, pares)'}
          className="sf-focus flex h-7 max-w-[132px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-800 hover:border-teal-400 hover:bg-teal-50/60"
        >
          <span className="truncate" style={{ fontFamily: t.fontFamily }}>{activeFontLabel}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
        </button>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

        <button
          type="button"
          onClick={() => updateTextFontSizePt(t.id, t.fontSizePt - (t.fontSizePt <= 8 ? 0.5 : 1))}
          aria-label={en ? 'Decrease size' : 'Diminuir letra'}
          className="sf-focus flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-slate-700 hover:bg-slate-100"
        >
          A−
        </button>
        <input
          type="number"
          min={2}
          max={96}
          step={0.5}
          aria-label={en ? 'Font size (pt)' : 'Tamanho da letra (pt)'}
          value={t.fontSizePt}
          onChange={(e) => updateTextFontSizePt(t.id, parseFloat(e.target.value) || 8)}
          className="sf-focus h-7 w-11 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-center text-[11px] font-semibold tabular-nums"
        />
        <button
          type="button"
          onClick={() => updateTextFontSizePt(t.id, t.fontSizePt + (t.fontSizePt < 8 ? 0.5 : 1))}
          aria-label={en ? 'Increase size' : 'Aumentar letra'}
          className="sf-focus flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-slate-700 hover:bg-slate-100"
        >
          A+
        </button>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden="true" />

        <button
          type="button"
          onClick={() => updateNode(t.id, (n) => {
            if (n.type === 'text') n.fontWeight = isFontWeightBold(n.fontWeight) ? '400' : '700';
          }, 'Negrito')}
          aria-label={en ? 'Bold' : 'Negrito'}
          className={`sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
            isBoldActive ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-300' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Bold className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => updateNode(t.id, (n) => {
            if (n.type === 'text') n.fontStyle = n.fontStyle === 'italic' ? 'normal' : 'italic';
          }, 'Itálico')}
          aria-label={en ? 'Italic' : 'Itálico'}
          className={`sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
            t.fontStyle === 'italic' ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-300' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Italic className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => updateNode(t.id, (n) => { if (n.type === 'text') n.text = `${n.text}_{2}`; }, 'Inserir subscrito')}
          title={en ? 'Append subscript' : 'Adicionar subscrito'}
          className="sf-focus flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
        >
          x<sub>2</sub>
        </button>
        <button
          type="button"
          onClick={() => updateNode(t.id, (n) => { if (n.type === 'text') n.text = `${n.text}^{2+}`; }, 'Inserir sobrescrito')}
          title={en ? 'Append superscript' : 'Adicionar sobrescrito'}
          className="sf-focus flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
        >
          x<sup>2</sup>
        </button>
        <button
          type="button"
          title={en ? 'Cycle alignment' : 'Alternar alinhamento'}
          onClick={() => updateNode(t.id, (n) => {
            if (n.type === 'text') {
              n.textAlign = n.textAlign === 'left' ? 'center' : n.textAlign === 'center' ? 'right' : 'left';
            }
          }, 'Alinhamento')}
          className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
        >
          {t.textAlign === 'center' ? (
            <AlignCenter className="h-3.5 w-3.5" aria-hidden="true" />
          ) : t.textAlign === 'right' ? (
            <AlignRight className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <input
          type="color"
          aria-label={en ? 'Text color' : 'Cor do texto'}
          value={t.fill}
          onChange={(e) => updateNode(t.id, (n) => { if (n.type === 'text') n.fill = e.target.value; }, 'Cor do texto')}
          className="h-6 w-6 shrink-0 cursor-pointer"
        />
        {commonTail}
      </div>
    );
  }

  // Shape bar
  if (node.type === 'shape') {
    const s = node as ShapeNode;
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        {unlinkPill}
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('scirender:open-replace-item', { detail: { nodeId: s.id } })
            )
          }
          aria-label={
            en
              ? 'Replace shape with icon or AI SVG (keeps arrows)'
              : 'Substituir forma por ícone ou SVG de IA (mantém setas)'
          }
          title={
            en
              ? 'Replace shape with a catalog icon or AI-generated SVG — keeps all connected arrows'
              : 'Substituir caixa/forma por ícone do catálogo ou SVG gerado por IA — mantém todas as setas'
          }
          className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 text-[10px] font-semibold text-teal-900 transition-colors hover:bg-teal-100 max-md:min-h-[34px] max-md:px-2.5"
        >
          <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{en ? 'Replace' : 'Substituir'}</span>
        </button>
        <button
          type="button"
          onClick={() => setEditingAnchorsNodeId(editingAnchorsNodeId === node.id ? null : node.id)}
          aria-pressed={editingAnchorsNodeId === node.id}
          title={
            en
              ? 'Add/move custom arrow anchor points with center & cross-image guides'
              : 'Adicionar/mover pontos fixos de seta com guias centrais e entre imagens'
          }
          className={`sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors max-md:min-h-[34px] max-md:px-2.5 ${
            editingAnchorsNodeId === node.id
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900'
          }`}
        >
          <PlusCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{en ? 'Points' : 'Pontos'}</span>
        </button>
        <label className="flex shrink-0 items-center gap-1 px-1 text-[10px] text-slate-600">
          <input
            type="color"
            aria-label={en ? 'Fill color' : 'Cor de preenchimento'}
            value={s.fill}
            onChange={(e) => updateNode(s.id, (n) => { if (n.type === 'shape') n.fill = e.target.value; }, 'Preenchimento')}
            className="h-6 w-6 cursor-pointer"
          />
          <span>{en ? 'Fill' : 'Fundo'}</span>
        </label>
        <label className="flex shrink-0 items-center gap-1 px-1 text-[10px] text-slate-600">
          <input
            type="color"
            aria-label={en ? 'Stroke color' : 'Cor do contorno'}
            value={s.stroke}
            onChange={(e) => updateNode(s.id, (n) => { if (n.type === 'shape') n.stroke = e.target.value; }, 'Contorno')}
            className="h-6 w-6 cursor-pointer"
          />
          <span>{en ? 'Border' : 'Borda'}</span>
        </label>
        <select
          aria-label={en ? 'Stroke style' : 'Estilo da borda'}
          value={s.strokeStyle}
          onChange={(e) => updateNode(s.id, (n) => {
            if (n.type === 'shape') n.strokeStyle = e.target.value as 'solid' | 'dashed';
          }, 'Estilo do traço')}
          className="sf-focus h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px]"
        >
          <option value="solid">{en ? 'Solid' : 'Sólida'}</option>
          <option value="dashed">{en ? 'Dashed' : 'Tracej.'}</option>
        </select>
        <input
          type="number"
          min={0}
          max={12}
          step={0.5}
          aria-label={en ? 'Stroke width' : 'Espessura da borda'}
          title={en ? 'Border width (px)' : 'Espessura (px)'}
          value={s.strokeWidth}
          onChange={(e) => updateNode(s.id, (n) => {
            if (n.type === 'shape') n.strokeWidth = Math.max(0, parseFloat(e.target.value) || 0);
          }, 'Espessura da borda')}
          className="sf-focus h-7 w-11 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-center text-[10px] font-semibold tabular-nums"
        />
        {s.shapeKind === 'roundedRect' && (
          <label className="flex shrink-0 items-center gap-1 px-1 text-[10px] text-slate-600 tabular-nums" title={en ? 'Corner radius' : 'Raio dos cantos'}>
            <span>R</span>
            <input
              type="number"
              min={0}
              max={64}
              value={s.cornerRadius}
              onChange={(e) => updateNode(s.id, (n) => {
                if (n.type === 'shape') n.cornerRadius = Math.max(0, parseFloat(e.target.value) || 0);
              }, 'Raio dos cantos')}
              className="sf-focus h-7 w-10 rounded-md border border-slate-200 bg-white px-1 text-center text-[10px] font-semibold"
            />
          </label>
        )}
        {commonTail}
      </div>
    );
  }

  // Connector / Arrow bar
  if (node.type === 'connector') {
    const c = node as ConnectorNode;
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        <select
          aria-label={en ? 'Arrow curve' : 'Tipo de curva'}
          value={c.curveStyle}
          onChange={(e) => updateNode(c.id, (n) => {
            if (n.type === 'connector') n.curveStyle = e.target.value as ConnectorNode['curveStyle'];
          }, 'Curva da seta')}
          className="sf-focus h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px]"
        >
          <option value="straight">{en ? 'Straight' : 'Reta'}</option>
          <option value="orthogonal">{en ? 'Ortho' : 'Ortogonal'}</option>
          <option value="bezier">{en ? 'Bézier' : 'Curva'}</option>
        </select>
        <select
          aria-label={en ? 'End marker' : 'Ponta final'}
          value={c.endMarker}
          onChange={(e) => updateNode(c.id, (n) => {
            if (n.type === 'connector') n.endMarker = e.target.value as ConnectorNode['endMarker'];
          }, 'Ponta final')}
          className="sf-focus h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px]"
        >
          <option value="arrow">→</option>
          <option value="inhibitT">⊣ {en ? 'Inhib.' : 'Inib.'}</option>
          <option value="double">↠</option>
          <option value="none">—</option>
        </select>
        <select
          aria-label={en ? 'Line style' : 'Estilo da linha'}
          value={c.strokeStyle}
          onChange={(e) => updateNode(c.id, (n) => {
            if (n.type === 'connector') n.strokeStyle = e.target.value as 'solid' | 'dashed';
          }, 'Traço da seta')}
          className="sf-focus h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px]"
        >
          <option value="solid">{en ? 'Solid' : 'Contínua'}</option>
          <option value="dashed">{en ? 'Dashed' : 'Tracej.'}</option>
        </select>
        <input
          type="number"
          min={0.5}
          max={10}
          step={0.5}
          aria-label={en ? 'Line width' : 'Espessura'}
          value={c.strokeWidth}
          onChange={(e) => updateNode(c.id, (n) => {
            if (n.type === 'connector') n.strokeWidth = Math.max(0.5, parseFloat(e.target.value) || 1.5);
          }, 'Espessura da seta')}
          className="sf-focus h-7 w-11 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-center text-[10px] font-semibold tabular-nums"
        />
        <input
          type="color"
          aria-label={en ? 'Arrow color' : 'Cor da seta'}
          value={c.stroke}
          onChange={(e) => updateNode(c.id, (n) => { if (n.type === 'connector') n.stroke = e.target.value; }, 'Cor da seta')}
          className="h-6 w-6 shrink-0 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => flipConnectorDirection(c.id)}
          aria-label={en ? 'Reverse direction' : 'Inverter direção'}
          title={en ? 'Reverse arrow direction' : 'Inverter direção da seta'}
          className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {commonTail}
      </div>
    );
  }

  // Icon quick-recolor & flip bar
  if (node.type === 'icon') {
    const ic = node as IconNode;
    const colors =
      (extractedColorsByAsset[ic.assetId]?.length
        ? extractedColorsByAsset[ic.assetId]
        : svgAssets[ic.assetId]
        ? extractColorsFromSvg(svgAssets[ic.assetId]!)
        : []) ?? [];
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        {unlinkPill}
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('scirender:open-replace-item', { detail: { nodeId: ic.id } })
            )
          }
          aria-label={
            en
              ? 'Replace item or generate new SVG (keeps arrows)'
              : 'Substituir item ou gerar SVG novo (mantém setas)'
          }
          title={
            en
              ? 'Replace item with another icon or AI-generated SVG — keeps all connected arrows'
              : 'Substituir item por outro ícone ou gerar SVG novo com IA — mantém todas as setas'
          }
          className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 text-[10px] font-semibold text-teal-900 transition-colors hover:bg-teal-100 max-md:min-h-[34px] max-md:px-2.5"
        >
          <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{en ? 'Replace' : 'Substituir'}</span>
        </button>
        <button
          type="button"
          onClick={() => setEditingAnchorsNodeId(editingAnchorsNodeId === node.id ? null : node.id)}
          aria-pressed={editingAnchorsNodeId === node.id}
          title={
            en
              ? 'Add/move custom arrow anchor points with center & cross-image guides'
              : 'Adicionar/mover pontos fixos de seta com guias centrais e entre imagens'
          }
          className={`sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors max-md:min-h-[34px] max-md:px-2.5 ${
            editingAnchorsNodeId === node.id
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900'
          }`}
        >
          <PlusCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{en ? 'Points' : 'Pontos'}</span>
        </button>
        {ic.assetId.startsWith('upload_img_') && (
          <button
            type="button"
            onClick={() => openBgEditorForNode(ic.id)}
            className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 text-[10px] font-semibold text-teal-800 hover:bg-teal-100 max-md:min-h-[34px] max-md:px-2.5"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{en ? 'BG' : 'Fundo'}</span>
          </button>
        )}
        {colors.slice(0, 4).map((origHex) => (
          <input
            key={origHex}
            type="color"
            title={origHex}
            aria-label={en ? `Recolor ${origHex}` : `Trocar cor ${origHex}`}
            value={ic.colorOverrides[origHex] ?? origHex}
            onChange={(e) => setIconColorOverride(ic.id, origHex, e.target.value)}
            className="h-6 w-6 shrink-0 cursor-pointer"
          />
        ))}
        <button
          type="button"
          onClick={() => updateNode(ic.id, (n) => { n.flipX = !n.flipX; }, 'Espelhar H')}
          aria-label={en ? 'Flip horizontal' : 'Espelhar horizontal'}
          className={`sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${ic.flipX ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => updateNode(ic.id, (n) => { n.flipY = !n.flipY; }, 'Espelhar V')}
          aria-label={en ? 'Flip vertical' : 'Espelhar vertical'}
          className={`sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${ic.flipY ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {commonTail}
      </div>
    );
  }

  // PathBrush bar
  if (node.type === 'pathBrush') {
    const pb = node as PathBrushNode;
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        {unlinkPill}
        <select
          aria-label={en ? 'Brush type' : 'Tipo de pincel'}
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
            }, 'Trocar pincel');
          }}
          className="sf-focus h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[10px]"
        >
          {(Object.keys(PATH_BRUSH_DEFAULTS) as PathBrushKind[]).map((k) => (
            <option key={k} value={k}>
              {en ? PATH_BRUSH_DEFAULTS[k].labelEn : PATH_BRUSH_DEFAULTS[k].labelPt}
            </option>
          ))}
        </select>
        <input
          type="color"
          aria-label={en ? 'Stroke color' : 'Cor do traço'}
          value={pb.stroke}
          onChange={(e) => updateNode(pb.id, (n) => { if (n.type === 'pathBrush') n.stroke = e.target.value; }, 'Traço')}
          className="h-6 w-6 shrink-0 cursor-pointer"
        />
        <input
          type="color"
          aria-label={en ? 'Fill color' : 'Cor de preenchimento'}
          value={pb.fill}
          onChange={(e) => updateNode(pb.id, (n) => { if (n.type === 'pathBrush') n.fill = e.target.value; }, 'Preenchimento')}
          className="h-6 w-6 shrink-0 cursor-pointer"
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1 px-1 text-[10px] text-slate-600">
          <input
            type="checkbox"
            checked={pb.closed}
            onChange={(e) => updateNode(pb.id, (n) => { if (n.type === 'pathBrush') n.closed = e.target.checked; }, 'Fechar curva')}
            className="accent-teal-700"
          />
          <span>{en ? 'Loop' : 'Anel'}</span>
        </label>
        {commonTail}
      </div>
    );
  }

  // ScaleBar bar
  if (node.type === 'scaleBar') {
    const b = node as ScaleBarNode;
    return (
      <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
        {mobileEditPill}
        {unlinkPill}
        <input
          type="text"
          aria-label={en ? 'Scale label' : 'Rótulo da escala'}
          value={b.label}
          onChange={(e) => updateNode(b.id, (n) => { if (n.type === 'scaleBar') n.label = e.target.value; }, 'Editar escala')}
          className="sf-focus h-7 w-24 shrink-0 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium"
        />
        <input
          type="color"
          aria-label={en ? 'Scale color' : 'Cor da escala'}
          value={b.color}
          onChange={(e) => updateNode(b.id, (n) => { if (n.type === 'scaleBar') n.color = e.target.value; }, 'Cor da escala')}
          className="h-6 w-6 shrink-0 cursor-pointer"
        />
        {commonTail}
      </div>
    );
  }

  // Group bar
  return (
    <div className={shellCls} onPointerDown={(e) => e.stopPropagation()}>
      {mobileEditPill}
      {unlinkPill}
      <button
        type="button"
        onClick={ungroupSelected}
        className="sf-focus flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
      >
        <Ungroup className="h-3 w-3" aria-hidden="true" />
        <span>{en ? 'Ungroup' : 'Desagrupar'}</span>
      </button>
      {commonTail}
    </div>
  );
}
