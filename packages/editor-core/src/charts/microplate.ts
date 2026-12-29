/**
 * Pure, DOM-free Multi-Well Microplate & Assay Designer SVG generator for SciRender.
 * Supports 6, 12, 24, 48, and 96-well SBS microplates with interactive condition groups,
 * colorimetric serial dilution gradients (ELISA / IC50 / MIC / MTT), row/column coordinates,
 * and automatic vector legend — ready for 600 DPI PNG, SVG, PDF, and EPS exports.
 */

export type MicroplateFormat = 6 | 12 | 24 | 48 | 96;

export interface MicroplateDimensions {
  format: MicroplateFormat;
  rows: number;
  cols: number;
  labelPt: string;
  labelEn: string;
}

export const MICROPLATE_FORMATS: Readonly<Record<MicroplateFormat, MicroplateDimensions>> = {
  6: { format: 6, rows: 2, cols: 3, labelPt: '6 poços (2×3)', labelEn: '6-well (2×3)' },
  12: { format: 12, rows: 3, cols: 4, labelPt: '12 poços (3×4)', labelEn: '12-well (3×4)' },
  24: { format: 24, rows: 4, cols: 6, labelPt: '24 poços (4×6)', labelEn: '24-well (4×6)' },
  48: { format: 48, rows: 6, cols: 8, labelPt: '48 poços (6×8)', labelEn: '48-well (6×8)' },
  96: { format: 96, rows: 8, cols: 12, labelPt: '96 poços (8×12)', labelEn: '96-well (8×12)' }
};

export interface PlateConditionGroup {
  id: string;
  name: string;
  color: string;
}

export interface WellAssignment {
  groupId: string;
  /** 0.15..1.0 fill opacity to visualize serial dilution / absorbance */
  opacity?: number;
  /** Optional short label inside well (e.g. "S1", "C+") */
  label?: string;
}

export interface MicroplateSpec {
  format: MicroplateFormat;
  title: string;
  groups: PlateConditionGroup[];
  /** Keyed by `${row},${col}` (0-indexed) */
  wells: Record<string, WellAssignment>;
  showLegend: boolean;
  showWellLabels: boolean;
}

export interface MicroplatePreset {
  id: string;
  namePt: string;
  nameEn: string;
  build: () => MicroplateSpec;
}

export function wellKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function rowLetter(row: number): string {
  return String.fromCharCode(65 + row);
}

/**
 * Applies a realistic colorimetric serial dilution gradient across a row range.
 */
export function applySerialDilutionRow(
  wells: Record<string, WellAssignment>,
  row: number,
  startCol: number,
  endCol: number,
  groupId: string,
  labelPrefix?: string
): Record<string, WellAssignment> {
  const next = { ...wells };
  const steps = Math.max(1, endCol - startCol);
  for (let c = startCol; c <= endCol; c++) {
    const frac = (c - startCol) / steps;
    const opacity = Math.round((1 - frac * 0.82) * 100) / 100;
    next[wellKey(row, c)] = {
      groupId,
      opacity,
      label: labelPrefix ? `${labelPrefix}${c - startCol + 1}` : undefined
    };
  }
  return next;
}

