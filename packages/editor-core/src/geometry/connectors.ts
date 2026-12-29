import type {
  ConnectorAnchor,
  ConnectorNode,
  SceneGraph,
  SceneNode
} from '../schema/scene-graph.js';
import type { Point2D } from './geometry.js';

export type AnchorSide = ConnectorAnchor['side'];

export interface AnchorPort {
  nodeId: string;
  side: AnchorSide;
  relX: number;
  relY: number;
  x: number;
  y: number;
}

const EIGHT_PORTS: ReadonlyArray<{ side: AnchorSide; relX: number; relY: number }> = [
  { side: 'top', relX: 0.5, relY: 0 },
  { side: 'right', relX: 1, relY: 0.5 },
  { side: 'bottom', relX: 0.5, relY: 1 },
  { side: 'left', relX: 0, relY: 0.5 },
  { side: 'custom', relX: 0, relY: 0 },
  { side: 'custom', relX: 1, relY: 0 },
  { side: 'custom', relX: 1, relY: 1 },
  { side: 'custom', relX: 0, relY: 1 }
];

function sideToRelative(side: AnchorSide, relX = 0.5, relY = 0.5): { rx: number; ry: number } {
  switch (side) {
    case 'top':
      return { rx: 0.5, ry: 0 };
    case 'right':
      return { rx: 1, ry: 0.5 };
    case 'bottom':
      return { rx: 0.5, ry: 1 };
    case 'left':
      return { rx: 0, ry: 0.5 };
    case 'center':
      return { rx: 0.5, ry: 0.5 };
    case 'custom':
    default:
      return { rx: relX, ry: relY };
  }
}

/**
 * Computes the world-space point of a relative anchor on a node,
 * respecting scale, flip, and rotation around the node origin.
 */
export function getNodeAnchorPoint(
  node: SceneNode,
  side: AnchorSide,
  relX = 0.5,
  relY = 0.5
): Point2D {
  const { rx, ry } = sideToRelative(side, relX, relY);
  const sx = node.scaleX * (node.flipX ? -1 : 1);
  const sy = node.scaleY * (node.flipY ? -1 : 1);
  const lx = node.width * rx * sx;
  const ly = node.height * ry * sy;

  if (node.rotation === 0) {
    return { x: node.x + lx, y: node.y + ly };
  }
  const rad = (node.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: node.x + lx * cos - ly * sin,
    y: node.y + lx * sin + ly * cos
  };
}

/**
 * Returns 8 magnetic attachment ports (4 cardinal midpoints + 4 corners) for a connectable node.
 */
export function getNodePorts(node: SceneNode): AnchorPort[] {
  if (node.type === 'connector' || !node.visible) return [];
  return EIGHT_PORTS.map(({ side, relX, relY }) => {
    const pt = getNodeAnchorPoint(node, side, relX, relY);
    return {
      nodeId: node.id,
      side,
      relX,
      relY,
      x: Math.round(pt.x * 10) / 10,
      y: Math.round(pt.y * 10) / 10
    };
  });
}

/**
 * Finds the closest magnetic port within `thresholdPx` of a world coordinate.
 */
export function findNearestAnchorPort(
  worldX: number,
  worldY: number,
  doc: SceneGraph,
  excludeIds: ReadonlySet<string> = new Set(),
  thresholdPx = 18
): AnchorPort | null {
  let best: AnchorPort | null = null;
  let bestDist = thresholdPx;

  for (const id of doc.nodeOrder) {
    if (excludeIds.has(id)) continue;
    const node = doc.nodes[id];
    if (!node || !node.visible || node.type === 'connector') continue;
    for (const port of getNodePorts(node)) {
      const dist = Math.hypot(port.x - worldX, port.y - worldY);
      if (dist <= bestDist) {
        bestDist = dist;
        best = port;
      }
    }
  }
  return best;
}

/**
 * Updates a connector's axis-aligned bounding box (`x, y, width, height`)
 * to match its current source and target anchor coordinates.
 */
export function recomputeConnectorBounds(conn: ConnectorNode): void {
  const sx = conn.sourceAnchor.x;
  const sy = conn.sourceAnchor.y;
  const ex = conn.targetAnchor.x;
  const ey = conn.targetAnchor.y;
  conn.x = Math.min(sx, ex);
  conn.y = Math.min(sy, ey);
  conn.width = Math.max(12, Math.abs(ex - sx));
  conn.height = Math.max(12, Math.abs(ey - sy));
}

