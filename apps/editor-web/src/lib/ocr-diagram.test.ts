import { describe, expect, it } from 'vitest';
import {
  buildOcrDraftPlan,
  buildOcrSearchQueries,
  cleanOcrLabel,
  detectEdgesFromGrayBuffer,
  sortOcrBlocksByLayout
} from './ocr-diagram.js';
import type { OcrWordBlock } from './ocr-client.js';

describe('ocr-diagram (arrow detection & ScientificDraftPlan builder)', () => {
  it('detects a drawn dark horizontal line between two OCR text boxes and ignores unlinked boxes', () => {
    const W = 200;
    const H = 120;
    const gray = new Uint8Array(W * H).fill(250);

    // Draw a dark horizontal line connecting Box A (x=10..50) and Box B (x=90..130) at y=30
    for (let x = 52; x <= 88; x++) {
      gray[30 * W + x] = 20;
      gray[31 * W + x] = 20;
    }

    const blocks: OcrWordBlock[] = [
      { text: 'HPLC', confidence: 90, bbox: { x0: 10, y0: 20, x1: 50, y1: 40 } },
      { text: 'Detector UV', confidence: 88, bbox: { x0: 90, y0: 20, x1: 130, y1: 40 } },
      { text: 'Unlinked Note', confidence: 85, bbox: { x0: 60, y0: 85, x1: 110, y1: 105 } }
    ];

    const edges = detectEdgesFromGrayBuffer(gray, W, H, W, H, blocks);
    expect(edges).toHaveLength(1);
    expect(edges[0]!.fromIdx).toBe(0);
    expect(edges[0]!.toIdx).toBe(1);
    expect(edges[0]!.strength).toBeGreaterThan(0.8);
  });

  it('builds horizontal and vertical ScientificDraftPlans with auto or sequential arrows', () => {
    const blocks: OcrWordBlock[] = [
      { text: 'DNA', confidence: 92, bbox: { x0: 200, y0: 20, x1: 240, y1: 40 } },
      { text: 'Sample', confidence: 95, bbox: { x0: 20, y0: 20, x1: 70, y1: 40 } },
      { text: 'Cell', confidence: 90, bbox: { x0: 110, y0: 20, x1: 150, y1: 40 } }
    ];

    const order = sortOcrBlocksByLayout(blocks, 'horizontal');
    expect(order.map((i) => blocks[i]!.text)).toEqual(['Sample', 'Cell', 'DNA']);

    const seqPlan = buildOcrDraftPlan(blocks, [], { layout: 'horizontal', arrowMode: 'sequential' });
    expect(seqPlan.entities.map((e) => e.label)).toEqual(['Sample', 'Cell', 'DNA']);
    expect(seqPlan.relations).toHaveLength(2);

    const noArrowPlan = buildOcrDraftPlan(blocks, [], { layout: 'horizontal', arrowMode: 'none' });
    expect(noArrowPlan.relations).toHaveLength(0);

    const detectedPlan = buildOcrDraftPlan(
      blocks,
      [{ fromIdx: 1, toIdx: 2, strength: 0.9, source: 'pixels' }],
      { layout: 'horizontal', arrowMode: 'auto' }
    );
    expect(detectedPlan.relations).toHaveLength(1);
    expect(detectedPlan.relations[0]!.fromId).toBe('ocr_0');
    expect(detectedPlan.relations[0]!.toId).toBe('ocr_1');
  });

  it('cleans noisy OCR artifacts and generates domain icon queries for HPLC diagrams', () => {
    expect(cleanOcrLabel('(Mobile Phase) — =')).toBe('Mobile Phase');
    expect(cleanOcrLabel('Pee Detector |')).toBe('Pee Detector');
    expect(cleanOcrLabel(': H Computer Data Staton')).toBe('Computer Data Staton');
    expect(cleanOcrLabel('Solvent,')).toBe('Solvent');

    expect(buildOcrSearchQueries('Solvent,')).toEqual(expect.arrayContaining(['bottle', 'erlenmeyer']));
    expect(buildOcrSearchQueries('Pee Detector |')).toEqual(expect.arrayContaining(['spectrophotometer', 'hplc']));
    expect(buildOcrSearchQueries(': H Computer Data Staton')).toEqual(expect.arrayContaining(['computer', 'monitor']));
    expect(buildOcrSearchQueries('Resemvol | 1')).toEqual(expect.arrayContaining(['bottle']));
    expect(buildOcrSearchQueries('Auto Sampler I')).toEqual(expect.arrayContaining(['vial', 'hplc']));
    expect(buildOcrSearchQueries('Waste')).toEqual(expect.arrayContaining(['bottle', 'beaker']));
  });
});
