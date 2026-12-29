import type { Panel } from '../schema/scene-graph.js';

export type PanelLabelStyle = 'A' | 'a' | '1A' | 'Fig. 1A';

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function indexToLetters(index: number, lowercase = false): string {
  let n = Math.max(0, Math.floor(index));
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return lowercase ? out.toLowerCase() : out;
}

export function formatPanelLabel(index: number, style: PanelLabelStyle = 'A'): string {
  const upper = indexToLetters(index, false);
  switch (style) {
    case 'a':
      return upper.toLowerCase();
    case '1A':
      return `1${upper}`;
    case 'Fig. 1A':
      return `Fig. 1${upper}`;
    case 'A':
    default:
      return upper;
  }
}

/**
 * Sorts panels in reading order (top→bottom row bands, left→right) and updates labels cleanly.
 */
export function renumberPanels(
  panels: readonly Panel[],
  style: PanelLabelStyle = 'A',
  sortSpatially = true
): Panel[] {
  const list = panels.map((p) => ({ ...p }));
  if (sortSpatially && list.length > 1) {
    const avgH = list.reduce((sum, p) => sum + p.height, 0) / list.length;
    const rowTol = Math.max(30, avgH * 0.45);
    list.sort((a, b) => {
      if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
      return a.x - b.x;
    });
  }
  return list.map((p, idx) => ({
    ...p,
    label: formatPanelLabel(idx, style)
  }));
}

/* ============================================================================
 * 1. Scientific Colorbar Generator (pure vector SVG)
 * ============================================================================ */

export type ColorbarPaletteId =
  | 'viridis'
  | 'plasma'
  | 'inferno'
  | 'magma'
  | 'coolwarm'
  | 'blues'
  | 'grayscale'
  | 'okabe-ito';

export const COLORBAR_PALETTES: Record<
  ColorbarPaletteId,
  { namePt: string; nameEn: string; stops: readonly string[] }
> = {
  viridis: {
    namePt: 'Viridis (perceptual)',
    nameEn: 'Viridis (perceptual)',
    stops: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']
  },
  plasma: {
    namePt: 'Plasma',
    nameEn: 'Plasma',
    stops: ['#0d0887', '#7e03a8', '#cc4778', '#f89540', '#f0f921']
  },
  inferno: {
    namePt: 'Inferno',
    nameEn: 'Inferno',
    stops: ['#000004', '#57106e', '#bb3754', '#f98e09', '#fcffa4']
  },
  magma: {
    namePt: 'Magma',
    nameEn: 'Magma',
    stops: ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf']
  },
  coolwarm: {
    namePt: 'Divergente (Azul–Vermelho)',
    nameEn: 'Coolwarm (Diverging)',
    stops: ['#3b4cc0', '#8db0fe', '#f7f7f7', '#f4987a', '#b40426']
  },
  blues: {
    namePt: 'Azuis (Sequencial)',
    nameEn: 'Blues (Sequential)',
    stops: ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b']
  },
  grayscale: {
    namePt: 'Escala de cinza',
    nameEn: 'Grayscale',
    stops: ['#111827', '#4b5563', '#9ca3af', '#d1d5db', '#f9fafb']
  },
  'okabe-ito': {
    namePt: 'Okabe-Ito (Daltônicos)',
    nameEn: 'Okabe-Ito (Colorblind)',
    stops: ['#0072B2', '#56B4E9', '#009E73', '#F0E442', '#E69F00', '#D55E00']
  }
};

export interface ColorbarSpec {
  title: string;
  unit?: string;
  palette: ColorbarPaletteId;
  orientation: 'horizontal' | 'vertical';
  min: number;
  max: number;
  ticks: number;
  reverse?: boolean;
}