/**
 * Synchronizes every connector whose source or target anchor is bound to a node
 * in `movedNodeIds` (or all anchored connectors when `movedNodeIds` is omitted).
 * Mutates the Immer draft in place; returns the number of connectors updated.
 */
export function syncAnchoredConnectors(
  doc: SceneGraph,
  movedNodeIds?: ReadonlySet<string>
): number {
  let updated = 0;
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (!node || node.type !== 'connector') continue;

    let changed = false;
    const sId = node.sourceAnchor.nodeId;
    if (sId && (!movedNodeIds || movedNodeIds.has(sId))) {
      const target = doc.nodes[sId];
      if (target) {
        const pt = getNodeAnchorPoint(
          target,
          node.sourceAnchor.side,
          node.sourceAnchor.relX,
          node.sourceAnchor.relY
        );
        const nx = Math.round(pt.x * 10) / 10;
        const ny = Math.round(pt.y * 10) / 10;
        if (nx !== node.sourceAnchor.x || ny !== node.sourceAnchor.y) {
          node.sourceAnchor.x = nx;
          node.sourceAnchor.y = ny;
          changed = true;
        }
      }
    }

    const tId = node.targetAnchor.nodeId;
    if (tId && (!movedNodeIds || movedNodeIds.has(tId))) {
      const target = doc.nodes[tId];
      if (target) {
        const pt = getNodeAnchorPoint(
          target,
          node.targetAnchor.side,
          node.targetAnchor.relX,
          node.targetAnchor.relY
        );
        const nx = Math.round(pt.x * 10) / 10;
        const ny = Math.round(pt.y * 10) / 10;
        if (nx !== node.targetAnchor.x || ny !== node.targetAnchor.y) {
          node.targetAnchor.x = nx;
          node.targetAnchor.y = ny;
          changed = true;
        }
      }
    }

    if (changed) {
      recomputeConnectorBounds(node);
      updated += 1;
    }
  }
  return updated;
}

/**
 * Detaches any connector endpoints referencing deleted nodes,
 * freezing them at their last world coordinates so arrows stay intact.
 */
export function detachDeletedNodeAnchors(
  doc: SceneGraph,
  deletedNodeIds: ReadonlySet<string>
): void {
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (!node || node.type !== 'connector') continue;
    if (node.sourceAnchor.nodeId && deletedNodeIds.has(node.sourceAnchor.nodeId)) {
      node.sourceAnchor.nodeId = null;
      node.sourceAnchor.side = 'custom';
    }
    if (node.targetAnchor.nodeId && deletedNodeIds.has(node.targetAnchor.nodeId)) {
      node.targetAnchor.nodeId = null;
      node.targetAnchor.side = 'custom';
    }
  }
}

/**
 * Computes distance from a point to a line segment in 2D.
 */
export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Computes the shortest Euclidean distance from `(worldX, worldY)` to a connector's
 * rendered curve (straight, orthogonal, or cubic bezier sampled in 20 segments).
 */
export function distanceToConnector(
  conn: ConnectorNode,
  worldX: number,
  worldY: number
): number {
  const { x: sx, y: sy } = conn.sourceAnchor;
  const { x: ex, y: ey } = conn.targetAnchor;

  if (conn.curveStyle === 'orthogonal') {
    const midX = (sx + ex) / 2;
    return Math.min(
      distanceToSegment(worldX, worldY, sx, sy, midX, sy),
      distanceToSegment(worldX, worldY, midX, sy, midX, ey),
      distanceToSegment(worldX, worldY, midX, ey, ex, ey)
    );
  }

  if (conn.curveStyle === 'bezier') {
    const dx = ex - sx;
    const dy = ey - sy;
    const c1 = conn.controlPoints[0] ?? {
      x: sx + dx * 0.45,
      y: sy - Math.min(60, Math.abs(dy) * 0.4 + 28)
    };
    const c2 = conn.controlPoints[1] ?? {
      x: ex - dx * 0.45,
      y: ey + Math.min(60, Math.abs(dy) * 0.4 + 28)
    };
    const steps = 20;
    let prevX = sx;
    let prevY = sy;
    let best = Infinity;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * mt * sx + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * ex;
      const y = mt * mt * mt * sy + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * ey;
      const d = distanceToSegment(worldX, worldY, prevX, prevY, x, y);
      if (d < best) best = d;
      prevX = x;
      prevY = y;
    }
    return best;
  }

  return distanceToSegment(worldX, worldY, sx, sy, ex, ey);
}

