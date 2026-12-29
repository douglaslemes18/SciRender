/**
 * Pure, DOM-free Text-to-Protocol Flowchart generator for SciRender.
 * Turns plain-text lines (or `→` chains) into editable SceneGraph nodes:
 * rounded cards, numbered circular badges, scientific-text labels, and
 * anchored magnetic connectors that follow the cards when dragged.
 */

import type {
  ConnectorAnchor,
  ConnectorNode,
  SceneGraph,
  SceneNode,
  ShapeNode,
  TextNode
} from '../schema/scene-graph.js';

export type FlowLayoutMode = 'horizontal' | 'vertical' | 'snake';
export type FlowThemeId = 'teal' | 'okabe-ito' | 'slate';

export interface FlowStep {
  title: string;
  subtitle?: string;
}

export interface ProtocolFlowSpec {
  steps: FlowStep[];
  layout: FlowLayoutMode;
  theme: FlowThemeId;
  numbered: boolean;
  showSubtitles: boolean;
  boxWidth: number;
  boxHeight: number;
  gapX: number;
  gapY: number;
  originX: number;
  originY: number;
  maxCols?: number;
  curveStyle?: ConnectorNode['curveStyle'];
}

export interface FlowThemePalette {
  id: FlowThemeId;
  namePt: string;
  nameEn: string;
  fills: readonly string[];
  strokes: readonly string[];
  badgeFills: readonly string[];
  textColor: string;
  subColor: string;
  arrowColor: string;
}

export const FLOW_THEMES: Readonly<Record<FlowThemeId, FlowThemePalette>> = {
  teal: {
    id: 'teal',
    namePt: 'SciRender Teal',
    nameEn: 'SciRender Teal',
    fills: ['#f0fdfa', '#e6f4f2', '#f0f9ff', '#ecfeff'],
    strokes: ['#0f766e', '#0b6e66', '#0369a1', '#0e7490'],
    badgeFills: ['#0f766e', '#0b6e66', '#0369a1', '#0e7490'],
    textColor: '#0f172a',
    subColor: '#475569',
    arrowColor: '#0f766e'
  },
  'okabe-ito': {
    id: 'okabe-ito',
    namePt: 'Okabe-Ito (Daltônico)',
    nameEn: 'Okabe-Ito (CVD-safe)',
    fills: ['#eff6ff', '#ecfdf5', '#fffbeb', '#fef2f2', '#fdf2f8'],
    strokes: ['#0072B2', '#009E73', '#D97706', '#D55E00', '#CC79A7'],
    badgeFills: ['#0072B2', '#009E73', '#D97706', '#D55E00', '#CC79A7'],
    textColor: '#0f172a',
    subColor: '#475569',
    arrowColor: '#334155'
  },
  slate: {
    id: 'slate',
    namePt: 'Minimalista (Impressão)',
    nameEn: 'Minimal Slate (Print)',
    fills: ['#ffffff', '#f8fafc'],
    strokes: ['#334155', '#1e293b'],
    badgeFills: ['#0f172a', '#334155'],
    textColor: '#0f172a',
    subColor: '#475569',
    arrowColor: '#1e293b'
  }
};

export interface FlowPresetSample {
  id: string;
  namePt: string;
  nameEn: string;
  layout: FlowLayoutMode;
  theme: FlowThemeId;
  text: string;
}

