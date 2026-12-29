import { describe, expect, it } from 'vitest';
import { SCIENTIFIC_TEMPLATES, TEMPLATE_CATEGORIES } from './index.js';

describe('scientific templates gallery (32 editable templates)', () => {
  it('exposes all 32 unique templates across 9 academic categories with valid SceneGraph nodes', () => {
    expect(SCIENTIFIC_TEMPLATES.length).toBe(32);
    const ids = new Set<string>();
    const validCats = new Set(TEMPLATE_CATEGORIES.map((c) => c.id));

    for (const tpl of SCIENTIFIC_TEMPLATES) {
      expect(ids.has(tpl.id)).toBe(false);
      ids.add(tpl.id);
      expect(validCats.has(tpl.category)).toBe(true);
      const doc = tpl.build();
      expect(doc.nodeOrder.length).toBeGreaterThanOrEqual(4);
      expect(doc.document.width).toBeGreaterThan(0);
      expect(doc.document.height).toBeGreaterThan(0);
      for (const id of doc.nodeOrder) {
        const node = doc.nodes[id];
        expect(node).toBeDefined();
        expect(Number.isFinite(node!.x)).toBe(true);
        expect(Number.isFinite(node!.y)).toBe(true);
        if (node!.type === 'connector') {
          if (node!.sourceAnchor.nodeId) {
            expect(doc.nodes[node!.sourceAnchor.nodeId]).toBeDefined();
          }
          if (node!.targetAnchor.nodeId) {
            expect(doc.nodes[node!.targetAnchor.nodeId]).toBeDefined();
          }
        }
      }
    }
  });
});