/**
 * Hit-tests a connector curve (straight, orthogonal, or bezier approximation).
 */
export function hitTestConnector(
  conn: ConnectorNode,
  worldX: number,
  worldY: number,
  tolerancePx = 8
): boolean {
  return distanceToConnector(conn, worldX, worldY) <= tolerancePx;
}

function makeCardinalAnchor(node: SceneNode, side: AnchorSide): ConnectorAnchor {
  const { rx, ry } = sideToRelative(side);
  const pt = getNodeAnchorPoint(node, side, rx, ry);
  return {
    nodeId: node.id,
    side,
    relX: rx,
    relY: ry,
    x: Math.round(pt.x * 10) / 10,
    y: Math.round(pt.y * 10) / 10
  };
}

/**
 * Picks clean cardinal anchor sides connecting `fromNode -> toNode` based on relative center angle.
 */
export function chooseBestAnchorPair(
  fromNode: SceneNode,
  toNode: SceneNode
): { source: ConnectorAnchor; target: ConnectorAnchor } {
  const fcx = fromNode.x + fromNode.width / 2;
  const fcy = fromNode.y + fromNode.height / 2;
  const tcx = toNode.x + toNode.width / 2;
  const tcy = toNode.y + toNode.height / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;

  let srcSide: AnchorSide;
  let tgtSide: AnchorSide;
  if (Math.abs(dx) >= Math.abs(dy)) {
    srcSide = dx >= 0 ? 'right' : 'left';
    tgtSide = dx >= 0 ? 'left' : 'right';
  } else {
    srcSide = dy >= 0 ? 'bottom' : 'top';
    tgtSide = dy >= 0 ? 'top' : 'bottom';
  }

  return {
    source: makeCardinalAnchor(fromNode, srcSide),
    target: makeCardinalAnchor(toNode, tgtSide)
  };
}

export interface ConnectorInsertionCandidate {
  connId: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceLabel: string;
  targetLabel: string;
  curveStyle: ConnectorNode['curveStyle'];
  stroke: string;
  strokeWidth: number;
  strokeStyle: ConnectorNode['strokeStyle'];
  startMarker: ConnectorNode['startMarker'];
  endMarker: ConnectorNode['endMarker'];
  distance: number;
  origStart: Point2D;
  origEnd: Point2D;
  leg1: { source: ConnectorAnchor; target: ConnectorAnchor };
  leg2: { source: ConnectorAnchor; target: ConnectorAnchor };
}

export interface ConnectorInsertionResult {
  candidate: ConnectorInsertionCandidate | null;
  ambiguous: boolean;
}

/**
 * Detects whether a dragged element sits over a valid existing anchored connector
 * to offer Smart Connector Insertion (`Source -> MovingNode -> Target`).
 * Refuses ambiguous overlaps when multiple connectors tie closely unless `explicitCtrl` is held.
 */
