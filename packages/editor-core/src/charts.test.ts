import { describe, expect, it } from 'vitest';
import {
  CHART_PRESET_SAMPLES,
  computeLinearRegression,
  computeMean,
  computeQuartiles,
  computeSem,
  computeStdDev,
  parseChartCsv,
  renderScientificChartSvg
} from './index.js';

describe('scientific-charts math & SVG generation', () => {
  it('computes mean, SD, SEM, and quartiles accurately', () => {
    const vals = [10, 20, 30, 40, 50];
    expect(computeMean(vals)).toBe(30);
    expect(computeStdDev(vals)).toBeCloseTo(15.8114, 3);
    expect(computeSem(vals)).toBeCloseTo(7.0711, 3);
    const q = computeQuartiles(vals);
    expect(q).toEqual({ min: 10, q1: 20, median: 30, q3: 40, max: 50 });
  });

  it('computes exact OLS linear regression & R²', () => {
    const pts = [
      { x: 0, y: 2 },
      { x: 5, y: 12 },
      { x: 10, y: 22 },
      { x: 20, y: 42 }
    ];
    const reg = computeLinearRegression(pts);
    expect(reg).not.toBeNull();
    expect(reg?.slope).toBeCloseTo(2, 6);
    expect(reg?.intercept).toBeCloseTo(2, 6);
    expect(reg?.rSquared).toBeCloseTo(1, 6);
  });

  it('parses flexible CSV/TSV/semicolon data and renders valid SVGs for all 4 presets', () => {
    const semi = parseChartCsv('A;1,5;2,5\nB;3,0;4,0', 'bar');
    expect(semi).toHaveLength(2);
    expect(semi[0]?.values).toEqual([1.5, 2.5]);

    for (const preset of CHART_PRESET_SAMPLES) {
      const rows = parseChartCsv(preset.csv, preset.spec.type);
      expect(rows.length).toBeGreaterThanOrEqual(3);
      const out = renderScientificChartSvg({ ...preset.spec, rows });
      expect(out.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(out.svg).toContain('</svg>');
      if (preset.spec.type === 'scatter') {
        expect(out.regression?.rSquared).toBeGreaterThan(0.999);
        expect(out.svg).toContain('R²');
      }
    }
  });
});
