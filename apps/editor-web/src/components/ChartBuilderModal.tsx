import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  FileSpreadsheet,
  LineChart,
  Plus,
  ScatterChart,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  CHART_PALETTES,
  CHART_PRESET_SAMPLES,
  extractColorsFromSvg,
  formatRegressionCoeff,
  namespaceSvgIds,
  parseChartCsv,
  renderScientificChartSvg,
  type ChartPaletteId,
  type ErrorBarMode,
  type ScientificChartSpec,
  type ScientificChartType
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface ChartBuilderModalProps {
  open: boolean;
  onClose: () => void;
  initialImport?: { type: ScientificChartType; csv: string; title?: string } | null;
}

const CHART_TYPE_OPTIONS: ReadonlyArray<{
  id: ScientificChartType;
  labelPt: string;
  labelEn: string;
  Icon: typeof BarChart3;
}> = [
  { id: 'bar', labelPt: 'Barras', labelEn: 'Bar', Icon: BarChart3 },
  { id: 'scatter', labelPt: 'Curva / R²', labelEn: 'Scatter / R²', Icon: ScatterChart },
  { id: 'line', labelPt: 'Linha / UV', labelEn: 'Line / UV', Icon: LineChart },
  { id: 'boxplot', labelPt: 'Boxplot', labelEn: 'Boxplot', Icon: SlidersHorizontal }
];

const PALETTE_LABELS: Readonly<Record<ChartPaletteId, { pt: string; en: string }>> = {
  'okabe-ito': { pt: 'Okabe-Ito (Daltônico)', en: 'Okabe-Ito (CVD-safe)' },
  'teal-slate': { pt: 'SciRender Teal', en: 'SciRender Teal' },
  viridis: { pt: 'Viridis', en: 'Viridis' },
  grayscale: { pt: 'P&B (Impressão)', en: 'Grayscale' }
};

const SIZE_PRESETS: ReadonlyArray<{ label: string; w: number; h: number }> = [
  { label: 'P (280×200)', w: 280, h: 200 },
  { label: 'M (340×230)', w: 340, h: 230 },
  { label: 'L (420×260)', w: 420, h: 260 }
];

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + Date.now().toString(36).slice(-4);
}