export function findConnectorInsertionCandidate(
  doc: SceneGraph,
  movingNodeId: string,
  movingBounds: { x: number; y: number; width: number; height: number },
  opts?: { explicitCtrl?: boolean; zoom?: number }
): ConnectorInsertionResult {
  const movingNode = doc.nodes[movingNodeId];
  if (
    !movingNode ||
    !movingNode.visible ||
    movingNode.locked ||
    movingNode.type === 'connector' ||
    movingNode.type === 'group'
  ) {
    return { candidate: null, ambiguous: false };
  }

  const explicitCtrl = Boolean(opts?.explicitCtrl);
  const zoom = Math.max(0.2, opts?.zoom ?? 1);
  const mcx = movingBounds.x + movingBounds.width / 2;
  const mcy = movingBounds.y + movingBounds.height / 2;
  const minHalf = Math.min(movingBounds.width, movingBounds.height) / 2;
  const baseTol = Math.max(16 / zoom, Math.min(34, minHalf * 0.9 + 8));
  const tolerance = explicitCtrl ? baseTol + 14 / zoom : baseTol;

  const virtualMoving: SceneNode = {
    ...movingNode,
    x: movingBounds.x,
    y: movingBounds.y,
    width: movingBounds.width,
    height: movingBounds.height
  };

  const candidates: ConnectorInsertionCandidate[] = [];

  for (const id of doc.nodeOrder) {
    const conn = doc.nodes[id];
    if (!conn || conn.type !== 'connector' || !conn.visible || conn.locked) continue;

    const srcId = conn.sourceAnchor.nodeId;
    const tgtId = conn.targetAnchor.nodeId;
    if (srcId && tgtId && srcId === tgtId) continue;
    if (srcId === movingNodeId || tgtId === movingNodeId) continue;

    const srcNode = srcId ? doc.nodes[srcId] : undefined;
    const tgtNode = tgtId ? doc.nodes[tgtId] : undefined;
    if (srcId && (!srcNode || !srcNode.visible)) continue;
    if (tgtId && (!tgtNode || !tgtNode.visible)) continue;

    const dist = distanceToConnector(conn, mcx, mcy);
    if (dist > tolerance) continue;

    // Ensure the dragged center is reasonably between the two ends (not sitting right on top of an endpoint)
    const srcCx = srcNode ? srcNode.x + srcNode.width / 2 : conn.sourceAnchor.x;
    const srcCy = srcNode ? srcNode.y + srcNode.height / 2 : conn.sourceAnchor.y;
    const tgtCx = tgtNode ? tgtNode.x + tgtNode.width / 2 : conn.targetAnchor.x;
    const tgtCy = tgtNode ? tgtNode.y + tgtNode.height / 2 : conn.targetAnchor.y;
    const distToSrc = Math.hypot(mcx - srcCx, mcy - srcCy);
    const distToTgt = Math.hypot(mcx - tgtCx, mcy - tgtCy);
    if (distToSrc < 18 || distToTgt < 18) continue;

    const leg1 = srcNode
      ? chooseBestAnchorPair(srcNode, virtualMoving)
      : {
          source: { ...conn.sourceAnchor },
          target: makeCardinalAnchor(virtualMoving, Math.abs(mcx - srcCx) >= Math.abs(mcy - srcCy) ? (mcx >= srcCx ? 'left' : 'right') : (mcy >= srcCy ? 'top' : 'bottom'))
        };
    const leg2 = tgtNode
      ? chooseBestAnchorPair(virtualMoving, tgtNode)
      : {
          source: makeCardinalAnchor(virtualMoving, Math.abs(tgtCx - mcx) >= Math.abs(tgtCy - mcy) ? (tgtCx >= mcx ? 'right' : 'left') : (tgtCy >= mcy ? 'bottom' : 'top')),
          target: { ...conn.targetAnchor }
        };

    candidates.push({
      connId: conn.id,
      sourceNodeId: srcId ?? '',
      targetNodeId: tgtId ?? '',
      sourceLabel: srcNode ? (srcNode.name || srcNode.type) : 'Início',
      targetLabel: tgtNode ? (tgtNode.name || tgtNode.type) : 'Fim',
      curveStyle: conn.curveStyle,
      stroke: conn.stroke,
      strokeWidth: conn.strokeWidth,
      strokeStyle: conn.strokeStyle,
      startMarker: conn.startMarker,
      endMarker: conn.endMarker,
      distance: dist,
      origStart: { x: conn.sourceAnchor.x, y: conn.sourceAnchor.y },
      origEnd: { x: conn.targetAnchor.x, y: conn.targetAnchor.y },
      leg1,
      leg2
    });
  }

  if (candidates.length === 0) return { candidate: null, ambiguous: false };
  candidates.sort((a, b) => a.distance - b.distance);

  // Refuse ambiguous tie when two connectors are nearly equidistant without explicit Ctrl
  if (!explicitCtrl && candidates.length >= 2) {
    const gap = candidates[1]!.distance - candidates[0]!.distance;
    if (gap < 4 / zoom) {
      return { candidate: null, ambiguous: true };
    }
  }

  return { candidate: candidates[0]!, ambiguous: false };
}

/**
 * Detects a valid anchored connector beneath a world drop point `(worldX, worldY)`
 * for items being dragged straight from the sidebar library onto the canvas.
 */
