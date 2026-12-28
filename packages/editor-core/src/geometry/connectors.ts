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
 * Hit-tests a connector curve (straight, orthogonal, or bezier approximation).
 */
export function hitTestConnector(
  conn: ConnectorNode,
  worldX: number,
  worldY: number,
  tolerancePx = 8
): boolean {
  const { x: sx, y: sy } = conn.sourceAnchor;
  const { x: ex, y: ey } = conn.targetAnchor;

  if (conn.curveStyle === 'orthogonal') {
    const midX = (sx + ex) / 2;
    return (
      distanceToSegment(worldX, worldY, sx, sy, midX, sy) <= tolerancePx ||
      distanceToSegment(worldX, worldY, midX, sy, midX, ey) <= tolerancePx ||
      distanceToSegment(worldX, worldY, midX, ey, ex, ey) <= tolerancePx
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
    const steps = 16;
    let prevX = sx;
    let prevY = sy;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * mt * sx + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * ex;
      const y = mt * mt * mt * sy + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * ey;
      if (distanceToSegment(worldX, worldY, prevX, prevY, x, y) <= tolerancePx) return true;
      prevX = x;
      prevY = y;
    }
    return false;
  }

  return distanceToSegment(worldX, worldY, sx, sy, ex, ey) <= tolerancePx;
}
