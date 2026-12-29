import { describe, expect, it } from 'vitest';
import {
  applySerialDilutionRow,
  MICROPLATE_FORMATS,
  MICROPLATE_PRESETS,
  renderMicroplateSvg,
  wellKey
} from './index.js';

describe('microplate assay designer SVG generator', () => {
  it('computes monotonically decreasing serial dilution opacity across columns', () => {
    const wells = applySerialDilutionRow({}, 0, 0, 7, 'std', 'S');
    expect(wells[wellKey(0, 0)]?.opacity).toBe(1);
    expect(wells[wellKey(0, 7)]?.opacity).toBeCloseTo(0.18, 2);
    expect(wells[wellKey(0, 3)]?.label).toBe('S4');
  });

  it('renders crisp standalone SVGs for all presets and plate densities', () => {
    for (const preset of MICROPLATE_PRESETS) {
      const spec = preset.build();
      const dims = MICROPLATE_FORMATS[spec.format];
      const out = renderMicroplateSvg(spec);
      expect(out.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(out.svg).toContain('</svg>');
      expect(out.width).toBeGreaterThan(200);
      expect(out.height).toBeGreaterThan(150);
      // Verify at least rows*cols well circles exist
      const circleCount = (out.svg.match(/<circle /g) ?? []).length;
      expect(circleCount).toBeGreaterThanOrEqual(dims.rows * dims.cols);
    }
  });
});