export function findConnectorInsertionAtPoint(
  doc: SceneGraph,
  worldX: number,
  worldY: number,
  approxW = 80,
  approxH = 80,
  opts?: { explicitCtrl?: boolean; zoom?: number }
): ConnectorInsertionResult {
  const explicitCtrl = Boolean(opts?.explicitCtrl);
  const zoom = Math.max(0.2, opts?.zoom ?? 1);
  const tolerance = explicitCtrl
    ? Math.max(28 / zoom, 36)
    : Math.max(18 / zoom, 26);

  const virtualNode: SceneNode = {
    id: '__drop_preview__',
    type: 'shape',
    shapeKind: 'roundedRect',
    parentId: null,
    x: worldX - approxW / 2,
    y: worldY - approxH / 2,
    width: approxW,
    height: approxH,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    fill: '#ffffff',
    stroke: '#0b6e66',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    cornerRadius: 8
  };

  const candidates: ConnectorInsertionCandidate[] = [];
  for (const id of doc.nodeOrder) {
    const conn = doc.nodes[id];
    if (!conn || conn.type !== 'connector' || !conn.visible || conn.locked) continue;
    const srcId = conn.sourceAnchor.nodeId;
    const tgtId = conn.targetAnchor.nodeId;
    if (srcId && tgtId && srcId === tgtId) continue;
    const srcNode = srcId ? doc.nodes[srcId] : undefined;
    const tgtNode = tgtId ? doc.nodes[tgtId] : undefined;
    if (srcId && (!srcNode || !srcNode.visible)) continue;
    if (tgtId && (!tgtNode || !tgtNode.visible)) continue;

    const dist = distanceToConnector(conn, worldX, worldY);
    if (dist > tolerance) continue;

    const srcCx = srcNode ? srcNode.x + srcNode.width / 2 : conn.sourceAnchor.x;
    const srcCy = srcNode ? srcNode.y + srcNode.height / 2 : conn.sourceAnchor.y;
    const tgtCx = tgtNode ? tgtNode.x + tgtNode.width / 2 : conn.targetAnchor.x;
    const tgtCy = tgtNode ? tgtNode.y + tgtNode.height / 2 : conn.targetAnchor.y;
    const distToSrc = Math.hypot(worldX - srcCx, worldY - srcCy);
    const distToTgt = Math.hypot(worldX - tgtCx, worldY - tgtCy);
    if (distToSrc < 18 || distToTgt < 18) continue;

    const leg1 = srcNode
      ? chooseBestAnchorPair(srcNode, virtualNode)
      : {
          source: { ...conn.sourceAnchor },
          target: makeCardinalAnchor(virtualNode, Math.abs(worldX - srcCx) >= Math.abs(worldY - srcCy) ? (worldX >= srcCx ? 'left' : 'right') : (worldY >= srcCy ? 'top' : 'bottom'))
        };
    const leg2 = tgtNode
      ? chooseBestAnchorPair(virtualNode, tgtNode)
      : {
          source: makeCardinalAnchor(virtualNode, Math.abs(tgtCx - worldX) >= Math.abs(tgtCy - worldY) ? (tgtCx >= worldX ? 'right' : 'left') : (tgtCy >= worldY ? 'bottom' : 'top')),
          target: { ...conn.targetAnchor }
        };

    candidates.push({
      connId: conn.id,
      sourceNodeId: srcId ?? '',
      targetNodeId: tgtId ?? '',
      sourceLabel: srcNode ? (srcNode.name || srcNode.type) : 'Início',
      targetLabel: tgtNode ? (tgtNode.name || tgtNode.type) : 'Fim',
      curveStyle: conn.curveStyle,
      stroke: conn.stroke,
      strokeWidth: conn.strokeWidth,
      strokeStyle: conn.strokeStyle,
      startMarker: conn.startMarker,
      endMarker: conn.endMarker,
      distance: dist,
      origStart: { x: conn.sourceAnchor.x, y: conn.sourceAnchor.y },
      origEnd: { x: conn.targetAnchor.x, y: conn.targetAnchor.y },
      leg1,
      leg2
    });
  }

  if (candidates.length === 0) return { candidate: null, ambiguous: false };
  candidates.sort((a, b) => a.distance - b.distance);

  if (!explicitCtrl && candidates.length >= 2) {
    if (candidates[1]!.distance - candidates[0]!.distance < 4 / zoom) {
      return { candidate: null, ambiguous: true };
    }
  }

  return { candidate: candidates[0]!, ambiguous: false };
}

