import { useMemo, useState } from 'react';
import { Check, Copy, ListOrdered, Palette, Plus, Table2, Trash2, X } from 'lucide-react';
import {
  buildColorbarSvg,
  buildLegendSvg,
  buildTableSvg,
  COLORBAR_PALETTES,
  extractColorsFromSvg,
  namespaceSvgIds,
  type ColorbarPaletteId,
  type LegendItemSpec,
  type LegendMarkerShape
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

type SciElemTab = 'table' | 'colorbar' | 'legend';

interface ScientificElementsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: SciElemTab;
}

const DEFAULT_TABLE_PT = `Grupo\tMédia ± DP\tn\tValor p
Controle\t1,00 ± 0,08\t6\t—
Dose 10 µM\t1,62 ± 0,14\t6\t0,012*
Dose 50 µM\t2,45 ± 0,21\t6\t< 0,001***`;

const DEFAULT_TABLE_EN = `Group\tMean ± SD\tn\tp-value
Control\t1.00 ± 0.08\t6\t—
10 µM Dose\t1.62 ± 0.14\t6\t0.012*
50 µM Dose\t2.45 ± 0.21\t6\t< 0.001***`;

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function ScientificElementsModal({
  open,
  onClose,
  initialTab = 'table'
}: ScientificElementsModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [tab, setTab] = useState<SciElemTab>(initialTab);
  const [copied, setCopied] = useState(false);

  // Table state
  const [tblTitle, setTblTitle] = useState(en ? 'Table 1. Summary statistics' : 'Tabela 1. Resumo estatístico');
  const [tblFootnote, setTblFootnote] = useState(en ? '*p < 0.05; ***p < 0.001 vs Control (ANOVA + Tukey)' : '*p < 0,05; ***p < 0,001 vs Controle (ANOVA + Tukey)');
  const [tblCsv, setTblCsv] = useState(en ? DEFAULT_TABLE_EN : DEFAULT_TABLE_PT);
  const [tblStriped, setTblStriped] = useState(true);

  // Colorbar state
  const [cbTitle, setCbTitle] = useState(en ? 'Fluorescence' : 'Fluorescência');
  const [cbUnit, setCbUnit] = useState('a.u.');
  const [cbPalette, setCbPalette] = useState<ColorbarPaletteId>('viridis');
  const [cbOrient, setCbOrient] = useState<'horizontal' | 'vertical'>('horizontal');
  const [cbMin, setCbMin] = useState('0');
  const [cbMax, setCbMax] = useState('100');
  const [cbTicks, setCbTicks] = useState(5);
  const [cbReverse, setCbReverse] = useState(false);

  // Legend state
  const [legTitle, setLegTitle] = useState(en ? 'Experimental groups' : 'Grupos experimentais');
  const [legCols, setLegCols] = useState<1 | 2 | 3>(2);
  const [legFrame, setLegFrame] = useState(true);
  const [legItems, setLegItems] = useState<LegendItemSpec[]>([
    { id: 'l1', label: en ? 'Control' : 'Controle', color: '#0072B2', marker: 'circle' },
    { id: 'l2', label: en ? 'Treatment A' : 'Tratamento A', color: '#009E73', marker: 'square' },
    { id: 'l3', label: en ? 'Treatment B' : 'Tratamento B', color: '#E69F00', marker: 'triangle' },
    { id: 'l4', label: en ? 'Fitted curve' : 'Curva ajustada', color: '#D55E00', marker: 'dashed' }
  ]);

  const rendered = useMemo(() => {
    if (tab === 'table') {
      return buildTableSvg({
        title: tblTitle,
        footnote: tblFootnote,
        csvText: tblCsv,
        striped: tblStriped
      });
    }
    if (tab === 'colorbar') {
      return buildColorbarSvg({
        title: cbTitle,
        unit: cbUnit,
        palette: cbPalette,
        orientation: cbOrient,
        min: parseFloat(cbMin),
        max: parseFloat(cbMax),
        ticks: cbTicks,
        reverse: cbReverse
      });
    }
    return buildLegendSvg({
      title: legTitle,
      columns: legCols,
      showFrame: legFrame,
      items: legItems
    });
  }, [tab, tblTitle, tblFootnote, tblCsv, tblStriped, cbTitle, cbUnit, cbPalette, cbOrient, cbMin, cbMax, cbTicks, cbReverse, legTitle, legCols, legFrame, legItems]);

  if (!open) return null;

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(rendered.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleInsert = () => {
    const hash = quickHash(rendered.svg);
    const prefix = tab === 'table' ? 'tbl' : tab === 'colorbar' ? 'cb' : 'leg';
    const assetId = `upload_${prefix}_${hash}`;
    const namespaced = namespaceSvgIds(rendered.svg, `${prefix}_${hash}`);
    const title =
      tab === 'table'
        ? tblTitle.trim() || (en ? 'Scientific table' : 'Tabela científica')
        : tab === 'colorbar'
          ? cbTitle.trim() || (en ? 'Colorbar' : 'Escala de cores')
          : legTitle.trim() || (en ? 'Legend' : 'Legenda científica');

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
      { skipSaveLibrary: true, initialWidth: tab === 'colorbar' && cbOrient === 'vertical' ? 92 : 280 }
    );
    setStatus(
      en
        ? `Vector ${tab} “${title}” inserted onto the canvas.`
        : `Elemento vetorial “${title}” inserido na prancheta.`
    );
    onClose();
  };

  const addLegendItem = () => {
    const palette = ['#0072B2', '#009E73', '#E69F00', '#D55E00', '#CC79A7', '#56B4E9'];
    setLegItems((prev) => [
      ...prev,
      {
        id: `l_${Date.now().toString(36)}`,
        label: en ? `Group ${prev.length + 1}` : `Grupo ${prev.length + 1}`,
        color: palette[prev.length % palette.length]!,
        marker: 'circle'
      }
    ]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sci-elem-modal-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <Table2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="sci-elem-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Scientific Tables, Colorbars & Legends' : 'Tabelas, Escalas de Cores (Colorbar) & Legendas'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Generate crisp, publication-ready vector SVG tables, perceptual colorbars, and legends.'
                  : 'Gere tabelas booktabs, colorbars perceptuais e legendas científicas em vetor SVG puro.'}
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

        {/* Tab strip */}
        <div className="sf-modal-chips">
          {(
            [
              { id: 'table', Icon: Table2, label: en ? 'Table (CSV / Excel)' : 'Tabela (CSV / Excel)' },
              { id: 'colorbar', Icon: Palette, label: en ? 'Colorbar scale' : 'Escala de cores (Colorbar)' },
              { id: 'legend', Icon: ListOrdered, label: en ? 'Scientific legend' : 'Legenda científica' }
            ] as const
          ).map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`sf-focus inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                tab === id
                  ? 'border-teal-600 bg-teal-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="sf-modal-body grid grid-cols-1 md:grid-cols-[minmax(300px,360px)_1fr] md:overflow-hidden">
          <div className="sf-scroll space-y-3 border-b border-slate-200 p-4 text-xs md:overflow-y-auto md:border-r md:border-b-0">
            {tab === 'table' && (
              <>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Title' : 'Título'}
                  </span>
                  <input
                    type="text"
                    value={tblTitle}
                    onChange={(e) => setTblTitle(e.target.value)}
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Data (TSV / CSV / Excel paste)' : 'Dados (cole do Excel, TSV ou CSV)'}
                  </span>
                  <textarea
                    rows={5}
                    value={tblCsv}
                    onChange={(e) => setTblCsv(e.target.value)}
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Footnote' : 'Nota de rodapé'}
                  </span>
                  <input
                    type="text"
                    value={tblFootnote}
                    onChange={(e) => setTblFootnote(e.target.value)}
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={tblStriped}
                    onChange={(e) => setTblStriped(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Subtle alternating row shading' : 'Linhas alternadas suaves'}</span>
                </label>
              </>
            )}

            {tab === 'colorbar' && (
              <>
                <div className="grid grid-cols-[1fr_92px] gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Label' : 'Título'}
                    </span>
                    <input
                      type="text"
                      value={cbTitle}
                      onChange={(e) => setCbTitle(e.target.value)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Unit' : 'Unidade'}
                    </span>
                    <input
                      type="text"
                      value={cbUnit}
                      onChange={(e) => setCbUnit(e.target.value)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Colormap' : 'Paleta / mapa de cor'}
                  </span>
                  <select
                    value={cbPalette}
                    onChange={(e) => setCbPalette(e.target.value as ColorbarPaletteId)}
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {(Object.keys(COLORBAR_PALETTES) as ColorbarPaletteId[]).map((id) => (
                      <option key={id} value={id}>
                        {en ? COLORBAR_PALETTES[id].nameEn : COLORBAR_PALETTES[id].namePt}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Min</span>
                    <input
                      type="number"
                      value={cbMin}
                      onChange={(e) => setCbMin(e.target.value)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Max</span>
                    <input
                      type="number"
                      value={cbMax}
                      onChange={(e) => setCbMax(e.target.value)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Ticks</span>
                    <input
                      type="number"
                      min={2}
                      max={7}
                      value={cbTicks}
                      onChange={(e) => setCbTicks(Math.max(2, Math.min(7, Number(e.target.value) || 5)))}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCbOrient('horizontal')}
                    className={`sf-focus flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      cbOrient === 'horizontal' ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {en ? 'Horizontal' : 'Horizontal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCbOrient('vertical')}
                    className={`sf-focus flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      cbOrient === 'vertical' ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {en ? 'Vertical' : 'Vertical'}
                  </button>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={cbReverse}
                    onChange={(e) => setCbReverse(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Reverse gradient' : 'Inverter gradiente'}</span>
                </label>
              </>
            )}

            {tab === 'legend' && (
              <>
                <div className="flex items-center gap-2">
                  <label className="min-w-0 flex-1 space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Legend title' : 'Título da legenda'}
                    </span>
                    <input
                      type="text"
                      value={legTitle}
                      onChange={(e) => setLegTitle(e.target.value)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="w-20 space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Cols' : 'Cols.'}
                    </span>
                    <select
                      value={legCols}
                      onChange={(e) => setLegCols(Number(e.target.value) as 1 | 2 | 3)}
                      className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                    </select>
                  </label>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={legFrame}
                    onChange={(e) => setLegFrame(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Show rounded border box' : 'Exibir moldura arredondada'}</span>
                </label>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en ? 'Items' : 'Itens'}
                    </span>
                    <button
                      type="button"
                      onClick={addLegendItem}
                      className="sf-focus inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      <Plus className="h-3 w-3" />
                      {en ? 'Add' : 'Adicionar'}
                    </button>
                  </div>
                  {legItems.map((it) => (
                    <div key={it.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-1.5">
                      <input
                        type="color"
                        value={it.color}
                        aria-label={en ? `Color for ${it.label}` : `Cor de ${it.label}`}
                        onChange={(e) =>
                          setLegItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, color: e.target.value } : x)))
                        }
                        className="h-6 w-6 shrink-0 cursor-pointer"
                      />
                      <select
                        value={it.marker}
                        aria-label={en ? 'Marker shape' : 'Formato do marcador'}
                        onChange={(e) =>
                          setLegItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, marker: e.target.value as LegendMarkerShape } : x))
                          )
                        }
                        className="sf-focus h-7 rounded border border-slate-200 bg-white px-1 text-[10px]"
                      >
                        <option value="circle">●</option>
                        <option value="square">■</option>
                        <option value="triangle">▲</option>
                        <option value="line">—</option>
                        <option value="dashed">--</option>
                      </select>
                      <input
                        type="text"
                        value={it.label}
                        onChange={(e) =>
                          setLegItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, label: e.target.value } : x)))
                        }
                        className="sf-focus min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={legItems.length <= 1}
                        onClick={() => setLegItems((prev) => prev.filter((x) => x.id !== it.id))}
                        aria-label={en ? 'Remove item' : 'Remover item'}
                        className="sf-focus rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Right: Live SVG Preview */}
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 bg-slate-100/80 p-4">
            <div className="sf-paper-preview flex max-w-full items-center justify-center overflow-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`}
                alt={en ? 'Vector preview' : 'Prévia vetorial'}
                width={rendered.width}
                height={rendered.height}
                className="max-h-[300px] w-auto max-w-full object-contain"
              />
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10px] text-slate-600 tabular-nums">
              SVG {rendered.width}×{rendered.height} px
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="sf-modal-footer bg-white">
          <button
            type="button"
            onClick={() => void handleCopySvg()}
            className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? (en ? 'Copied!' : 'Copiado!') : en ? 'Copy SVG' : 'Copiar SVG'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            onClick={handleInsert}
            className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs hover:bg-[#085952]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {en ? 'Insert into figure' : 'Inserir na figura'}
          </button>
        </div>
      </div>
    </div>
  );
}
