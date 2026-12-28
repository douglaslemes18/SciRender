import type { Draft } from 'immer';
import type { Panel, PhysicalUnit, SceneGraph, SceneNode } from '../schema/scene-graph.js';
import { toCssPx } from '../units/units.js';

export interface JournalPreset {
  id: string;
  name: string;
  category: 'journal' | 'page' | 'slide';
  unit: PhysicalUnit;
  width: number;
  height: number;
  dpi: number;
  description: string;
}

export const JOURNAL_PRESETS: readonly JournalPreset[] = [
  {
    id: 'single-col-85',
    name: 'Coluna simples (85 mm)',
    category: 'journal',
    unit: 'mm',
    width: 85,
    height: 70,
    dpi: 300,
    description: 'Padrão clássico de periódicos científicos (Nature/Science/Cell)'
  },
  {
    id: 'double-col-180',
    name: 'Coluna dupla (180 mm)',
    category: 'journal',
    unit: 'mm',
    width: 180,
    height: 110,
    dpi: 300,
    description: 'Figura larga multiparte (painéis A, B, C)'
  },
  {
    id: 'a4-landscape',
    name: 'A4 Paisagem',
    category: 'page',
    unit: 'mm',
    width: 297,
    height: 210,
    dpi: 300,
    description: 'Prancha completa horizontal para pôsteres e relatórios'
  },
  {
    id: 'a4-portrait',
    name: 'A4 Retrato',
    category: 'page',
    unit: 'mm',
    width: 210,
    height: 297,
    dpi: 300,
    description: 'Página vertical para teses e dissertações'
  },
  {
    id: 'slide-16-9',
    name: 'Slide 16:9',
    category: 'slide',
    unit: 'mm',
    width: 254,
    height: 142.875,
    dpi: 150,
    description: 'Apresentações em PowerPoint, Keynote e Google Slides'
  }
];

export type PanelTemplateId = 'single' | 'two-col' | 'three-col' | 'four-grid';

export interface PanelLayoutTemplate {
  id: PanelTemplateId;
  name: string;
  count: number;
  description: string;
}

export const PANEL_LAYOUT_TEMPLATES: readonly PanelLayoutTemplate[] = [
  { id: 'single', name: '1 Painel (A)', count: 1, description: 'Quadro único centralizado' },
  { id: 'two-col', name: '2 Painéis (A | B)', count: 2, description: 'Comparação lado a lado' },
  { id: 'three-col', name: '3 Painéis (A | B | C)', count: 3, description: 'Sequência experimental de 3 etapas' },
  { id: 'four-grid', name: '4 Painéis (2×2)', count: 4, description: 'Grade editorial A, B, C, D' }
];