/**
 * Splits an existing anchored connector `Source -> Target` into two styled, anchored connectors
 * `Source -> nodeId` and `nodeId -> Target` in place inside an Immer SceneGraph draft.
 * Returns `true` if the split succeeded, or `false` if invalid/ambiguous (diagram untouched).
 */
export function splitConnectorWithNode(
  doc: SceneGraph,
  connId: string,
  nodeId: string
): boolean {
  const conn = doc.nodes[connId];
  const node = doc.nodes[nodeId];
  if (!conn || conn.type !== 'connector' || !conn.visible || conn.locked) return false;
  if (!node || !node.visible || node.locked || node.type === 'connector' || node.type === 'group') return false;

  const srcId = conn.sourceAnchor.nodeId;
  const tgtId = conn.targetAnchor.nodeId;
  if (srcId && tgtId && srcId === tgtId) return false;
  if (srcId === nodeId || tgtId === nodeId) return false;

  const srcNode = srcId ? doc.nodes[srcId] : undefined;
  const tgtNode = tgtId ? doc.nodes[tgtId] : undefined;
  if (srcId && (!srcNode || !srcNode.visible)) return false;
  if (tgtId && (!tgtNode || !tgtNode.visible)) return false;

  const ncx = node.x + node.width / 2;
  const ncy = node.y + node.height / 2;
  const srcCx = srcNode ? srcNode.x + srcNode.width / 2 : conn.sourceAnchor.x;
  const srcCy = srcNode ? srcNode.y + srcNode.height / 2 : conn.sourceAnchor.y;
  const tgtCx = tgtNode ? tgtNode.x + tgtNode.width / 2 : conn.targetAnchor.x;
  const tgtCy = tgtNode ? tgtNode.y + tgtNode.height / 2 : conn.targetAnchor.y;

  const leg1 = srcNode
    ? chooseBestAnchorPair(srcNode, node)
    : {
        source: { ...conn.sourceAnchor },
        target: makeCardinalAnchor(node, Math.abs(ncx - srcCx) >= Math.abs(ncy - srcCy) ? (ncx >= srcCx ? 'left' : 'right') : (ncy >= srcCy ? 'top' : 'bottom'))
      };
  const leg2 = tgtNode
    ? chooseBestAnchorPair(node, tgtNode)
    : {
        source: makeCardinalAnchor(node, Math.abs(tgtCx - ncx) >= Math.abs(tgtCy - ncy) ? (tgtCx >= ncx ? 'right' : 'left') : (tgtCy >= ncy ? 'bottom' : 'top')),
        target: { ...conn.targetAnchor }
      };

  const uniqueSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const idA = `${connId}_a_${uniqueSuffix}`;
  const idB = `${connId}_b_${uniqueSuffix}`;

  // Gentle bezier control points if original connector was curved
  const makeBezierCtrl = (s: ConnectorAnchor, t: ConnectorAnchor): Point2D[] => {
    if (conn.curveStyle !== 'bezier') return [];
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const bend = Math.min(34, Math.hypot(dx, dy) * 0.16);
    if (Math.abs(dx) >= Math.abs(dy)) {
      return [
        { x: Math.round((s.x + dx * 0.5) * 10) / 10, y: Math.round((s.y + dy * 0.5 - bend) * 10) / 10 }
      ];
    }
    return [
      { x: Math.round((s.x + dx * 0.5 + bend) * 10) / 10, y: Math.round((s.y + dy * 0.5) * 10) / 10 }
    ];
  };

  // Preserve visual style faithfully on both legs; keep directional flow clear with endMarker on leg 1 too
  const connA: ConnectorNode = {
    ...conn,
    id: idA,
    name: conn.name ? `${conn.name} (1)` : undefined,
    sourceAnchor: leg1.source,
    targetAnchor: leg1.target,
    startMarker: conn.startMarker,
    endMarker: conn.endMarker !== 'none' ? conn.endMarker : 'none',
    controlPoints: makeBezierCtrl(leg1.source, leg1.target)
  };
  const connB: ConnectorNode = {
    ...conn,
    id: idB,
    name: conn.name ? `${conn.name} (2)` : undefined,
    sourceAnchor: leg2.source,
    targetAnchor: leg2.target,
    startMarker: 'none',
    endMarker: conn.endMarker,
    controlPoints: makeBezierCtrl(leg2.source, leg2.target)
  };

  recomputeConnectorBounds(connA);
  recomputeConnectorBounds(connB);

  delete doc.nodes[connId];
  doc.nodes[idA] = connA;
  doc.nodes[idB] = connB;

  const orderIdx = doc.nodeOrder.indexOf(connId);
  if (orderIdx >= 0) {
    doc.nodeOrder.splice(orderIdx, 1, idA, idB);
  } else {
    doc.nodeOrder.push(idA, idB);
  }

  syncAnchoredConnectors(doc);
  return true;
}

