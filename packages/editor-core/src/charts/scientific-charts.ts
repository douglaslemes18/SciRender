/**
 * Pure, DOM-free Scientific Chart & Regression SVG Generator for SciRender.
 * Computes exact statistics (mean, SD, SEM, quartiles, OLS linear regression y = ax + b, R²)
 * and emits crisp standalone publication-grade SVG markup compatible with SVG, 600 DPI PNG,
 * TIFF, EPS, and PDF exports (zero external chart library dependencies).
 */

export type ScientificChartType = 'bar' | 'scatter' | 'line' | 'boxplot';
export type ErrorBarMode = 'sd' | 'sem' | 'none';
export type ChartPaletteId = 'okabe-ito' | 'teal-slate' | 'viridis' | 'grayscale';

export interface ChartSeriesRow {
  label: string;
  values: number[];
  /** Optional explicit X coordinate for scatter/line/calibration curves */
  x?: number;
}

export interface ScientificChartSpec {
  type: ScientificChartType;
  title: string;
  xLabel: string;
  yLabel: string;
  width: number;
  height: number;
  palette: ChartPaletteId;
  errorBars: ErrorBarMode;
  showPoints: boolean;
  showRegression: boolean;
  showGrid: boolean;
  showArea: boolean;
  significanceLabel?: string; // e.g. "*** p < 0.001"
  significancePair?: [number, number]; // indices of bars
  fontSize: number;
  rows: ChartSeriesRow[];
}

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  n: number;
}

export interface ChartPresetSample {
  id: string;
  namePt: string;
  nameEn: string;
  spec: Omit<ScientificChartSpec, 'rows'>;
  csv: string;
}

export const CHART_PALETTES: Readonly<Record<ChartPaletteId, readonly string[]>> = {
  'okabe-ito': ['#0072B2', '#009E73', '#E69F00', '#D55E00', '#CC79A7', '#56B4E9'],
  'teal-slate': ['#0f766e', '#334155', '#0284c7', '#6d28d9', '#d97706', '#64748b'],
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#b5de2b', '#287c8e'],
  grayscale: ['#0f172a', '#475569', '#64748b', '#94a3b8', '#334155', '#cbd5e1']
};