export function ChartBuilderModal({ open, onClose, initialImport }: ChartBuilderModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const setStatus = useEditorStore((s) => s.setStatus);

  const initialPreset = CHART_PRESET_SAMPLES[0]!;
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [spec, setSpec] = useState<Omit<ScientificChartSpec, 'rows'>>(() => ({ ...initialPreset.spec }));
  const [csv, setCsv] = useState<string>(initialPreset.csv);
  const [saveToUploads, setSaveToUploads] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !initialImport) return;
    setActivePresetId('');
    setCsv(initialImport.csv);
    setSpec((prev) => ({
      ...prev,
      type: initialImport.type,
      title: initialImport.title ?? prev.title
    }));
  }, [open, initialImport]);

  const parsedRows = useMemo(() => parseChartCsv(csv, spec.type), [csv, spec.type]);
  const totalPoints = useMemo(() => parsedRows.reduce((acc, r) => acc + r.values.length, 0), [parsedRows]);

  const rendered = useMemo(
    () => renderScientificChartSvg({ ...spec, rows: parsedRows }),
    [spec, parsedRows]
  );

  const previewUri = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`,
    [rendered.svg]
  );

  if (!open) return null;

  const applyPreset = (presetId: string) => {
    const found = CHART_PRESET_SAMPLES.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setSpec({ ...found.spec });
    setCsv(found.csv);
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatus(en ? 'CSV file exceeds 5 MB limit.' : 'O arquivo CSV excede o limite de 5 MB.');
      return;
    }
    try {
      const text = await file.text();
      setCsv(text.trim());
      setActivePresetId('');
    } catch {
      setStatus(en ? 'Could not read CSV file.' : 'Não foi possível ler o arquivo CSV.');
    }
  };

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(rendered.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus(en ? 'Clipboard copy blocked by browser.' : 'Cópia bloqueada pelo navegador.');
    }
  };

  const handleInsert = () => {
    if (parsedRows.length === 0) return;
    const hash = quickHash(rendered.svg);
    const assetId = `upload_chart_${hash}`;
    const namespaced = namespaceSvgIds(rendered.svg, `ch_${hash}`);
    const title = spec.title.trim() || (en ? 'Scientific Chart' : 'Gráfico Científico');

    addUserUpload(
      {
        assetId,
        title,
        svg: namespaced,
        viewBox: { x: 0, y: 0, width: spec.width, height: spec.height },
        extractedColors: extractColorsFromSvg(namespaced),
        hash,
        neutralizedThreats: 0
      },
      { skipSaveLibrary: !saveToUploads, initialWidth: 230 }
    );
    setStatus(
      en
        ? `Vector chart “${title}” inserted onto the canvas.`
        : `Gráfico vetorial “${title}” inserido na prancheta.`
    );
    onClose();
  };

  const updateSpec = <K extends keyof Omit<ScientificChartSpec, 'rows'>>(
    key: K,
    val: Omit<ScientificChartSpec, 'rows'>[K]
  ) => {
    setSpec((prev) => ({ ...prev, [key]: val }));
  };

  const eqText = rendered.regression
    ? `y = ${formatRegressionCoeff(rendered.regression.slope)}x ${rendered.regression.intercept >= 0 ? '+' : '−'} ${formatRegressionCoeff(Math.abs(rendered.regression.intercept))}`
    : null;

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
        aria-labelledby="chart-builder-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="chart-builder-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Scientific Chart & Regression Generator' : 'Gerador de Gráficos Científicos & Regressão'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Paste data from Excel, Sheets, or Prism — exports pure vector SVG (600 DPI / PDF / EPS ready).'
                  : 'Cole dados do Excel, Sheets ou Prism — gera SVG vetorial puro (pronto para 600 DPI / PDF / EPS).'}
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
          {CHART_PRESET_SAMPLES.map((p) => {
            const active = activePresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`sf-focus rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-teal-600 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
                }`}
              >
                {en ? p.nameEn : p.namePt}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="sf-modal-body grid grid-cols-1 md:grid-cols-[minmax(320px,380px)_1fr] md:overflow-hidden">
          {/* Left: Controls */}
          <div className="sf-scroll space-y-4 border-b border-slate-200 p-4 md:overflow-y-auto md:border-r md:border-b-0">
            {/* Chart Type */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Chart type' : 'Tipo de gráfico'}
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                {CHART_TYPE_OPTIONS.map(({ id, labelPt, labelEn, Icon }) => {
                  const active = spec.type === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setActivePresetId('');
                        setSpec((prev) => ({
                          ...prev,
                          type: id,
                          showRegression: id === 'scatter' ? true : prev.showRegression,
                          showArea: id === 'line' ? prev.showArea : false
                        }));
                      }}
                      className={`sf-focus flex flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-[10px] font-medium transition-colors ${
                        active
                          ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="truncate">{en ? labelEn : labelPt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* CSV / TSV Data Input */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="chart-csv-input" className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {en ? 'Data (CSV / TSV / semicolon)' : 'Dados (CSV / TSV / ponto e vírgula)'}
                </label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="sf-focus inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-teal-400 hover:text-teal-800"
                >
                  <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
                  {en ? 'Import .csv' : 'Importar .csv'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                  onChange={(e) => void handleImportCsvFile(e)}
                  className="hidden"
                />
              </div>
              <textarea
                id="chart-csv-input"
                rows={5}
                value={csv}
                spellCheck={false}
                onChange={(e) => {
                  setActivePresetId('');
                  setCsv(e.target.value);
                }}
                placeholder={
                  spec.type === 'scatter' || spec.type === 'line'
                    ? '0, 12\n10, 510\n20, 995'
                    : 'Controle, 98, 102, 99\nTratamento, 65, 70, 68'
                }
                className="sf-focus w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                {spec.type === 'scatter' || spec.type === 'line'
                  ? en
                    ? 'One X, Y pair per line. Decimal commas supported with “;” separator.'
                    : 'Um par X, Y por linha. Vírgula decimal funciona usando “;”.'
                  : en
                    ? 'Group label followed by replicates separated by comma, tab, or “;”.'
                    : 'Nome do grupo seguido das réplicas separadas por vírgula, Tab ou “;”.'}
              </p>
            </div>

            {/* Titles & Labels */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="chart-title-inp" className="mb-0.5 block text-[10px] font-medium text-slate-600">
                  {en ? 'Chart title' : 'Título do gráfico'}
                </label>
                <input
                  id="chart-title-inp"
                  type="text"
                  value={spec.title}
                  onChange={(e) => updateSpec('title', e.target.value)}
                  className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600"
                />
              </div>
              <div>
                <label htmlFor="chart-xlabel-inp" className="mb-0.5 block text-[10px] font-medium text-slate-600">
                  {en ? 'X axis label' : 'Rótulo eixo X'}
                </label>
                <input
                  id="chart-xlabel-inp"
                  type="text"
                  value={spec.xLabel}
                  onChange={(e) => updateSpec('xLabel', e.target.value)}
                  className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600"
                />
              </div>
              <div>
                <label htmlFor="chart-ylabel-inp" className="mb-0.5 block text-[10px] font-medium text-slate-600">
                  {en ? 'Y axis label' : 'Rótulo eixo Y'}
                </label>
                <input
                  id="chart-ylabel-inp"
                  type="text"
                  value={spec.yLabel}
                  onChange={(e) => updateSpec('yLabel', e.target.value)}
                  className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600"
                />
              </div>
            </div>

            {/* Type-specific scientific options */}
            <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
              {spec.type === 'bar' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700">
                      {en ? 'Error bars' : 'Barras de erro'}
                    </span>
                    <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
                      {(['sd', 'sem', 'none'] as ErrorBarMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => updateSpec('errorBars', mode)}
                          className={`sf-focus rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            spec.errorBars === mode
                              ? 'bg-teal-700 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {mode === 'sd' ? (en ? 'SD' : 'DP') : mode === 'sem' ? (en ? 'SEM' : 'EPM') : (en ? 'Off' : 'Não')}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                    <div>
                      <label htmlFor="chart-sig-inp" className="mb-0.5 block text-[10px] font-medium text-slate-600">
                        {en ? 'Significance bracket' : 'Marcação estatística'}
                      </label>
                      <input
                        id="chart-sig-inp"
                        type="text"
                        placeholder="*** p < 0.001"
                        value={spec.significanceLabel ?? ''}
                        onChange={(e) => updateSpec('significanceLabel', e.target.value)}
                        className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </div>
                    {parsedRows.length >= 2 && (
                      <div className="flex items-center gap-1 pb-0.5">
                        <select
                          aria-label={en ? 'First bar' : 'Primeira barra'}
                          value={spec.significancePair?.[0] ?? 0}
                          onChange={(e) =>
                            updateSpec('significancePair', [
                              Number(e.target.value),
                              spec.significancePair?.[1] ?? parsedRows.length - 1
                            ])
                          }
                          className="sf-focus rounded border border-slate-200 bg-white px-1 py-1 text-[10px]"
                        >
                          {parsedRows.map((r, i) => (
                            <option key={`a-${i}`} value={i}>
                              {r.label.slice(0, 8)}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] text-slate-400">–</span>
                        <select
                          aria-label={en ? 'Second bar' : 'Segunda barra'}
                          value={spec.significancePair?.[1] ?? parsedRows.length - 1}
                          onChange={(e) =>
                            updateSpec('significancePair', [
                              spec.significancePair?.[0] ?? 0,
                              Number(e.target.value)
                            ])
                          }
                          className="sf-focus rounded border border-slate-200 bg-white px-1 py-1 text-[10px]"
                        >
                          {parsedRows.map((r, i) => (
                            <option key={`b-${i}`} value={i}>
                              {r.label.slice(0, 8)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-700">
                <label className="flex cursor-pointer items-center gap-1.5 select-none">
                  <input
                    type="checkbox"
                    checked={spec.showPoints}
                    onChange={(e) => updateSpec('showPoints', e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Show data points' : 'Mostrar pontos'}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 select-none">
                  <input
                    type="checkbox"
                    checked={spec.showGrid}
                    onChange={(e) => updateSpec('showGrid', e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Grid lines' : 'Grade horizontal'}</span>
                </label>
                {(spec.type === 'scatter' || spec.type === 'line') && (
                  <label className="flex cursor-pointer items-center gap-1.5 select-none">
                    <input
                      type="checkbox"
                      checked={spec.showRegression}
                      onChange={(e) => updateSpec('showRegression', e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    <span>{en ? 'Linear regression (R²)' : 'Regressão linear (R²)'}</span>
                  </label>
                )}
                {spec.type === 'line' && (
                  <label className="flex cursor-pointer items-center gap-1.5 select-none">
                    <input
                      type="checkbox"
                      checked={spec.showArea}
                      onChange={(e) => updateSpec('showArea', e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    <span>{en ? 'Fill area under curve' : 'Preencher área sob a curva'}</span>
                  </label>
                )}
              </div>
            </div>

            {/* Palette */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Color palette' : 'Paleta de cores'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(CHART_PALETTES) as ChartPaletteId[]).map((pid) => {
                  const active = spec.palette === pid;
                  const swatches = CHART_PALETTES[pid].slice(0, 4);
                  return (
                    <button
                      key={pid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateSpec('palette', pid)}
                      className={`sf-focus flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[10px] font-medium ${
                        active
                          ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                      }`}
                    >
                      <span className="truncate">{en ? PALETTE_LABELS[pid].en : PALETTE_LABELS[pid].pt}</span>
                      <span className="flex shrink-0 -space-x-1">
                        {swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3 w-3 rounded-full ring-1 ring-white"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dimensions & Font Size */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mb-1 text-[10px] font-medium text-slate-600">
                  {en ? 'Font size' : 'Fonte'} ({spec.fontSize}px)
                </div>
                <input
                  type="range"
                  min={8}
                  max={14}
                  step={1}
                  value={spec.fontSize}
                  onChange={(e) => updateSpec('fontSize', Number(e.target.value))}
                  className="w-full accent-teal-700"
                />
              </div>
              <div>
                <div className="mb-1 text-[10px] font-medium text-slate-600">
                  {en ? 'Aspect size' : 'Proporção'}
                </div>
                <div className="flex gap-1">
                  {SIZE_PRESETS.map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => setSpec((p) => ({ ...p, width: sz.w, height: sz.h }))}
                      className={`sf-focus flex-1 rounded border py-0.5 text-[10px] font-semibold ${
                        spec.width === sz.w && spec.height === sz.h
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                      }`}
                    >
                      {sz.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Publication SVG Preview */}
          <div className="flex flex-col items-center justify-center gap-4 bg-[#eef2f5] p-5">
            <div className="sf-paper-preview w-full max-w-[500px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)]">
              <img
                src={previewUri}
                alt={spec.title || (en ? 'Chart preview' : 'Prévia do gráfico')}
                className="h-auto w-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 tabular-nums">
                {parsedRows.length}{' '}
                {spec.type === 'scatter' || spec.type === 'line'
                  ? en ? 'X,Y rows' : 'linhas X,Y'
                  : en ? 'groups' : 'grupos'}{' '}
                · {totalPoints} {en ? 'pts' : 'pontos'}
              </span>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10px] text-slate-600 tabular-nums">
                SVG {spec.width}×{spec.height}
              </span>
              {eqText && rendered.regression && (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 font-mono text-[10px] font-semibold text-teal-900 tabular-nums">
                  {eqText} · R² = {rendered.regression.rSquared.toFixed(4)}
                </span>
              )}
            </div>

            <p className="max-w-md text-center text-[11px] text-slate-500">
              {en
                ? 'After inserting, you can recolor bars/lines right in the Inspector because the output is pure editable vector SVG.'
                : 'Após inserir, você pode recolorir barras e curvas direto no Inspetor — o gráfico é SVG vetorial puro.'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="sf-modal-footer justify-between bg-white">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
            <input
              type="checkbox"
              checked={saveToUploads}
              onChange={(e) => setSaveToUploads(e.target.checked)}
              className="h-3.5 w-3.5 accent-teal-700"
            />
            <span>{en ? 'Save to Uploads' : 'Salvar em Uploads'}</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopySvg()}
              disabled={parsedRows.length === 0}
              className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-40"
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
              disabled={parsedRows.length === 0}
              className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs hover:bg-[#085952] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {en ? 'Insert into figure' : 'Inserir na figura'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