/**
 * Counts how many visible connectors are anchored (as source or target) to `nodeId`.
 */
export function countNodeAnchoredConnectors(doc: SceneGraph, nodeId: string): number {
  let count = 0;
  for (const id of doc.nodeOrder) {
    const n = doc.nodes[id];
    if (!n || n.type !== 'connector' || !n.visible || n.locked) continue;
    if (n.sourceAnchor.nodeId === nodeId || n.targetAnchor.nodeId === nodeId) count += 1;
  }
  return count;
}

/**
 * Detaches all connectors anchored to `nodeId` so it can be moved freely.
 * If `nodeId` sits cleanly in the middle of a chain (`A -> nodeId -> C`, 1 incoming + 1 outgoing),
 * it automatically bypasses and reconnects `A -> C` preserving the original arrow style!
 * Returns `'reconnected' | 'detached' | 'none'`.
 */
export function bypassAndUnlinkNode(
  doc: SceneGraph,
  nodeId: string
): 'reconnected' | 'detached' | 'none' {
  const incoming: ConnectorNode[] = [];
  const outgoing: ConnectorNode[] = [];
  const others: ConnectorNode[] = [];

  for (const id of doc.nodeOrder) {
    const n = doc.nodes[id];
    if (!n || n.type !== 'connector' || !n.visible || n.locked) continue;
    const isSrc = n.sourceAnchor.nodeId === nodeId;
    const isTgt = n.targetAnchor.nodeId === nodeId;
    if (isSrc && isTgt) others.push(n);
    else if (isTgt) incoming.push(n);
    else if (isSrc) outgoing.push(n);
  }

  if (incoming.length === 0 && outgoing.length === 0 && others.length === 0) {
    return 'none';
  }

  // Clean bypass case: 1 incoming (A -> B) and 1 outgoing (B -> C) -> reconnect A -> C!
  if (incoming.length === 1 && outgoing.length === 1 && others.length === 0) {
    const inc = incoming[0]!;
    const out = outgoing[0]!;
    const srcId = inc.sourceAnchor.nodeId;
    const tgtId = out.targetAnchor.nodeId;
    if (srcId && tgtId && srcId !== tgtId && srcId !== nodeId && tgtId !== nodeId) {
      const srcNode = doc.nodes[srcId];
      const tgtNode = doc.nodes[tgtId];
      if (srcNode && tgtNode && srcNode.visible && tgtNode.visible) {
        const pair = chooseBestAnchorPair(srcNode, tgtNode);
        inc.sourceAnchor = pair.source;
        inc.targetAnchor = pair.target;
        inc.endMarker = out.endMarker !== 'none' ? out.endMarker : inc.endMarker;
        inc.controlPoints = [];
        recomputeConnectorBounds(inc);

        delete doc.nodes[out.id];
        doc.nodeOrder = doc.nodeOrder.filter((id) => id !== out.id);
        syncAnchoredConnectors(doc);
        return 'reconnected';
      }
    }
  }

  // General case: detach all endpoints bound to `nodeId`, keeping arrows in place
  for (const c of [...incoming, ...outgoing, ...others]) {
    if (c.sourceAnchor.nodeId === nodeId) {
      c.sourceAnchor.nodeId = null;
      c.sourceAnchor.side = 'custom';
    }
    if (c.targetAnchor.nodeId === nodeId) {
      c.targetAnchor.nodeId = null;
      c.targetAnchor.side = 'custom';
    }
  }
  return 'detached';
}
