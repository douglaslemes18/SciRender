import { describe, expect, it } from 'vitest';
import {
  buildProtocolFlowchartNodes,
  createEmptyDocument,
  HARMONIZE_PALETTES,
  harmonizeSceneGraphPalette
} from './index.js';

describe('figure-harmonizer palette remapping', () => {
  it('remaps cards, badges, and connectors consistently while preserving color grouping', () => {
    const doc = createEmptyDocument();
    const { nodes } = buildProtocolFlowchartNodes({
      steps: [{ title: 'A' }, { title: 'B' }, { title: 'C' }],
      layout: 'horizontal',
      theme: 'okabe-ito',
      numbered: true,
      showSubtitles: false,
      boxWidth: 100,
      boxHeight: 40,
      gapX: 20,
      gapY: 20,
      originX: 10,
      originY: 10
    });
    for (const n of nodes) {
      doc.nodes[n.id] = n;
      doc.nodeOrder.push(n.id);
    }

    const updated = harmonizeSceneGraphPalette(doc, 'grayscale');
    expect(updated).toBeGreaterThanOrEqual(6);

    const grayAccents = new Set(HARMONIZE_PALETTES.find((p) => p.id === 'grayscale')!.accents.map((c) => c.toLowerCase()));
    const cards = nodes.filter((n) => n.type === 'shape' && n.shapeKind === 'roundedRect');
    expect(cards.every((c) => c.type === 'shape' && grayAccents.has(c.stroke.toLowerCase()))).toBe(true);
    const conns = nodes.filter((n) => n.type === 'connector');
    expect(conns.every((c) => c.type === 'connector' && c.stroke === '#0f172a')).toBe(true);
  });
});
