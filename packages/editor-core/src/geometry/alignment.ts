import type { Draft } from 'immer';
import type { GroupNode, SceneGraph } from '../schema/scene-graph.js';
import type { Rect } from './geometry.js';

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
}

export interface SmartSnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

/**
 * Computes magnetic smart-snapping deltas and visual guide lines against artboard
 * edges/center and sibling bounding boxes.
 */
export function computeSmartSnap(
  moving: Rect,
  targets: readonly Rect[],
  boardWidth: number,
  boardHeight: number,
  threshold = 6
): SmartSnapResult {
  const xPoints = [moving.x, moving.x + moving.width / 2, moving.x + moving.width];
  const yPoints = [moving.y, moving.y + moving.height / 2, moving.y + moving.height];

  const xCandidates: Array<{ pos: number; start: number; end: number }> = [
    { pos: 0, start: 0, end: boardHeight },
    { pos: boardWidth / 2, start: 0, end: boardHeight },
    { pos: boardWidth, start: 0, end: boardHeight }
  ];
  const yCandidates: Array<{ pos: number; start: number; end: number }> = [
    { pos: 0, start: 0, end: boardWidth },
    { pos: boardHeight / 2, start: 0, end: boardWidth },
    { pos: boardHeight, start: 0, end: boardWidth }
  ];

  for (const t of targets) {
    const tMinY = Math.min(moving.y, t.y);
    const tMaxY = Math.max(moving.y + moving.height, t.y + t.height);
    xCandidates.push(
      { pos: t.x, start: tMinY, end: tMaxY },
      { pos: t.x + t.width / 2, start: tMinY, end: tMaxY },
      { pos: t.x + t.width, start: tMinY, end: tMaxY }
    );
    const tMinX = Math.min(moving.x, t.x);
    const tMaxX = Math.max(moving.x + moving.width, t.x + t.width);
    yCandidates.push(
      { pos: t.y, start: tMinX, end: tMaxX },
      { pos: t.y + t.height / 2, start: tMinX, end: tMaxX },
      { pos: t.y + t.height, start: tMinX, end: tMaxX }
    );
  }

  let bestDx = 0;
  let bestXDist = threshold + 0.001;
  let bestXGuide: SnapGuide | null = null;
  for (const xp of xPoints) {
    for (const c of xCandidates) {
      const dist = Math.abs(c.pos - xp);
      if (dist < bestXDist) {
        bestXDist = dist;
        bestDx = c.pos - xp;
        bestXGuide = { axis: 'x', position: c.pos, start: c.start, end: c.end };
      }
    }
  }

  let bestDy = 0;
  let bestYDist = threshold + 0.001;
  let bestYGuide: SnapGuide | null = null;
  for (const yp of yPoints) {
    for (const c of yCandidates) {
      const dist = Math.abs(c.pos - yp);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestDy = c.pos - yp;
        bestYGuide = { axis: 'y', position: c.pos, start: c.start, end: c.end };
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestXGuide) guides.push(bestXGuide);
  if (bestYGuide) guides.push(bestYGuide);
  return { dx: bestDx, dy: bestDy, guides };
}

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export function alignNodes(draft: Draft<SceneGraph>, nodeIds: readonly string[], mode: AlignMode): void {
  const nodes = nodeIds
    .map((id) => draft.nodes[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n && !n.locked));
  if (nodes.length < 2) return;

  const minX = Math.min(...nodes.map((n) => n.x));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  for (const n of nodes) {
    switch (mode) {
      case 'left':
        n.x = minX;
        break;
      case 'centerX':
        n.x = centerX - n.width / 2;
        break;
      case 'right':
        n.x = maxX - n.width;
        break;
      case 'top':
        n.y = minY;
        break;
      case 'centerY':
        n.y = centerY - n.height / 2;
        break;
      case 'bottom':
        n.y = maxY - n.height;
        break;
    }
  }
}

/**
 * Distributes 3+ unlocked nodes with equal clear spacing between them along
 * the horizontal or vertical axis while keeping the two outer nodes anchored.
 */
export function distributeNodes(
  draft: Draft<SceneGraph>,
  nodeIds: readonly string[],
  axis: 'horizontal' | 'vertical'
): void {
  const nodes = nodeIds
    .map((id) => draft.nodes[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n && !n.locked && n.type !== 'connector'));
  if (nodes.length < 3) return;

  if (axis === 'horizontal') {
    const sorted = [...nodes].sort((a, b) => a.x - b.x);
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const span = last.x + last.width - first.x;
    const totalW = sorted.reduce((acc, n) => acc + n.width, 0);
    const gap = (span - totalW) / (sorted.length - 1);
    let cursor = first.x + first.width + gap;
    for (let i = 1; i < sorted.length - 1; i++) {
      const n = sorted[i]!;
      n.x = Math.round(cursor * 10) / 10;
      cursor += n.width + gap;
    }
    return;
  }

  const sorted = [...nodes].sort((a, b) => a.y - b.y);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const span = last.y + last.height - first.y;
  const totalH = sorted.reduce((acc, n) => acc + n.height, 0);
  const gap = (span - totalH) / (sorted.length - 1);
  let cursor = first.y + first.height + gap;
  for (let i = 1; i < sorted.length - 1; i++) {
    const n = sorted[i]!;
    n.y = Math.round(cursor * 10) / 10;
    cursor += n.height + gap;
  }
}

export function groupNodes(draft: Draft<SceneGraph>, nodeIds: readonly string[]): string | null {
  const valid = nodeIds.filter((id) => Boolean(draft.nodes[id]));
  if (valid.length < 2) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const id of valid) {
    const n = draft.nodes[id]!;
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }

  const groupId = `group_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const group: GroupNode = {
    id: groupId,
    name: `Grupo (${valid.length})`,
    type: 'group',
    parentId: null,
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    childIds: [...valid]
  };

  draft.nodes[groupId] = group;
  for (const id of valid) {
    draft.nodes[id]!.parentId = groupId;
  }
  draft.nodeOrder.push(groupId);
  return groupId;
}

export function ungroupNode(draft: Draft<SceneGraph>, groupId: string): string[] {
  const node = draft.nodes[groupId];
  if (!node || node.type !== 'group') return [];
  const children = [...node.childIds];
  for (const childId of children) {
    const ch = draft.nodes[childId];
    if (ch) ch.parentId = null;
  }
  delete draft.nodes[groupId];
  draft.nodeOrder = draft.nodeOrder.filter((id) => id !== groupId);
  return children;
}
