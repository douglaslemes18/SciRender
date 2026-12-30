import { describe, expect, it } from 'vitest';
import {
  bypassAndUnlinkNode,
  CommandManager,
  countNodeAnchoredConnectors,
  createEmptyDocument,
  findConnectorInsertionAtPoint,
  findConnectorInsertionCandidate,
  splitConnectorWithNode,
  type ConnectorNode,
  type ShapeNode
} from './index.js';

function makeBox(id: string, x: number, y: number, w = 60, h = 40): ShapeNode {
  return {
    id,
    name: id,
    type: 'shape',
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
    fill: '#ffffff',
    stroke: '#0f172a',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    cornerRadius: 8
  };
}

function makeConn(
  id: string,
  src: ShapeNode,
  dst: ShapeNode,
  style: Partial<ConnectorNode> = {}
): ConnectorNode {
  return {
    id,
    name: 'Flow',
    type: 'connector',
    parentId: null,
    x: src.x + src.width,
    y: src.y + src.height / 2,
    width: Math.max(12, dst.x - (src.x + src.width)),
    height: 12,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    curveStyle: 'straight',
    stroke: '#dc2626',
    strokeWidth: 2.5,
    strokeStyle: 'dashed',
    startMarker: 'dot',
    endMarker: 'arrow',
    sourceAnchor: { nodeId: src.id, side: 'right', relX: 1, relY: 0.5, x: src.x + src.width, y: src.y + src.height / 2 },
    targetAnchor: { nodeId: dst.id, side: 'left', relX: 0, relY: 0.5, x: dst.x, y: dst.y + dst.height / 2 },
    controlPoints: [],
    ...style
  };
}