export const CHART_PRESET_SAMPLES: readonly ChartPresetSample[] = [
  {
    id: 'bar-elisa',
    namePt: 'Barras + Erro (Controle vs. Trat.)',
    nameEn: 'Bar + Error (Control vs. Treated)',
    spec: {
      type: 'bar',
      title: 'Viabilidade celular (%)',
      xLabel: 'Grupo experimental',
      yLabel: 'Viabilidade (%)',
      width: 340,
      height: 230,
      palette: 'okabe-ito',
      errorBars: 'sd',
      showPoints: true,
      showRegression: false,
      showGrid: true,
      showArea: false,
      significanceLabel: '***',
      significancePair: [0, 3],
      fontSize: 10
    },
    csv: [
      'Controle, 98, 102, 99, 101',
      'Veículo, 95, 97, 94, 96',
      'Dose 1 µM, 74, 69, 78, 72',
      'Dose 10 µM, 42, 38, 45, 40'
    ].join('\n')
  },
  {
    id: 'calibration-hplc',
    namePt: 'Curva Padrão HPLC (R²)',
    nameEn: 'HPLC Standard Curve (R²)',
    spec: {
      type: 'scatter',
      title: 'Curva de calibração HPLC-UV',
      xLabel: 'Concentração (µg/mL)',
      yLabel: 'Área do pico (mAU·s)',
      width: 340,
      height: 230,
      palette: 'teal-slate',
      errorBars: 'none',
      showPoints: true,
      showRegression: true,
      showGrid: true,
      showArea: false,
      fontSize: 10
    },
    csv: [
      '0, 14',
      '5, 258',
      '10, 528',
      '20, 982',
      '40, 1972',
      '50, 2510'
    ].join('\n')
  },
  {
    id: 'chromatogram-line',
    namePt: 'Cromatograma / Cinética',
    nameEn: 'Chromatogram / Kinetics',
    spec: {
      type: 'line',
      title: 'Perfil UV (254 nm)',
      xLabel: 'Tempo (min)',
      yLabel: 'Absorbância (mAU)',
      width: 360,
      height: 220,
      palette: 'teal-slate',
      errorBars: 'none',
      showPoints: false,
      showRegression: false,
      showGrid: true,
      showArea: true,
      fontSize: 10
    },
    csv: [
      '0, 2',
      '1, 3',
      '2, 5',
      '2.6, 48',
      '3.0, 92',
      '3.4, 44',
      '4, 6',
      '5, 4',
      '6, 3',
      '6.8, 34',
      '7.2, 68',
      '7.6, 29',
      '8.5, 4',
      '10, 2'
    ].join('\n')
  },
  {
    id: 'box-groups',
    namePt: 'Boxplot (Distribuição)',
    nameEn: 'Boxplot (Distribution)',
    spec: {
      type: 'boxplot',
      title: 'Expressão relativa (RT-qPCR)',
      xLabel: 'Condição',
      yLabel: 'Fold change (2⁻ΔΔCt)',
      width: 340,
      height: 230,
      palette: 'okabe-ito',
      errorBars: 'none',
      showPoints: true,
      showRegression: false,
      showGrid: true,
      showArea: false,
      fontSize: 10
    },
    csv: [
      'Basal, 0.9, 1.0, 1.1, 0.85, 1.2, 1.05',
      'Estímulo, 2.1, 2.6, 3.0, 2.4, 2.9, 3.3',
      'Inibidor, 1.1, 1.4, 1.2, 0.95, 1.5, 1.3'
    ].join('\n')
  }
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTick(val: number): string {
  if (Math.abs(val) >= 1000) return Math.round(val).toString();
  if (Number.isInteger(val)) return String(val);
  if (Math.abs(val) >= 10) return val.toFixed(1).replace(/\.0$/, '');
  return val.toFixed(2).replace(/\.?0+$/, '');
}

export function formatRegressionCoeff(val: number): string {
  if (Math.abs(val) >= 1000) return Math.round(val).toString();
  if (Number.isInteger(val)) return String(val);
  if (Math.abs(val) >= 10) return val.toFixed(2).replace(/\.?0+$/, '');
  return val.toFixed(3).replace(/\.?0+$/, '');
}

export function computeMean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function computeStdDev(values: readonly number[]): number {
  if (values.length <= 1) return 0;
  const mean = computeMean(values);
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function computeSem(values: readonly number[]): number {
  if (values.length <= 1) return 0;
  return computeStdDev(values) / Math.sqrt(values.length);
}

export function computeQuartiles(values: readonly number[]): {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
} {
  if (values.length === 0) return { min: 0, q1: 0, median: 0, q3: 0, max: 0 };
  const s = [...values].sort((a, b) => a - b);
  const at = (p: number): number => {
    const pos = p * (s.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    const frac = pos - lo;
    return (s[lo] ?? 0) * (1 - frac) + (s[hi] ?? 0) * frac;
  };
  return {
    min: s[0] ?? 0,
    q1: at(0.25),
    median: at(0.5),
    q3: at(0.75),
    max: s[s.length - 1] ?? 0
  };
}

export function computeLinearRegression(points: readonly { x: number; y: number }[]): LinearRegressionResult | null {
  const n = points.length;
  if (n < 2) return null;
  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    num += dx * (p.y - meanY);
    den += dx * dx;
  }
  if (Math.abs(den) < 1e-12) return null;
  const slope = num / den;
  const intercept = meanY - slope * meanX;

  let ssTot = 0;
  let ssRes = 0;
  for (const p of points) {
    const pred = slope * p.x + intercept;
    ssTot += (p.y - meanY) ** 2;
    ssRes += (p.y - pred) ** 2;
  }
  const rSquared = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  return { slope, intercept, rSquared, n };
}

/**
 * Parses flexible CSV/TSV pasted directly from Excel, Google Sheets, or GraphPad Prism.
 * Supports:
 * - Categorical rows: `Control, 98, 102, 101` (comma, semicolon, or tab separated)
 * - Numeric X,Y pairs for scatter/line: `10, 512` (or decimal commas inside TSV)
 */
export function parseChartCsv(raw: string, type: ScientificChartType): ChartSeriesRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: ChartSeriesRow[] = [];

  for (const line of lines) {
    // Choose delimiter: tab > semicolon > comma
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cells = line
      .split(sep)
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cells.length < 2) continue;

    const toNum = (s: string): number => {
      const normalized = sep === ';' ? s.replace(',', '.') : s;
      return Number(normalized);
    };

    const firstNum = toNum(cells[0]!);
    if ((type === 'scatter' || type === 'line') && Number.isFinite(firstNum)) {
      const ys = cells.slice(1).map(toNum).filter((v) => Number.isFinite(v));
      if (ys.length > 0) {
        rows.push({ label: cells[0]!, x: firstNum, values: ys });
      }
      continue;
    }

    const vals = cells.slice(1).map(toNum).filter((v) => Number.isFinite(v));
    if (vals.length > 0) {
      rows.push({ label: cells[0]!, values: vals });
    }
  }

  return rows;
}