export const FLOW_PRESET_SAMPLES: readonly FlowPresetSample[] = [
  {
    id: 'hplc-prep',
    namePt: 'Preparo & HPLC-UV',
    nameEn: 'Sample Prep & HPLC-UV',
    layout: 'horizontal',
    theme: 'teal',
    text: [
      'Amostra | Matriz biológica ou fármaco',
      'Extração | Solvente orgânico + vórtex',
      'Filtração | Membrana PTFE 0,22 µm',
      'Análise HPLC | Coluna C18 · UV 254 nm'
    ].join('\n')
  },
  {
    id: 'rt-qpcr',
    namePt: 'Fluxo RT-qPCR',
    nameEn: 'RT-qPCR Workflow',
    layout: 'snake',
    theme: 'okabe-ito',
    text: [
      'Lise celular | Reagente fenol/guanidina',
      'Extração RNA | Pureza A_{260}/A_{280} ≥ 1,8',
      'Síntese cDNA | Transcriptase reversa',
      'Mix qPCR | SYBR Green + primers',
      'Termociclagem | 40 ciclos (Ct)',
      'Análise | Método 2^{-ΔΔCt}'
    ].join('\n')
  },
  {
    id: 'western-blot',
    namePt: 'Western Blot (ECL)',
    nameEn: 'Western Blot (ECL)',
    layout: 'snake',
    theme: 'teal',
    text: [
      'Lise & Dosagem | Bradford / BCA',
      'SDS-PAGE | Separação por massa (kDa)',
      'Transferência | Membrana PVDF',
      'Bloqueio | BSA 5% ou leite 5%',
      'Anticorpos | Primário + secundário HRP',
      'Detecção ECL | Quimioluminescência'
    ].join('\n')
  },
  {
    id: 'clinical-arms',
    namePt: 'Etapas de Ensaio',
    nameEn: 'Study Pipeline',
    layout: 'vertical',
    theme: 'slate',
    text: [
      'Triagem | Critérios de inclusão',
      'Randomização | Grupos controle vs. trat.',
      'Intervenção | Protocolo por 4 semanas',
      'Desfecho | Estatística (p < 0,05)'
    ].join('\n')
  }
];

/**
 * Parses lines (or `→` / `->` chains on one line) into structured `FlowStep[]`.
 * Optional subtitle after `|` or `:`.
 */
export function parseFlowStepsText(raw: string): FlowStep[] {
  const normalized = raw.replace(/\s*(?:→|=>|->)\s*/g, '\n');
  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*•\d]+[.)\s]+(?=[A-Za-zÀ-ÿ0-9])/, '').trim())
    .filter(Boolean);

  return lines.map((line) => {
    const pipeIdx = line.indexOf('|');
    if (pipeIdx > 0) {
      const title = line.slice(0, pipeIdx).trim();
      const subtitle = line.slice(pipeIdx + 1).trim();
      return subtitle ? { title, subtitle } : { title };
    }
    return { title: line };
  });
}

function makeAnchor(
  node: ShapeNode,
  side: ConnectorAnchor['side']
): ConnectorAnchor {
  const relX = side === 'left' ? 0 : side === 'right' ? 1 : 0.5;
  const relY = side === 'top' ? 0 : side === 'bottom' ? 1 : 0.5;
  return {
    nodeId: node.id,
    side,
    relX,
    relY,
    x: Math.round((node.x + node.width * relX) * 10) / 10,
    y: Math.round((node.y + node.height * relY) * 10) / 10
  };
}

export interface GeneratedFlowOutput {
  nodes: SceneNode[];
  bounds: { width: number; height: number };
}

/**
 * Generates editable SceneGraph nodes (cards, numbered badges, text labels,
 * and anchored magnetic connectors) from a `ProtocolFlowSpec`.
 */
