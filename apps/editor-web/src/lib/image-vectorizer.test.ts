import { describe, expect, it } from 'vitest';
import { vectorizeRgbaToSvg } from './image-vectorizer.js';

describe('image-vectorizer (0-cost local image -> editable SVG)', () => {
  it('traces a clean silhouette SVG from a simple shape with transparent background', () => {
    const W = 40;
    const H = 40;
    const rgba = new Uint8ClampedArray(W * H * 4);
    // Draw solid teal square in the center on transparent background
    for (let y = 10; y < 30; y++) {
      for (let x = 10; x < 30; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 15;
        rgba[i + 1] = 118;
        rgba[i + 2] = 110;
        rgba[i + 3] = 255;
      }
    }

    const res = vectorizeRgbaToSvg(rgba, W, H, { mode: 'silhouette', foregroundHex: '#0f766e' });
    expect(res.pathCount).toBe(1);
    expect(res.svg).toContain('viewBox="0 0 40 40"');
    expect(res.svg).toContain('fill="#0f766e"');
    expect(res.svg).toContain('<path ');
    expect(res.svg).not.toMatch(/<script|<image/i);
  });

  it('produces multi-color poster SVG layers ignoring uniform white border background', () => {
    const W = 48;
    const H = 32;
    const rgba = new Uint8ClampedArray(W * H * 4).fill(255); // white background
    // Left blue rectangle
    for (let y = 6; y < 26; y++) {
      for (let x = 6; x < 22; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 30;
        rgba[i + 1] = 64;
        rgba[i + 2] = 175;
        rgba[i + 3] = 255;
      }
    }
    // Right amber rectangle
    for (let y = 6; y < 26; y++) {
      for (let x = 26; x < 42; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 217;
        rgba[i + 1] = 119;
        rgba[i + 2] = 6;
        rgba[i + 3] = 255;
      }
    }

    const res = vectorizeRgbaToSvg(rgba, W, H, { mode: 'poster', colors: 2, simplify: 0.8 });
    expect(res.pathCount).toBeGreaterThanOrEqual(2);
    expect(res.colors).toHaveLength(2);
    expect(res.svg).toContain('stroke-width="1.05"');
    expect(res.svg).toContain('<svg ');
  });

  it('respects threshold as alpha cutoff for transparent silhouette images', () => {
    const W = 40;
    const H = 40;
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 10; y < 30; y++) {
      for (let x = 10; x < 30; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 15;
        rgba[i + 1] = 118;
        rgba[i + 2] = 110;
        rgba[i + 3] = 120; // semi-transparent
      }
    }
    const lowCut = vectorizeRgbaToSvg(rgba, W, H, { mode: 'silhouette', threshold: 200 }); // alphaCut = 55 -> keeps alpha 120
    const highCut = vectorizeRgbaToSvg(rgba, W, H, { mode: 'silhouette', threshold: 50 }); // alphaCut = 205 -> drops alpha 120
    expect(lowCut.usedAlpha).toBe(true);
    expect(lowCut.pathCount).toBe(1);
    expect(highCut.pathCount).toBe(0);
  });
});