function niceScale(minVal: number, maxVal: number, targetTicks = 5): { min: number; max: number; ticks: number[] } {
  let lo = minVal;
  let hi = maxVal;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 10, ticks: [0, 5, 10] };
  if (hi === lo) {
    lo = Math.min(0, lo - 1);
    hi = hi + 1;
  }
  const range = hi - lo;
  const rawStep = range / Math.max(2, targetTicks);
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const niceMin = Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = niceMin; t <= niceMax + step * 0.001; t += step) {
    ticks.push(Math.round(t * 1e6) / 1e6);
  }
  return { min: niceMin, max: niceMax, ticks };
}

/**
 * Deterministic lightweight offset for individual replicate dots (avoids random jitter flicker).
 */
function deterministicJitter(groupIdx: number, pointIdx: number, spread: number): number {
  const seed = Math.sin((groupIdx + 1) * 12.9898 + (pointIdx + 1) * 78.233) * 43758.5453;
  const frac = seed - Math.floor(seed);
  return (frac - 0.5) * spread;
}

export interface RenderedChartOutput {
  svg: string;
  regression: LinearRegressionResult | null;
}

/**
 * Renders a standalone, publication-quality vector SVG chart from `ScientificChartSpec`.
 */
export function renderScientificChartSvg(spec: ScientificChartSpec): RenderedChartOutput {
  const W = Math.max(180, spec.width);
  const H = Math.max(140, spec.height);
  const fs = Math.max(7, Math.min(18, spec.fontSize));
  const colors = CHART_PALETTES[spec.palette] ?? CHART_PALETTES['okabe-ito'];

  const padL = 52;
  const padR = 18;
  const padT = spec.title.trim() ? 30 : 18;
  const padB = spec.xLabel.trim() ? 42 : 28;
  const plotW = Math.max(60, W - padL - padR);
  const plotH = Math.max(50, H - padT - padB);

  const font = 'Segoe UI, Liberation Sans, Arial, sans-serif';
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" rx="6" fill="#ffffff"/>`
  ];

  if (spec.title.trim()) {
    parts.push(
      `<text x="${(padL + plotW / 2).toFixed(1)}" y="18" font-family="${font}" font-size="${(fs + 2).toFixed(1)}" font-weight="700" fill="#0f172a" text-anchor="middle">${escapeXml(spec.title.trim())}</text>`
    );
  }

  let regression: LinearRegressionResult | null = null;

  if (spec.rows.length === 0) {
    parts.push(
      `<text x="${W / 2}" y="${H / 2}" font-family="${font}" font-size="${fs}" fill="#64748b" text-anchor="middle">Sem dados numéricos</text></svg>`
    );
    return { svg: parts.join(''), regression: null };
  }

  // Compute Y scale across all chart types
  let rawYMin = 0;
  let rawYMax = 1;
  if (spec.type === 'bar') {
    let hi = 0;
    for (const r of spec.rows) {
      const m = computeMean(r.values);
      const err =
        spec.errorBars === 'sd' ? computeStdDev(r.values) : spec.errorBars === 'sem' ? computeSem(r.values) : 0;
      hi = Math.max(hi, m + err, ...(spec.showPoints ? r.values : [0]));
    }
    rawYMin = 0;
    rawYMax = hi * (spec.significanceLabel ? 1.24 : 1.12);
  } else if (spec.type === 'boxplot') {
    const all = spec.rows.flatMap((r) => r.values);
    rawYMin = Math.min(...all) > 0 ? 0 : Math.min(...all) * 1.1;
    rawYMax = Math.max(...all) * 1.14;
  } else {
    const allY = spec.rows.flatMap((r) => r.values);
    rawYMin = Math.min(0, ...allY);
    rawYMax = Math.max(...allY) * 1.12;
  }

  const yScale = niceScale(rawYMin, rawYMax, 5);
  const mapY = (v: number): number =>
    padT + plotH - ((v - yScale.min) / Math.max(1e-9, yScale.max - yScale.min)) * plotH;

  // Horizontal grid lines + Y ticks
  for (const t of yScale.ticks) {
    const py = mapY(t);
    if (spec.showGrid && t !== yScale.min) {
      parts.push(
        `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${padL + plotW}" y2="${py.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`
      );
    }
    parts.push(
      `<line x1="${padL - 4}" y1="${py.toFixed(1)}" x2="${padL}" y2="${py.toFixed(1)}" stroke="#334155" stroke-width="1.2"/>`,
      `<text x="${padL - 7}" y="${(py + fs * 0.34).toFixed(1)}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" fill="#334155" text-anchor="end">${escapeXml(fmtTick(t))}</text>`
    );
  }

  // Axes
  parts.push(
    `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.4"/>`,
    `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.4"/>`
  );

  // Axis Titles
  if (spec.yLabel.trim()) {
    parts.push(
      `<text x="14" y="${(padT + plotH / 2).toFixed(1)}" transform="rotate(-90 14 ${(padT + plotH / 2).toFixed(1)})" font-family="${font}" font-size="${fs.toFixed(1)}" font-weight="600" fill="#1e293b" text-anchor="middle">${escapeXml(spec.yLabel.trim())}</text>`
    );
  }
  if (spec.xLabel.trim()) {
    parts.push(
      `<text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 8}" font-family="${font}" font-size="${fs.toFixed(1)}" font-weight="600" fill="#1e293b" text-anchor="middle">${escapeXml(spec.xLabel.trim())}</text>`
    );
  }

  // Draw data series by chart type
  if (spec.type === 'bar') {
    const slotW = plotW / spec.rows.length;
    const barW = Math.min(48, slotW * 0.58);
    const baseY = mapY(0);

    spec.rows.forEach((row, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const mean = computeMean(row.values);
      const err =
        spec.errorBars === 'sd' ? computeStdDev(row.values) : spec.errorBars === 'sem' ? computeSem(row.values) : 0;
      const topY = mapY(mean);
      const h = Math.max(0, baseY - topY);
      const fill = colors[i % colors.length]!;

      parts.push(
        `<rect x="${(cx - barW / 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" fill-opacity="0.88" stroke="#0f172a" stroke-width="0.7"/>`
      );

      if (err > 0 && row.values.length > 1) {
        const yHi = mapY(mean + err);
        const yLo = mapY(Math.max(yScale.min, mean - err));
        const capW = Math.min(10, barW * 0.35);
        parts.push(
          `<line x1="${cx.toFixed(1)}" y1="${yHi.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yLo.toFixed(1)}" stroke="#0f172a" stroke-width="1.3"/>`,
          `<line x1="${(cx - capW / 2).toFixed(1)}" y1="${yHi.toFixed(1)}" x2="${(cx + capW / 2).toFixed(1)}" y2="${yHi.toFixed(1)}" stroke="#0f172a" stroke-width="1.3"/>`,
          `<line x1="${(cx - capW / 2).toFixed(1)}" y1="${yLo.toFixed(1)}" x2="${(cx + capW / 2).toFixed(1)}" y2="${yLo.toFixed(1)}" stroke="#0f172a" stroke-width="1.3"/>`
        );
      }

      if (spec.showPoints) {
        row.values.forEach((v, pi) => {
          const px = cx + deterministicJitter(i, pi, barW * 0.45);
          const py = mapY(v);
          parts.push(
            `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="#ffffff" stroke="#0f172a" stroke-width="1"/>`
          );
        });
      }

      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(padT + plotH + fs + 4).toFixed(1)}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" fill="#334155" text-anchor="middle">${escapeXml(row.label.slice(0, 14))}</text>`
      );
    });

    if (spec.significanceLabel?.trim() && spec.rows.length >= 2) {
      const [iA, iB] = spec.significancePair ?? [0, spec.rows.length - 1];
      const idxA = Math.max(0, Math.min(spec.rows.length - 1, iA));
      const idxB = Math.max(0, Math.min(spec.rows.length - 1, iB));
      if (idxA !== idxB) {
        const x1 = padL + slotW * idxA + slotW / 2;
        const x2 = padL + slotW * idxB + slotW / 2;
        const by = padT + 14;
        parts.push(
          `<path d="M ${x1.toFixed(1)} ${(by + 5).toFixed(1)} L ${x1.toFixed(1)} ${by.toFixed(1)} L ${x2.toFixed(1)} ${by.toFixed(1)} L ${x2.toFixed(1)} ${(by + 5).toFixed(1)}" fill="none" stroke="#0f172a" stroke-width="1.2"/>`,
          `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${(by - 2).toFixed(1)}" font-family="${font}" font-size="${fs.toFixed(1)}" font-weight="700" fill="#0f172a" text-anchor="middle">${escapeXml(spec.significanceLabel.trim())}</text>`
        );
      }
    }
  } else if (spec.type === 'boxplot') {
    const slotW = plotW / spec.rows.length;
    const boxW = Math.min(40, slotW * 0.5);
    spec.rows.forEach((row, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const q = computeQuartiles(row.values);
      const fill = colors[i % colors.length]!;
      const yMin = mapY(q.min);
      const yQ1 = mapY(q.q1);
      const yMed = mapY(q.median);
      const yQ3 = mapY(q.q3);
      const yMax = mapY(q.max);
      const cap = boxW * 0.45;
      parts.push(
        `<line x1="${cx.toFixed(1)}" y1="${yMax.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yQ3.toFixed(1)}" stroke="#0f172a" stroke-width="1.2"/>`,
        `<line x1="${cx.toFixed(1)}" y1="${yQ1.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yMin.toFixed(1)}" stroke="#0f172a" stroke-width="1.2"/>`,
        `<line x1="${(cx - cap / 2).toFixed(1)}" y1="${yMax.toFixed(1)}" x2="${(cx + cap / 2).toFixed(1)}" y2="${yMax.toFixed(1)}" stroke="#0f172a" stroke-width="1.2"/>`,
        `<line x1="${(cx - cap / 2).toFixed(1)}" y1="${yMin.toFixed(1)}" x2="${(cx + cap / 2).toFixed(1)}" y2="${yMin.toFixed(1)}" stroke="#0f172a" stroke-width="1.2"/>`,
        `<rect x="${(cx - boxW / 2).toFixed(1)}" y="${yQ3.toFixed(1)}" width="${boxW.toFixed(1)}" height="${Math.max(2, yQ1 - yQ3).toFixed(1)}" fill="${fill}" fill-opacity="0.72" stroke="#0f172a" stroke-width="1.2"/>`,
        `<line x1="${(cx - boxW / 2).toFixed(1)}" y1="${yMed.toFixed(1)}" x2="${(cx + boxW / 2).toFixed(1)}" y2="${yMed.toFixed(1)}" stroke="#0f172a" stroke-width="2"/>`
      );
      if (spec.showPoints) {
        row.values.forEach((v, pi) => {
          parts.push(
            `<circle cx="${(cx + deterministicJitter(i, pi, boxW * 0.55)).toFixed(1)}" cy="${mapY(v).toFixed(1)}" r="2.3" fill="#ffffff" stroke="#0f172a" stroke-width="0.9"/>`
          );
        });
      }
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(padT + plotH + fs + 4).toFixed(1)}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" fill="#334155" text-anchor="middle">${escapeXml(row.label.slice(0, 14))}</text>`
      );
    });
  } else {
    // Scatter / Calibration Curve OR Line / Chromatogram
    const pts = spec.rows.flatMap((row, idx) =>
      row.values.map((y) => ({ x: row.x ?? idx, y }))
    );
    const xVals = pts.map((p) => p.x);
    const xScale = niceScale(Math.min(...xVals), Math.max(...xVals), 5);
    const mapX = (v: number): number =>
      padL + ((v - xScale.min) / Math.max(1e-9, xScale.max - xScale.min)) * plotW;

    for (const tx of xScale.ticks) {
      const px = mapX(tx);
      parts.push(
        `<line x1="${px.toFixed(1)}" y1="${padT + plotH}" x2="${px.toFixed(1)}" y2="${padT + plotH + 4}" stroke="#334155" stroke-width="1.2"/>`,
        `<text x="${px.toFixed(1)}" y="${(padT + plotH + fs + 5).toFixed(1)}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" fill="#334155" text-anchor="middle">${escapeXml(fmtTick(tx))}</text>`
      );
    }

    const sorted = [...pts].sort((a, b) => a.x - b.x);
    const stroke = colors[0]!;

    if (spec.type === 'line' && sorted.length >= 2) {
      const linePts = sorted.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(' ');
      if (spec.showArea) {
        const areaPts =
          `${mapX(sorted[0]!.x).toFixed(1)},${mapY(yScale.min).toFixed(1)} ` +
          linePts +
          ` ${mapX(sorted[sorted.length - 1]!.x).toFixed(1)},${mapY(yScale.min).toFixed(1)}`;
        parts.push(`<polygon points="${areaPts}" fill="${stroke}" fill-opacity="0.16"/>`);
      }
      parts.push(
        `<polyline points="${linePts}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
      );
    }

    if (spec.showPoints || spec.type === 'scatter') {
      for (const p of pts) {
        parts.push(
          `<circle cx="${mapX(p.x).toFixed(1)}" cy="${mapY(p.y).toFixed(1)}" r="3.6" fill="${stroke}" stroke="#ffffff" stroke-width="1.1"/>`
        );
      }
    }

    if (spec.showRegression && pts.length >= 2) {
      regression = computeLinearRegression(pts);
      if (regression) {
        const x1 = Math.min(...xVals);
        const x2 = Math.max(...xVals);
        const y1 = regression.slope * x1 + regression.intercept;
        const y2 = regression.slope * x2 + regression.intercept;
        parts.push(
          `<line x1="${mapX(x1).toFixed(1)}" y1="${mapY(y1).toFixed(1)}" x2="${mapX(x2).toFixed(1)}" y2="${mapY(y2).toFixed(1)}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="5 3"/>`
        );
        const sign = regression.intercept >= 0 ? '+' : '−';
        const eq = `y = ${formatRegressionCoeff(regression.slope)}x ${sign} ${formatRegressionCoeff(Math.abs(regression.intercept))}`;
        const r2 = `R² = ${regression.rSquared.toFixed(4)}`;
        parts.push(
          `<rect x="${padL + 8}" y="${padT + 6}" width="128" height="30" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="#e2e8f0" stroke-width="0.9"/>`,
          `<text x="${padL + 14}" y="${padT + 19}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" font-weight="600" fill="#0f172a">${escapeXml(eq)}</text>`,
          `<text x="${padL + 14}" y="${padT + 31}" font-family="${font}" font-size="${(fs - 1).toFixed(1)}" font-weight="700" fill="#0f766e">${escapeXml(r2)}</text>`
        );
      }
    }
  }

  parts.push('</svg>');
  return { svg: parts.join(''), regression };
}