export function buildProtocolFlowchartNodes(
  spec: ProtocolFlowSpec,
  idPrefix = `flow_${Date.now().toString(36)}`
): GeneratedFlowOutput {
  const steps = spec.steps.filter((s) => s.title.trim().length > 0);
  if (steps.length === 0) return { nodes: [], bounds: { width: 0, height: 0 } };

  const palette = FLOW_THEMES[spec.theme] ?? FLOW_THEMES.teal;
  const bw = Math.max(72, spec.boxWidth);
  const bh = Math.max(40, spec.boxHeight);
  const gx = Math.max(16, spec.gapX);
  const gy = Math.max(16, spec.gapY);
  const cols =
    spec.layout === 'vertical'
      ? 1
      : spec.layout === 'horizontal'
      ? steps.length
      : Math.max(2, Math.min(spec.maxCols ?? Math.ceil(steps.length / 2), steps.length));

  const positions: Array<{ row: number; col: number; x: number; y: number }> = steps.map((_, idx) => {
    const row = Math.floor(idx / cols);
    const colInRow = idx % cols;
    const col = spec.layout === 'snake' && row % 2 === 1 ? cols - 1 - colInRow : colInRow;
    return {
      row,
      col,
      x: Math.round(spec.originX + col * (bw + gx)),
      y: Math.round(spec.originY + row * (bh + gy))
    };
  });

  const nodes: SceneNode[] = [];
  const cards: ShapeNode[] = [];

  steps.forEach((step, idx) => {
    const pos = positions[idx]!;
    const fill = palette.fills[idx % palette.fills.length]!;
    const stroke = palette.strokes[idx % palette.strokes.length]!;
    const badgeFill = palette.badgeFills[idx % palette.badgeFills.length]!;

    const card: ShapeNode = {
      id: `${idPrefix}_card_${idx}`,
      name: `Etapa ${idx + 1}: ${step.title}`,
      type: 'shape',
      shapeKind: 'roundedRect',
      parentId: null,
      x: pos.x,
      y: pos.y,
      width: bw,
      height: bh,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      fill,
      stroke,
      strokeWidth: 1.6,
      strokeStyle: 'solid',
      cornerRadius: 10
    };
    cards.push(card);
    nodes.push(card);

    const hasSub = spec.showSubtitles && Boolean(step.subtitle?.trim());
    const textTopOffset = hasSub ? Math.round(bh * 0.2) : Math.round(bh * 0.34);

    const titleNode: TextNode = {
      id: `${idPrefix}_title_${idx}`,
      name: `Título ${idx + 1}`,
      type: 'text',
      parentId: null,
      x: pos.x + 8,
      y: pos.y + textTopOffset,
      width: bw - 16,
      height: hasSub ? 18 : 22,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      text: step.title,
      fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
      fontSizePt: 8.5,
      fontWeight: 'bold',
      fontStyle: 'normal',
      fill: palette.textColor,
      textAlign: 'center',
      lineHeight: 1.15
    };
    nodes.push(titleNode);

    if (hasSub && step.subtitle) {
      const subNode: TextNode = {
        id: `${idPrefix}_sub_${idx}`,
        name: `Detalhe ${idx + 1}`,
        type: 'text',
        parentId: null,
        x: pos.x + 8,
        y: pos.y + textTopOffset + 16,
        width: bw - 16,
        height: Math.max(18, bh - textTopOffset - 20),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        text: step.subtitle,
        fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
        fontSizePt: 6.8,
        fontWeight: 'normal',
        fontStyle: 'normal',
        fill: palette.subColor,
        textAlign: 'center',
        lineHeight: 1.2
      };
      nodes.push(subNode);
    }

    if (spec.numbered) {
      const badgeSize = 18;
      const badge: ShapeNode = {
        id: `${idPrefix}_badge_${idx}`,
        name: `Badge ${idx + 1}`,
        type: 'shape',
        shapeKind: 'ellipse',
        parentId: null,
        x: pos.x - 6,
        y: pos.y - 7,
        width: badgeSize,
        height: badgeSize,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        fill: badgeFill,
        stroke: '#ffffff',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        cornerRadius: badgeSize / 2
      };
      const badgeNum: TextNode = {
        id: `${idPrefix}_bnum_${idx}`,
        name: `Nº ${idx + 1}`,
        type: 'text',
        parentId: null,
        x: pos.x - 6,
        y: pos.y - 4.5,
        width: badgeSize,
        height: badgeSize,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        text: String(idx + 1),
        fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
        fontSizePt: 7,
        fontWeight: 'bold',
        fontStyle: 'normal',
        fill: '#ffffff',
        textAlign: 'center',
        lineHeight: 1
      };
      nodes.push(badge, badgeNum);
    }
  });

  // Anchored magnetic connectors linking consecutive cards
  for (let i = 0; i < cards.length - 1; i++) {
    const a = cards[i]!;
    const b = cards[i + 1]!;
    const pa = positions[i]!;
    const pb = positions[i + 1]!;

    let srcSide: ConnectorAnchor['side'] = 'right';
    let dstSide: ConnectorAnchor['side'] = 'left';
    if (pb.row > pa.row) {
      srcSide = 'bottom';
      dstSide = 'top';
    } else if (pb.col < pa.col) {
      srcSide = 'left';
      dstSide = 'right';
    }

    const src = makeAnchor(a, srcSide);
    const dst = makeAnchor(b, dstSide);
    const conn: ConnectorNode = {
      id: `${idPrefix}_conn_${i}`,
      name: `Seta ${i + 1}→${i + 2}`,
      type: 'connector',
      parentId: null,
      x: Math.min(src.x, dst.x),
      y: Math.min(src.y, dst.y),
      width: Math.max(12, Math.abs(dst.x - src.x)),
      height: Math.max(12, Math.abs(dst.y - src.y)),
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      sourceAnchor: src,
      targetAnchor: dst,
      curveStyle: spec.curveStyle ?? 'straight',
      stroke: palette.arrowColor,
      strokeWidth: 1.8,
      strokeStyle: 'solid',
      startMarker: 'none',
      endMarker: 'arrow',
      controlPoints: []
    };
    nodes.push(conn);
  }

  let maxX = 0;
  let maxY = 0;
  for (const p of positions) {
    maxX = Math.max(maxX, p.x - spec.originX + bw);
    maxY = Math.max(maxY, p.y - spec.originY + bh);
  }

  return { nodes, bounds: { width: maxX, height: maxY } };
}