export const MICROPLATE_PRESETS: readonly MicroplatePreset[] = [
  {
    id: 'elisa-96',
    namePt: 'ELISA 96 poços (Padrão + Triplicatas)',
    nameEn: '96-well ELISA (Standard + Triplicates)',
    build: () => {
      const groups: PlateConditionGroup[] = [
        { id: 'std', name: 'Curva padrão', color: '#0072B2' },
        { id: 's1', name: 'Amostra A', color: '#009E73' },
        { id: 's2', name: 'Amostra B', color: '#E69F00' },
        { id: 'pos', name: 'Controle (+)', color: '#D55E00' },
        { id: 'blk', name: 'Branco', color: '#cbd5e1' }
      ];
      let wells: Record<string, WellAssignment> = {};
      wells = applySerialDilutionRow(wells, 0, 0, 7, 'std', 'S');
      wells = applySerialDilutionRow(wells, 1, 0, 7, 'std', 'S');
      for (let r = 2; r <= 4; r++) {
        for (let c = 0; c <= 5; c++) wells[wellKey(r, c)] = { groupId: 's1', opacity: 0.82 };
        for (let c = 6; c <= 9; c++) wells[wellKey(r, c)] = { groupId: 's2', opacity: 0.78 };
      }
      for (let r = 0; r <= 7; r++) {
        wells[wellKey(r, 10)] = { groupId: 'pos', opacity: 0.92, label: '+' };
        wells[wellKey(r, 11)] = { groupId: 'blk', opacity: 0.55, label: 'B' };
      }
      return {
        format: 96,
        title: 'Placa ELISA (96 poços · 450 nm)',
        groups,
        wells,
        showLegend: true,
        showWellLabels: false
      };
    }
  },
  {
    id: 'mic-ic50-96',
    namePt: 'Diluição Seriada 1:2 (IC₅₀ / MIC)',
    nameEn: '1:2 Serial Dilution (IC₅₀ / MIC)',
    build: () => {
      const groups: PlateConditionGroup[] = [
        { id: 'd1', name: 'Fármaco 1', color: '#0f766e' },
        { id: 'd2', name: 'Fármaco 2', color: '#0284c7' },
        { id: 'd3', name: 'Fármaco 3', color: '#7c3aed' },
        { id: 'ctrl', name: 'Crescimento', color: '#16a34a' },
        { id: 'blk', name: 'Estéril', color: '#cbd5e1' }
      ];
      let wells: Record<string, WellAssignment> = {};
      for (const r of [0, 1]) wells = applySerialDilutionRow(wells, r, 0, 9, 'd1');
      for (const r of [2, 3]) wells = applySerialDilutionRow(wells, r, 0, 9, 'd2');
      for (const r of [4, 5]) wells = applySerialDilutionRow(wells, r, 0, 9, 'd3');
      for (let r = 0; r <= 5; r++) {
        wells[wellKey(r, 10)] = { groupId: 'ctrl', opacity: 0.9, label: 'C+' };
        wells[wellKey(r, 11)] = { groupId: 'blk', opacity: 0.55, label: 'C−' };
      }
      return {
        format: 96,
        title: 'Microdiluição em caldo (1:2)',
        groups,
        wells,
        showLegend: true,
        showWellLabels: false
      };
    }
  },
  {
    id: 'cell-24',
    namePt: 'Cultura 24 poços (Controle vs. Doses)',
    nameEn: '24-well Cell Assay (Control vs. Doses)',
    build: () => {
      const groups: PlateConditionGroup[] = [
        { id: 'ctrl', name: 'Controle', color: '#0072B2' },
        { id: 'veh', name: 'Veículo', color: '#64748b' },
        { id: 'd1', name: 'Dose 1 µM', color: '#009E73' },
        { id: 'd10', name: 'Dose 10 µM', color: '#D55E00' }
      ];
      const wells: Record<string, WellAssignment> = {};
      const rowGroups = ['ctrl', 'veh', 'd1', 'd10'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) {
          wells[wellKey(r, c)] = { groupId: rowGroups[r]!, opacity: 0.85 };
        }
      }
      return {
        format: 24,
        title: 'Ensaio de viabilidade (24 poços)',
        groups,
        wells,
        showLegend: true,
        showWellLabels: false
      };
    }
  }
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface RenderedMicroplate {
  svg: string;
  width: number;
  height: number;
}

/**
 * Renders a standalone, publication-quality vector SVG microplate.
 */
