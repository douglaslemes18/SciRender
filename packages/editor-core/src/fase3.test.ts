import { describe, expect, it } from 'vitest';
import {
  SCIENTIFIC_TEMPLATES,
  serializeSceneToSvg,
  validateSceneGraph
} from './index.js';

describe('Fase 3 Local — scientific templates gallery', () => {
  it('provides 12 valid SceneGraph v1 scientific templates with SVG export', () => {
    expect(SCIENTIFIC_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>();
    for (const tpl of SCIENTIFIC_TEMPLATES) {
      expect(ids.has(tpl.id)).toBe(false);
      ids.add(tpl.id);
      const doc = tpl.build();
      const validated = validateSceneGraph(doc);
      expect(validated.nodeOrder.length).toBeGreaterThan(2);
      const svg = serializeSceneToSvg(validated, {});
      expect(svg.startsWith('<?xml')).toBe(true);
      expect(svg).toContain('</svg>');
    }
  });
});

describe('Fase 3 Local — review annotations', () => {
  it('defaults annotations to empty array and only exports them when opted in', () => {
    const doc = SCIENTIFIC_TEMPLATES[0]!.build();
    expect(doc.annotations).toEqual([]);

    doc.annotations.push({
      id: 'ann_test_1',
      x: 120,
      y: 80,
      text: 'Revisar legenda',
      author: 'Local',
      color: '#f59e0b',
      resolved: false,
      createdAt: new Date().toISOString()
    });

    const validated = validateSceneGraph(doc);
    expect(validated.annotations).toHaveLength(1);

    const svgDefault = serializeSceneToSvg(validated, {});
    expect(svgDefault).not.toContain('data-layer="annotations"');

    const svgWithNotes = serializeSceneToSvg(validated, {}, { includeAnnotations: true });
    expect(svgWithNotes).toContain('data-layer="annotations"');
    expect(svgWithNotes).toContain('data-annotation-id="ann_test_1"');
  });
});
