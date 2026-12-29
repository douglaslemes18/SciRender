import type {
  ConnectorNode,
  PathBrushNode,
  ScaleBarNode,
  SceneGraph,
  SceneNode,
  ShapeNode,
  TextNode
} from '../schema/scene-graph.js';
import { toCssPx } from '../units/units.js';
import { recomputeConnectorBounds } from '../geometry/connectors.js';
import { computePathBrushBounds } from '../geometry/path-brush.js';

import { EXTENDED_SCIENTIFIC_TEMPLATES } from './scientific-templates-extended.js';

export type ScientificTemplateCategory =
  | 'artigos'
  | 'apresentacoes'
  | 'mecanismos'
  | 'metabolismo'
  | 'analitica'
  | 'protocolos'
  | 'ensaios'
  | 'celular'
  | 'fluxogramas';

export interface TemplateCategoryMeta {
  id: ScientificTemplateCategory;
  labelPt: string;
  labelEn: string;
}

export const TEMPLATE_CATEGORIES: readonly TemplateCategoryMeta[] = [
  { id: 'artigos', labelPt: 'Artigos', labelEn: 'Articles' },
  { id: 'apresentacoes', labelPt: 'Slides & Pôster', labelEn: 'Slides & Poster' },
  { id: 'mecanismos', labelPt: 'Mecanismos', labelEn: 'Mechanisms' },
  { id: 'metabolismo', labelPt: 'Vias Metabólicas', labelEn: 'Pathways' },
  { id: 'analitica', labelPt: 'Analítica', labelEn: 'Analytical' },
  { id: 'protocolos', labelPt: 'Protocolos', labelEn: 'Protocols' },
  { id: 'ensaios', labelPt: 'Ensaios', labelEn: 'Assays' },
  { id: 'celular', labelPt: 'Celular', labelEn: 'Cell Biology' },
  { id: 'fluxogramas', labelPt: 'Fluxogramas', labelEn: 'Flowcharts' }
];

export interface ScientificTemplateMeta {
  id: string;
  category: ScientificTemplateCategory;
  namePt: string;
  nameEn: string;
  descPt: string;
  descEn: string;
  accent: string;
  build: () => SceneGraph;
}

function baseDoc(
  title: string,
  unit: 'mm',
  width: number,
  height: number,
  dpi = 300
): SceneGraph {
  return {
    schemaVersion: '1.0.0',
    document: {
      title,
      unit,
      width,
      height,
      dpi,
      backgroundColor: '#ffffff',
      grid: { enabled: true, spacing: 10, snap: false, color: '#e2e8f0' }
    },
    panels: [],
    nodes: {},
    nodeOrder: [],
    assetsManifest: {},
    annotations: []
  };
}

function addNode(doc: SceneGraph, node: SceneNode): SceneNode {
  doc.nodes[node.id] = node;
  doc.nodeOrder.push(node.id);
  return node;
}

function mkShape(
  id: string,
  name: string,
  shapeKind: ShapeNode['shapeKind'],
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  stroke: string,
  strokeWidth = 1.5,
  cornerRadius = 8,
  strokeStyle: ShapeNode['strokeStyle'] = 'solid'
): ShapeNode {
  return {
    id,
    name,
    type: 'shape',
    shapeKind,
    parentId: null,
    x,
    y,
    width,
    height,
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
    strokeWidth,
    strokeStyle,
    cornerRadius
  };
}

function mkText(
  id: string,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSizePt = 9.5,
  fill = '#0f172a',
  fontWeight: TextNode['fontWeight'] = 'normal',
  textAlign: TextNode['textAlign'] = 'center'
): TextNode {
  return {
    id,
    name: text.replace(/[_^{}]/g, '').slice(0, 28) || 'Texto',
    type: 'text',
    parentId: null,
    x,
    y,
    width,
    height: Math.max(18, Math.round(fontSizePt * 1.9)),
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    text,
    fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
    fontSizePt,
    fontWeight,
    fontStyle: 'normal',
    fill,
    textAlign,
    lineHeight: 1.25
  };
}

function mkArrow(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opts: {
    srcId?: string | null;
    srcSide?: ConnectorNode['sourceAnchor']['side'];
    tgtId?: string | null;
    tgtSide?: ConnectorNode['targetAnchor']['side'];
    stroke?: string;
    curveStyle?: ConnectorNode['curveStyle'];
    endMarker?: ConnectorNode['endMarker'];
    strokeStyle?: ConnectorNode['strokeStyle'];
    strokeWidth?: number;
  } = {}
): ConnectorNode {
  const conn: ConnectorNode = {
    id,
    name: 'Seta',
    type: 'connector',
    parentId: null,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    sourceAnchor: {
      nodeId: opts.srcId ?? null,
      side: opts.srcSide ?? 'custom',
      relX: opts.srcSide === 'right' ? 1 : opts.srcSide === 'left' ? 0 : 0.5,
      relY: opts.srcSide === 'bottom' ? 1 : opts.srcSide === 'top' ? 0 : 0.5,
      x: x1,
      y: y1
    },
    targetAnchor: {
      nodeId: opts.tgtId ?? null,
      side: opts.tgtSide ?? 'custom',
      relX: opts.tgtSide === 'right' ? 1 : opts.tgtSide === 'left' ? 0 : 0.5,
      relY: opts.tgtSide === 'bottom' ? 1 : opts.tgtSide === 'top' ? 0 : 0.5,
      x: x2,
      y: y2
    },
    curveStyle: opts.curveStyle ?? 'straight',
    stroke: opts.stroke ?? '#334155',
    strokeWidth: opts.strokeWidth ?? 1.8,
    strokeStyle: opts.strokeStyle ?? 'solid',
    startMarker: 'none',
    endMarker: opts.endMarker ?? 'arrow',
    controlPoints: []
  };
  recomputeConnectorBounds(conn);
  return conn;
}

function mkBrush(
  id: string,
  name: string,
  brushKind: PathBrushNode['brushKind'],
  points: { x: number; y: number }[],
  stroke: string,
  fill: string,
  spacing = 12,
  closed = false
): PathBrushNode {
  return {
    id,
    name,
    type: 'pathBrush',
    brushKind,
    parentId: null,
    ...computePathBrushBounds(points, Math.max(16, spacing * 1.3)),
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    points,
    spacing,
    stroke,
    fill,
    closed
  };
}

function mkScaleBar(id: string, x: number, y: number, label = '10 µm'): ScaleBarNode {
  return {
    id,
    name: `Escala (${label})`,
    type: 'scaleBar',
    parentId: null,
    x,
    y,
    width: 60,
    height: 22,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    physicalLength: 10,
    unit: 'um',
    label,
    color: '#0f172a',
    thickness: 3
  };
}

