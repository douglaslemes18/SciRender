import type { SceneGraph, SceneNode } from '../schema/scene-graph.js';

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Computes the axis-aligned bounding box of a node in world CSS-pixel space,
 * respecting scaleX/scaleY, flipX/flipY, and rotation around the top-left origin
 * (matching Konva's default transform origin when offsetX/offsetY = 0).
 */
export function getNodeAxisAlignedBounds(node: SceneNode): Rect {
  const sx = node.scaleX * (node.flipX ? -1 : 1);
  const sy = node.scaleY * (node.flipY ? -1 : 1);
  const localCorners: Point2D[] = [
    { x: 0, y: 0 },
    { x: node.width * sx, y: 0 },
    { x: node.width * sx, y: node.height * sy },
    { x: 0, y: node.height * sy }
  ];

  const rad = (node.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const pt of localCorners) {
    const wx = node.x + pt.x * cos - pt.y * sin;
    const wy = node.y + pt.x * sin + pt.y * cos;
    if (wx < minX) minX = wx;
    if (wy < minY) minY = wy;
    if (wx > maxX) maxX = wx;
    if (wy > maxY) maxY = wy;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

/**
 * Returns the visible rectangle in world CSS-pixel space expanded by marginPx.
 */
export function getVisibleWorldRect(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  marginPx = 128
): Rect {
  const invZoom = camera.zoom > 0 ? 1 / camera.zoom : 1;
  const x = (-camera.x - marginPx) * invZoom;
  const y = (-camera.y - marginPx) * invZoom;
  const width = (viewportWidth + marginPx * 2) * invZoom;
  const height = (viewportHeight + marginPx * 2) * invZoom;
  return { x, y, width, height };
}

/**
 * Filters node IDs in z-order to those visible inside `worldRect`.
 */
export function cullNodesToViewport(doc: SceneGraph, worldRect: Rect): string[] {
  const visible: string[] = [];
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (!node || !node.visible) continue;
    if (node.type === 'connector') {
      visible.push(id);
      continue;
    }
    const bounds = getNodeAxisAlignedBounds(node);
    if (rectsIntersect(bounds, worldRect)) {
      visible.push(id);
    }
  }
  return visible;
}

/**
 * Picks an integer bitmap LOD bucket so icons stay sharp on zoom while sharing cache entries.
 */
export function selectLodBucket(displayPx: number): 128 | 256 | 512 | 1024 {
  if (displayPx <= 128) return 128;
  if (displayPx <= 256) return 256;
  if (displayPx <= 512) return 512;
  return 1024;
}

/**
 * Snaps a coordinate to the nearest target within `threshold`, returning the snapped value and guide position.
 */
export function snapValue(
  value: number,
  targets: readonly number[],
  threshold: number
): { value: number; snappedTo: number | null } {
  let bestTarget: number | null = null;
  let bestDist = threshold;
  for (const target of targets) {
    const dist = Math.abs(target - value);
    if (dist <= bestDist) {
      bestDist = dist;
      bestTarget = target;
    }
  }
  return bestTarget === null ? { value, snappedTo: null } : { value: bestTarget, snappedTo: bestTarget };
}
