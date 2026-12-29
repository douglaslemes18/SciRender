import { describe, expect, it } from 'vitest';
import {
  analyzeLayout,
  autoPolishLayout,
  createEmptyDocument,
  digitizedPointsToCsv,
  extractPointsFromImageData,
  getContextualNextSuggestions,
  parseScientificDraft,
  pixelToData
} from './index.js';

describe('Layer 1 lightweight AI helpers', () => {
  it('detects overlap, misalignment, inconsistent strokes and auto-polishes cleanly', () => {
    const doc = createEmptyDocument('Test');
    doc.nodes['t1'] = {
      id: 't1',
      type: 'text',
      name: 'Label A',
      x: 40,
      y: 40,
      width: 90,
      height: 24,
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      text: 'HPLC',
      fontFamily: 'Inter',
      fontSizePt: 10,
      fontWeight: 'bold',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.2
    };
    doc.nodes['t2'] = {
      id: 't2',
      type: 'text',
      name: 'Label B',
      x: 50,
      y: 44, // overlaps t1 AND slightly misaligned
      width: 90,
      height: 24,
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      text: 'Detector UV',
      fontFamily: 'Inter',
      fontSizePt: 10,
      fontWeight: 'normal',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.2
    };
    doc.nodeOrder = ['t1', 't2'];

    const before = analyzeLayout(doc);
    expect(before.counts.overlap).toBeGreaterThanOrEqual(1);
    expect(before.score).toBeLessThan(100);

    const polished = autoPolishLayout(doc);
    expect(polished.fixCount).toBeGreaterThanOrEqual(1);
    const after = analyzeLayout(polished.doc);
    expect(after.counts.overlap).toBe(0);
    expect(after.score).toBeGreaterThan(before.score);
  });

  it('extracts entities and activation/inhibition relations from PT/EN Methods text', () => {
    const plan = parseScientificDraft(
      'The ligand activates the RTK receptor. The drug inhibitor blocks the kinase cascade.',
      'en'
    );
    expect(plan.entities.map((e) => e.key)).toEqual(
      expect.arrayContaining(['ligand', 'rtk', 'inhibitor', 'kinase'])
    );
    expect(plan.relations.some((r) => r.kind === 'activate')).toBe(true);
    expect(plan.relations.some((r) => r.kind === 'inhibit')).toBe(true);
  });

  it('returns contextual next-element suggestions for HPLC figures', () => {
    const doc = createEmptyDocument();
    doc.document.title = 'HPLC Analysis';
    const chips = getContextualNextSuggestions(doc, 3);
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips.map((c) => c.query)).toContain('syringe');
  });

  it('calibrates plot pixels accurately and extracts colored curve points to CSV', () => {
    const cal = { x1Px: 10, x1Val: 0, x2Px: 110, x2Val: 100, y1Px: 110, y1Val: 0, y2Px: 10, y2Val: 50 };
    const mid = pixelToData(60, 60, cal);
    expect(mid.x).toBeCloseTo(50, 3);
    expect(mid.y).toBeCloseTo(25, 3);

    const w = 120;
    const h = 120;
    const data = new Uint8ClampedArray(w * h * 4);
    data.fill(255); // white background
    // Draw diagonal teal line from (10,110) -> (110,10)
    for (let t = 0; t <= 100; t++) {
      const x = 10 + t;
      const y = 110 - t;
      const i = (y * w + x) * 4;
      data[i] = 11;
      data[i + 1] = 110;
      data[i + 2] = 102;
      data[i + 3] = 255;
    }
    const pts = extractPointsFromImageData({ width: w, height: h, data }, cal, { r: 11, g: 110, b: 102 }, 25, 'line', 5);
    expect(pts.length).toBe(5);
    expect(pts[0]!.y).toBeLessThan(pts[4]!.y);
    const csv = digitizedPointsToCsv(pts, 'line');
    expect(csv.split('\n').length).toBe(5);
  });
});