export function buildColorbarSvg(spec: ColorbarSpec): { svg: string; width: number; height: number } {
  const pal = COLORBAR_PALETTES[spec.palette] ?? COLORBAR_PALETTES.viridis;
  const stops = spec.reverse ? [...pal.stops].reverse() : [...pal.stops];
  const tickCount = Math.max(2, Math.min(7, Math.round(spec.ticks || 5)));
  const minV = Number.isFinite(spec.min) ? spec.min : 0;
  const maxV = Number.isFinite(spec.max) ? spec.max : 1;
  const titleText = spec.unit?.trim() ? `${spec.title.trim()} (${spec.unit.trim()})` : spec.title.trim();

  const fmtTick = (val: number): string => {
    const abs = Math.abs(val);
    if (abs >= 1000 || (abs > 0 && abs < 0.01)) return val.toExponential(1);
    if (Number.isInteger(val)) return String(val);
    return Number(val.toFixed(2)).toString();
  };

  const gradStops = stops
    .map((c, i) => {
      const pct = stops.length === 1 ? 0 : (i / (stops.length - 1)) * 100;
      return `<stop offset="${pct.toFixed(1)}%" stop-color="${c}"/>`;
    })
    .join('');

  if (spec.orientation === 'horizontal') {
    const width = 320;
    const height = titleText ? 76 : 56;
    const barX = 24;
    const barW = width - 48;
    const barY = titleText ? 26 : 10;
    const barH = 18;

    const tickEls: string[] = [];
    for (let i = 0; i < tickCount; i++) {
      const t = i / (tickCount - 1);
      const x = barX + t * barW;
      const val = minV + t * (maxV - minV);
      tickEls.push(
        `<line x1="${x.toFixed(1)}" y1="${barY + barH}" x2="${x.toFixed(1)}" y2="${barY + barH + 5}" stroke="#334155" stroke-width="1.2"/>`,
        `<text x="${x.toFixed(1)}" y="${barY + barH + 17}" font-family="Inter,Arial,sans-serif" font-size="10.5" fill="#1e293b" text-anchor="middle">${escapeXml(fmtTick(val))}</text>`
      );
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="cbGrad" x1="0%" y1="0%" x2="100%" y2="0%">${gradStops}</linearGradient>
  </defs>
  ${titleText ? `<text x="${width / 2}" y="16" font-family="Inter,Arial,sans-serif" font-size="11.5" font-weight="600" fill="#0f172a" text-anchor="middle">${escapeXml(titleText)}</text>` : ''}
  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="2" fill="url(#cbGrad)" stroke="#334155" stroke-width="1"/>
  ${tickEls.join('\n  ')}
</svg>`;
    return { svg, width, height };
  }

  // Vertical orientation (max at top, min at bottom)
  const width = titleText ? 116 : 86;
  const height = 220;
  const barX = 16;
  const barY = 16;
  const barW = 20;
  const barH = height - 32;

  const tickEls: string[] = [];
  for (let i = 0; i < tickCount; i++) {
    const t = i / (tickCount - 1);
    const y = barY + (1 - t) * barH;
    const val = minV + t * (maxV - minV);
    tickEls.push(
      `<line x1="${barX + barW}" y1="${y.toFixed(1)}" x2="${barX + barW + 5}" y2="${y.toFixed(1)}" stroke="#334155" stroke-width="1.2"/>`,
      `<text x="${barX + barW + 9}" y="${(y + 3.5).toFixed(1)}" font-family="Inter,Arial,sans-serif" font-size="10.5" fill="#1e293b">${escapeXml(fmtTick(val))}</text>`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="cbGrad" x1="0%" y1="100%" x2="0%" y2="0%">${gradStops}</linearGradient>
  </defs>
  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="2" fill="url(#cbGrad)" stroke="#334155" stroke-width="1"/>
  ${tickEls.join('\n  ')}
  ${titleText ? `<text x="${width - 14}" y="${height / 2}" font-family="Inter,Arial,sans-serif" font-size="11" font-weight="600" fill="#0f172a" text-anchor="middle" transform="rotate(-90 ${width - 14} ${height / 2})">${escapeXml(titleText)}</text>` : ''}
</svg>`;
  return { svg, width, height };
}

/* ============================================================================
 * 2. Scientific Legend Generator (pure vector SVG)
 * ============================================================================ */

export type LegendMarkerShape = 'circle' | 'square' | 'triangle' | 'line' | 'dashed';

export interface LegendItemSpec {
  id: string;
  label: string;
  color: string;
  marker: LegendMarkerShape;
}

export interface ScientificLegendSpec {
  title?: string;
  columns: 1 | 2 | 3;
  showFrame: boolean;
  items: readonly LegendItemSpec[];
}

export function buildLegendSvg(spec: ScientificLegendSpec): { svg: string; width: number; height: number } {
  const items = spec.items.length > 0 ? spec.items : [{ id: '1', label: 'Control', color: '#0f172a', marker: 'circle' as const }];
  const cols = Math.max(1, Math.min(3, spec.columns));
  const rows = Math.ceil(items.length / cols);
  const title = spec.title?.trim() ?? '';

  const maxLen = Math.max(...items.map((it) => it.label.length), title.length * 0.85, 8);
  const colW = Math.max(115, Math.min(220, Math.round(maxLen * 6.8 + 42)));
  const padX = 14;
  const padY = 12;
  const rowH = 22;
  const headerH = title ? 22 : 0;

  const width = padX * 2 + cols * colW;
  const height = padY * 2 + headerH + rows * rowH;

  const markerSvg = (item: LegendItemSpec, mx: number, my: number): string => {
    const c = escapeXml(item.color);
    switch (item.marker) {
      case 'square':
        return `<rect x="${mx - 5}" y="${my - 5}" width="10" height="10" rx="1.5" fill="${c}" stroke="#0f172a" stroke-width="0.6" stroke-opacity="0.35"/>`;
      case 'triangle':
        return `<polygon points="${mx},${my - 5.5} ${mx + 5.5},${my + 4.5} ${mx - 5.5},${my + 4.5}" fill="${c}" stroke="#0f172a" stroke-width="0.6" stroke-opacity="0.35"/>`;
      case 'line':
        return `<line x1="${mx - 9}" y1="${my}" x2="${mx + 9}" y2="${my}" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>`;
      case 'dashed':
        return `<line x1="${mx - 9}" y1="${my}" x2="${mx + 9}" y2="${my}" stroke="${c}" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round"/>`;
      case 'circle':
      default:
        return `<circle cx="${mx}" cy="${my}" r="5" fill="${c}" stroke="#0f172a" stroke-width="0.6" stroke-opacity="0.35"/>`;
    }
  };

  const itemEls = items.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * colW;
    const y = padY + headerH + row * rowH + rowH / 2;
    return `${markerSvg(item, x + 10, y)}<text x="${x + 26}" y="${(y + 3.8).toFixed(1)}" font-family="Inter,Arial,sans-serif" font-size="11" fill="#1e293b">${escapeXml(item.label)}</text>`;
  });

  const frame = spec.showFrame
    ? `<rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>`
    : `<rect x="0" y="0" width="${width}" height="${height}" fill="transparent"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  ${frame}
  ${title ? `<text x="${padX}" y="${padY + 13}" font-family="Inter,Arial,sans-serif" font-size="11.5" font-weight="700" fill="#0f172a">${escapeXml(title)}</text>` : ''}
  ${itemEls.join('\n  ')}
</svg>`;
  return { svg, width, height };
}