function buildSignalingPathway(): SceneGraph {
  const doc = baseDoc('Via de Sinalização Celular', 'mm', 180, 110);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(110, 'mm');
  doc.panels = [
    { id: 'p_sig', label: 'A', x: 18, y: 18, width: w - 36, height: h - 36, locked: false, backgroundColor: '#f8fafc' }
  ];

  // Lipid bilayer across upper cell boundary
  addNode(doc, mkBrush('mem_1', 'Membrana plasmática', 'membrane', [
    { x: 40, y: 112 },
    { x: 220, y: 104 },
    { x: 440, y: 104 },
    { x: w - 40, y: 112 }
  ], '#0f766e', '#99f6e4', 12));

  addNode(doc, mkText('txt_ext', 'Meio extracelular', 46, 46, 150, 9, '#475569', 'bold', 'left'));
  addNode(doc, mkText('txt_cyto', 'Citoplasma', 46, 136, 120, 9, '#475569', 'bold', 'left'));

  // Ligand, Receptor, Kinase cascade, Inhibitor, Nucleus, DNA
  addNode(doc, mkShape('lig', 'Ligante', 'ellipse', 298, 52, 56, 30, '#fef3c7', '#d97706', 1.8));
  addNode(doc, mkText('txt_lig', 'Ligante', 298, 59, 56, 8, '#92400e', 'bold'));

  addNode(doc, mkShape('rec', 'Receptor', 'roundedRect', 306, 86, 40, 62, '#ccfbf1', '#0f766e', 2, 12));
  addNode(doc, mkText('txt_rec', 'RTK', 306, 110, 40, 7.5, '#115e59', 'bold'));

  addNode(doc, mkShape('k1', 'Proteína Ras', 'roundedRect', 281, 178, 90, 38, '#dbeafe', '#1d4ed8', 1.8, 10));
  addNode(doc, mkText('txt_k1', 'Ras → Raf', 281, 190, 90, 8.5, '#1e3a8a', 'bold'));

  addNode(doc, mkShape('k2', 'Cascata MAPK', 'roundedRect', 281, 240, 90, 38, '#e0e7ff', '#4338ca', 1.8, 10));
  addNode(doc, mkText('txt_k2', 'MEK → ERK', 281, 252, 90, 8.5, '#312e81', 'bold'));

  addNode(doc, mkShape('inh', 'Inibidor', 'roundedRect', 120, 180, 108, 34, '#fee2e2', '#dc2626', 1.5, 8));
  addNode(doc, mkText('txt_inh', 'Inibidor farmac.', 120, 190, 108, 7.5, '#991b1b', 'bold'));

  addNode(doc, mkShape('nuc', 'Núcleo', 'ellipse', 432, 184, 198, 170, '#ede9fe', '#7c3aed', 1.8, 8, 'dashed'));
  addNode(doc, mkText('txt_nuc', 'Núcleo', 432, 200, 198, 9, '#5b21b6', 'bold'));

  addNode(doc, mkBrush('dna_sig', 'DNA dupla hélice', 'dna', [
    { x: 468, y: 266 },
    { x: 530, y: 254 },
    { x: 594, y: 268 }
  ], '#1d4ed8', '#38bdf8', 10));
  addNode(doc, mkText('txt_tx', 'Transcrição gênica ↑', 446, 304, 170, 8.5, '#4c1d95', 'bold'));

  addNode(doc, mkArrow('a1', 326, 82, 326, 86, { srcId: 'lig', srcSide: 'bottom', tgtId: 'rec', tgtSide: 'top', stroke: '#d97706' }));
  addNode(doc, mkArrow('a2', 326, 148, 326, 178, { srcId: 'rec', srcSide: 'bottom', tgtId: 'k1', tgtSide: 'top', stroke: '#0f766e' }));
  addNode(doc, mkArrow('a3', 326, 216, 326, 240, { srcId: 'k1', srcSide: 'bottom', tgtId: 'k2', tgtSide: 'top', stroke: '#1d4ed8' }));
  addNode(doc, mkArrow('a4', 228, 197, 281, 197, { srcId: 'inh', srcSide: 'right', tgtId: 'k1', tgtSide: 'left', stroke: '#dc2626', endMarker: 'inhibitT' }));
  addNode(doc, mkArrow('a5', 371, 259, 432, 269, { srcId: 'k2', srcSide: 'right', tgtId: 'nuc', tgtSide: 'left', stroke: '#4338ca', curveStyle: 'orthogonal' }));
  addNode(doc, mkScaleBar('sc_sig', 48, h - 54, '200 nm'));

  return doc;
}