/**
 * Helper to insert generated flowchart nodes cleanly into a mutable SceneGraph draft.
 */
export function appendFlowNodesToDraft(draft: SceneGraph, nodes: readonly SceneNode[]): string[] {
  const insertedIds: string[] = [];
  for (const node of nodes) {
    draft.nodes[node.id] = node;
    draft.nodeOrder.push(node.id);
    insertedIds.push(node.id);
  }
  return insertedIds;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a compact lightweight SVG preview of a `ProtocolFlowSpec` for the wizard modal.
 */
export function renderFlowPreviewSvg(spec: ProtocolFlowSpec): string {
  const localSpec: ProtocolFlowSpec = { ...spec, originX: 16, originY: 18 };
  const { nodes, bounds } = buildProtocolFlowchartNodes(localSpec, 'prev');
  if (nodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 120"><text x="180" y="64" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#64748b" text-anchor="middle">Digite etapas acima…</text></svg>`;
  }
  const W = Math.max(240, bounds.width + 32);
  const H = Math.max(110, bounds.height + 36);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<defs><marker id="fp-arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/></marker></defs>`,
    `<rect width="${W}" height="${H}" rx="8" fill="#ffffff"/>`
  ];

  for (const n of nodes) {
    if (n.type === 'shape' && n.shapeKind === 'roundedRect') {
      parts.push(
        `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="${n.cornerRadius}" fill="${n.fill}" stroke="${n.stroke}" stroke-width="${n.strokeWidth}"/>`
      );
    } else if (n.type === 'shape' && n.shapeKind === 'ellipse') {
      parts.push(
        `<ellipse cx="${n.x + n.width / 2}" cy="${n.y + n.height / 2}" rx="${n.width / 2}" ry="${n.height / 2}" fill="${n.fill}" stroke="${n.stroke}" stroke-width="${n.strokeWidth}"/>`
      );
    } else if (n.type === 'connector') {
      parts.push(
        `<line x1="${n.sourceAnchor.x}" y1="${n.sourceAnchor.y}" x2="${n.targetAnchor.x}" y2="${n.targetAnchor.y}" stroke="${n.stroke}" stroke-width="${n.strokeWidth}" marker-end="url(#fp-arr)"/>`
      );
    } else if (n.type === 'text') {
      const fs = Math.round(n.fontSizePt * 1.28 * 10) / 10;
      const clean = n.text.replace(/[_^{}]/g, '');
      const cy = n.y + fs * 0.95;
      parts.push(
        `<text x="${n.x + n.width / 2}" y="${cy.toFixed(1)}" font-family="Segoe UI, Arial, sans-serif" font-size="${fs}" font-weight="${n.fontWeight}" fill="${n.fill}" text-anchor="middle">${escapeXml(clean.slice(0, 34))}</text>`
      );
    }
  }
  parts.push('</svg>');
  return parts.join('');
}
