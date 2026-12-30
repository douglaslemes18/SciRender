import type {
  ConnectorAnchor,
  ConnectorNode,
  SceneGraph,
  SceneNode
} from '../schema/scene-graph.js';
import type { Point2D } from './geometry.js';

export type AnchorSide = ConnectorAnchor['side'];

export interface AnchorPort {
  id: string;
  nodeId: string;
  side: AnchorSide;
  relX: number;
  relY: number;
  x: number;
  y: number;
  isCustomPoint?: boolean;
  label?: string;
}

export interface AnchorSnapGuide {
  axis: 'x' | 'y';
  kind: 'self-center' | 'self-edge' | 'other-anchor' | 'other-center';
  position: number;
  start: number;
  end: number;
  label?: string;
}

const EIGHT_PORTS: ReadonlyArray<{ id: string; side: AnchorSide; relX: number; relY: number }> = [
  { id: 'top', side: 'top', relX: 0.5, relY: 0 },
  { id: 'right', side: 'right', relX: 1, relY: 0.5 },
  { id: 'bottom', side: 'bottom', relX: 0.5, relY: 1 },
  { id: 'left', side: 'left', relX: 0, relY: 0.5 },
  { id: 'corner_nw', side: 'custom', relX: 0, relY: 0 },
  { id: 'corner_ne', side: 'custom', relX: 1, relY: 0 },
  { id: 'corner_se', side: 'custom', relX: 1, relY: 1 },
  { id: 'corner_sw', side: 'custom', relX: 0, relY: 1 }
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
 * Returns user-defined custom fixed anchor points (if any) followed by the 8 standard
 * magnetic attachment ports (4 cardinal midpoints + 4 corners) for a connectable node.
 */
export function getNodePorts(node: SceneNode): AnchorPort[] {
  if (node.type === 'connector' || !node.visible) return [];
  const customPorts: AnchorPort[] = (node.customAnchors ?? []).map((ca) => {
    const pt = getNodeAnchorPoint(node, 'custom', ca.relX, ca.relY);
    return {
      id: ca.id,
      nodeId: node.id,
      side: 'custom' as AnchorSide,
      relX: ca.relX,
      relY: ca.relY,
      x: Math.round(pt.x * 10) / 10,
      y: Math.round(pt.y * 10) / 10,
      isCustomPoint: true,
      ...(ca.label ? { label: ca.label } : {})
    };
  });
  const basePorts: AnchorPort[] = EIGHT_PORTS.map(({ id, side, relX, relY }) => {
    const pt = getNodeAnchorPoint(node, side, relX, relY);
    return {
      id,
      nodeId: node.id,
      side,
      relX,
      relY,
      x: Math.round(pt.x * 10) / 10,
      y: Math.round(pt.y * 10) / 10
    };
  });
  return [...customPorts, ...basePorts];
}

/**
 * Inverse of `getNodeAnchorPoint`: converts a world coordinate into normalized
 * node-local `(relX, relY)` respecting scale, flip, and rotation.
 */
export function worldPointToNodeRelative(
  node: SceneNode,
  worldX: number,
  worldY: number,
  opts?: { clampMin?: number; clampMax?: number }
): { relX: number; relY: number } {
  const dx = worldX - node.x;
  const dy = worldY - node.y;
  let lx = dx;
  let ly = dy;
  if (node.rotation !== 0) {
    const rad = (-node.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    lx = dx * cos - dy * sin;
    ly = dx * sin + dy * cos;
  }
  const denomX = (node.width || 1) * node.scaleX * (node.flipX ? -1 : 1);
  const denomY = (node.height || 1) * node.scaleY * (node.flipY ? -1 : 1);
  const min = opts?.clampMin ?? -0.25;
  const max = opts?.clampMax ?? 1.25;
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return {
    relX: Math.round(clamp(lx / (denomX || 1)) * 1000) / 1000,
    relY: Math.round(clamp(ly / (denomY || 1)) * 1000) / 1000
  };
}

/**
 * Computes magnetic alignment guides when placing/dragging a custom anchor point on `node`:
 * - Internal node centerlines (`relX = 0.5`, `relY = 0.5`) & edges (`0`, `1`).
 * - Cross-node straight lines comparing world X/Y against OTHER nodes' custom anchors & centers.
 */
export function computeAnchorSnapGuides(
  node: SceneNode,
  rawWorldX: number,
  rawWorldY: number,
  doc: SceneGraph,
  opts?: { thresholdPx?: number; disableSnap?: boolean; ignoreAnchorId?: string }
): { x: number; y: number; relX: number; relY: number; guides: AnchorSnapGuide[] } {
  if (opts?.disableSnap) {
    const rel = worldPointToNodeRelative(node, rawWorldX, rawWorldY);
    const pt = getNodeAnchorPoint(node, 'custom', rel.relX, rel.relY);
    return { x: pt.x, y: pt.y, relX: rel.relX, relY: rel.relY, guides: [] };
  }

  const tol = opts?.thresholdPx ?? 7;
  let bestX: { pos: number; dist: number; guide: AnchorSnapGuide } | null = null;
  let bestY: { pos: number; dist: number; guide: AnchorSnapGuide } | null = null;

  const tryX = (pos: number, kind: AnchorSnapGuide['kind'], start: number, end: number, label?: string, bias = 1) => {
    const d = Math.abs(rawWorldX - pos);
    if (d <= tol) {
      const score = d * bias;
      if (!bestX || score < bestX.dist) {
        bestX = { pos, dist: score, guide: { axis: 'x', kind, position: pos, start, end, ...(label ? { label } : {}) } };
      }
    }
  };
  const tryY = (pos: number, kind: AnchorSnapGuide['kind'], start: number, end: number, label?: string, bias = 1) => {
    const d = Math.abs(rawWorldY - pos);
    if (d <= tol) {
      const score = d * bias;
      if (!bestY || score < bestY.dist) {
        bestY = { pos, dist: score, guide: { axis: 'y', kind, position: pos, start, end, ...(label ? { label } : {}) } };
      }
    }
  };

  // 1. Internal center & edges of the node itself (slight priority for centerlines)
  const selfCenter = getNodeAnchorPoint(node, 'custom', 0.5, 0.5);
  const selfTop = getNodeAnchorPoint(node, 'custom', 0.5, 0);
  const selfBottom = getNodeAnchorPoint(node, 'custom', 0.5, 1);
  const selfLeft = getNodeAnchorPoint(node, 'custom', 0, 0.5);
  const selfRight = getNodeAnchorPoint(node, 'custom', 1, 0.5);

  tryX(selfCenter.x, 'self-center', Math.min(selfTop.y, selfBottom.y) - 12, Math.max(selfTop.y, selfBottom.y) + 12, 'centro', 0.85);
  tryY(selfCenter.y, 'self-center', Math.min(selfLeft.x, selfRight.x) - 12, Math.max(selfLeft.x, selfRight.x) + 12, 'centro', 0.85);
  tryX(selfLeft.x, 'self-edge', Math.min(selfTop.y, selfBottom.y) - 6, Math.max(selfTop.y, selfBottom.y) + 6);
  tryX(selfRight.x, 'self-edge', Math.min(selfTop.y, selfBottom.y) - 6, Math.max(selfTop.y, selfBottom.y) + 6);
  tryY(selfTop.y, 'self-edge', Math.min(selfLeft.x, selfRight.x) - 6, Math.max(selfLeft.x, selfRight.x) + 6);
  tryY(selfBottom.y, 'self-edge', Math.min(selfLeft.x, selfRight.x) - 6, Math.max(selfLeft.x, selfRight.x) + 6);

  // 2. Own sibling custom anchors (keep multiple points on same node aligned cleanly)
  for (const ca of node.customAnchors ?? []) {
    if (ca.id === opts?.ignoreAnchorId) continue;
    const pt = getNodeAnchorPoint(node, 'custom', ca.relX, ca.relY);
    tryX(pt.x, 'other-anchor', Math.min(pt.y, rawWorldY) - 10, Math.max(pt.y, rawWorldY) + 10);
    tryY(pt.y, 'other-anchor', Math.min(pt.x, rawWorldX) - 10, Math.max(pt.x, rawWorldX) + 10);
  }

  // 3. Other nodes' custom anchors & centers (cross-image straight arrow alignment!)
  for (const oid of doc.nodeOrder) {
    if (oid === node.id) continue;
    const other = doc.nodes[oid];
    if (!other || !other.visible || other.type === 'connector') continue;
    const oCenter = getNodeAnchorPoint(other, 'custom', 0.5, 0.5);
    tryX(oCenter.x, 'other-center', Math.min(oCenter.y, rawWorldY) - 14, Math.max(oCenter.y, rawWorldY) + 14);
    tryY(oCenter.y, 'other-center', Math.min(oCenter.x, rawWorldX) - 14, Math.max(oCenter.x, rawWorldX) + 14);
    for (const ca of other.customAnchors ?? []) {
      const pt = getNodeAnchorPoint(other, 'custom', ca.relX, ca.relY);
      tryX(pt.x, 'other-anchor', Math.min(pt.y, rawWorldY) - 14, Math.max(pt.y, rawWorldY) + 14, undefined, 0.8);
      tryY(pt.y, 'other-anchor', Math.min(pt.x, rawWorldX) - 14, Math.max(pt.x, rawWorldX) + 14, undefined, 0.8);
    }
  }

  const guides: AnchorSnapGuide[] = [];
  const chosenX = bestX as { pos: number; dist: number; guide: AnchorSnapGuide } | null;
  const chosenY = bestY as { pos: number; dist: number; guide: AnchorSnapGuide } | null;
  const snappedX = chosenX ? chosenX.pos : rawWorldX;
  const snappedY = chosenY ? chosenY.pos : rawWorldY;
  if (chosenX) guides.push(chosenX.guide);
  if (chosenY) guides.push(chosenY.guide);

  const rel = worldPointToNodeRelative(node, snappedX, snappedY);
  const finalPt = getNodeAnchorPoint(node, 'custom', rel.relX, rel.relY);
  return {
    x: Math.round(finalPt.x * 10) / 10,
    y: Math.round(finalPt.y * 10) / 10,
    relX: rel.relX,
    relY: rel.relY,
    guides
  };
}

/**
 * Finds the closest magnetic port within `thresholdPx` of a world coordinate.
 * User-defined custom anchor points get magnetic priority over standard box ports.
 */
export function findNearestAnchorPort(
  worldX: number,
  worldY: number,
  doc: SceneGraph,
  excludeIds: ReadonlySet<string> = new Set(),
  thresholdPx = 18
): AnchorPort | null {
  let best: AnchorPort | null = null;
  let bestScore = thresholdPx;

  for (const id of doc.nodeOrder) {
    if (excludeIds.has(id)) continue;
    const node = doc.nodes[id];
    if (!node || !node.visible || node.type === 'connector') continue;
    for (const port of getNodePorts(node)) {
      const dist = Math.hypot(port.x - worldX, port.y - worldY);
      if (dist > thresholdPx) continue;
      // Custom fixed points take priority when competing closely with box edge ports
      const score = port.isCustomPoint ? dist * 0.72 : dist;
      if (score <= bestScore) {
        bestScore = score;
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
        if (node.sourceAnchor.anchorId && target.customAnchors) {
          const match = target.customAnchors.find((ca) => ca.id === node.sourceAnchor.anchorId);
          if (match) {
            node.sourceAnchor.relX = match.relX;
            node.sourceAnchor.relY = match.relY;
            node.sourceAnchor.side = 'custom';
          }
        }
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
        if (node.targetAnchor.anchorId && target.customAnchors) {
          const match = target.customAnchors.find((ca) => ca.id === node.targetAnchor.anchorId);
          if (match) {
            node.targetAnchor.relX = match.relX;
            node.targetAnchor.relY = match.relY;
            node.targetAnchor.side = 'custom';
          }
        }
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
 * Picks clean anchor points connecting `fromNode -> toNode`.
 * When either node defines `customAnchors`, picks the closest custom pair (keeping
 * standard cardinal midpoints available when no custom anchors exist).
 */
export function chooseBestAnchorPair(
  fromNode: SceneNode,
  toNode: SceneNode
): { source: ConnectorAnchor; target: ConnectorAnchor } {
  const fromCustom = fromNode.customAnchors ?? [];
  const toCustom = toNode.customAnchors ?? [];

  if (fromCustom.length > 0 || toCustom.length > 0) {
    const fcx = fromNode.x + fromNode.width / 2;
    const fcy = fromNode.y + fromNode.height / 2;
    const tcx = toNode.x + toNode.width / 2;
    const tcy = toNode.y + toNode.height / 2;
    const dx = tcx - fcx;
    const dy = tcy - fcy;
    const defSrcSide: AnchorSide = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
    const defTgtSide: AnchorSide = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : (dy >= 0 ? 'top' : 'bottom');

    const srcList: ConnectorAnchor[] =
      fromCustom.length > 0
        ? fromCustom.map((ca) => {
            const pt = getNodeAnchorPoint(fromNode, 'custom', ca.relX, ca.relY);
            return {
              nodeId: fromNode.id,
              side: 'custom',
              anchorId: ca.id,
              relX: ca.relX,
              relY: ca.relY,
              x: Math.round(pt.x * 10) / 10,
              y: Math.round(pt.y * 10) / 10
            };
          })
        : [makeCardinalAnchor(fromNode, defSrcSide)];

    const tgtList: ConnectorAnchor[] =
      toCustom.length > 0
        ? toCustom.map((ca) => {
            const pt = getNodeAnchorPoint(toNode, 'custom', ca.relX, ca.relY);
            return {
              nodeId: toNode.id,
              side: 'custom',
              anchorId: ca.id,
              relX: ca.relX,
              relY: ca.relY,
              x: Math.round(pt.x * 10) / 10,
              y: Math.round(pt.y * 10) / 10
            };
          })
        : [makeCardinalAnchor(toNode, defTgtSide)];

    let bestPair = { source: srcList[0]!, target: tgtList[0]! };
    let bestDist = Infinity;
    for (const s of srcList) {
      for (const t of tgtList) {
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        if (d < bestDist) {
          bestDist = d;
          bestPair = { source: s, target: t };
        }
      }
    }
    return bestPair;
  }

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
 * Returns true if a visible connector already links `fromId -> toId`.
 */
function hasDirectedEdge(
  doc: SceneGraph,
  fromId: string,
  toId: string,
  excludeConnId?: string
): boolean {
  for (const id of doc.nodeOrder) {
    if (id === excludeConnId) continue;
    const c = doc.nodes[id];
    if (!c || c.type !== 'connector' || !c.visible) continue;
    if (c.sourceAnchor.nodeId === fromId && c.targetAnchor.nodeId === toId) return true;
  }
  return false;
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
    // Do not auto-split if movingNode is already directly connected to either end (prevents duplicate arrows)
    if (!explicitCtrl) {
      if (srcId && (hasDirectedEdge(doc, srcId, movingNodeId, id) || hasDirectedEdge(doc, movingNodeId, srcId, id))) continue;
      if (tgtId && (hasDirectedEdge(doc, movingNodeId, tgtId, id) || hasDirectedEdge(doc, tgtId, movingNodeId, id))) continue;
    }

    const srcNode = srcId ? doc.nodes[srcId] : undefined;
    const tgtNode = tgtId ? doc.nodes[tgtId] : undefined;
    if (srcId && (!srcNode || !srcNode.visible)) continue;
    if (tgtId && (!tgtNode || !tgtNode.visible)) continue;

    const dist = distanceToConnector(conn, mcx, mcy);
    if (dist > tolerance) continue;

    // Ensure the dragged center is genuinely between the two ends (not merely brushing an endpoint)
    const srcCx = srcNode ? srcNode.x + srcNode.width / 2 : conn.sourceAnchor.x;
    const srcCy = srcNode ? srcNode.y + srcNode.height / 2 : conn.sourceAnchor.y;
    const tgtCx = tgtNode ? tgtNode.x + tgtNode.width / 2 : conn.targetAnchor.x;
    const tgtCy = tgtNode ? tgtNode.y + tgtNode.height / 2 : conn.targetAnchor.y;
    const distToSrc = Math.hypot(mcx - srcCx, mcy - srcCy);
    const distToTgt = Math.hypot(mcx - tgtCx, mcy - tgtCy);
    if (distToSrc < 24 || distToTgt < 24) continue;
    const segDx = tgtCx - srcCx;
    const segDy = tgtCy - srcCy;
    const segLenSq = segDx * segDx + segDy * segDy;
    if (segLenSq > 1e-4) {
      const t = ((mcx - srcCx) * segDx + (mcy - srcCy) * segDy) / segLenSq;
      if (t < 0.12 || t > 0.88) continue;
    }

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

  const hasLeg1 = Boolean(srcId && hasDirectedEdge(doc, srcId, nodeId, connId));
  const hasLeg2 = Boolean(tgtId && hasDirectedEdge(doc, nodeId, tgtId, connId));

  // Preserve visual style faithfully on both legs; skip creating a leg if the exact directed arrow already exists
  const insertedIds: string[] = [];
  delete doc.nodes[connId];

  if (!hasLeg1) {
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
    recomputeConnectorBounds(connA);
    doc.nodes[idA] = connA;
    insertedIds.push(idA);
  }
  if (!hasLeg2) {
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
    recomputeConnectorBounds(connB);
    doc.nodes[idB] = connB;
    insertedIds.push(idB);
  }

  const orderIdx = doc.nodeOrder.indexOf(connId);
  if (orderIdx >= 0) {
    doc.nodeOrder.splice(orderIdx, 1, ...insertedIds);
  } else if (insertedIds.length > 0) {
    doc.nodeOrder.push(...insertedIds);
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