function buildHplcWorkflow(): SceneGraph {
  const doc = baseDoc('Fluxo Analítico HPLC-UV', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const gap = 14;
  const m = 18;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'hp_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'hp_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'hp_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  // Panel A: Sample Prep
  addNode(doc, mkText('hp_ta', 'Preparo de Amostra', m + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('hp_s1', 'Amostra bruta', 'roundedRect', m + 34, m + 66, pw - 68, 42, '#fef3c7', '#d97706'));
  addNode(doc, mkText('hp_st1', 'Amostra + Fase móvel', m + 34, m + 79, pw - 68, 7.5, '#92400e', 'bold'));
  addNode(doc, mkShape('hp_s2', 'Extração', 'roundedRect', m + 34, m + 138, pw - 68, 42, '#e0f2fe', '#0284c7'));
  addNode(doc, mkText('hp_st2', 'Ultrassom / Centrif.', m + 34, m + 151, pw - 68, 7.5, '#075985', 'bold'));
  addNode(doc, mkShape('hp_s3', 'Filtração 0,22 µm', 'roundedRect', m + 34, m + 210, pw - 68, 42, '#dcfce7', '#15803d'));
  addNode(doc, mkText('hp_st3', 'Vial PTFE 0,22 µm', m + 34, m + 223, pw - 68, 7.5, '#166534', 'bold'));
  addNode(doc, mkArrow('hp_a1', m + pw / 2, m + 108, m + pw / 2, m + 138, { srcId: 'hp_s1', srcSide: 'bottom', tgtId: 'hp_s2', tgtSide: 'top' }));
  addNode(doc, mkArrow('hp_a2', m + pw / 2, m + 180, m + pw / 2, m + 210, { srcId: 'hp_s2', srcSide: 'bottom', tgtId: 'hp_s3', tgtSide: 'top' }));

  // Panel B: Separation System
  const bx = m + pw + gap;
  addNode(doc, mkText('hp_tb', 'Separação HPLC-UV', bx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('hp_b1', 'Bomba binária', 'roundedRect', bx + 28, m + 64, pw - 56, 36, '#e2e8f0', '#334155'));
  addNode(doc, mkText('hp_bt1', 'Bomba (1,0 mL/min)', bx + 28, m + 74, pw - 56, 7.5, '#0f172a', 'bold'));
  addNode(doc, mkShape('hp_b2', 'Injetor', 'roundedRect', bx + 28, m + 118, pw - 56, 36, '#e0f2fe', '#0369a1'));
  addNode(doc, mkText('hp_bt2', 'Injetor (20 µL)', bx + 28, m + 128, pw - 56, 7.5, '#0c4a6e', 'bold'));
  addNode(doc, mkShape('hp_b3', 'Coluna C18', 'roundedRect', bx + 28, m + 172, pw - 56, 40, '#ccfbf1', '#0f766e', 2, 18));
  addNode(doc, mkText('hp_bt3', 'Coluna C18 (250×4,6 mm)', bx + 28, m + 184, pw - 56, 7.2, '#115e59', 'bold'));
  addNode(doc, mkShape('hp_b4', 'Detector UV', 'roundedRect', bx + 28, m + 230, pw - 56, 36, '#ede9fe', '#6d28d9'));
  addNode(doc, mkText('hp_bt4', 'Detector UV-DAD (λ)', bx + 28, m + 240, pw - 56, 7.5, '#4c1d95', 'bold'));
  addNode(doc, mkArrow('hp_ba1', bx + pw / 2, m + 100, bx + pw / 2, m + 118, { srcId: 'hp_b1', srcSide: 'bottom', tgtId: 'hp_b2', tgtSide: 'top' }));
  addNode(doc, mkArrow('hp_ba2', bx + pw / 2, m + 154, bx + pw / 2, m + 172, { srcId: 'hp_b2', srcSide: 'bottom', tgtId: 'hp_b3', tgtSide: 'top' }));
  addNode(doc, mkArrow('hp_ba3', bx + pw / 2, m + 212, bx + pw / 2, m + 230, { srcId: 'hp_b3', srcSide: 'bottom', tgtId: 'hp_b4', tgtSide: 'top' }));

  // Panel C: Chromatogram
  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('hp_tc', 'Cromatograma & Análise', cx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('hp_cbox', 'Gráfico', 'roundedRect', cx + 22, m + 70, pw - 44, 150, '#ffffff', '#94a3b8', 1.2, 6));
  addNode(doc, mkArrow('hp_ay', cx + 40, m + 196, cx + 40, m + 88, { stroke: '#334155', strokeWidth: 1.4 }));
  addNode(doc, mkArrow('hp_ax', cx + 40, m + 196, cx + pw - 34, m + 196, { stroke: '#334155', strokeWidth: 1.4 }));
  addNode(doc, mkShape('hp_pk1', 'Pico 1', 'polygon', cx + 66, m + 132, 22, 64, '#99f6e4', '#0f766e', 1.5));
  addNode(doc, mkShape('hp_pk2', 'Pico 2', 'polygon', cx + 108, m + 98, 28, 98, '#bfdbfe', '#1d4ed8', 1.5));
  addNode(doc, mkText('hp_cl1', 't_{R1}', cx + 60, m + 200, 34, 7.5, '#0f766e', 'bold'));
  addNode(doc, mkText('hp_cl2', 't_{R2}', cx + 104, m + 200, 34, 7.5, '#1d4ed8', 'bold'));
  addNode(doc, mkText('hp_cfoot', 'R^{2} > 0,999 · Quantificação', cx + 18, m + 240, pw - 36, 7.5, '#475569', 'normal'));

  return doc;
}

function buildGcMsWorkflow(): SceneGraph {
  const doc = baseDoc('Fluxo GC-MS (Cromatografia Gasosa)', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const gap = 14;
  const m = 18;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'gc_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'gc_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'gc_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('gc_ta', 'Injeção & Gás de Arraste', m + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('gc_s1', 'Gás He', 'roundedRect', m + 34, m + 76, pw - 68, 44, '#e0f2fe', '#0284c7'));
  addNode(doc, mkText('gc_st1', 'Hélio (1,2 mL/min)', m + 34, m + 90, pw - 68, 7.5, '#075985', 'bold'));
  addNode(doc, mkShape('gc_s2', 'Injetor Split/Splitless', 'roundedRect', m + 34, m + 162, pw - 68, 52, '#ffedd5', '#ea580c'));
  addNode(doc, mkText('gc_st2', 'Vaporização\n250 °C (Split 1:10)', m + 34, m + 174, pw - 68, 7.5, '#9a3412', 'bold'));
  addNode(doc, mkArrow('gc_a1', m + pw / 2, m + 120, m + pw / 2, m + 162, { srcId: 'gc_s1', srcSide: 'bottom', tgtId: 'gc_s2', tgtSide: 'top' }));

  const bx = m + pw + gap;
  addNode(doc, mkText('gc_tb', 'Forno & Coluna Capilar', bx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('gc_oven', 'Forno GC', 'roundedRect', bx + 22, m + 72, pw - 44, 152, '#fff7ed', '#c2410c', 1.8, 12, 'dashed'));
  addNode(doc, mkBrush('gc_coil', 'Coluna capilar', 'chain', [
    { x: bx + 44, y: m + 148 },
    { x: bx + 78, y: m + 104 },
    { x: bx + 118, y: m + 104 },
    { x: bx + 148, y: m + 148 },
    { x: bx + 118, y: m + 190 },
    { x: bx + 78, y: m + 190 }
  ], '#9a3412', '#fed7aa', 12, true));
  addNode(doc, mkText('gc_temp', 'Rampa: 60 → 300 °C', bx + 22, m + 236, pw - 44, 8, '#7c2d12', 'bold'));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('gc_tc', 'Detecção MS (m/z)', cx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('gc_ms', 'Fonte EI', 'roundedRect', cx + 32, m + 74, pw - 64, 42, '#ede9fe', '#6d28d9'));
  addNode(doc, mkText('gc_mst', 'Ionização EI (70 eV)', cx + 32, m + 88, pw - 64, 7.5, '#4c1d95', 'bold'));
  addNode(doc, mkShape('gc_spec', 'Espectro m/z', 'roundedRect', cx + 22, m + 138, pw - 44, 108, '#ffffff', '#64748b', 1.2, 6));
  addNode(doc, mkArrow('gc_sx', cx + 36, m + 226, cx + pw - 32, m + 226, { stroke: '#334155', strokeWidth: 1.3 }));
  addNode(doc, mkShape('gc_b1', 'm/z 1', 'rect', cx + 56, m + 192, 6, 34, '#6d28d9', '#4c1d95', 0.8));
  addNode(doc, mkShape('gc_b2', 'm/z 2', 'rect', cx + 86, m + 158, 6, 68, '#0f766e', '#115e59', 0.8));
  addNode(doc, mkShape('gc_b3', 'm/z 3', 'rect', cx + 118, m + 178, 6, 48, '#1d4ed8', '#1e3a8a', 0.8));
  addNode(doc, mkText('gc_sfoot', 'Intensidade vs. m/z', cx + 22, m + 252, pw - 44, 7.5, '#475569'));
  addNode(doc, mkArrow('gc_link', bx + pw - 22, m + 148, cx + 32, m + 95, { srcId: 'gc_oven', srcSide: 'right', tgtId: 'gc_ms', tgtSide: 'left', curveStyle: 'orthogonal', stroke: '#c2410c' }));

  return doc;
}

function buildElisaAssay(): SceneGraph {
  const doc = baseDoc('Ensaio ELISA Sanduíche', 'mm', 180, 110);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(110, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap) / 2);
  const ph = Math.round((h - m * 2 - gap) / 2);
  const steps = [
    { id: 'el_a', label: 'A', x: m, y: m, title: '1. Anticorpo de captura', note: 'Incubação 4 °C · overnight', fill: '#e0f2fe', stroke: '#0284c7' },
    { id: 'el_b', label: 'B', x: m + pw + gap, y: m, title: '2. Bloqueio + Amostra', note: 'Antígeno se liga ao poço', fill: '#fef3c7', stroke: '#d97706' },
    { id: 'el_c', label: 'C', x: m, y: m + ph + gap, title: '3. Anticorpo detecção (HRP)', note: 'Complexo sanduíche formado', fill: '#ede9fe', stroke: '#7c3aed' },
    { id: 'el_d', label: 'D', x: m + pw + gap, y: m + ph + gap, title: '4. Substrato TMB → 450 nm', note: 'Leitura de absorbância', fill: '#dcfce7', stroke: '#15803d' }
  ];
  doc.panels = steps.map((s) => ({
    id: s.id,
    label: s.label,
    x: s.x,
    y: s.y,
    width: pw,
    height: ph,
    locked: false,
    backgroundColor: '#f8fafc'
  }));
  steps.forEach((s, i) => {
    addNode(doc, mkText(`el_t${i}`, s.title, s.x + 28, s.y + 12, pw - 40, 8.5, '#0f172a', 'bold', 'left'));
    addNode(doc, mkShape(`el_well${i}`, `Poço ${s.label}`, 'roundedRect', s.x + 76, s.y + 44, pw - 152, 86, s.fill, s.stroke, 1.8, 12));
    addNode(doc, mkShape(`el_bar${i}`, 'Base poço', 'rect', s.x + 92, s.y + 114, pw - 184, 8, s.stroke, s.stroke, 1));
    addNode(doc, mkText(`el_n${i}`, s.note, s.x + 20, s.y + 140, pw - 40, 7.5, '#475569'));
  });
  return doc;
}

function buildQpcrWorkflow(): SceneGraph {
  const doc = baseDoc('Fluxo RT-qPCR', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'qp_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'qp_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'qp_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('qp_ta', 'Extração RNA → cDNA', m + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkBrush('qp_rna', 'RNA fita simples', 'rna', [
    { x: m + 28, y: m + 112 },
    { x: m + pw / 2, y: m + 94 },
    { x: m + pw - 28, y: m + 116 }
  ], '#7c3aed', '#c4b5fd', 11));
  addNode(doc, mkText('qp_rt', 'Transcriptase reversa\n(42 °C · 30 min)', m + 20, m + 160, pw - 40, 7.5, '#5b21b6', 'bold'));
  addNode(doc, mkText('qp_cdna', 'cDNA complementar', m + 20, m + 220, pw - 40, 8, '#0f766e', 'bold'));

  const bx = m + pw + gap;
  addNode(doc, mkText('qp_tb', 'Amplificação (40 ciclos)', bx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkBrush('qp_dna', 'DNA dupla hélice', 'dna', [
    { x: bx + 28, y: m + 118 },
    { x: bx + pw / 2, y: m + 100 },
    { x: bx + pw - 28, y: m + 122 }
  ], '#1d4ed8', '#38bdf8', 10));
  addNode(doc, mkShape('qp_c1', 'Desnaturação', 'roundedRect', bx + 26, m + 166, pw - 52, 28, '#fee2e2', '#dc2626', 1.2));
  addNode(doc, mkText('qp_ct1', '95 °C · Desnaturação', bx + 26, m + 174, pw - 52, 7.2, '#991b1b', 'bold'));
  addNode(doc, mkShape('qp_c2', 'Anelamento', 'roundedRect', bx + 26, m + 204, pw - 52, 28, '#fef3c7', '#d97706', 1.2));
  addNode(doc, mkText('qp_ct2', '60 °C · Anelamento', bx + 26, m + 212, pw - 52, 7.2, '#92400e', 'bold'));
  addNode(doc, mkShape('qp_c3', 'Extensão', 'roundedRect', bx + 26, m + 242, pw - 52, 28, '#dcfce7', '#15803d', 1.2));
  addNode(doc, mkText('qp_ct3', '72 °C · Extensão', bx + 26, m + 250, pw - 52, 7.2, '#166534', 'bold'));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('qp_tc', 'Curva de Amplificação', cx + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('qp_box', 'Área curva', 'roundedRect', cx + 22, m + 76, pw - 44, 152, '#ffffff', '#94a3b8', 1.2));
  addNode(doc, mkArrow('qp_ay', cx + 38, m + 208, cx + 38, m + 92, { stroke: '#334155', strokeWidth: 1.3 }));
  addNode(doc, mkArrow('qp_ax', cx + 38, m + 208, cx + pw - 32, m + 208, { stroke: '#334155', strokeWidth: 1.3 }));
  addNode(doc, mkArrow('qp_th', cx + 38, m + 162, cx + pw - 34, m + 162, { stroke: '#dc2626', strokeWidth: 1.2, strokeStyle: 'dashed', endMarker: 'none' }));
  addNode(doc, mkText('qp_tht', 'Limiar (C_{q})', cx + 42, m + 144, 72, 7, '#dc2626', 'bold', 'left'));
  addNode(doc, mkBrush('qp_sig', 'Curva sigmoidal', 'chain', [
    { x: cx + 44, y: m + 204 },
    { x: cx + 82, y: m + 200 },
    { x: cx + 112, y: m + 150 },
    { x: cx + 136, y: m + 108 },
    { x: cx + pw - 38, y: m + 102 }
  ], '#0f766e', '#99f6e4', 18));
  addNode(doc, mkText('qp_foot', '2^{-ΔΔCq} · Expressão relativa', cx + 16, m + 240, pw - 32, 7.5, '#475569'));

  return doc;
}

function buildVascularMicroenvironment(): SceneGraph {
  const doc = baseDoc('Microambiente Vascular', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  doc.panels = [
    { id: 'va_a', label: 'A', x: 18, y: 18, width: w - 36, height: h - 36, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('va_title', 'Vaso sanguíneo e migração celular (diapedese)', 42, 34, 420, 10, '#0f172a', 'bold', 'left'));
  addNode(doc, mkBrush('va_ves', 'Vaso sanguíneo', 'vessel', [
    { x: 42, y: 190 },
    { x: 220, y: 168 },
    { x: 440, y: 204 },
    { x: w - 42, y: 176 }
  ], '#991b1b', '#fecaca', 18));

  addNode(doc, mkShape('va_inf', 'Sítio inflamatório', 'ellipse', 410, 62, 162, 76, '#fef3c7', '#d97706', 1.8, 8, 'dashed'));
  addNode(doc, mkText('va_inft', 'Tecido inflamado\nIL-6 / TNF-α ↑', 410, 82, 162, 8, '#92400e', 'bold'));

  addNode(doc, mkShape('va_wbc', 'Leucócito', 'ellipse', 238, 174, 44, 34, '#e0e7ff', '#4338ca', 1.8));
  addNode(doc, mkText('va_wbct', 'Neutrófilo', 238, 212, 60, 7, '#312e81', 'bold', 'left'));

  addNode(doc, mkArrow('va_ar1', 282, 178, 410, 100, { srcId: 'va_wbc', srcSide: 'top', tgtId: 'va_inf', tgtSide: 'left', curveStyle: 'bezier', stroke: '#4338ca' }));
  addNode(doc, mkScaleBar('va_sc', 44, h - 52, '50 µm'));

  return doc;
}

function buildControlVsTreatment(): SceneGraph {
  const doc = baseDoc('Controle vs. Tratamento', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'ct_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'ct_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'ct_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('ct_ta', 'Grupo Controle', m + 8, m + 30, pw - 16, 9, '#334155', 'bold'));
  addNode(doc, mkShape('ct_ca', 'Célula controle', 'ellipse', m + 42, m + 86, pw - 84, 98, '#e2e8f0', '#475569', 1.8));
  addNode(doc, mkText('ct_na', 'Basal (n = 6)', m + 20, m + 216, pw - 40, 8, '#475569'));

  const bx = m + pw + gap;
  addNode(doc, mkText('ct_tb', 'Grupo Tratamento', bx + 8, m + 30, pw - 16, 9, '#0f766e', 'bold'));
  addNode(doc, mkShape('ct_cb', 'Célula tratada', 'ellipse', bx + 42, m + 86, pw - 84, 98, '#ccfbf1', '#0f766e', 1.8));
  addNode(doc, mkText('ct_nb', 'Dose X (24 h)', bx + 20, m + 216, pw - 40, 8, '#115e59'));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('ct_tc', 'Quantificação', cx + 8, m + 30, pw - 16, 9, '#1d4ed8', 'bold'));
  addNode(doc, mkShape('ct_box', 'Gráfico', 'roundedRect', cx + 22, m + 76, pw - 44, 134, '#ffffff', '#94a3b8', 1.2));
  addNode(doc, mkShape('ct_bar1', 'Controle', 'rect', cx + 52, m + 144, 34, 64, '#94a3b8', '#475569', 1));
  addNode(doc, mkShape('ct_bar2', 'Tratado', 'rect', cx + 104, m + 102, 34, 106, '#0f766e', '#115e59', 1));
  addNode(doc, mkText('ct_stat', 'p < 0,01 (**)', cx + 18, m + 222, pw - 36, 8, '#0f172a', 'bold'));

  addNode(doc, mkScaleBar('ct_sc', m + 20, m + ph - 34, '10 µm'));
  return doc;
}

function buildGraphicalAbstract(): SceneGraph {
  const doc = baseDoc('Graphical Abstract (16:9)', 'mm', 254, 142.875, 150);
  const w = toCssPx(254, 'mm');
  const h = toCssPx(142.875, 'mm');
  const cols = 3;
  const m = 24;
  const gap = 22;
  const pw = Math.round((w - m * 2 - gap * 2) / cols);
  const ph = Math.round(h - 94);
  doc.panels = [
    { id: 'ga_1', label: 'A', x: m, y: 68, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'ga_2', label: 'B', x: m + pw + gap, y: 68, width: pw, height: ph, locked: false, backgroundColor: '#f0fdfa' },
    { id: 'ga_3', label: 'C', x: m + (pw + gap) * 2, y: 68, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('ga_hdr', 'Título do Resumo Gráfico — Seu Estudo (Ano)', 24, 24, w - 48, 13, '#0f172a', 'bold', 'center'));
  addNode(doc, mkText('ga_t1', '1. Hipótese / Problema', m + 20, 102, pw - 40, 10, '#1e293b', 'bold'));
  addNode(doc, mkText('ga_t2', '2. Metodologia / Intervenção', m + pw + gap + 20, 102, pw - 40, 10, '#0f766e', 'bold'));
  addNode(doc, mkText('ga_t3', '3. Resultado Principal', m + (pw + gap) * 2 + 20, 102, pw - 40, 10, '#1e293b', 'bold'));

  addNode(doc, mkShape('ga_c1', 'Bloco 1', 'roundedRect', m + 42, 160, pw - 84, 150, '#ffffff', '#cbd5e1', 1.4, 12));
  addNode(doc, mkShape('ga_c2', 'Bloco 2', 'roundedRect', m + pw + gap + 42, 160, pw - 84, 150, '#ffffff', '#14b8a6', 1.8, 12));
  addNode(doc, mkShape('ga_c3', 'Bloco 3', 'roundedRect', m + (pw + gap) * 2 + 42, 160, pw - 84, 150, '#ffffff', '#cbd5e1', 1.4, 12));

  addNode(doc, mkArrow('ga_ar1', m + pw - 42, 235, m + pw + gap + 42, 235, { srcId: 'ga_c1', srcSide: 'right', tgtId: 'ga_c2', tgtSide: 'left', stroke: '#0f766e', strokeWidth: 2.4 }));
  addNode(doc, mkArrow('ga_ar2', m + pw * 2 + gap - 42, 235, m + (pw + gap) * 2 + 42, 235, { srcId: 'ga_c2', srcSide: 'right', tgtId: 'ga_c3', tgtSide: 'left', stroke: '#0f766e', strokeWidth: 2.4 }));

  addNode(doc, mkText('ga_f1', 'Substitua por ícones do acervo', m + 42, 340, pw - 84, 8.5, '#64748b'));
  addNode(doc, mkText('ga_f2', 'Etapas-chave / condições', m + pw + gap + 42, 340, pw - 84, 8.5, '#0f766e'));
  addNode(doc, mkText('ga_f3', 'Conclusão e impacto', m + (pw + gap) * 2 + 42, 340, pw - 84, 8.5, '#64748b'));

  return doc;
}

function buildInhaledTherapy(): SceneGraph {
  const doc = baseDoc('Terapia Inalatória — Asma & DPOC', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'in_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'in_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'in_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('in_ta', 'Aerossol & Deposição', m + 8, m + 30, pw - 16, 9, '#0f172a', 'bold'));
  addNode(doc, mkShape('in_d1', 'MDI / DPI', 'roundedRect', m + 34, m + 70, pw - 68, 44, '#e0f2fe', '#0284c7'));
  addNode(doc, mkText('in_dt1', 'Salbutamol / Formoterol\nBudesonida / Beclomet.', m + 34, m + 79, pw - 68, 6.8, '#075985', 'bold'));
  addNode(doc, mkShape('in_d2', 'Vias aéreas', 'ellipse', m + 38, m + 150, pw - 76, 86, '#ccfbf1', '#0f766e', 1.8));
  addNode(doc, mkText('in_dt2', 'Deposição alveolar\n(1–5 µm)', m + 38, m + 178, pw - 76, 7.2, '#115e59', 'bold'));
  addNode(doc, mkArrow('in_a1', m + pw / 2, m + 114, m + pw / 2, m + 150, { srcId: 'in_d1', srcSide: 'bottom', tgtId: 'in_d2', tgtSide: 'top', stroke: '#0284c7' }));

  const bx = m + pw + gap;
  addNode(doc, mkText('in_tb', 'β_{2}-Agonista (LABA/SABA)', bx + 8, m + 30, pw - 16, 8.5, '#0e7490', 'bold'));
  addNode(doc, mkShape('in_b1', 'Receptor β2', 'roundedRect', bx + 28, m + 72, pw - 56, 40, '#cffafe', '#0e7490'));
  addNode(doc, mkText('in_bt1', 'Receptor β_{2} adrenérgico', bx + 28, m + 84, pw - 56, 7.2, '#155e75', 'bold'));
  addNode(doc, mkShape('in_b2', 'AMPc ↑', 'roundedRect', bx + 28, m + 140, pw - 56, 40, '#dbeafe', '#1d4ed8'));
  addNode(doc, mkText('in_bt2', 'Adenilato ciclase → AMPc ↑', bx + 28, m + 152, pw - 56, 7.2, '#1e3a8a', 'bold'));
  addNode(doc, mkShape('in_b3', 'Broncodilatação', 'roundedRect', bx + 28, m + 208, pw - 56, 42, '#dcfce7', '#15803d'));
  addNode(doc, mkText('in_bt3', 'Relaxamento muscular\n(Broncodilatação)', bx + 28, m + 216, pw - 56, 7.2, '#166534', 'bold'));
  addNode(doc, mkArrow('in_ba1', bx + pw / 2, m + 112, bx + pw / 2, m + 140, { srcId: 'in_b1', srcSide: 'bottom', tgtId: 'in_b2', tgtSide: 'top' }));
  addNode(doc, mkArrow('in_ba2', bx + pw / 2, m + 180, bx + pw / 2, m + 208, { srcId: 'in_b2', srcSide: 'bottom', tgtId: 'in_b3', tgtSide: 'top' }));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('in_tc', 'Corticoide Inalatório (ICS)', cx + 8, m + 30, pw - 16, 8.5, '#7c3aed', 'bold'));
  addNode(doc, mkShape('in_c1', 'Receptor GR', 'roundedRect', cx + 28, m + 72, pw - 56, 40, '#ede9fe', '#7c3aed'));
  addNode(doc, mkText('in_ct1', 'Complexo Budesonida–GR', cx + 28, m + 84, pw - 56, 7.2, '#4c1d95', 'bold'));
  addNode(doc, mkShape('in_c2', 'Citocinas', 'roundedRect', cx + 28, m + 140, pw - 56, 40, '#fee2e2', '#dc2626'));
  addNode(doc, mkText('in_ct2', 'NF-κB / Citocinas ↓', cx + 28, m + 152, pw - 56, 7.2, '#991b1b', 'bold'));
  addNode(doc, mkShape('in_c3', 'Anti-inflamatório', 'roundedRect', cx + 28, m + 208, pw - 56, 42, '#dcfce7', '#15803d'));
  addNode(doc, mkText('in_ct3', 'Redução do edema\ne hiper-reatividade', cx + 28, m + 216, pw - 56, 7.2, '#166534', 'bold'));
  addNode(doc, mkArrow('in_ca1', cx + pw / 2, m + 112, cx + pw / 2, m + 140, { srcId: 'in_c1', srcSide: 'bottom', tgtId: 'in_c2', tgtSide: 'top', stroke: '#dc2626', endMarker: 'inhibitT' }));
  addNode(doc, mkArrow('in_ca2', cx + pw / 2, m + 180, cx + pw / 2, m + 208, { srcId: 'in_c2', srcSide: 'bottom', tgtId: 'in_c3', tgtSide: 'top' }));
  return doc;
}

function buildIchQ2Validation(): SceneGraph {
  const doc = baseDoc('Validação Analítica (ICH Q2)', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'iq_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'iq_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'iq_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('iq_ta', 'Linearidade', m + 8, m + 30, pw - 16, 9, '#4338ca', 'bold'));
  addNode(doc, mkShape('iq_g1', 'Gráfico', 'roundedRect', m + 22, m + 68, pw - 44, 152, '#ffffff', '#94a3b8', 1.2));
  addNode(doc, mkArrow('iq_ay', m + 38, m + 202, m + 38, m + 84, { stroke: '#334155', strokeWidth: 1.3 }));
  addNode(doc, mkArrow('iq_ax', m + 38, m + 202, m + pw - 32, m + 202, { stroke: '#334155', strokeWidth: 1.3 }));
  addNode(doc, mkArrow('iq_reg', m + 44, m + 194, m + pw - 38, m + 94, { stroke: '#4338ca', strokeWidth: 2, endMarker: 'none' }));
  addNode(doc, mkText('iq_r2', 'R^{2} ≥ 0,999\ny = ax + b', m + 20, m + 234, pw - 40, 8, '#312e81', 'bold'));

  const bx = m + pw + gap;
  addNode(doc, mkText('iq_tb', 'Precisão & Exatidão', bx + 8, m + 30, pw - 16, 9, '#0f766e', 'bold'));
  addNode(doc, mkShape('iq_b1', 'Repetibilidade', 'roundedRect', bx + 24, m + 76, pw - 48, 48, '#ccfbf1', '#0f766e'));
  addNode(doc, mkText('iq_bt1', 'Repetibilidade\nDPR ≤ 2,0%', bx + 24, m + 86, pw - 48, 7.6, '#115e59', 'bold'));
  addNode(doc, mkShape('iq_b2', 'Intermediária', 'roundedRect', bx + 24, m + 140, pw - 48, 48, '#e0f2fe', '#0284c7'));
  addNode(doc, mkText('iq_bt2', 'Precisão intermediária\n(2 dias / 2 analistas)', bx + 24, m + 150, pw - 48, 7.2, '#075985', 'bold'));
  addNode(doc, mkShape('iq_b3', 'Recuperação', 'roundedRect', bx + 24, m + 204, pw - 48, 48, '#dcfce7', '#15803d'));
  addNode(doc, mkText('iq_bt3', 'Exatidão (Recuperação)\n98,0 – 102,0%', bx + 24, m + 214, pw - 48, 7.4, '#166534', 'bold'));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('iq_tc', 'Sensibilidade (LD / LQ)', cx + 8, m + 30, pw - 16, 9, '#b45309', 'bold'));
  addNode(doc, mkShape('iq_c1', 'LD', 'roundedRect', cx + 26, m + 84, pw - 52, 56, '#fef3c7', '#d97706'));
  addNode(doc, mkText('iq_ct1', 'LD = 3,3 × (σ / S)\nSinal / Ruído ≥ 3', cx + 26, m + 96, pw - 52, 7.5, '#92400e', 'bold'));
  addNode(doc, mkShape('iq_c2', 'LQ', 'roundedRect', cx + 26, m + 168, pw - 52, 56, '#ffedd5', '#ea580c'));
  addNode(doc, mkText('iq_ct2', 'LQ = 10 × (σ / S)\nSinal / Ruído ≥ 10', cx + 26, m + 180, pw - 52, 7.5, '#9a3412', 'bold'));
  addNode(doc, mkArrow('iq_ca', cx + pw / 2, m + 140, cx + pw / 2, m + 168, { srcId: 'iq_c1', srcSide: 'bottom', tgtId: 'iq_c2', tgtSide: 'top', stroke: '#d97706' }));
  return doc;
}

function buildWesternBlot(): SceneGraph {
  const doc = baseDoc('Fluxo Western Blot (ECL)', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  const m = 18;
  const gap = 14;
  const pw = Math.round((w - m * 2 - gap * 2) / 3);
  const ph = Math.round(h - m * 2);
  doc.panels = [
    { id: 'wb_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'wb_b', label: 'B', x: m + pw + gap, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'wb_c', label: 'C', x: m + (pw + gap) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('wb_ta', '1. Eletroforese SDS-PAGE', m + 8, m + 30, pw - 16, 8.5, '#0f172a', 'bold'));
  addNode(doc, mkShape('wb_gel', 'Gel poliacrilamida', 'roundedRect', m + 30, m + 74, pw - 60, 152, '#e0e7ff', '#4338ca', 1.6));
  addNode(doc, mkShape('wb_b1', 'Banda 1', 'rect', m + 46, m + 104, 24, 6, '#312e81', '#312e81', 0.5));
  addNode(doc, mkShape('wb_b2', 'Banda 2', 'rect', m + 86, m + 126, 24, 6, '#312e81', '#312e81', 0.5));
  addNode(doc, mkShape('wb_b3', 'Banda 3', 'rect', m + 46, m + 168, 24, 6, '#4338ca', '#4338ca', 0.5));
  addNode(doc, mkShape('wb_b4', 'Banda 4', 'rect', m + 86, m + 168, 24, 6, '#4338ca', '#4338ca', 0.5));
  addNode(doc, mkText('wb_fa', 'Separação por kDa', m + 20, m + 240, pw - 40, 7.6, '#475569'));

  const bx = m + pw + gap;
  addNode(doc, mkText('wb_tb', '2. Transferência PVDF', bx + 8, m + 30, pw - 16, 8.5, '#6d28d9', 'bold'));
  addNode(doc, mkShape('wb_pad', 'Sanduíche', 'roundedRect', bx + 30, m + 92, pw - 60, 108, '#ede9fe', '#6d28d9', 1.8));
  addNode(doc, mkText('wb_pt', 'Gel → Membrana PVDF\n(100 V · 60 min · 4 °C)', bx + 30, m + 132, pw - 60, 7.2, '#4c1d95', 'bold'));
  addNode(doc, mkText('wb_fb', 'Bloqueio: Leite 5% / BSA', bx + 18, m + 226, pw - 36, 7.5, '#475569'));

  const cx = m + (pw + gap) * 2;
  addNode(doc, mkText('wb_tc', '3. Revelação ECL', cx + 8, m + 30, pw - 16, 8.5, '#0f766e', 'bold'));
  addNode(doc, mkShape('wb_mem', 'Blot', 'roundedRect', cx + 26, m + 76, pw - 52, 136, '#0f172a', '#334155', 1.5));
  addNode(doc, mkShape('wb_r1', 'Alvo Ctrl', 'rect', cx + 44, m + 114, 34, 8, '#f1f5f9', '#f1f5f9', 0.5));
  addNode(doc, mkShape('wb_r2', 'Alvo Trat.', 'rect', cx + 100, m + 114, 34, 14, '#ffffff', '#ffffff', 0.5));
  addNode(doc, mkShape('wb_r3', 'β-actina 1', 'rect', cx + 44, m + 170, 34, 9, '#cbd5e1', '#cbd5e1', 0.5));
  addNode(doc, mkShape('wb_r4', 'β-actina 2', 'rect', cx + 100, m + 170, 34, 9, '#cbd5e1', '#cbd5e1', 0.5));
  addNode(doc, mkText('wb_fc', 'Alvo ↑ vs. β-actina', cx + 18, m + 228, pw - 36, 7.8, '#0f766e', 'bold'));
  return doc;
}

function buildCellCycleApoptosis(): SceneGraph {
  const doc = baseDoc('Ciclo Celular & Apoptose', 'mm', 180, 105);
  const w = toCssPx(180, 'mm');
  const h = toCssPx(105, 'mm');
  doc.panels = [
    { id: 'cc_a', label: 'A', x: 18, y: 18, width: w - 36, height: h - 36, locked: false, backgroundColor: '#f8fafc' }
  ];

  addNode(doc, mkText('cc_title', 'Regulação do Ciclo Celular e Checkpoint p53', 42, 34, 420, 10, '#0f172a', 'bold', 'left'));
  addNode(doc, mkBrush('cc_ring', 'Anel do ciclo', 'chain', [
    { x: 240, y: 92 },
    { x: 342, y: 138 },
    { x: 342, y: 246 },
    { x: 240, y: 292 },
    { x: 138, y: 246 },
    { x: 138, y: 138 }
  ], '#64748b', '#e2e8f0', 22, true));

  addNode(doc, mkShape('cc_g1', 'Fase G1', 'roundedRect', 194, 72, 92, 38, '#dbeafe', '#1d4ed8'));
  addNode(doc, mkText('cc_tg1', 'G_{1} (Cresc.)', 194, 83, 92, 8, '#1e3a8a', 'bold'));
  addNode(doc, mkShape('cc_s', 'Fase S', 'roundedRect', 310, 174, 86, 38, '#ccfbf1', '#0f766e'));
  addNode(doc, mkText('cc_ts', 'S (DNA)', 310, 185, 86, 8, '#115e59', 'bold'));
  addNode(doc, mkShape('cc_g2', 'Fase G2', 'roundedRect', 194, 272, 92, 38, '#fef3c7', '#d97706'));
  addNode(doc, mkText('cc_tg2', 'G_{2} (Prep.)', 194, 283, 92, 8, '#92400e', 'bold'));
  addNode(doc, mkShape('cc_m', 'Mitose M', 'roundedRect', 84, 174, 86, 38, '#ede9fe', '#7c3aed'));
  addNode(doc, mkText('cc_tm', 'M (Mitose)', 84, 185, 86, 8, '#4c1d95', 'bold'));

  addNode(doc, mkShape('cc_p53', 'p53 Checkpoint', 'roundedRect', 466, 98, 148, 44, '#fee2e2', '#be123c', 1.8));
  addNode(doc, mkText('cc_tp53', 'Dano DNA → p53 / p21', 466, 112, 148, 8, '#881337', 'bold'));
  addNode(doc, mkShape('cc_ap', 'Apoptose', 'roundedRect', 466, 206, 148, 48, '#ffe4e6', '#9f1239', 1.8));
  addNode(doc, mkText('cc_tap', 'Caspases 9 / 3\n(Apoptose)', 466, 218, 148, 8, '#881337', 'bold'));

  addNode(doc, mkArrow('cc_inh', 466, 120, 396, 193, { srcId: 'cc_p53', srcSide: 'left', tgtId: 'cc_s', tgtSide: 'right', stroke: '#be123c', endMarker: 'inhibitT', curveStyle: 'orthogonal' }));
  addNode(doc, mkArrow('cc_ar', 540, 142, 540, 206, { srcId: 'cc_p53', srcSide: 'bottom', tgtId: 'cc_ap', tgtSide: 'top', stroke: '#9f1239' }));
  return doc;
}

export const SCIENTIFIC_TEMPLATES: readonly ScientificTemplateMeta[] = [
  {
    id: 'signaling-pathway',
    category: 'metabolismo',
    namePt: 'Via de Sinalização Celular',
    nameEn: 'Cell Signaling Pathway',
    descPt: 'Membrana lipídica, receptor RTK, cascata Ras/MAPK, inibidor ⊣, núcleo e DNA.',
    descEn: 'Lipid bilayer, RTK receptor, Ras/MAPK cascade, ⊣ inhibitor, nucleus & DNA.',
    accent: '#0f766e',
    build: buildSignalingPathway
  },
  {
    id: 'hplc-workflow',
    category: 'analitica',
    namePt: 'Fluxo Analítico HPLC-UV',
    nameEn: 'HPLC-UV Analytical Workflow',
    descPt: 'Preparo de amostra, bomba/injetor/coluna C18/UV e cromatograma com picos.',
    descEn: 'Sample prep, pump/injector/C18 column/UV detector and chromatogram.',
    accent: '#0284c7',
    build: buildHplcWorkflow
  },
  {
    id: 'gcms-workflow',
    category: 'analitica',
    namePt: 'Fluxo GC-MS (Gasosa)',
    nameEn: 'GC-MS Workflow',
    descPt: 'Gás He, injetor split, forno capilar e espectro de massas (m/z).',
    descEn: 'He carrier gas, split injector, capillary oven and mass spectrum (m/z).',
    accent: '#c2410c',
    build: buildGcMsWorkflow
  },
  {
    id: 'elisa-sandwich',
    category: 'ensaios',
    namePt: 'Ensaio ELISA Sanduíche',
    nameEn: 'Sandwich ELISA Assay',
    descPt: 'Grade 2×2: captura, bloqueio/amostra, HRP e leitura TMB 450 nm.',
    descEn: '2×2 grid: capture, block/sample, HRP detection & TMB 450 nm readout.',
    accent: '#7c3aed',
    build: buildElisaAssay
  },
  {
    id: 'rt-qpcr',
    category: 'protocolos',
    namePt: 'Fluxo RT-qPCR',
    nameEn: 'RT-qPCR Workflow',
    descPt: 'RNA fita simples, DNA dupla hélice, 40 ciclos e curva sigmoidal Cq.',
    descEn: 'Single-strand RNA, DNA helix, 40 cycles and Cq sigmoidal curve.',
    accent: '#1d4ed8',
    build: buildQpcrWorkflow
  },
  {
    id: 'vascular-microenv',
    category: 'celular',
    namePt: 'Microambiente Vascular',
    nameEn: 'Vascular Microenvironment',
    descPt: 'Vaso sanguíneo paramétrico, neutrófilo e diapedese para sítio inflamatório.',
    descEn: 'Parametric blood vessel, neutrophil and diapedesis toward inflamed tissue.',
    accent: '#991b1b',
    build: buildVascularMicroenvironment
  },
  {
    id: 'control-vs-treatment',
    category: 'artigos',
    namePt: 'Controle vs. Tratamento',
    nameEn: 'Control vs. Treatment',
    descPt: '3 painéis (A, B, C) com comparação visual e gráfico estatístico p < 0,01.',
    descEn: '3 panels (A, B, C) comparing baseline, treated, and statistical bar chart.',
    accent: '#15803d',
    build: buildControlVsTreatment
  },
  {
    id: 'graphical-abstract',
    category: 'artigos',
    namePt: 'Graphical Abstract (16:9)',
    nameEn: 'Graphical Abstract (16:9)',
    descPt: 'Resumo gráfico panorâmico em 3 colunas (Hipótese → Método → Conclusão).',
    descEn: 'Wide 3-column summary (Hypothesis → Method → Main finding).',
    accent: '#0b6e66',
    build: buildGraphicalAbstract
  },
  {
    id: 'inhaled-therapy',
    category: 'mecanismos',
    namePt: 'Terapia Inalatória (Asma / DPOC)',
    nameEn: 'Inhaled Therapy (Asthma / COPD)',
    descPt: 'Mecanismo de β2-agonista (salbutamol/formoterol) e corticoide (budesonida).',
    descEn: 'Mechanism of β2-agonist (albuterol/formoterol) & inhaled corticosteroid.',
    accent: '#0e7490',
    build: buildInhaledTherapy
  },
  {
    id: 'ich-q2-validation',
    category: 'analitica',
    namePt: 'Validação Analítica (ICH Q2)',
    nameEn: 'Analytical Validation (ICH Q2)',
    descPt: 'Painéis de Linearidade (R²), Precisão/Exatidão e Limites LD/LQ.',
    descEn: 'Linearity (R²), Precision/Accuracy and LOD/LOQ validation overview.',
    accent: '#4338ca',
    build: buildIchQ2Validation
  },
  {
    id: 'western-blot',
    category: 'protocolos',
    namePt: 'Fluxo Western Blot (ECL)',
    nameEn: 'Western Blot Workflow (ECL)',
    descPt: 'Eletroforese SDS-PAGE, transferência para membrana PVDF e quimioluminescência.',
    descEn: 'SDS-PAGE electrophoresis, PVDF membrane transfer & ECL imaging.',
    accent: '#6d28d9',
    build: buildWesternBlot
  },
  {
    id: 'cell-cycle-apoptosis',
    category: 'celular',
    namePt: 'Ciclo Celular & Apoptose',
    nameEn: 'Cell Cycle & Apoptosis',
    descPt: 'Fases G1 → S → G2 → M com checkpoint p53 e via de caspases.',
    descEn: 'G1 → S → G2 → M phases with p53 checkpoint and caspase pathway.',
    accent: '#be123c',
    build: buildCellCycleApoptosis
  },
  ...EXTENDED_SCIENTIFIC_TEMPLATES
];