export function labelForPanelIndex(index: number): string {
  let n = index;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function relabelPanels(panels: Panel[]): void {
  panels.forEach((p, idx) => {
    p.label = labelForPanelIndex(idx);
  });
}

export function applyPanelTemplate(draft: Draft<SceneGraph>, templateId: PanelTemplateId): void {
  const boardW = toCssPx(draft.document.width, draft.document.unit);
  const boardH = toCssPx(draft.document.height, draft.document.unit);
  const margin = 18;
  const gap = 14;
  const innerW = Math.max(80, boardW - margin * 2);
  const innerH = Math.max(80, boardH - margin * 2);

  const mkPanel = (idx: number, x: number, y: number, w: number, h: number): Panel => ({
    id: `panel_${Date.now().toString(36)}_${idx}`,
    label: labelForPanelIndex(idx),
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.round(h),
    locked: false,
    backgroundColor: '#f8fafc'
  });

  if (templateId === 'single') {
    draft.panels = [mkPanel(0, margin, margin, innerW, innerH)];
    return;
  }
  if (templateId === 'two-col') {
    const w = (innerW - gap) / 2;
    draft.panels = [
      mkPanel(0, margin, margin, w, innerH),
      mkPanel(1, margin + w + gap, margin, w, innerH)
    ];
    return;
  }
  if (templateId === 'three-col') {
    const w = (innerW - gap * 2) / 3;
    draft.panels = [
      mkPanel(0, margin, margin, w, innerH),
      mkPanel(1, margin + w + gap, margin, w, innerH),
      mkPanel(2, margin + (w + gap) * 2, margin, w, innerH)
    ];
    return;
  }
  const w = (innerW - gap) / 2;
  const h = (innerH - gap) / 2;
  draft.panels = [
    mkPanel(0, margin, margin, w, h),
    mkPanel(1, margin + w + gap, margin, w, h),
    mkPanel(2, margin, margin + h + gap, w, h),
    mkPanel(3, margin + w + gap, margin + h + gap, w, h)
  ];
}

function isNodeInsidePanel(node: SceneNode, panel: Panel): boolean {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  return (
    cx >= panel.x &&
    cx <= panel.x + panel.width &&
    cy >= panel.y &&
    cy <= panel.y + panel.height
  );
}

/**
 * Clones a panel and ALL nodes whose centers lie inside it into a new adjacent panel,
 * preserving exact relative coordinates for rapid sequential A -> B -> C staging.
 * Automatically expands document width if the cloned panel would overflow the artboard.
 */
export function duplicatePanelStage(
  draft: Draft<SceneGraph>,
  sourcePanelId: string,
  gapPx = 14
): { newPanelId: string; clonedNodeIds: string[] } | null {
  const srcIdx = draft.panels.findIndex((p) => p.id === sourcePanelId);
  if (srcIdx === -1) return null;
  const src = draft.panels[srcIdx]!;

  // Place right after the rightmost panel in the same row (or directly right of src)
  let targetX = src.x + src.width + gapPx;
  for (const p of draft.panels) {
    const verticalOverlap = !(p.y + p.height <= src.y || src.y + src.height <= p.y);
    if (verticalOverlap && p.x + p.width + gapPx > targetX) {
      targetX = p.x + p.width + gapPx;
    }
  }

  const targetY = src.y;
  const neededBoardW = targetX + src.width + 18;
  const currentBoardW = toCssPx(draft.document.width, draft.document.unit);
  if (neededBoardW > currentBoardW) {
    // Convert px delta cleanly to document unit
    const ratio = draft.document.width / currentBoardW;
    draft.document.width = Math.round(neededBoardW * ratio * 10) / 10;
  }

  const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const newPanelId = `panel_${uid}`;
  const newPanel: Panel = {
    id: newPanelId,
    label: labelForPanelIndex(draft.panels.length),
    x: targetX,
    y: targetY,
    width: src.width,
    height: src.height,
    locked: false,
    backgroundColor: src.backgroundColor
  };
  draft.panels.push(newPanel);
  relabelPanels(draft.panels);

  const dx = targetX - src.x;
  const dy = targetY - src.y;
  const idMap = new Map<string, string>();
  const clonedNodeIds: string[] = [];

  for (const oldId of draft.nodeOrder) {
    const node = draft.nodes[oldId];
    if (!node || !isNodeInsidePanel(node, src)) continue;
    const newId = `${node.type}_${uid}_${clonedNodeIds.length}`;
    idMap.set(oldId, newId);

    const cloned: SceneNode = JSON.parse(JSON.stringify(node)) as SceneNode;
    cloned.id = newId;
    cloned.x = node.x + dx;
    cloned.y = node.y + dy;
    if (cloned.type === 'connector') {
      cloned.sourceAnchor = {
        ...cloned.sourceAnchor,
        x: cloned.sourceAnchor.x + dx,
        y: cloned.sourceAnchor.y + dy
      };
      cloned.targetAnchor = {
        ...cloned.targetAnchor,
        x: cloned.targetAnchor.x + dx,
        y: cloned.targetAnchor.y + dy
      };
      cloned.controlPoints = cloned.controlPoints.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
    }
    draft.nodes[newId] = cloned;
    draft.nodeOrder.push(newId);
    clonedNodeIds.push(newId);
  }

  // Remap connector anchors & group childIds pointing inside the cloned set
  for (const newId of clonedNodeIds) {
    const n = draft.nodes[newId];
    if (!n) continue;
    if (n.parentId && idMap.has(n.parentId)) {
      n.parentId = idMap.get(n.parentId)!;
    } else if (n.parentId) {
      n.parentId = null;
    }
    if (n.type === 'group') {
      n.childIds = n.childIds.map((c) => idMap.get(c) ?? c).filter((c) => Boolean(draft.nodes[c]));
    }
    if (n.type === 'connector') {
      if (n.sourceAnchor.nodeId && idMap.has(n.sourceAnchor.nodeId)) {
        n.sourceAnchor.nodeId = idMap.get(n.sourceAnchor.nodeId)!;
      }
      if (n.targetAnchor.nodeId && idMap.has(n.targetAnchor.nodeId)) {
        n.targetAnchor.nodeId = idMap.get(n.targetAnchor.nodeId)!;
      }
    }
  }

  return { newPanelId, clonedNodeIds };
}

export function applyJournalPreset(draft: Draft<SceneGraph>, presetId: string): boolean {
  const preset = JOURNAL_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;
  draft.document.unit = preset.unit;
  draft.document.width = preset.width;
  draft.document.height = preset.height;
  draft.document.dpi = preset.dpi;
  return true;
}
