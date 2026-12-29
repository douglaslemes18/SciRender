import { describe, expect, it } from 'vitest';
import {
  buildColorbarSvg,
  buildLegendSvg,
  buildTableSvg,
  formatPanelLabel,
  renumberPanels
} from './scientific-elements.js';

describe('scientific-elements', () => {
  it('formats and spatially renumbers panels (A, a, 1A, Fig. 1A)', () => {
    expect(formatPanelLabel(0, 'A')).toBe('A');
    expect(formatPanelLabel(2, 'a')).toBe('c');
    expect(formatPanelLabel(1, '1A')).toBe('1B');
    expect(formatPanelLabel(0, 'Fig. 1A')).toBe('Fig. 1A');

    const panels = [
      { id: 'p2', label: 'Z', x: 300, y: 10, width: 120, height: 100, locked: false },
      { id: 'p1', label: 'Q', x: 10, y: 12, width: 120, height: 100, locked: false },
      { id: 'p3', label: 'M', x: 10, y: 180, width: 120, height: 100, locked: false }
    ];
    const renum = renumberPanels(panels, '1A', true);
    expect(renum.map((p) => `${p.id}:${p.label}`)).toEqual(['p1:1A', 'p2:1B', 'p3:1C']);
  });

  it('builds valid vector colorbar SVG (horizontal & vertical)', () => {
    const h = buildColorbarSvg({
      title: 'Fluorescence',
      unit: 'a.u.',
      palette: 'viridis',
      orientation: 'horizontal',
      min: 0,
      max: 100,
      ticks: 5
    });
    expect(h.svg).toContain('<linearGradient');
    expect(h.svg).toContain('Fluorescence (a.u.)');
    expect(h.svg).toContain('100');

    const v = buildColorbarSvg({
      title: 'ΔG',
      unit: 'kcal/mol',
      palette: 'coolwarm',
      orientation: 'vertical',
      min: -10,
      max: 10,
      ticks: 3
    });
    expect(v.svg).toContain('rotate(-90');
    expect(v.svg).toContain('-10');
  });

  it('builds valid scientific legend SVG with markers', () => {
    const leg = buildLegendSvg({
      title: 'Groups',
      columns: 2,
      showFrame: true,
      items: [
        { id: '1', label: 'Control', color: '#0072B2', marker: 'circle' },
        { id: '2', label: 'Treated', color: '#D55E00', marker: 'dashed' }
      ]
    });
    expect(leg.svg).toContain('<circle');
    expect(leg.svg).toContain('stroke-dasharray');
    expect(leg.svg).toContain('Groups');
  });

  it('builds valid booktabs table SVG from CSV/TSV', () => {
    const tbl = buildTableSvg({
      title: 'Table 1. Summary',
      footnote: '*p < 0.05 vs Control',
      csvText: 'Group;Mean ± SD;p-value\nControl;1.0 ± 0.1;—\nDrug;2.4 ± 0.2;0.004',
      striped: true
    });
    expect(tbl.svg).toContain('Table 1. Summary');
    expect(tbl.svg).toContain('Drug');
    expect(tbl.svg).toContain('0.004');
    expect(tbl.svg).toContain('*p &lt; 0.05 vs Control');
  });
});