describe('Smart Connector Insertion', () => {
  it('splits a straight horizontal connector into two styled anchored legs', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 20, 100);
    const c = makeBox('C', 280, 100);
    const b = makeBox('B', 150, 100);
    const conn = makeConn('conn1', a, c);
    doc.nodes = { A: a, B: b, C: c, conn1: conn };
    doc.nodeOrder = ['A', 'C', 'conn1', 'B'];

    const res = findConnectorInsertionCandidate(doc, 'B', { x: b.x, y: b.y, width: b.width, height: b.height });
    expect(res.ambiguous).toBe(false);
    expect(res.candidate?.connId).toBe('conn1');
    expect(res.candidate?.leg1.source.side).toBe('right');
    expect(res.candidate?.leg1.target.side).toBe('left');
    expect(res.candidate?.leg2.source.side).toBe('right');
    expect(res.candidate?.leg2.target.side).toBe('left');

    const ok = splitConnectorWithNode(doc, 'conn1', 'B');
    expect(ok).toBe(true);
    expect(doc.nodes['conn1']).toBeUndefined();

    const conns = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ConnectorNode => n?.type === 'connector');
    expect(conns).toHaveLength(2);
    expect(conns[0]!.sourceAnchor.nodeId).toBe('A');
    expect(conns[0]!.targetAnchor.nodeId).toBe('B');
    expect(conns[1]!.sourceAnchor.nodeId).toBe('B');
    expect(conns[1]!.targetAnchor.nodeId).toBe('C');

    // Original visual style is faithfully preserved
    expect(conns[0]!.stroke).toBe('#dc2626');
    expect(conns[0]!.strokeWidth).toBe(2.5);
    expect(conns[0]!.strokeStyle).toBe('dashed');
    expect(conns[0]!.startMarker).toBe('dot');
    expect(conns[0]!.endMarker).toBe('arrow');
    expect(conns[1]!.stroke).toBe('#dc2626');
    expect(conns[1]!.endMarker).toBe('arrow');
  });

  it('handles vertical, bezier, and orthogonal connectors', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 100, 20);
    const c = makeBox('C', 100, 280);
    const b = makeBox('B', 100, 150);
    const conn = makeConn('c_bez', a, c, {
      curveStyle: 'bezier',
      sourceAnchor: { nodeId: 'A', side: 'bottom', relX: 0.5, relY: 1, x: 130, y: 60 },
      targetAnchor: { nodeId: 'C', side: 'top', relX: 0.5, relY: 0, x: 130, y: 280 }
    });
    doc.nodes = { A: a, B: b, C: c, c_bez: conn };
    doc.nodeOrder = ['A', 'C', 'c_bez', 'B'];

    const found = findConnectorInsertionCandidate(doc, 'B', { x: b.x, y: b.y, width: b.width, height: b.height });
    expect(found.candidate?.connId).toBe('c_bez');
    expect(splitConnectorWithNode(doc, 'c_bez', 'B')).toBe(true);

    const legs = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ConnectorNode => n?.type === 'connector');
    expect(legs).toHaveLength(2);
    expect(legs[0]!.curveStyle).toBe('bezier');
    expect(legs[0]!.controlPoints.length).toBeGreaterThanOrEqual(1);
    expect(legs[0]!.sourceAnchor.side).toBe('bottom');
    expect(legs[0]!.targetAnchor.side).toBe('top');
  });

  it('rejects ambiguous nearby connectors unless Ctrl is held', () => {
    const doc = createEmptyDocument();
    const a1 = makeBox('A1', 20, 100);
    const c1 = makeBox('C1', 300, 100);
    const a2 = makeBox('A2', 20, 102);
    const c2 = makeBox('C2', 300, 102);
    const b = makeBox('B', 160, 101);
    const conn1 = makeConn('conn1', a1, c1);
    const conn2 = makeConn('conn2', a2, c2);
    doc.nodes = { A1: a1, C1: c1, A2: a2, C2: c2, B: b, conn1, conn2 };
    doc.nodeOrder = ['A1', 'C1', 'A2', 'C2', 'conn1', 'conn2', 'B'];

    const auto = findConnectorInsertionCandidate(doc, 'B', { x: b.x, y: b.y, width: b.width, height: b.height }, { explicitCtrl: false });
    expect(auto.ambiguous).toBe(true);
    expect(auto.candidate).toBeNull();

    const ctrl = findConnectorInsertionCandidate(doc, 'B', { x: b.x, y: b.y, width: b.width, height: b.height }, { explicitCtrl: true });
    expect(ctrl.ambiguous).toBe(false);
    expect(ctrl.candidate).not.toBeNull();
  });

  it('refuses invalid insertions (endpoint itself or connector node)', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 20, 100);
    const c = makeBox('C', 280, 100);
    const conn = makeConn('conn1', a, c);
    doc.nodes = { A: a, C: c, conn1: conn };
    doc.nodeOrder = ['A', 'C', 'conn1'];

    expect(splitConnectorWithNode(doc, 'conn1', 'A')).toBe(false);
    expect(splitConnectorWithNode(doc, 'conn1', 'C')).toBe(false);
    expect(splitConnectorWithNode(doc, 'conn1', 'conn1')).toBe(false);
  });

  it('undoes and redoes move + connector split as ONE atomic action', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 20, 100);
    const c = makeBox('C', 280, 100);
    const b = makeBox('B', 150, 20);
    const conn = makeConn('conn1', a, c);
    doc.nodes = { A: a, C: c, B: b, conn1: conn };
    doc.nodeOrder = ['A', 'C', 'conn1', 'B'];

    const cm = new CommandManager(doc);
    cm.beginTransaction('Mover B');
    cm.updateTransaction((draft) => {
      draft.nodes['B']!.y = 100;
    });
    cm.updateTransaction((draft) => {
      splitConnectorWithNode(draft, 'conn1', 'B');
    });
    const after = cm.commitTransaction();

    expect(cm.getHistoryInfo().undoCount).toBe(1);
    expect(after.nodes['conn1']).toBeUndefined();
    expect(after.nodeOrder.filter((id) => after.nodes[id]?.type === 'connector')).toHaveLength(2);

    const undone = cm.undo();
    expect(undone.nodes['conn1']).toBeDefined();
    expect(undone.nodes['B']!.y).toBe(20);
    expect(undone.nodeOrder.filter((id) => undone.nodes[id]?.type === 'connector')).toHaveLength(1);

    const redone = cm.redo();
    expect(redone.nodes['conn1']).toBeUndefined();
    expect(redone.nodes['B']!.y).toBe(100);
    expect(redone.nodeOrder.filter((id) => redone.nodes[id]?.type === 'connector')).toHaveLength(2);
  });

  it('detects library drag-over drop point (Filter -> Plate + Cell)', () => {
    const doc = createEmptyDocument();
    const filter = makeBox('Filtro', 20, 100, 70, 50);
    const plate = makeBox('Placa', 300, 100, 70, 50);
    const conn = makeConn('c_fp', filter, plate);
    doc.nodes = { Filtro: filter, Placa: plate, c_fp: conn };
    doc.nodeOrder = ['Filtro', 'Placa', 'c_fp'];

    const hit = findConnectorInsertionAtPoint(doc, 195, 125, 80, 80, { explicitCtrl: false, zoom: 1 });
    expect(hit.ambiguous).toBe(false);
    expect(hit.candidate?.connId).toBe('c_fp');
    expect(hit.candidate?.sourceLabel).toBe('Filtro');
    expect(hit.candidate?.targetLabel).toBe('Placa');

    // Too far away from the arrow -> no accidental insertion
    const miss = findConnectorInsertionAtPoint(doc, 195, 210, 80, 80, { explicitCtrl: false, zoom: 1 });
    expect(miss.candidate).toBeNull();
  });

  it('bypasses and reconnects A -> C when unlinking a middle node B', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 20, 100);
    const b = makeBox('B', 150, 100);
    const c = makeBox('C', 280, 100);
    const conn = makeConn('conn1', a, c);
    doc.nodes = { A: a, B: b, C: c, conn1: conn };
    doc.nodeOrder = ['A', 'C', 'conn1', 'B'];

    expect(splitConnectorWithNode(doc, 'conn1', 'B')).toBe(true);
    expect(countNodeAnchoredConnectors(doc, 'B')).toBe(2);

    const mode = bypassAndUnlinkNode(doc, 'B');
    expect(mode).toBe('reconnected');
    expect(countNodeAnchoredConnectors(doc, 'B')).toBe(0);

    const conns = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ConnectorNode => n?.type === 'connector');
    expect(conns).toHaveLength(1);
    expect(conns[0]!.sourceAnchor.nodeId).toBe('A');
    expect(conns[0]!.targetAnchor.nodeId).toBe('C');
    expect(conns[0]!.stroke).toBe('#dc2626');
  });

  it('splits existing detached/free arrows (nodeId: null) preserving endpoints', () => {
    const doc = createEmptyDocument();
    const b = makeBox('B', 150, 80);
    const freeArrow: ConnectorNode = {
      ...makeConn('c_free', makeBox('tmp1', 0, 80), makeBox('tmp2', 300, 80)),
      sourceAnchor: { nodeId: null, side: 'custom', relX: 0.5, relY: 0.5, x: 40, y: 100 },
      targetAnchor: { nodeId: null, side: 'custom', relX: 0.5, relY: 0.5, x: 320, y: 100 }
    };
    doc.nodes = { B: b, c_free: freeArrow };
    doc.nodeOrder = ['c_free', 'B'];

    const hit = findConnectorInsertionCandidate(doc, 'B', { x: b.x, y: b.y, width: b.width, height: b.height });
    expect(hit.candidate?.connId).toBe('c_free');
    expect(splitConnectorWithNode(doc, 'c_free', 'B')).toBe(true);

    const conns = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ConnectorNode => n?.type === 'connector');
    expect(conns).toHaveLength(2);
    expect(conns[0]!.sourceAnchor.nodeId).toBeNull();
    expect(conns[0]!.targetAnchor.nodeId).toBe('B');
    expect(conns[1]!.sourceAnchor.nodeId).toBe('B');
    expect(conns[1]!.targetAnchor.nodeId).toBeNull();
  });

  it('never creates duplicate arrows when splitting over a node already connected to one end', () => {
    const doc = createEmptyDocument();
    const a = makeBox('A', 20, 100);
    const c = makeBox('C', 300, 100);
    const m = makeBox('M', 160, 100);
    const ac = makeConn('ac', a, c);
    const am = makeConn('am', a, m); // A -> M already exists!
    doc.nodes = { A: a, C: c, M: m, ac, am };
    doc.nodeOrder = ['A', 'C', 'M', 'ac', 'am'];

    // Auto-candidate skips `ac` because M already connects to A
    const auto = findConnectorInsertionCandidate(doc, 'M', { x: m.x, y: m.y, width: m.width, height: m.height });
    expect(auto.candidate).toBeNull();

    // Even if forced via splitConnectorWithNode, A -> M is NOT duplicated!
    expect(splitConnectorWithNode(doc, 'ac', 'M')).toBe(true);
    const conns = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ConnectorNode => n?.type === 'connector');
    const pairs = conns.map((x) => `${x.sourceAnchor.nodeId}->${x.targetAnchor.nodeId}`).sort();
    expect(pairs).toEqual(['A->M', 'M->C']);
  });
});
