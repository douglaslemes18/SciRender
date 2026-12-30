import { describe, expect, it } from 'vitest';
import {
  chooseBestAnchorPair,
  computeAnchorSnapGuides,
  createEmptyDocument,
  findNearestAnchorPort,
  getNodeAnchorPoint,
  getNodePorts,
  syncAnchoredConnectors,
  worldPointToNodeRelative,
  type ConnectorNode,
  type ShapeNode
} from './index.js';

function makeBox(id: string, x: number, y: number, w = 100, h = 80): ShapeNode {
  return {
    id,
    type: 'shape',
    name: id,
    shapeKind: 'roundedRect',
    parentId: null,
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    fill: '#f1f5f9',
    stroke: '#334155',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    cornerRadius: 8
  };
}

describe('custom fixed anchor points & alignment guides', () => {
  it('keeps all 8 standard ports AND prepends custom anchors with unique IDs', () => {
    const node = makeBox('a', 100, 100);
    node.customAnchors = [
      { id: 'anc_1', relX: 0.5, relY: 0.5, label: 'Centro' },
      { id: 'anc_2', relX: 0.8, relY: 0.2 }
    ];
    const ports = getNodePorts(node);
    expect(ports).toHaveLength(10);
    const ids = new Set(ports.map((p) => p.id));
    expect(ids.size).toBe(10); // zero duplicate keys!
    expect(ports[0]?.isCustomPoint).toBe(true);
    expect(ports[0]?.id).toBe('anc_1');
    expect(ports[0]?.x).toBe(150);
    expect(ports[0]?.y).toBe(140);
  });

  it('inverts getNodeAnchorPoint accurately under rotation, flip, and scale', () => {
    const node = makeBox('rot', 200, 150, 120, 80);
    node.rotation = 30;
    node.flipX = true;
    node.scaleY = 1.25;

    const world = getNodeAnchorPoint(node, 'custom', 0.25, 0.7);
    const back = worldPointToNodeRelative(node, world.x, world.y);
    expect(back.relX).toBeCloseTo(0.25, 2);
    expect(back.relY).toBeCloseTo(0.7, 2);
  });

  it('snaps to node centerline (self-center) AND to other nodes custom anchors (cross-image)', () => {
    const doc = createEmptyDocument({ title: 'Guides test' });
    const a = makeBox('a', 100, 100, 100, 80); // center (150, 140)
    const b = makeBox('b', 320, 100, 100, 120); // custom anchor at y = 100 + 120*0.25 = 130
    b.customAnchors = [{ id: 'b_in', relX: 0.1, relY: 0.25 }];
    doc.nodes['a'] = a;
    doc.nodes['b'] = b;
    doc.nodeOrder.push('a', 'b');

    // Near own X center (152) and B's custom anchor Y (132)
    const snap = computeAnchorSnapGuides(a, 152, 132, doc, { thresholdPx: 8 });
    expect(snap.x).toBe(150);
    expect(snap.y).toBe(130);
    expect(snap.guides.some((g) => g.kind === 'self-center' && g.axis === 'x')).toBe(true);
    expect(snap.guides.some((g) => g.kind === 'other-anchor' && g.axis === 'y')).toBe(true);

    // Alt key disables snapping
    const free = computeAnchorSnapGuides(a, 152, 132, doc, { thresholdPx: 8, disableSnap: true });
    expect(free.guides).toHaveLength(0);
    expect(free.x).toBeCloseTo(152, 0);
  });

  it('prioritizes custom fixed points in findNearestAnchorPort and chooseBestAnchorPair', () => {
    const doc = createEmptyDocument({ title: 'Priority test' });
    const a = makeBox('a', 0, 0, 100, 100);
    a.customAnchors = [{ id: 'neck', relX: 0.92, relY: 0.5 }]; // close to right midpoint (100, 50)
    const b = makeBox('b', 220, 0, 100, 100);
    b.customAnchors = [{ id: 'entry', relX: 0.08, relY: 0.5 }];
    doc.nodes['a'] = a;
    doc.nodes['b'] = b;
    doc.nodeOrder.push('a', 'b');

    // Point equidistant-ish between right box edge (100,50) and custom neck (92,50) -> prefers custom!
    const near = findNearestAnchorPort(95.5, 50, doc, new Set(), 20);
    expect(near?.id).toBe('neck');
    expect(near?.isCustomPoint).toBe(true);

    const pair = chooseBestAnchorPair(a, b);
    expect(pair.source.anchorId).toBe('neck');
    expect(pair.target.anchorId).toBe('entry');
  });

  it('updates attached connector endpoints live when a custom anchor relocates', () => {
    const doc = createEmptyDocument({ title: 'Live sync' });
    const a = makeBox('a', 100, 100, 100, 100);
    a.customAnchors = [{ id: 'anc_a', relX: 0.5, relY: 0.5 }];
    const b = makeBox('b', 350, 100, 100, 100);
    const conn: ConnectorNode = {
      id: 'c1',
      type: 'connector',
      parentId: null,
      x: 150,
      y: 150,
      width: 200,
      height: 12,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      sourceAnchor: { nodeId: 'a', side: 'custom', anchorId: 'anc_a', relX: 0.5, relY: 0.5, x: 150, y: 150 },
      targetAnchor: { nodeId: 'b', side: 'left', relX: 0, relY: 0.5, x: 350, y: 150 },
      curveStyle: 'straight',
      stroke: '#0f172a',
      strokeWidth: 2,
      strokeStyle: 'solid',
      startMarker: 'none',
      endMarker: 'arrow',
      controlPoints: []
    };
    doc.nodes['a'] = a;
    doc.nodes['b'] = b;
    doc.nodes['c1'] = conn;
    doc.nodeOrder.push('a', 'b', 'c1');

    // Move custom anchor to (0.9, 0.2)
    a.customAnchors[0]!.relX = 0.9;
    a.customAnchors[0]!.relY = 0.2;
    const count = syncAnchoredConnectors(doc, new Set(['a']));
    expect(count).toBe(1);
    expect(conn.sourceAnchor.x).toBe(190);
    expect(conn.sourceAnchor.y).toBe(120);
  });
});