/* ============================================================================
 * 3. Scientific Table Generator (publication booktabs SVG)
 * ============================================================================ */

export interface ScientificTableSpec {
  title?: string;
  footnote?: string;
  csvText: string;
  striped?: boolean;
  headerBg?: string;
  accentColor?: string;
}

export function parseTableRows(raw: string): string[][] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const sample = lines[0]!;
  const sep = sample.includes('\t') ? '\t' : sample.includes(';') ? ';' : ',';
  return lines.map((line) => line.split(sep).map((cell) => cell.trim()));
}

export function buildTableSvg(spec: ScientificTableSpec): { svg: string; width: number; height: number } {
  const parsed = parseTableRows(spec.csvText);
  const rows = parsed.length > 0 ? parsed : [['Group', 'Mean ± SD', 'p-value'], ['Control', '1.00 ± 0.08', '—']];
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  const normalized = rows.map((r) => {
    const out = [...r];
    while (out.length < colCount) out.push('');
    return out;
  });

  const colWidths = Array.from({ length: colCount }, (_, c) => {
    const maxChars = Math.max(...normalized.map((r) => (r[c] ?? '').length), 5);
    return Math.max(76, Math.min(200, Math.round(maxChars * 7.1 + 24)));
  });

  const padX = 12;
  const padY = 10;
  const rowH = 26;
  const titleH = spec.title?.trim() ? 24 : 0;
  const footnoteH = spec.footnote?.trim() ? 20 : 0;

  const tableW = colWidths.reduce((s, w) => s + w, 0);
  const width = padX * 2 + tableW;
  const height = padY * 2 + titleH + normalized.length * rowH + footnoteH;
  const tableTop = padY + titleH;
  const tableBottom = tableTop + normalized.length * rowH;
  const accent = escapeXml(spec.accentColor || '#0f172a');
  const headerBg = escapeXml(spec.headerBg || '#f1f5f9');

  const bodyEls: string[] = [];
  normalized.forEach((row, rIdx) => {
    const ry = tableTop + rIdx * rowH;
    if (rIdx === 0) {
      bodyEls.push(`<rect x="${padX}" y="${ry}" width="${tableW}" height="${rowH}" fill="${headerBg}"/>`);
    } else if (spec.striped && rIdx % 2 === 0) {
      bodyEls.push(`<rect x="${padX}" y="${ry}" width="${tableW}" height="${rowH}" fill="#f8fafc"/>`);
    }
    let cx = padX;
    row.forEach((cell, cIdx) => {
      const cw = colWidths[cIdx]!;
      const isFirstCol = cIdx === 0;
      const tx = isFirstCol ? cx + 10 : cx + cw / 2;
      const anchor = isFirstCol ? 'start' : 'middle';
      bodyEls.push(
        `<text x="${tx.toFixed(1)}" y="${(ry + 17).toFixed(1)}" font-family="Inter,Arial,sans-serif" font-size="${rIdx === 0 ? '11' : '10.5'}" font-weight="${rIdx === 0 ? '700' : '400'}" fill="${rIdx === 0 ? '#0f172a' : '#1e293b'}" text-anchor="${anchor}">${escapeXml(cell)}</text>`
      );
      cx += cw;
    });
  });

  // Classic Nature/ACS booktabs horizontal rules (top, below header, bottom)
  const rules = [
    `<line x1="${padX}" y1="${tableTop}" x2="${padX + tableW}" y2="${tableTop}" stroke="${accent}" stroke-width="1.8"/>`,
    `<line x1="${padX}" y1="${tableTop + rowH}" x2="${padX + tableW}" y2="${tableTop + rowH}" stroke="${accent}" stroke-width="1"/>`,
    `<line x1="${padX}" y1="${tableBottom}" x2="${padX + tableW}" y2="${tableBottom}" stroke="${accent}" stroke-width="1.8"/>`
  ];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>
  ${spec.title?.trim() ? `<text x="${padX}" y="${padY + 14}" font-family="Inter,Arial,sans-serif" font-size="12" font-weight="700" fill="#0f172a">${escapeXml(spec.title.trim())}</text>` : ''}
  ${bodyEls.join('\n  ')}
  ${rules.join('\n  ')}
  ${spec.footnote?.trim() ? `<text x="${padX}" y="${tableBottom + 15}" font-family="Inter,Arial,sans-serif" font-size="9.5" font-style="italic" fill="#475569">${escapeXml(spec.footnote.trim())}</text>` : ''}
</svg>`;
  return { svg, width, height };
}
