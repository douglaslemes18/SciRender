import { describe, expect, it } from 'vitest';
import { createEmptyDocument, type ConnectorNode, type ShapeNode, type TextNode } from '../schema/scene-graph.js';
import { applyJournalTheme, JOURNAL_THEMES } from './journal-themes.js';

function makeSampleDoc() {
  const doc = createEmptyDocument('Journal Theme Test');
  const txtSmall: TextNode = {
    id: 't1',
    type: 'text',
    name: 'Small label',
    x: 20,
    y: 20,
    width: 100,
    height: 24,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: 'p < 0.05',
    fontFamily: 'Georgia',
    fontSizePt: 4.5, // below both 6pt and 7pt
    fontWeight: 'normal',
    fontStyle: 'normal',
    fill: '#0f172a',
    align: 'left',
    lineHeight: 1.2,
  };
  const txtLocked: TextNode = {
    ...txtSmall,
    id: 't_locked',
    name: 'Locked label',
    locked: true,
    fontFamily: 'Courier New',
    fontSizePt: 4,
  };
  const box: ShapeNode = {
    id: 's1',
    type: 'shape',
    name: 'Box',
    x: 10,
    y: 60,
    width: 120,
    height: 60,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    shapeKind: 'roundedRect',
    fill: '#fde68a',
    stroke: '#b45309',
    strokeWidth: 2,
    cornerRadius: 8,
  };
  const conn: ConnectorNode = {
    id: 'c1',
    type: 'connector',
    name: 'Arrow',
    x: 130,
    y: 90,
    width: 80,
    height: 10,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    routing: 'straight',
    sourceAnchor: { nodeId: 's1', port: 'right', x: 130, y: 90 },
    targetAnchor: { nodeId: null, port: null, x: 210, y: 90 },
    controlPoints: [],
    stroke: '#dc2626',
    strokeWidth: 3.5,
    dashed: false,
    startHead: 'none',
    endHead: 'arrow',
  };
  doc.nodes = { t1: txtSmall, t_locked: txtLocked, s1: box, c1: conn };
  doc.nodeOrder = ['t1', 't_locked', 's1', 'c1'];
  return doc;
}

describe('Journal Themes (1-click)', () => {
  it('defines Nature, Cell, ACS, and Elsevier with valid dimensions and 6–7 pt minimums', () => {
    expect(JOURNAL_THEMES.map((t) => t.id)).toEqual(['nature', 'cell', 'acs', 'elsevier']);
    for (const theme of JOURNAL_THEMES) {
      expect(theme.widthMm).toBeGreaterThanOrEqual(170);
      expect(theme.dpi).toBe(300);
      expect(theme.minFontPt).toBeGreaterThanOrEqual(6);
      expect(theme.minFontPt).toBeLessThanOrEqual(7);
      expect(theme.arrowStrokeWidth).toBeGreaterThan(0);
      expect(theme.swatchColors.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('applies Nature dimensions, Arial >= 7pt (9.33px), arrow width, and palette without touching locked nodes', () => {
    const doc = makeSampleDoc();
    const res = applyJournalTheme(doc, 'nature');

    expect(res.theme.id).toBe('nature');
    expect(doc.document.unit).toBe('mm');
    expect(doc.document.width).toBe(180);
    expect(doc.document.height).toBe(110);
    expect(doc.document.dpi).toBe(300);

    const t1 = doc.nodes['t1'] as TextNode;
    expect(t1.fontFamily).toBe('Arial');
    expect(t1.fontSizePt).toBe(7);

    const tLocked = doc.nodes['t_locked'] as TextNode;
    expect(tLocked.fontFamily).toBe('Courier New');
    expect(tLocked.fontSizePt).toBe(4);

    const c1 = doc.nodes['c1'] as ConnectorNode;
    expect(c1.strokeWidth).toBe(1.5);
    expect(res.textsUpdated).toBe(1);
    expect(res.connectorsUpdated).toBe(1);
    expect(res.colorsUpdated).toBeGreaterThanOrEqual(1);
  });

  it('applies ACS Helvetica >= 6pt (8px) and 177.8 mm width', () => {
    const doc = makeSampleDoc();
    applyJournalTheme(doc, 'acs');

    expect(doc.document.width).toBe(177.8);
    const t1 = doc.nodes['t1'] as TextNode;
    expect(t1.fontFamily).toBe('Helvetica');
    expect(t1.fontSizePt).toBe(6);
  });
});
