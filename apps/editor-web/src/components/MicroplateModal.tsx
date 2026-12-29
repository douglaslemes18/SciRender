import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eraser,
  Grid3X3,
  Plus,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  applySerialDilutionRow,
  extractColorsFromSvg,
  MICROPLATE_FORMATS,
  MICROPLATE_PRESETS,
  namespaceSvgIds,
  renderMicroplateSvg,
  rowLetter,
  wellKey,
  type MicroplateFormat,
  type MicroplateSpec,
  type PlateConditionGroup
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface MicroplateModalProps {
  open: boolean;
  onClose: () => void;
}

const FORMAT_LIST: readonly MicroplateFormat[] = [6, 12, 24, 48, 96];
const EXTRA_COLORS = ['#0f766e', '#0072B2', '#009E73', '#E69F00', '#D55E00', '#CC79A7', '#7c3aed', '#64748b'];

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + Date.now().toString(36).slice(-4);
}

export function MicroplateModal({ open, onClose }: MicroplateModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [activePresetId, setActivePresetId] = useState<string>(MICROPLATE_PRESETS[0]!.id);
  const [spec, setSpec] = useState<MicroplateSpec>(() => MICROPLATE_PRESETS[0]!.build());
  const [brushMode, setBrushMode] = useState<'paint' | 'erase' | 'dilute'>('paint');
  const [activeGroupId, setActiveGroupId] = useState<string>(() => MICROPLATE_PRESETS[0]!.build().groups[0]!.id);
  const [painting, setPainting] = useState(false);
  const [copied, setCopied] = useState(false);

  const dims = MICROPLATE_FORMATS[spec.format];
  const groupById = useMemo(() => new Map(spec.groups.map((g) => [g.id, g])), [spec.groups]);
  const rendered = useMemo(() => renderMicroplateSvg(spec), [spec]);

  if (!open) return null;

  const applyPreset = (id: string) => {
    const found = MICROPLATE_PRESETS.find((p) => p.id === id);
    if (!found) return;
    const built = found.build();
    setActivePresetId(id);
    setSpec(built);
    setActiveGroupId(built.groups[0]?.id ?? '');
    setBrushMode('paint');
  };

  const applyWellAction = (r: number, c: number) => {
    setActivePresetId('');
    setSpec((prev) => {
      if (brushMode === 'erase') {
        const nextWells = { ...prev.wells };
        delete nextWells[wellKey(r, c)];
        return { ...prev, wells: nextWells };
      }
      if (brushMode === 'dilute') {
        const d = MICROPLATE_FORMATS[prev.format];
        const nextWells = applySerialDilutionRow(prev.wells, r, c, d.cols - 1, activeGroupId);
        return { ...prev, wells: nextWells };
      }
      return {
        ...prev,
        wells: {
          ...prev.wells,
          [wellKey(r, c)]: { groupId: activeGroupId, opacity: 0.88 }
        }
      };
    });
  };

  const fillEntireRow = (r: number) => {
    setActivePresetId('');
    setSpec((prev) => {
      const d = MICROPLATE_FORMATS[prev.format];
      if (brushMode === 'erase') {
        const nextWells = { ...prev.wells };
        for (let c = 0; c < d.cols; c++) delete nextWells[wellKey(r, c)];
        return { ...prev, wells: nextWells };
      }
      if (brushMode === 'dilute') {
        return { ...prev, wells: applySerialDilutionRow(prev.wells, r, 0, d.cols - 1, activeGroupId) };
      }
      const nextWells = { ...prev.wells };
      for (let c = 0; c < d.cols; c++) {
        nextWells[wellKey(r, c)] = { groupId: activeGroupId, opacity: 0.88 };
      }
      return { ...prev, wells: nextWells };
    });
  };

  const fillEntireCol = (c: number) => {
    setActivePresetId('');
    setSpec((prev) => {
      const d = MICROPLATE_FORMATS[prev.format];
      const nextWells = { ...prev.wells };
      for (let r = 0; r < d.rows; r++) {
        if (brushMode === 'erase') delete nextWells[wellKey(r, c)];
        else nextWells[wellKey(r, c)] = { groupId: activeGroupId, opacity: 0.88 };
      }
      return { ...prev, wells: nextWells };
    });
  };

  const addConditionGroup = () => {
    const id = `grp_${Date.now().toString(36).slice(-4)}`;
    const color = EXTRA_COLORS[spec.groups.length % EXTRA_COLORS.length]!;
    const newGroup: PlateConditionGroup = {
      id,
      name: en ? `Condition ${spec.groups.length + 1}` : `Condição ${spec.groups.length + 1}`,
      color
    };
    setSpec((prev) => ({ ...prev, groups: [...prev.groups, newGroup] }));
    setActiveGroupId(id);
    setBrushMode('paint');
  };

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(rendered.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus(en ? 'Clipboard copy blocked.' : 'Cópia bloqueada pelo navegador.');
    }
  };

  const handleInsert = () => {
    const hash = quickHash(rendered.svg);
    const assetId = `upload_plate_${hash}`;
    const namespaced = namespaceSvgIds(rendered.svg, `pl_${hash}`);
    const title = spec.title.trim() || (en ? `${spec.format}-well Plate` : `Placa ${spec.format} poços`);

    addUserUpload(
      {
        assetId,
        title,
        svg: namespaced,
        viewBox: { x: 0, y: 0, width: rendered.width, height: rendered.height },
        extractedColors: extractColorsFromSvg(namespaced),
        hash,
        neutralizedThreats: 0
      },
      { skipSaveLibrary: true, initialWidth: 260 }
    );
    setStatus(
      en
        ? `Vector microplate “${title}” inserted onto the canvas.`
        : `Microplaca vetorial “${title}” inserida na prancheta.`
    );
    onClose();
  };

  const filledCount = Object.keys(spec.wells).length;

  useEffect(() => {
    if (!painting) return;
    const stop = () => setPainting(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [painting]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerUp={() => setPainting(false)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="microplate-modal-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <Grid3X3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="microplate-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Microplate & Assay Designer (6–96 wells)' : 'Designer de Microplacas & Ensaios (6–96 poços)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Click/drag wells, click row/column headers to fill, or paint 1:2 serial dilution gradients.'
                  : 'Clique/arraste nos poços, clique na letra/número para preencher linha/coluna ou pinte gradiente 1:2.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Presets Bar (single scrollable row on mobile) */}
        <div className="sf-modal-chips">
          <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {en ? 'Presets:' : 'Modelos:'}
          </span>
          {MICROPLATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`sf-focus rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                activePresetId === p.id
                  ? 'border-teal-600 bg-teal-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
              }`}
            >
              {en ? p.nameEn : p.namePt}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="sf-modal-body grid grid-cols-1 md:grid-cols-[minmax(280px,330px)_1fr] md:overflow-hidden">
          {/* Left: Format & Condition Brushes */}
          <div className="sf-scroll space-y-4 border-b border-slate-200 p-4 md:overflow-y-auto md:border-r md:border-b-0">
            {/* Format selector */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Plate density' : 'Formato da placa'}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {FORMAT_LIST.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={spec.format === fmt}
                    onClick={() => {
                      setActivePresetId('');
                      setSpec((p) => ({ ...p, format: fmt, wells: {} }));
                    }}
                    className={`sf-focus rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                      spec.format === fmt
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <div>
              <label htmlFor="plate-title-inp" className="mb-0.5 block text-[10px] font-medium text-slate-600">
                {en ? 'Plate title' : 'Título da placa'}
              </label>
              <input
                id="plate-title-inp"
                type="text"
                value={spec.title}
                onChange={(e) => setSpec((p) => ({ ...p, title: e.target.value }))}
                className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600"
              />
            </div>

            {/* Brush Mode */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Painting mode' : 'Modo de pintura'}
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  aria-pressed={brushMode === 'paint'}
                  onClick={() => setBrushMode('paint')}
                  className={`sf-focus rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                    brushMode === 'paint'
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                  }`}
                >
                  {en ? 'Solid well' : 'Poço sólido'}
                </button>
                <button
                  type="button"
                  aria-pressed={brushMode === 'dilute'}
                  onClick={() => setBrushMode('dilute')}
                  title={en ? 'Click any well to fill a 1:2 dilution gradient to the right' : 'Clique em um poço para criar diluição 1:2 até o fim da linha'}
                  className={`sf-focus inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                    brushMode === 'dilute'
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>{en ? '1:2 Grad.' : 'Grad. 1:2'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={brushMode === 'erase'}
                  onClick={() => setBrushMode('erase')}
                  className={`sf-focus inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                    brushMode === 'erase'
                      ? 'border-red-400 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-red-300'
                  }`}
                >
                  <Eraser className="h-3 w-3" aria-hidden="true" />
                  <span>{en ? 'Erase' : 'Limpar'}</span>
                </button>
              </div>
            </div>

            {/* Condition Groups */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {en ? 'Conditions / Legend' : 'Condições / Legenda'}
                </span>
                <button
                  type="button"
                  onClick={addConditionGroup}
                  className="sf-focus inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-700 hover:border-teal-400 hover:bg-teal-50"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  {en ? 'Add' : 'Nova'}
                </button>
              </div>
              <div className="space-y-1.5">
                {spec.groups.map((grp) => {
                  const selected = brushMode !== 'erase' && activeGroupId === grp.id;
                  return (
                    <div
                      key={grp.id}
                      onClick={() => {
                        setActiveGroupId(grp.id);
                        if (brushMode === 'erase') setBrushMode('paint');
                      }}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                        selected
                          ? 'border-teal-500 bg-teal-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="color"
                        aria-label={`Color for ${grp.name}`}
                        value={grp.color}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setSpec((p) => ({
                            ...p,
                            groups: p.groups.map((g) => (g.id === grp.id ? { ...g, color: e.target.value } : g))
                          }))
                        }
                        className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={grp.name}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setSpec((p) => ({
                            ...p,
                            groups: p.groups.map((g) => (g.id === grp.id ? { ...g, name: e.target.value } : g))
                          }))
                        }
                        className="sf-bare-input min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-800 outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Toggles + Clear */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 text-[11px] text-slate-700">
              <label className="flex cursor-pointer items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={spec.showLegend}
                  onChange={(e) => setSpec((p) => ({ ...p, showLegend: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-teal-700"
                />
                <span>{en ? 'Auto legend' : 'Legenda automática'}</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setActivePresetId('');
                  setSpec((p) => ({ ...p, wells: {} }));
                }}
                className="sf-focus inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                {en ? 'Clear plate' : 'Limpar placa'}
              </button>
            </div>
          </div>

          {/* Right: Interactive Click/Drag Plate Grid */}
          <div className="flex flex-col items-center justify-center gap-4 bg-[#eef2f5] p-5">
            <div className="sf-paper-preview w-full max-w-[540px] select-none rounded-2xl border border-slate-300 bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)]">
              {spec.title.trim() && (
                <div className="mb-2 text-center text-xs font-bold text-slate-900">{spec.title}</div>
              )}

              {/* Column headers */}
              <div
                className="grid items-center gap-1"
                style={{ gridTemplateColumns: `24px repeat(${dims.cols}, minmax(0, 1fr))` }}
              >
                <div />
                {Array.from({ length: dims.cols }, (_, c) => (
                  <button
                    key={`col-${c}`}
                    type="button"
                    onClick={() => fillEntireCol(c)}
                    title={en ? `Fill column ${c + 1}` : `Preencher coluna ${c + 1}`}
                    className="sf-focus rounded py-0.5 text-center text-[10px] font-semibold text-slate-500 hover:bg-teal-50 hover:text-teal-800"
                  >
                    {c + 1}
                  </button>
                ))}
              </div>

              {/* Rows */}
              <div className="mt-1 space-y-1">
                {Array.from({ length: dims.rows }, (_, r) => (
                  <div
                    key={`row-${r}`}
                    className="grid items-center gap-1"
                    style={{ gridTemplateColumns: `24px repeat(${dims.cols}, minmax(0, 1fr))` }}
                  >
                    <button
                      type="button"
                      onClick={() => fillEntireRow(r)}
                      title={en ? `Fill row ${rowLetter(r)}` : `Preencher linha ${rowLetter(r)}`}
                      className="sf-focus rounded py-0.5 text-center text-[10px] font-semibold text-slate-500 hover:bg-teal-50 hover:text-teal-800"
                    >
                      {rowLetter(r)}
                    </button>
                    {Array.from({ length: dims.cols }, (_, c) => {
                      const assign = spec.wells[wellKey(r, c)];
                      const grp = assign ? groupById.get(assign.groupId) : undefined;
                      return (
                        <button
                          key={`w-${r}-${c}`}
                          type="button"
                          aria-label={`${rowLetter(r)}${c + 1}${grp ? ` (${grp.name})` : ''}`}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            setPainting(true);
                            applyWellAction(r, c);
                          }}
                          onPointerEnter={() => {
                            if (painting && brushMode !== 'dilute') applyWellAction(r, c);
                          }}
                          className="aspect-square w-full rounded-full border transition-transform hover:scale-110"
                          style={{
                            backgroundColor: grp ? grp.color : '#f1f5f9',
                            opacity: grp ? (assign?.opacity ?? 0.88) : 1,
                            borderColor: grp ? '#1e293b' : '#94a3b8'
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Interactive Live Legend: tap swatch to recolor (legend + wells + SVG), tap label to select brush */}
              {spec.showLegend && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 border-t border-slate-100 pt-2.5">
                  {spec.groups.map((g) => (
                    <div
                      key={g.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        activeGroupId === g.id
                          ? 'border-teal-400 bg-teal-50/70 text-teal-950'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-teal-300'
                      }`}
                    >
                      <label
                        title={en ? `Change color for ${g.name}` : `Alterar cor de ${g.name}`}
                        className="relative flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-700 shadow-2xs focus-within:ring-2 focus-within:ring-teal-600 focus-within:ring-offset-1"
                        style={{ backgroundColor: g.color }}
                      >
                        <input
                          type="color"
                          aria-label={en ? `Color for ${g.name}` : `Cor de ${g.name}`}
                          value={g.color}
                          onChange={(e) => {
                            const color = e.target.value;
                            setSpec((prev) => ({
                              ...prev,
                              groups: prev.groups.map((x) => (x.id === g.id ? { ...x, color } : x))
                            }));
                            setActiveGroupId(g.id);
                          }}
                          className="h-6 w-6 shrink-0 cursor-pointer opacity-0"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setActiveGroupId(g.id)}
                        className="sf-focus rounded px-0.5 text-left"
                      >
                        {g.name}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 tabular-nums">
                {en ? dims.labelEn : dims.labelPt} · {filledCount}/{spec.format} {en ? 'filled' : 'preenchidos'}
              </span>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10px] text-slate-600 tabular-nums">
                SVG {rendered.width}×{rendered.height}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sf-modal-footer bg-white">
          <button
            type="button"
            onClick={() => void handleCopySvg()}
            className="sf-focus inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? (en ? 'Copied!' : 'Copiado!') : en ? 'Copy SVG' : 'Copiar SVG'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            onClick={handleInsert}
            className="sf-focus inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs hover:bg-[#085952]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{en ? 'Insert plate' : 'Inserir placa'}</span>
            <span className="hidden sm:inline">{en ? 'Insert plate into figure' : 'Inserir placa na figura'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