export function renderMicroplateSvg(spec: MicroplateSpec): RenderedMicroplate {
  const dims = MICROPLATE_FORMATS[spec.format] ?? MICROPLATE_FORMATS[96];
  const groupById = new Map(spec.groups.map((g) => [g.id, g]));

  // Sizing tailored per plate density so wells stay crisp and legible
  const cellPitch = dims.cols >= 12 ? 26 : dims.cols >= 8 ? 34 : dims.cols >= 6 ? 44 : 56;
  const wellRadius = Math.round(cellPitch * 0.37 * 10) / 10;

  const padX = 28;
  const headerH = spec.title.trim() ? 28 : 10;
  const plateX = 12;
  const plateY = headerH;
  const gridLeft = plateX + 26;
  const gridTop = plateY + 24;
  const plateW = 26 + dims.cols * cellPitch + 14;
  const plateH = 24 + dims.rows * cellPitch + 14;

  // Determine used groups for legend
  const usedGroupIds = new Set<string>();
  for (let r = 0; r < dims.rows; r++) {
    for (let c = 0; c < dims.cols; c++) {
      const a = spec.wells[wellKey(r, c)];
      if (a && groupById.has(a.groupId)) usedGroupIds.add(a.groupId);
    }
  }
  const legendGroups = spec.showLegend ? spec.groups.filter((g) => usedGroupIds.has(g.id)) : [];
  const legendCols = Math.min(4, Math.max(1, legendGroups.length));
  const legendRows = legendGroups.length > 0 ? Math.ceil(legendGroups.length / legendCols) : 0;
  const legendH = legendRows > 0 ? legendRows * 18 + 14 : 8;

  const W = Math.round(plateW + padX);
  const H = Math.round(plateY + plateH + legendH + 8);
  const font = 'Segoe UI, Liberation Sans, Arial, sans-serif';
  const chamfer = 12;

  const platePath = [
    `M ${plateX + chamfer} ${plateY}`,
    `L ${plateX + plateW - 8} ${plateY}`,
    `Q ${plateX + plateW} ${plateY} ${plateX + plateW} ${plateY + 8}`,
    `L ${plateX + plateW} ${plateY + plateH - 8}`,
    `Q ${plateX + plateW} ${plateY + plateH} ${plateX + plateW - 8} ${plateY + plateH}`,
    `L ${plateX + 8} ${plateY + plateH}`,
    `Q ${plateX} ${plateY + plateH} ${plateX} ${plateY + plateH - 8}`,
    `L ${plateX} ${plateY + chamfer}`,
    'Z'
  ].join(' ');

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" rx="6" fill="#ffffff"/>`
  ];

  if (spec.title.trim()) {
    parts.push(
      `<text x="${(W / 2).toFixed(1)}" y="18" font-family="${font}" font-size="11.5" font-weight="700" fill="#0f172a" text-anchor="middle">${escapeXml(spec.title.trim())}</text>`
    );
  }

  // SBS Microplate body with chamfered A1 corner
  parts.push(
    `<path d="${platePath}" fill="#f8fafc" stroke="#334155" stroke-width="1.5"/>`,
    `<rect x="${gridLeft - 4}" y="${gridTop - 4}" width="${dims.cols * cellPitch + 8}" height="${dims.rows * cellPitch + 8}" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`
  );

  // Column numbers (1..N)
  const coordFs = dims.cols >= 12 ? 8.5 : 10;
  for (let c = 0; c < dims.cols; c++) {
    const cx = gridLeft + c * cellPitch + cellPitch / 2;
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(gridTop - 9).toFixed(1)}" font-family="${font}" font-size="${coordFs}" font-weight="600" fill="#475569" text-anchor="middle">${c + 1}</text>`
    );
  }

  // Row letters (A..H) + Wells
  for (let r = 0; r < dims.rows; r++) {
    const cy = gridTop + r * cellPitch + cellPitch / 2;
    parts.push(
      `<text x="${(gridLeft - 11).toFixed(1)}" y="${(cy + coordFs * 0.35).toFixed(1)}" font-family="${font}" font-size="${coordFs}" font-weight="600" fill="#475569" text-anchor="middle">${rowLetter(r)}</text>`
    );

    for (let c = 0; c < dims.cols; c++) {
      const cx = gridLeft + c * cellPitch + cellPitch / 2;
      const assign = spec.wells[wellKey(r, c)];
      const grp = assign ? groupById.get(assign.groupId) : undefined;
      if (grp) {
        const op = assign?.opacity ?? 0.88;
        parts.push(
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wellRadius}" fill="${escapeXml(grp.color)}" fill-opacity="${op}" stroke="#1e293b" stroke-width="0.9"/>`
        );
        if (spec.showWellLabels && assign?.label) {
          const lblFs = Math.max(6.5, Math.min(9.5, wellRadius * 0.72));
          parts.push(
            `<text x="${cx.toFixed(1)}" y="${(cy + lblFs * 0.35).toFixed(1)}" font-family="${font}" font-size="${lblFs.toFixed(1)}" font-weight="700" fill="#ffffff" text-anchor="middle">${escapeXml(assign.label.slice(0, 4))}</text>`
          );
        }
      } else {
        parts.push(
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wellRadius}" fill="#f1f5f9" stroke="#94a3b8" stroke-width="0.8"/>`
        );
      }
    }
  }

  // Auto Legend
  if (legendGroups.length > 0) {
    const legTop = plateY + plateH + 14;
    const slotW = (plateW - 8) / legendCols;
    legendGroups.forEach((g, idx) => {
      const lr = Math.floor(idx / legendCols);
      const lc = idx % legendCols;
      const lx = plateX + 6 + lc * slotW;
      const ly = legTop + lr * 18;
      parts.push(
        `<circle cx="${(lx + 5).toFixed(1)}" cy="${(ly - 3).toFixed(1)}" r="4.5" fill="${escapeXml(g.color)}" stroke="#1e293b" stroke-width="0.7"/>`,
        `<text x="${(lx + 13).toFixed(1)}" y="${ly.toFixed(1)}" font-family="${font}" font-size="9" font-weight="500" fill="#1e293b">${escapeXml(g.name.slice(0, 20))}</text>`
      );
    });
  }

  parts.push('</svg>');
  return { svg: parts.join(''), width: W, height: H };
}
