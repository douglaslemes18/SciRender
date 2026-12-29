/**
 * Extended collection of 20 publication-grade, 100% editable scientific templates
 * for SciRender. Every object (cards, membranes, DNA helices, pathways, charts,
 * anchored magnetic arrows, scale bars, scientific text) is a native SceneGraph node.
 */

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
import type { ScientificTemplateMeta } from './scientific-templates.js';

function docBase(title: string, widthMm = 180, heightMm = 110, dpi = 300): SceneGraph {
  return {
    schemaVersion: '1.0.0',
    document: {
      title,
      unit: 'mm',
      width: widthMm,
      height: heightMm,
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

function put(doc: SceneGraph, node: SceneNode): SceneNode {
  doc.nodes[node.id] = node;
  doc.nodeOrder.push(node.id);
  return node;
}

function box(
  id: string,
  name: string,
  shapeKind: ShapeNode['shapeKind'],
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  sw = 1.5,
  r = 8,
  ss: ShapeNode['strokeStyle'] = 'solid'
): ShapeNode {
  return {
    id,
    name,
    type: 'shape',
    shapeKind,
    parentId: null,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.round(h),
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
    strokeWidth: sw,
    strokeStyle: ss,
    cornerRadius: r
  };
}

function txt(
  id: string,
  text: string,
  x: number,
  y: number,
  w: number,
  sizePt = 8.5,
  fill = '#0f172a',
  weight: TextNode['fontWeight'] = 'normal',
  align: TextNode['textAlign'] = 'center'
): TextNode {
  return {
    id,
    name: text.replace(/[_^{}]/g, '').slice(0, 26) || 'Texto',
    type: 'text',
    parentId: null,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.max(18, Math.round(sizePt * 1.9)),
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
    fontSizePt: sizePt,
    fontWeight: weight,
    fontStyle: 'normal',
    fill,
    textAlign: align,
    lineHeight: 1.22
  };
}

function arrow(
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
    startMarker?: ConnectorNode['startMarker'];
    strokeStyle?: ConnectorNode['strokeStyle'];
    sw?: number;
  } = {}
): ConnectorNode {
  const c: ConnectorNode = {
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
      side: opts.srcSide ?? 'center',
      relX: opts.srcSide === 'left' ? 0 : opts.srcSide === 'right' ? 1 : 0.5,
      relY: opts.srcSide === 'top' ? 0 : opts.srcSide === 'bottom' ? 1 : 0.5,
      x: Math.round(x1),
      y: Math.round(y1)
    },
    targetAnchor: {
      nodeId: opts.tgtId ?? null,
      side: opts.tgtSide ?? 'center',
      relX: opts.tgtSide === 'left' ? 0 : opts.tgtSide === 'right' ? 1 : 0.5,
      relY: opts.tgtSide === 'top' ? 0 : opts.tgtSide === 'bottom' ? 1 : 0.5,
      x: Math.round(x2),
      y: Math.round(y2)
    },
    curveStyle: opts.curveStyle ?? 'straight',
    stroke: opts.stroke ?? '#0f766e',
    strokeWidth: opts.sw ?? 1.8,
    strokeStyle: opts.strokeStyle ?? 'solid',
    startMarker: opts.startMarker ?? 'none',
    endMarker: opts.endMarker ?? 'arrow',
    controlPoints: []
  };
  recomputeConnectorBounds(c);
  return c;
}

function brush(
  id: string,
  name: string,
  kind: PathBrushNode['brushKind'],
  pts: Array<{ x: number; y: number }>,
  stroke: string,
  fill: string,
  spacing = 12
): PathBrushNode {
  const b = computePathBrushBounds(pts, spacing);
  return {
    id,
    name,
    type: 'pathBrush',
    brushKind: kind,
    parentId: null,
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    points: pts,
    spacing,
    stroke,
    fill,
    closed: false
  };
}

function scaleBar(id: string, x: number, y: number, w = 52, label = '10 µm', color = '#0f172a'): ScaleBarNode {
  return {
    id,
    name: `Escala ${label}`,
    type: 'scaleBar',
    parentId: null,
    x,
    y,
    width: w,
    height: 18,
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
    color,
    thickness: 3
  };
}

/* ============================================================
 * 1. Prancha Editorial 2x2 (Nature/Cell 4 Painéis)
 * ============================================================ */
function buildNature4PanelPlate(): SceneGraph {
  const doc = docBase('Prancha Editorial 2×2 (A–D)', 180, 120);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(120, 'mm');
  const m = 16;
  const g = 12;
  const pw = Math.round((W - m * 2 - g) / 2);
  const ph = Math.round((H - m * 2 - g) / 2);
  const specs = [
    { id: 'np_a', label: 'A', x: m, y: m, title: 'Desenho Experimental', sub: 'Coorte · Controle vs. Tratado', fill: '#f0fdfa', stroke: '#0f766e' },
    { id: 'np_b', label: 'B', x: m + pw + g, y: m, title: 'Microscopia / Imagem', sub: 'Inserir captura 300+ DPI', fill: '#eff6ff', stroke: '#0284c7' },
    { id: 'np_c', label: 'C', x: m, y: m + ph + g, title: 'Quantificação (n = 6)', sub: 'Média ± DP · ANOVA + Tukey', fill: '#fefce8', stroke: '#ca8a04' },
    { id: 'np_d', label: 'D', x: m + pw + g, y: m + ph + g, title: 'Mecanismo Proposto', sub: 'Resumo da via regulatória', fill: '#fdf2f8', stroke: '#be185d' }
  ];
  doc.panels = specs.map((p) => ({
    id: p.id, label: p.label, x: p.x, y: p.y, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc'
  }));
  specs.forEach((p, idx) => {
    put(doc, txt(`np_t_${idx}`, p.title, p.x + 26, p.y + 10, pw - 38, 8.8, '#0f172a', 'bold', 'left'));
    put(doc, box(`np_c_${idx}`, p.title, 'roundedRect', p.x + 18, p.y + 38, pw - 36, ph - 62, p.fill, p.stroke, 1.4, 8, idx === 1 ? 'dashed' : 'solid'));
    put(doc, txt(`np_s_${idx}`, p.sub, p.x + 24, p.y + ph / 2 + 2, pw - 48, 7.6, '#475569'));
  });
  put(doc, scaleBar('np_sb', specs[1]!.x + pw - 78, specs[1]!.y + ph - 32, 54, '20 µm'));
  return doc;
}

/* ============================================================
 * 2. Estudo Pré-Clínico / In Vivo Timeline
 * ============================================================ */
function buildInVivoStudyTimeline(): SceneGraph {
  const doc = docBase('Estudo Pré-Clínico (Timeline)', 180, 95);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(95, 'mm');
  doc.panels = [{ id: 'iv_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('iv_hdr', 'Cronograma Experimental In Vivo (n = 8 / grupo)', 36, 26, W - 72, 10.5, '#0f172a', 'bold'));
  const steps = [
    { d: 'Dia −7', t: 'Aclimatação', s: '12 h claro/escuro\nÁgua & ração', f: '#f0f9ff', c: '#0369a1' },
    { d: 'Dia 0', t: 'Indução', s: 'Modelo basal\nRandomização', f: '#fff7ed', c: '#c2410c' },
    { d: 'Dias 1–14', t: 'Tratamento', s: 'Veículo vs.\nFármaco (VO/IP)', f: '#f0fdfa', c: '#0f766e' },
    { d: 'Dia 15', t: 'Coleta', s: 'Sangue EDTA\nÓrgãos / Tecidos', f: '#faf5ff', c: '#7c3aed' },
    { d: 'Análise', t: 'Desfechos', s: 'HPLC · Histologia\nRT-qPCR (2^{-ΔΔCt})', f: '#ecfdf5', c: '#047857' }
  ];
  const cw = 108;
  const gap = 18;
  const sx = Math.round((W - (steps.length * cw + (steps.length - 1) * gap)) / 2);
  put(doc, box('iv_rail', 'Linha do Tempo', 'rect', sx + 20, 88, steps.length * cw + (steps.length - 1) * gap - 40, 4, '#0f766e', '#0f766e', 0, 2));
  steps.forEach((st, i) => {
    const x = sx + i * (cw + gap);
    put(doc, box(`iv_dot_${i}`, st.d, 'ellipse', x + cw / 2 - 22, 74, 44, 32, st.c, '#ffffff', 2, 16));
    put(doc, txt(`iv_dt_${i}`, st.d, x + cw / 2 - 22, 83, 44, 6.8, '#ffffff', 'bold'));
    put(doc, box(`iv_card_${i}`, st.t, 'roundedRect', x, 128, cw, 118, st.f, st.c, 1.5, 10));
    put(doc, txt(`iv_tt_${i}`, st.t, x + 6, 146, cw - 12, 8.6, '#0f172a', 'bold'));
    put(doc, txt(`iv_st_${i}`, st.s, x + 6, 174, cw - 12, 7.2, '#475569'));
    if (i < steps.length - 1) {
      put(doc, arrow(`iv_ar_${i}`, x + cw, 187, x + cw + gap, 187, { srcId: `iv_card_${i}`, srcSide: 'right', tgtId: `iv_card_${i + 1}`, tgtSide: 'left', stroke: '#475569' }));
    }
  });
  put(doc, box('iv_note', 'Ética', 'roundedRect', sx, 268, steps.length * cw + (steps.length - 1) * gap, 38, '#ffffff', '#cbd5e1', 1.2, 8));
  put(doc, txt('iv_nt', 'Aprovação CEUA / IACUC nº XXXX · Grupos cegos · Poder estatístico ≥ 80% (α = 0,05)', sx + 12, 279, steps.length * cw + (steps.length - 1) * gap - 24, 7.4, '#334155'));
  return doc;
}

/* ============================================================
 * 3. Slide 16:9 — Visão Geral da Pesquisa & KPIs
 * ============================================================ */
function buildSlideResearchOverview(): SceneGraph {
  const doc = docBase('Slide 16:9 — Visão Geral da Pesquisa', 254, 143);
  const W = toCssPx(254, 'mm');
  const H = toCssPx(143, 'mm');
  put(doc, box('sr_hdr', 'Cabeçalho', 'rect', 0, 0, W, 86, '#0f766e', '#0f766e', 0, 0));
  put(doc, txt('sr_title', 'Título do Estudo ou Apresentação Científica', 36, 20, W - 72, 16, '#ffffff', 'bold', 'left'));
  put(doc, txt('sr_sub', 'Autor(a) Principal · Laboratório / Instituição · Congresso ou Defesa (2026)', 36, 52, W - 72, 9.5, '#ccfbf1', 'normal', 'left'));

  const cols = [
    { t: '1. Problema & Lacuna', b: 'Descreva o gargalo clínico, analítico ou biológico em 2 frases diretas.', c: '#0284c7', f: '#f0f9ff' },
    { t: '2. Abordagem', b: 'Delineamento experimental, n amostral, controles e técnicas-chave.', c: '#0f766e', f: '#f0fdfa' },
    { t: '3. Descoberta Central', b: 'Resuma o achado principal e sua relevância translacional.', c: '#7c3aed', f: '#faf5ff' }
  ];
  const cw = 278;
  const gap = 26;
  const sx = Math.round((W - (cw * 3 + gap * 2)) / 2);
  cols.forEach((col, i) => {
    const x = sx + i * (cw + gap);
    put(doc, box(`sr_card_${i}`, col.t, 'roundedRect', x, 118, cw, 238, col.f, col.c, 1.8, 12));
    put(doc, box(`sr_bar_${i}`, 'Barra', 'rect', x, 118, cw, 8, col.c, col.c, 0, 2));
    put(doc, txt(`sr_ct_${i}`, col.t, x + 16, 140, cw - 32, 11, '#0f172a', 'bold', 'left'));
    put(doc, txt(`sr_cb_${i}`, col.b, x + 16, 178, cw - 32, 8.8, '#334155', 'normal', 'left'));
    if (i < 2) {
      put(doc, arrow(`sr_ar_${i}`, x + cw, 237, x + cw + gap, 237, { srcId: `sr_card_${i}`, srcSide: 'right', tgtId: `sr_card_${i + 1}`, tgtSide: 'left', stroke: '#334155', sw: 2.2 }));
    }
  });

  const kpis = [
    { v: 'R² = 0,999', l: 'Linearidade' },
    { v: 'p < 0,001', l: 'Significância' },
    { v: 'n = 24', l: 'Amostras' },
    { v: '−42%', l: 'Redução de erro' }
  ];
  const kw = 204;
  const kg = 24;
  const kx0 = Math.round((W - (kw * 4 + kg * 3)) / 2);
  kpis.forEach((k, i) => {
    const x = kx0 + i * (kw + kg);
    put(doc, box(`sr_k_${i}`, k.l, 'roundedRect', x, 392, kw, 96, '#ffffff', '#cbd5e1', 1.4, 12));
    put(doc, txt(`sr_kv_${i}`, k.v, x + 10, 412, kw - 20, 16, '#0f766e', 'bold'));
    put(doc, txt(`sr_kl_${i}`, k.l, x + 10, 450, kw - 20, 8.5, '#64748b'));
  });
  return doc;
}

/* ============================================================
 * 4. Slide 16:9 — Metodologia Comparativa A vs. B
 * ============================================================ */
function buildSlideMethodComparison(): SceneGraph {
  const doc = docBase('Slide 16:9 — Comparativo A vs. B', 254, 143);
  const W = toCssPx(254, 'mm');
  put(doc, txt('mc_t', 'Comparação Metodológica: Padrão vs. Proposto', 40, 22, W - 80, 16, '#0f172a', 'bold'));
  put(doc, box('mc_a', 'Método Convencional', 'roundedRect', 44, 78, 408, 392, '#f8fafc', '#64748b', 1.8, 14));
  put(doc, box('mc_ah', 'Faixa A', 'roundedRect', 44, 78, 408, 46, '#475569', '#475569', 0, 12));
  put(doc, txt('mc_at', 'Método A — Convencional', 60, 91, 376, 12, '#ffffff', 'bold'));
  ['• Alto consumo de solventes orgânicos', '• Tempo de corrida: 25 min / amostra', '• Preparo manual em múltiplas etapas', '• Menor sensibilidade (LD elevado)'].forEach((line, i) => {
    put(doc, txt(`mc_al_${i}`, line, 74, 152 + i * 54, 348, 10, '#334155', 'normal', 'left'));
  });

  put(doc, box('mc_vs', 'VS', 'ellipse', W / 2 - 28, 246, 56, 56, '#0f766e', '#ffffff', 3, 28));
  put(doc, txt('mc_vst', 'VS', W / 2 - 28, 263, 56, 12, '#ffffff', 'bold'));

  put(doc, box('mc_b', 'Método Proposto', 'roundedRect', W - 452, 78, 408, 392, '#f0fdfa', '#0f766e', 2, 14));
  put(doc, box('mc_bh', 'Faixa B', 'roundedRect', W - 452, 78, 408, 46, '#0f766e', '#0f766e', 0, 12));
  put(doc, txt('mc_bt', 'Método B — Proposto (Otimizado)', W - 436, 91, 376, 12, '#ffffff', 'bold'));
  ['✓ Química verde (−60% de acetonitrila)', '✓ Tempo de corrida: 8 min / amostra', '✓ Filtração PTFE 0,22 µm padronizada', '✓ Linearidade R² = 0,9996 (ICH Q2)'].forEach((line, i) => {
    put(doc, txt(`mc_bl_${i}`, line, W - 422, 152 + i * 54, 348, 10, '#134e4a', 'bold', 'left'));
  });
  put(doc, txt('mc_ft', 'Conclusão: o Método B reduz custo operacional e aumenta o rendimento sem perda de exatidão.', 44, 492, W - 88, 9.5, '#0f766e', 'bold'));
  return doc;
}

/* ============================================================
 * 5. Pôster Científico IMRaD
 * ============================================================ */
function buildPosterImrad(): SceneGraph {
  const doc = docBase('Pôster Científico (IMRaD)', 210, 297);
  const W = toCssPx(210, 'mm');
  const H = toCssPx(297, 'mm');
  const m = 26;
  const g = 20;
  const cw = Math.round((W - m * 2 - g) / 2);
  put(doc, box('pi_hdr', 'Banner', 'roundedRect', m, m, W - m * 2, 126, '#0f766e', '#0f766e', 0, 12));
  put(doc, txt('pi_t', 'TÍTULO DO PÔSTER CIENTÍFICO EM DESTAQUE', m + 28, m + 24, W - m * 2 - 56, 16, '#ffffff', 'bold'));
  put(doc, txt('pi_a', 'Nome dos Autores · Departamento · Universidade · contato@instituicao.edu.br', m + 28, m + 76, W - m * 2 - 56, 9, '#ccfbf1'));

  const sections = [
    { x: m, y: 174, w: cw, h: 240, t: '1. Introdução', b: 'Contextualização, relevância científica e objetivos do trabalho.', c: '#0284c7' },
    { x: m + cw + g, y: 174, w: cw, h: 240, t: '2. Metodologia', b: 'Fluxograma experimental, materiais, reagentes e análise estatística.', c: '#0f766e' },
    { x: m, y: 434, w: W - m * 2, h: 360, t: '3. Resultados Principais (Inserir Gráficos e Figuras)', b: 'Área central de destaque para curvas, cromatogramas, microplacas ou microscopia.', c: '#7c3aed' },
    { x: m, y: 814, w: cw, h: 210, t: '4. Conclusões', b: 'Principais achados e aplicações futuras em tópicos objetivos.', c: '#047857' },
    { x: m + cw + g, y: 814, w: cw, h: 210, t: '5. Referências & Apoio', b: '[1] Autor et al. (2025)\nFinanciamento: CNPq / FAPESP / CAPES', c: '#475569' }
  ];
  sections.forEach((s, i) => {
    put(doc, box(`pi_s_${i}`, s.t, 'roundedRect', s.x, s.y, s.w, s.h, '#f8fafc', s.c, 1.8, 12));
    put(doc, box(`pi_sh_${i}`, 'Header', 'roundedRect', s.x, s.y, s.w, 34, s.c, s.c, 0, 8));
    put(doc, txt(`pi_st_${i}`, s.t, s.x + 14, s.y + 8, s.w - 28, 10, '#ffffff', 'bold', 'left'));
    put(doc, txt(`pi_sb_${i}`, s.b, s.x + 18, s.y + 62, s.w - 36, 9, '#334155', 'normal', 'left'));
  });
  put(doc, txt('pi_ft', 'Produzido no SciRender · Exportação vetorial pronta para gráfica (PDF / 300 DPI)', m, H - 48, W - m * 2, 8, '#64748b'));
  return doc;
}

/* ============================================================
 * 6. Mecanismo de Ação — Agonista / Antagonista GPCR
 * ============================================================ */
function buildMoaGpcrDrug(): SceneGraph {
  const doc = docBase('Mecanismo de Ação — Receptor GPCR', 180, 110);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(110, 'mm');
  doc.panels = [{ id: 'gp_p', label: 'A', x: 16, y: 16, width: W - 32, height: H - 32, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('gp_ext', 'Espaço Extracelular', 34, 28, 180, 8, '#64748b', 'bold', 'left'));
  put(doc, brush('gp_mem', 'Membrana Fosfolipídica', 'membrane', [{ x: 32, y: 152 }, { x: W - 32, y: 152 }], '#0369a1', '#bae6fd', 16));
  put(doc, txt('gp_cyt', 'Citosol', 34, 184, 100, 8, '#64748b', 'bold', 'left'));

  put(doc, box('gp_ago', 'Agonista', 'ellipse', 238, 42, 74, 34, '#dcfce7', '#15803d', 1.8, 17));
  put(doc, txt('gp_agot', 'Agonista', 238, 52, 74, 7.6, '#14532d', 'bold'));
  put(doc, box('gp_ant', 'Antagonista', 'roundedRect', 82, 42, 92, 34, '#fee2e2', '#be123c', 1.8, 8));
  put(doc, txt('gp_antt', 'Antagonista ⊣', 82, 52, 92, 7.6, '#881337', 'bold'));

  put(doc, box('gp_rec', 'Receptor GPCR 7TM', 'roundedRect', 230, 114, 90, 80, '#e0f2fe', '#0284c7', 2, 12));
  put(doc, txt('gp_rect', 'GPCR\n(7TM)', 230, 138, 90, 8.6, '#0c4a6e', 'bold'));

  put(doc, box('gp_g', 'Proteína Gαs', 'roundedRect', 222, 224, 106, 40, '#fef3c7', '#d97706', 1.6, 8));
  put(doc, txt('gp_gt', 'G_{αs}-GTP', 222, 236, 106, 8.2, '#92400e', 'bold'));
  put(doc, box('gp_ac', 'Adenilato Ciclase', 'roundedRect', 382, 132, 106, 56, '#ede9fe', '#7c3aed', 1.6, 10));
  put(doc, txt('gp_act', 'Adenilato\nCiclase', 382, 146, 106, 8, '#4c1d95', 'bold'));
  put(doc, box('gp_camp', 'AMPc', 'ellipse', 394, 226, 82, 38, '#f0fdfa', '#0f766e', 1.8, 19));
  put(doc, txt('gp_campt', '↑ AMPc', 394, 237, 82, 8.2, '#134e4a', 'bold'));
  put(doc, box('gp_pka', 'PKA', 'roundedRect', 526, 226, 98, 40, '#cffafe', '#0e7490', 1.8, 8));
  put(doc, txt('gp_pkat', 'Ativação PKA', 526, 238, 98, 8, '#155e75', 'bold'));
  put(doc, box('gp_eff', 'Resposta', 'roundedRect', 494, 304, 148, 48, '#dcfce7', '#047857', 1.8, 10));
  put(doc, txt('gp_efft', 'Efeito Celular /\nFarmacológico', 494, 315, 148, 8, '#065f46', 'bold'));

  put(doc, arrow('gp_a1', 275, 76, 275, 114, { srcId: 'gp_ago', srcSide: 'bottom', tgtId: 'gp_rec', tgtSide: 'top', stroke: '#15803d' }));
  put(doc, arrow('gp_a2', 174, 59, 230, 140, { srcId: 'gp_ant', srcSide: 'right', tgtId: 'gp_rec', tgtSide: 'left', stroke: '#be123c', endMarker: 'inhibitT', curveStyle: 'orthogonal' }));
  put(doc, arrow('gp_a3', 275, 194, 275, 224, { srcId: 'gp_rec', srcSide: 'bottom', tgtId: 'gp_g', tgtSide: 'top', stroke: '#0284c7' }));
  put(doc, arrow('gp_a4', 328, 244, 382, 160, { srcId: 'gp_g', srcSide: 'right', tgtId: 'gp_ac', tgtSide: 'left', stroke: '#d97706', curveStyle: 'orthogonal' }));
  put(doc, arrow('gp_a5', 435, 188, 435, 226, { srcId: 'gp_ac', srcSide: 'bottom', tgtId: 'gp_camp', tgtSide: 'top', stroke: '#7c3aed' }));
  put(doc, arrow('gp_a6', 476, 245, 526, 246, { srcId: 'gp_camp', srcSide: 'right', tgtId: 'gp_pka', tgtSide: 'left', stroke: '#0f766e' }));
  put(doc, arrow('gp_a7', 575, 266, 568, 304, { srcId: 'gp_pka', srcSide: 'bottom', tgtId: 'gp_eff', tgtSide: 'top', stroke: '#047857' }));
  put(doc, txt('gp_atp', 'ATP → AMPc + PP_{i}', 498, 196, 128, 7.2, '#64748b'));
  return doc;
}

/* ============================================================
 * 7. Inibição Enzimática (Competitiva vs. Não Competitiva)
 * ============================================================ */
function buildEnzymeInhibitionMoa(): SceneGraph {
  const doc = docBase('Inibição Enzimática', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  const m = 16;
  const g = 14;
  const pw = Math.round((W - m * 2 - g) / 2);
  const ph = H - m * 2;
  doc.panels = [
    { id: 'ei_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'ei_b', label: 'B', x: m + pw + g, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];
  put(doc, txt('ei_ta', 'Inibição Competitiva', m + 28, m + 12, pw - 40, 9.5, '#0f172a', 'bold', 'left'));
  put(doc, box('ei_e1', 'Enzima', 'roundedRect', m + 92, 134, 134, 96, '#e0f2fe', '#0284c7', 2, 24));
  put(doc, txt('ei_e1t', 'Enzima (E)\nSítio Ativo', m + 92, 166, 134, 8.2, '#0c4a6e', 'bold'));
  put(doc, box('ei_sub1', 'Substrato', 'ellipse', m + 42, 68, 86, 36, '#dcfce7', '#15803d', 1.6, 18));
  put(doc, txt('ei_sub1t', 'Substrato (S)', m + 42, 78, 86, 7.6, '#14532d', 'bold'));
  put(doc, box('ei_in1', 'Inibidor', 'roundedRect', m + 186, 68, 92, 36, '#fee2e2', '#be123c', 1.6, 8));
  put(doc, txt('ei_in1t', 'Inibidor (I)', m + 186, 78, 92, 7.6, '#881337', 'bold'));
  put(doc, arrow('ei_ar1', m + 85, 104, m + 132, 134, { srcId: 'ei_sub1', srcSide: 'bottom', tgtId: 'ei_e1', tgtSide: 'top', stroke: '#15803d' }));
  put(doc, arrow('ei_ar2', m + 232, 104, m + 186, 134, { srcId: 'ei_in1', srcSide: 'bottom', tgtId: 'ei_e1', tgtSide: 'top', stroke: '#be123c', endMarker: 'inhibitT' }));
  put(doc, box('ei_k1', 'Cinética 1', 'roundedRect', m + 36, 268, pw - 72, 64, '#ffffff', '#cbd5e1', 1.3, 8));
  put(doc, txt('ei_k1t', 'K_{m} aparente ↑ (aumenta)\nV_{max} inalterada', m + 44, 282, pw - 88, 8.2, '#0f172a', 'bold'));

  const bx = m + pw + g;
  put(doc, txt('ei_tb', 'Inibição Não Competitiva', bx + 28, m + 12, pw - 40, 9.5, '#0f172a', 'bold', 'left'));
  put(doc, box('ei_e2', 'Enzima Alostérica', 'roundedRect', bx + 92, 134, 134, 96, '#ede9fe', '#7c3aed', 2, 24));
  put(doc, txt('ei_e2t', 'Enzima (E)\nSítio Alostérico', bx + 92, 166, 134, 8.2, '#4c1d95', 'bold'));
  put(doc, box('ei_sub2', 'Substrato', 'ellipse', bx + 114, 68, 90, 36, '#dcfce7', '#15803d', 1.6, 18));
  put(doc, txt('ei_sub2t', 'Substrato (S)', bx + 114, 78, 90, 7.6, '#14532d', 'bold'));
  put(doc, box('ei_in2', 'Inibidor Alostérico', 'roundedRect', bx + 16, 164, 58, 36, '#fee2e2', '#be123c', 1.6, 8));
  put(doc, txt('ei_in2t', 'I', bx + 16, 174, 58, 8.4, '#881337', 'bold'));
  put(doc, arrow('ei_ar3', bx + 159, 104, bx + 159, 134, { srcId: 'ei_sub2', srcSide: 'bottom', tgtId: 'ei_e2', tgtSide: 'top', stroke: '#15803d' }));
  put(doc, arrow('ei_ar4', bx + 74, 182, bx + 92, 182, { srcId: 'ei_in2', srcSide: 'right', tgtId: 'ei_e2', tgtSide: 'left', stroke: '#be123c', endMarker: 'inhibitT' }));
  put(doc, box('ei_k2', 'Cinética 2', 'roundedRect', bx + 36, 268, pw - 72, 64, '#ffffff', '#cbd5e1', 1.3, 8));
  put(doc, txt('ei_k2t', 'K_{m} inalterada\nV_{max} aparente ↓ (reduz)', bx + 44, 282, pw - 88, 8.2, '#0f172a', 'bold'));
  return doc;
}

/* ============================================================
 * 8. Nanocarreador / Lipossoma em Entrega Direcionada
 * ============================================================ */
function buildNanoparticleDelivery(): SceneGraph {
  const doc = docBase('Entrega por Nanopartícula / Lipossoma', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  doc.panels = [{ id: 'nd_p', label: 'A', x: 16, y: 16, width: W - 32, height: H - 32, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('nd_hdr', 'Mecanismo de Liberação Direcionada (Lipossoma PEG-Ligante)', 36, 26, W - 72, 9.8, '#0f172a', 'bold'));
  put(doc, box('nd_np', 'Lipossoma', 'ellipse', 56, 128, 124, 124, '#e0f2fe', '#0284c7', 2.4, 62));
  put(doc, box('nd_core', 'Fármaco', 'ellipse', 82, 154, 72, 72, '#ccfbf1', '#0f766e', 1.6, 36));
  put(doc, txt('nd_npt', 'Fármaco\n(Ativo)', 82, 174, 72, 7.6, '#134e4a', 'bold'));
  put(doc, txt('nd_lbl1', 'Lipossoma\n(100 nm · PEG)', 48, 264, 140, 7.6, '#334155', 'bold'));

  put(doc, brush('nd_mem', 'Membrana Tumoral', 'membrane', [{ x: 318, y: 66 }, { x: 318, y: H - 42 }], '#475569', '#e2e8f0', 14));
  put(doc, box('nd_rec', 'Receptor Alvo', 'roundedRect', 300, 166, 38, 48, '#fef3c7', '#d97706', 1.8, 8));
  put(doc, txt('nd_rect', 'R', 300, 181, 38, 8.6, '#92400e', 'bold'));
  put(doc, arrow('nd_a1', 180, 190, 300, 190, { srcId: 'nd_np', srcSide: 'right', tgtId: 'nd_rec', tgtSide: 'left', stroke: '#0284c7', sw: 2 }));

  put(doc, box('nd_end', 'Endossomo', 'ellipse', 388, 144, 96, 92, '#ede9fe', '#7c3aed', 1.8, 48));
  put(doc, txt('nd_endt', 'Endocitose\npH 5,5', 388, 174, 96, 7.8, '#4c1d95', 'bold'));
  put(doc, arrow('nd_a2', 338, 190, 388, 190, { srcId: 'nd_rec', srcSide: 'right', tgtId: 'nd_end', tgtSide: 'left', stroke: '#7c3aed' }));

  put(doc, box('nd_rel', 'Liberação Citosólica', 'roundedRect', 524, 150, 118, 80, '#dcfce7', '#15803d', 1.8, 12));
  put(doc, txt('nd_relt', 'Escape &\nLiberação do\nFármaco', 524, 165, 118, 7.8, '#14532d', 'bold'));
  put(doc, arrow('nd_a3', 484, 190, 524, 190, { srcId: 'nd_end', srcSide: 'right', tgtId: 'nd_rel', tgtSide: 'left', stroke: '#15803d' }));
  put(doc, scaleBar('nd_sb', 562, H - 56, 56, '100 nm'));
  return doc;
}

/* ============================================================
 * 9. Glicólise (Via Metabólica)
 * ============================================================ */
function buildGlycolysisPathway(): SceneGraph {
  const doc = docBase('Via da Glicólise', 180, 115);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(115, 'mm');
  doc.panels = [{ id: 'gl_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('gl_hdr', 'Glicólise (Citosol) — Saldo: 2 Piruvato + 2 ATP + 2 NADH', 34, 24, W - 68, 9.6, '#0f172a', 'bold'));

  const nodes = [
    { id: 'gl_1', t: 'Glicose (6C)', sub: 'Hexoquinase · −1 ATP', x: 44, y: 74, f: '#dbeafe', c: '#1d4ed8' },
    { id: 'gl_2', t: 'G6P → F6P', sub: 'PFK-1 · −1 ATP', x: 204, y: 74, f: '#dbeafe', c: '#1d4ed8' },
    { id: 'gl_3', t: 'F1,6BP', sub: 'Aldolase (clivagem)', x: 364, y: 74, f: '#e0f2fe', c: '#0284c7' },
    { id: 'gl_4', t: '2× G3P (3C)', sub: 'GAPDH · +2 NADH', x: 524, y: 74, f: '#fef3c7', c: '#d97706' },
    { id: 'gl_5', t: '2× 1,3-BPG', sub: 'PGK · +2 ATP', x: 524, y: 202, f: '#dcfce7', c: '#15803d' },
    { id: 'gl_6', t: '2× PEP', sub: 'Piruvato quinase · +2 ATP', x: 364, y: 202, f: '#dcfce7', c: '#15803d' },
    { id: 'gl_7', t: '2× Piruvato', sub: '→ Acetil-CoA / Lactato', x: 204, y: 202, f: '#f0fdfa', c: '#0f766e' },
    { id: 'gl_8', t: 'Mitocôndria', sub: 'Ciclo de Krebs / CTE', x: 44, y: 202, f: '#fee2e2', c: '#be123c' }
  ];
  nodes.forEach((n) => {
    put(doc, box(n.id, n.t, 'roundedRect', n.x, n.y, 124, 58, n.f, n.c, 1.6, 10));
    put(doc, txt(`${n.id}_t`, n.t, n.x + 6, n.y + 12, 112, 8.2, '#0f172a', 'bold'));
    put(doc, txt(`${n.id}_s`, n.sub, n.x + 6, n.y + 34, 112, 6.8, '#475569'));
  });
  for (let i = 0; i < 3; i++) {
    put(doc, arrow(`gl_a${i}`, nodes[i]!.x + 124, 103, nodes[i + 1]!.x, 103, { srcId: nodes[i]!.id, srcSide: 'right', tgtId: nodes[i + 1]!.id, tgtSide: 'left', stroke: '#334155' }));
  }
  put(doc, arrow('gl_a3', 586, 132, 586, 202, { srcId: 'gl_4', srcSide: 'bottom', tgtId: 'gl_5', tgtSide: 'top', stroke: '#d97706' }));
  for (let i = 4; i < 7; i++) {
    put(doc, arrow(`gl_a${i}`, nodes[i]!.x, 231, nodes[i + 1]!.x + 124, 231, { srcId: nodes[i]!.id, srcSide: 'left', tgtId: nodes[i + 1]!.id, tgtSide: 'right', stroke: '#047857' }));
  }
  put(doc, box('gl_sum', 'Resumo Energético', 'roundedRect', 100, 306, W - 200, 62, '#ffffff', '#0f766e', 1.4, 10));
  put(doc, txt('gl_sumt', 'Fase de Investimento (−2 ATP)  ·  Fase de Retorno (+4 ATP, +2 NADH)  ·  Saldo: +2 ATP', 112, 326, W - 224, 8.2, '#134e4a', 'bold'));
  return doc;
}

/* ============================================================
 * 10. Ciclo de Krebs (Ácido Cítrico)
 * ============================================================ */
function buildKrebsCycle(): SceneGraph {
  const doc = docBase('Ciclo de Krebs (Ácido Cítrico)', 180, 115);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(115, 'mm');
  doc.panels = [{ id: 'kr_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('kr_hdr', 'Ciclo de Krebs — Matriz Mitocondrial (por volta)', 34, 22, W - 68, 9.6, '#0f172a', 'bold'));
  put(doc, box('kr_ring', 'Ciclo', 'ellipse', 210, 74, 260, 260, '#fff7ed', '#ea580c', 2.2, 130, 'dashed'));
  put(doc, txt('kr_mid', 'Ciclo do\nÁcido Cítrico\n\n3 NADH · 1 FADH_{2}\n1 GTP · 2 CO_{2}', 258, 152, 164, 8.4, '#9a3412', 'bold'));

  const pts = [
    { id: 'kr_1', t: 'Acetil-CoA (2C)', x: 274, y: 50, f: '#fef3c7', c: '#d97706' },
    { id: 'kr_2', t: 'Citrato (6C)', x: 422, y: 112, f: '#ffedd5', c: '#ea580c' },
    { id: 'kr_3', t: 'α-Cetoglutarato', x: 428, y: 238, f: '#fee2e2', c: '#be123c' },
    { id: 'kr_4', t: 'Succinil-CoA', x: 276, y: 316, f: '#f3e8ff', c: '#7c3aed' },
    { id: 'kr_5', t: 'Fumarato / Malato', x: 112, y: 238, f: '#dbeafe', c: '#0284c7' },
    { id: 'kr_6', t: 'Oxaloacetato (4C)', x: 112, y: 112, f: '#dcfce7', c: '#15803d' }
  ];
  pts.forEach((p) => {
    put(doc, box(p.id, p.t, 'roundedRect', p.x, p.y, 132, 38, p.f, p.c, 1.6, 10));
    put(doc, txt(`${p.id}_t`, p.t, p.x + 6, p.y + 10, 120, 7.6, '#0f172a', 'bold'));
  });
  put(doc, txt('kr_co2', '−2 CO_{2}', 548, 184, 78, 7.6, '#be123c', 'bold'));
  put(doc, txt('kr_nadh', '+3 NADH\n+1 FADH_{2}', 26, 182, 78, 7.4, '#0f766e', 'bold'));
  return doc;
}

/* ============================================================
 * 11. Sinapse Química & Neurotransmissão
 * ============================================================ */
function buildChemicalSynapse(): SceneGraph {
  const doc = docBase('Sinapse Química & Neurotransmissão', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  doc.panels = [{ id: 'sy_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('sy_hdr', 'Transmissão Sináptica Química (Ca^{2+} dependente)', 34, 24, W - 68, 9.6, '#0f172a', 'bold'));
  put(doc, box('sy_pre', 'Terminal Pré-sináptico', 'roundedRect', 190, 56, 300, 126, '#e0f2fe', '#0284c7', 2, 48));
  put(doc, txt('sy_pret', 'Neurônio Pré-sináptico', 210, 68, 260, 8.2, '#0c4a6e', 'bold'));
  [260, 320, 380].forEach((x, i) => {
    put(doc, box(`sy_v${i}`, 'Vesícula', 'ellipse', x, 114, 34, 34, '#fef08a', '#ca8a04', 1.4, 17));
  });
  put(doc, box('sy_ca', 'Canal Ca^{2+}', 'roundedRect', 182, 116, 40, 34, '#dcfce7', '#15803d', 1.6, 6));
  put(doc, txt('sy_cat', 'Ca^{2+}', 182, 125, 40, 7.2, '#14532d', 'bold'));
  put(doc, txt('sy_cleft', 'Fenda Sináptica (Neurotransmissores)', 190, 200, 300, 7.4, '#64748b', 'bold'));
  put(doc, box('sy_post', 'Pós-sináptico', 'roundedRect', 190, 238, 300, 112, '#f0fdfa', '#0f766e', 2, 24));
  put(doc, txt('sy_postt', 'Neurônio Pós-sináptico\n(Despolarização / EPSP)', 210, 286, 260, 8.2, '#134e4a', 'bold'));
  [254, 322, 390].forEach((x, i) => {
    put(doc, box(`sy_r${i}`, 'Receptor', 'roundedRect', x, 224, 36, 26, '#ede9fe', '#7c3aed', 1.5, 6));
  });
  put(doc, arrow('sy_a1', 277, 148, 272, 224, { stroke: '#ca8a04', strokeStyle: 'dashed' }));
  put(doc, arrow('sy_a2', 337, 148, 340, 224, { stroke: '#ca8a04', strokeStyle: 'dashed' }));
  put(doc, arrow('sy_a3', 397, 148, 408, 224, { stroke: '#ca8a04', strokeStyle: 'dashed' }));
  put(doc, txt('sy_n1', '1. Potencial de ação\nabre canais Ca^{2+}', 28, 112, 140, 7.4, '#334155', 'normal', 'right'));
  put(doc, txt('sy_n2', '2. Exocitose\nna fenda', 512, 152, 130, 7.4, '#334155', 'normal', 'left'));
  put(doc, txt('sy_n3', '3. Ligação aos\nreceptores → sinal', 512, 264, 130, 7.4, '#334155', 'normal', 'left'));
  return doc;
}

/* ============================================================
 * 12. LC-MS/MS — Proteômica & Metabolômica
 * ============================================================ */
function buildLcmsOmicsWorkflow(): SceneGraph {
  const doc = docBase('Fluxo LC-MS/MS (Ômicas)', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  const m = 16;
  const g = 14;
  const pw = Math.round((W - m * 2 - g * 2) / 3);
  const ph = H - m * 2;
  doc.panels = [
    { id: 'lm_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'lm_b', label: 'B', x: m + pw + g, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'lm_c', label: 'C', x: m + (pw + g) * 2, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];
  put(doc, txt('lm_ta', '1. Preparo de Amostra', m + 22, m + 12, pw - 30, 8.6, '#0f172a', 'bold', 'left'));
  ['Extração / Lise', 'Digestão Tripsina', 'Dessalinização (SPE)'].forEach((s, i) => {
    put(doc, box(`lm_a${i}`, s, 'roundedRect', m + 24, 86 + i * 78, pw - 48, 48, '#f0f9ff', '#0284c7', 1.5, 8));
    put(doc, txt(`lm_at${i}`, s, m + 30, 102 + i * 78, pw - 60, 7.6, '#0c4a6e', 'bold'));
    if (i < 2) put(doc, arrow(`lm_aa${i}`, m + pw / 2, 134 + i * 78, m + pw / 2, 164 + i * 78, { srcId: `lm_a${i}`, srcSide: 'bottom', tgtId: `lm_a${i + 1}`, tgtSide: 'top', stroke: '#0284c7' }));
  });
  const bx = m + pw + g;
  put(doc, txt('lm_tb', '2. Separação & MS/MS', bx + 22, m + 12, pw - 30, 8.6, '#0f172a', 'bold', 'left'));
  ['UHPLC (C18)', 'Ionização ESI (+/−)', 'Orbitrap / timsTOF'].forEach((s, i) => {
    put(doc, box(`lm_b${i}`, s, 'roundedRect', bx + 24, 86 + i * 78, pw - 48, 48, '#f0fdfa', '#0f766e', 1.5, 8));
    put(doc, txt(`lm_bt${i}`, s, bx + 30, 102 + i * 78, pw - 60, 7.6, '#134e4a', 'bold'));
    if (i < 2) put(doc, arrow(`lm_ba${i}`, bx + pw / 2, 134 + i * 78, bx + pw / 2, 164 + i * 78, { srcId: `lm_b${i}`, srcSide: 'bottom', tgtId: `lm_b${i + 1}`, tgtSide: 'top', stroke: '#0f766e' }));
  });
  const cx = m + (pw + g) * 2;
  put(doc, txt('lm_tc', '3. Bioinformática', cx + 22, m + 12, pw - 30, 8.6, '#0f172a', 'bold', 'left'));
  ['Espectros m/z (DDA/DIA)', 'Busca em Banco (FDR 1%)', 'Vias & Estatística'].forEach((s, i) => {
    put(doc, box(`lm_c${i}`, s, 'roundedRect', cx + 24, 86 + i * 78, pw - 48, 48, '#faf5ff', '#7c3aed', 1.5, 8));
    put(doc, txt(`lm_ct${i}`, s, cx + 30, 102 + i * 78, pw - 60, 7.4, '#4c1d95', 'bold'));
    if (i < 2) put(doc, arrow(`lm_ca${i}`, cx + pw / 2, 134 + i * 78, cx + pw / 2, 164 + i * 78, { srcId: `lm_c${i}`, srcSide: 'bottom', tgtId: `lm_c${i + 1}`, tgtSide: 'top', stroke: '#7c3aed' }));
  });
  put(doc, arrow('lm_link1', m + pw - 24, 266, bx + 24, 110, { srcId: 'lm_a2', srcSide: 'right', tgtId: 'lm_b0', tgtSide: 'left', stroke: '#475569', curveStyle: 'orthogonal' }));
  put(doc, arrow('lm_link2', bx + pw - 24, 266, cx + 24, 110, { srcId: 'lm_b2', srcSide: 'right', tgtId: 'lm_c0', tgtSide: 'left', stroke: '#475569', curveStyle: 'orthogonal' }));
  return doc;
}

/* ============================================================
 * 13. Titulação Ácido-Base & UV-Vis
 * ============================================================ */
function buildUvVisTitration(): SceneGraph {
  const doc = docBase('Titulação & Espectrofotometria UV-Vis', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  const m = 16;
  const g = 14;
  const pw = Math.round((W - m * 2 - g) / 2);
  const ph = H - m * 2;
  doc.panels = [
    { id: 'uv_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'uv_b', label: 'B', x: m + pw + g, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];
  put(doc, txt('uv_ta', 'Titulação Ácido-Base', m + 26, m + 12, pw - 40, 9.2, '#0f172a', 'bold', 'left'));
  put(doc, box('uv_bur', 'Bureta', 'roundedRect', m + pw / 2 - 14, 62, 28, 128, '#e0f2fe', '#0284c7', 1.6, 4));
  put(doc, txt('uv_burt', 'Titulante\n(NaOH)', m + pw / 2 + 24, 96, 86, 7.2, '#0c4a6e', 'normal', 'left'));
  put(doc, box('uv_erl', 'Erlenmeyer', 'roundedRect', m + pw / 2 - 42, 212, 84, 72, '#fce7f3', '#db2777', 1.8, 16));
  put(doc, txt('uv_erlt', 'Analito +\nIndicador', m + pw / 2 - 36, 234, 72, 7.2, '#9d174d', 'bold'));
  put(doc, arrow('uv_drop', m + pw / 2, 190, m + pw / 2, 212, { srcId: 'uv_bur', srcSide: 'bottom', tgtId: 'uv_erl', tgtSide: 'top', stroke: '#0284c7' }));
  put(doc, txt('uv_eq', 'Ponto de equivalência: n(H^{+}) = n(OH^{−})', m + 20, 306, pw - 40, 7.6, '#334155', 'bold'));

  const bx = m + pw + g;
  put(doc, txt('uv_tb', 'Lei de Beer-Lambert (UV-Vis)', bx + 26, m + 12, pw - 40, 9.2, '#0f172a', 'bold', 'left'));
  put(doc, box('uv_src', 'Fonte UV-Vis', 'roundedRect', bx + 22, 134, 62, 56, '#fef3c7', '#d97706', 1.6, 8));
  put(doc, txt('uv_srct', 'Lâmpada\nλ', bx + 24, 148, 58, 7.2, '#92400e', 'bold'));
  put(doc, box('uv_cuv', 'Cubeta', 'roundedRect', bx + 126, 128, 46, 68, '#ccfbf1', '#0f766e', 1.8, 4));
  put(doc, txt('uv_cuvt', 'b = 1 cm', bx + 114, 206, 70, 7, '#0f766e', 'bold'));
  put(doc, box('uv_det', 'Detector', 'roundedRect', bx + 214, 134, 66, 56, '#ede9fe', '#7c3aed', 1.6, 8));
  put(doc, txt('uv_dett', 'Detector\nAbs', bx + 216, 148, 62, 7.2, '#4c1d95', 'bold'));
  put(doc, arrow('uv_l1', bx + 84, 162, bx + 126, 162, { srcId: 'uv_src', srcSide: 'right', tgtId: 'uv_cuv', tgtSide: 'left', stroke: '#d97706', sw: 2.2 }));
  put(doc, arrow('uv_l2', bx + 172, 162, bx + 214, 162, { srcId: 'uv_cuv', srcSide: 'right', tgtId: 'uv_det', tgtSide: 'left', stroke: '#7c3aed', sw: 2.2 }));
  put(doc, box('uv_fm', 'Fórmula', 'roundedRect', bx + 44, 266, pw - 88, 54, '#ffffff', '#0f766e', 1.4, 8));
  put(doc, txt('uv_fmt', 'A = ε · b · c   (A = log_{10}(I_{0}/I))', bx + 52, 283, pw - 104, 8.8, '#0f766e', 'bold'));
  return doc;
}

/* ============================================================
 * 14. Edição Gênica CRISPR-Cas9
 * ============================================================ */
function buildCrisprCas9Protocol(): SceneGraph {
  const doc = docBase('Edição Gênica CRISPR-Cas9', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  doc.panels = [{ id: 'cr_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('cr_hdr', 'Mecanismo de Edição Gênica CRISPR-Cas9', 34, 24, W - 68, 9.8, '#0f172a', 'bold'));
  put(doc, brush('cr_dna', 'DNA Dupla Hélice', 'dna', [{ x: 46, y: 132 }, { x: W - 46, y: 132 }], '#1d4ed8', '#bfdbfe', 16));
  put(doc, box('cr_cas', 'Complexo Cas9', 'ellipse', 236, 78, 178, 108, '#ccfbf1', '#0f766e', 2, 54));
  put(doc, txt('cr_cast', 'Cas9 + sgRNA\n(Reconhecimento PAM 5′-NGG)', 248, 114, 154, 7.6, '#134e4a', 'bold'));
  put(doc, box('cr_cut', 'Clivagem DSB', 'roundedRect', 474, 110, 114, 44, '#fee2e2', '#be123c', 1.6, 8));
  put(doc, txt('cr_cutt', 'Quebra dupla\n(DSB)', 474, 120, 114, 7.4, '#881337', 'bold'));
  put(doc, arrow('cr_a0', 414, 132, 474, 132, { srcId: 'cr_cas', srcSide: 'right', tgtId: 'cr_cut', tgtSide: 'left', stroke: '#be123c' }));

  put(doc, box('cr_nhej', 'NHEJ', 'roundedRect', 132, 242, 210, 92, '#fef3c7', '#d97706', 1.8, 10));
  put(doc, txt('cr_nhejt', 'Via NHEJ (Propensa a erro)\nInserções / Deleções (indels)\n→ Nocaute Gênico (Knockout)', 142, 258, 190, 7.8, '#92400e', 'bold'));

  put(doc, box('cr_hdr2', 'HDR', 'roundedRect', 382, 242, 210, 92, '#dcfce7', '#15803d', 1.8, 10));
  put(doc, txt('cr_hdr2t', 'Via HDR (+ DNA molde)\nReparo direcionado preciso\n→ Inserção (Knock-in)', 392, 258, 190, 7.8, '#14532d', 'bold'));

  put(doc, arrow('cr_a1', 531, 154, 237, 242, { srcId: 'cr_cut', srcSide: 'bottom', tgtId: 'cr_nhej', tgtSide: 'top', stroke: '#d97706', curveStyle: 'orthogonal' }));
  put(doc, arrow('cr_a2', 531, 154, 487, 242, { srcId: 'cr_cut', srcSide: 'bottom', tgtId: 'cr_hdr2', tgtSide: 'top', stroke: '#15803d', curveStyle: 'orthogonal' }));
  return doc;
}

/* ============================================================
 * 15. Extração Líquido-Líquido & Filtração (SPE)
 * ============================================================ */
function buildSamplePrepSpe(): SceneGraph {
  const doc = docBase('Preparo de Amostra — SPE & Filtração', 180, 95);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(95, 'mm');
  doc.panels = [{ id: 'sp_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('sp_hdr', 'Protocolo SPE & Filtração em Seringa Pré-HPLC', 34, 26, W - 68, 9.8, '#0f172a', 'bold'));
  const steps = [
    { t: '1. Condicionamento', s: 'MeOH + H_{2}O\nAtiva fase C18', f: '#e0f2fe', c: '#0284c7' },
    { t: '2. Carregamento', s: 'Aplicação lenta\n(1 mL/min)', f: '#f0fdfa', c: '#0f766e' },
    { t: '3. Lavagem', s: 'Remove interferentes\npolares da matriz', f: '#fef3c7', c: '#d97706' },
    { t: '4. Eluição', s: 'ACN / MeOH\nRecupera analito', f: '#ede9fe', c: '#7c3aed' },
    { t: '5. Filtração', s: 'PTFE 0,22 µm\n→ Vial âmbar', f: '#dcfce7', c: '#15803d' }
  ];
  const cw = 108;
  const gap = 18;
  const sx = Math.round((W - (cw * 5 + gap * 4)) / 2);
  steps.forEach((st, i) => {
    const x = sx + i * (cw + gap);
    put(doc, box(`sp_c_${i}`, st.t, 'roundedRect', x, 118, cw, 128, st.f, st.c, 1.6, 12));
    put(doc, txt(`sp_t_${i}`, st.t, x + 6, 140, cw - 12, 7.6, '#0f172a', 'bold'));
    put(doc, txt(`sp_s_${i}`, st.s, x + 6, 180, cw - 12, 7.2, '#475569'));
    if (i < steps.length - 1) {
      put(doc, arrow(`sp_a_${i}`, x + cw, 182, x + cw + gap, 182, { srcId: `sp_c_${i}`, srcSide: 'right', tgtId: `sp_c_${i + 1}`, tgtSide: 'left', stroke: '#334155' }));
    }
  });
  put(doc, txt('sp_note', 'Dica técnica: evite membrana de Nylon com acetonitrila ou pH extremo para prevenir picos fantasmas.', sx, 282, cw * 5 + gap * 4, 7.6, '#0f766e', 'bold'));
  return doc;
}

/* ============================================================
 * 16. Microdiluição em Caldo (IC50 / MIC — 96 poços)
 * ============================================================ */
function buildMicIc50Assay(): SceneGraph {
  const doc = docBase('Ensaio MIC / IC₅₀ (Placa 96 Poços)', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  doc.panels = [{ id: 'mi_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('mi_hdr', 'Microdiluição Seriada 1:2 — Placa de 96 Poços (CLSI / IC_{50})', 34, 24, W - 68, 9.6, '#0f172a', 'bold'));
  put(doc, box('mi_plate', 'Placa 96 Poços', 'roundedRect', 52, 74, 412, 248, '#ffffff', '#334155', 1.8, 12));
  const cols = 12;
  const rows = 6;
  const pitch = 30;
  for (let r = 0; r < rows; r++) {
    put(doc, txt(`mi_rl_${r}`, String.fromCharCode(65 + r), 62, 102 + r * pitch, 16, 6.8, '#64748b', 'bold'));
    for (let c = 0; c < cols; c++) {
      const isCtrl = c === 10;
      const isBlk = c === 11;
      const fill = isCtrl ? '#16a34a' : isBlk ? '#e2e8f0' : r < 2 ? '#0f766e' : r < 4 ? '#0284c7' : '#7c3aed';
      const op = isCtrl ? 0.9 : isBlk ? 0.8 : Math.max(0.18, 1 - c * 0.085);
      const cell = box(`mi_w_${r}_${c}`, `Poço`, 'ellipse', 86 + c * pitch, 100 + r * pitch, 21, 21, fill, '#1e293b', 0.8, 11);
      cell.opacity = op;
      put(doc, cell);
    }
  }
  put(doc, txt('mi_d1', '← Maior conc.     Diluição 1:2     Menor conc. →', 86, 79, 300, 7, '#475569', 'bold'));
  put(doc, box('mi_leg', 'Legenda', 'roundedRect', 488, 74, 152, 248, '#ffffff', '#cbd5e1', 1.4, 10));
  put(doc, txt('mi_lt', 'Condições', 500, 92, 128, 8.6, '#0f172a', 'bold', 'left'));
  [
    { c: '#0f766e', l: 'Fármaco 1 (A–B)' },
    { c: '#0284c7', l: 'Fármaco 2 (C–D)' },
    { c: '#7c3aed', l: 'Fármaco 3 (E–F)' },
    { c: '#16a34a', l: 'C+ Crescimento' },
    { c: '#e2e8f0', l: 'C− Estéril' }
  ].forEach((it, i) => {
    put(doc, box(`mi_lc_${i}`, it.l, 'ellipse', 504, 126 + i * 34, 14, 14, it.c, '#1e293b', 0.9, 7));
    put(doc, txt(`mi_ll_${i}`, it.l, 524, 125 + i * 34, 108, 7.2, '#334155', 'normal', 'left'));
  });
  return doc;
}

/* ============================================================
 * 17. Citometria de Fluxo (Quadrantes Q1–Q4)
 * ============================================================ */
function buildFlowCytometryAssay(): SceneGraph {
  const doc = docBase('Citometria de Fluxo (Anexina V / PI)', 180, 105);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(105, 'mm');
  const m = 16;
  const g = 14;
  const pw = Math.round((W - m * 2 - g) / 2);
  const ph = H - m * 2;
  doc.panels = [
    { id: 'fc_a', label: 'A', x: m, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'fc_b', label: 'B', x: m + pw + g, y: m, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];
  put(doc, txt('fc_ta', 'Fluxo de Marcação & Aquisição', m + 24, m + 12, pw - 36, 8.8, '#0f172a', 'bold', 'left'));
  ['Suspensão celular (1×10^{6})', 'Marcação Anexina V-FITC + PI', 'Laser 488 nm · Gating FSC/SSC'].forEach((s, i) => {
    put(doc, box(`fc_s${i}`, s, 'roundedRect', m + 36, 78 + i * 82, pw - 72, 50, '#f0fdfa', '#0f766e', 1.6, 10));
    put(doc, txt(`fc_st${i}`, s, m + 42, 95 + i * 82, pw - 84, 7.6, '#134e4a', 'bold'));
    if (i < 2) put(doc, arrow(`fc_ar${i}`, m + pw / 2, 128 + i * 82, m + pw / 2, 160 + i * 82, { srcId: `fc_s${i}`, srcSide: 'bottom', tgtId: `fc_s${i + 1}`, tgtSide: 'top', stroke: '#0f766e' }));
  });
  const bx = m + pw + g;
  put(doc, txt('fc_tb', 'Dot-Plot de Quadrantes', bx + 24, m + 12, pw - 36, 8.8, '#0f172a', 'bold', 'left'));
  const qx = bx + 54;
  const qy = 74;
  const qw = 108;
  const qh = 108;
  put(doc, box('fc_q1', 'Q1 Necrose', 'rect', qx, qy, qw, qh, '#fee2e2', '#334155', 1.2, 0));
  put(doc, txt('fc_q1t', 'Q1\nNecrose', qx + 8, qy + 34, qw - 16, 7.6, '#991b1b', 'bold'));
  put(doc, box('fc_q2', 'Q2 Apoptose tardia', 'rect', qx + qw, qy, qw, qh, '#ffedd5', '#334155', 1.2, 0));
  put(doc, txt('fc_q2t', 'Q2\nApoptose\ntardia', qx + qw + 8, qy + 28, qw - 16, 7.4, '#9a3412', 'bold'));
  put(doc, box('fc_q3', 'Q3 Viáveis', 'rect', qx, qy + qh, qw, qh, '#dcfce7', '#334155', 1.2, 0));
  put(doc, txt('fc_q3t', 'Q3\nViáveis\n(Anx−/PI−)', qx + 8, qy + qh + 26, qw - 16, 7.4, '#14532d', 'bold'));
  put(doc, box('fc_q4', 'Q4 Apoptose inicial', 'rect', qx + qw, qy + qh, qw, qh, '#fef9c3', '#334155', 1.2, 0));
  put(doc, txt('fc_q4t', 'Q4\nApoptose\ninicial', qx + qw + 8, qy + qh + 28, qw - 16, 7.4, '#854d0e', 'bold'));
  put(doc, txt('fc_xl', 'Anexina V-FITC (log)', qx, qy + qh * 2 + 12, qw * 2, 7.8, '#0f172a', 'bold'));
  put(doc, txt('fc_yl', 'PI', qx - 36, qy + qh - 10, 30, 8, '#0f172a', 'bold'));
  return doc;
}

/* ============================================================
 * 18. Dogma Central da Biologia Molecular
 * ============================================================ */
function buildCentralDogma(): SceneGraph {
  const doc = docBase('Dogma Central (DNA → RNA → Proteína)', 180, 100);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(100, 'mm');
  doc.panels = [{ id: 'cd_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('cd_hdr', 'Fluxo da Informação Genética (Dogma Central)', 34, 24, W - 68, 10, '#0f172a', 'bold'));

  put(doc, box('cd_c1', 'DNA', 'roundedRect', 42, 86, 174, 178, '#eff6ff', '#1d4ed8', 1.8, 14));
  put(doc, brush('cd_dna', 'DNA Dupla Hélice', 'dna', [{ x: 64, y: 158 }, { x: 194, y: 158 }], '#1d4ed8', '#93c5fd', 14));
  put(doc, txt('cd_t1', 'DNA (Dupla fita)\nNúcleo celular', 52, 206, 154, 8, '#1e3a8a', 'bold'));

  put(doc, box('cd_c2', 'mRNA', 'roundedRect', 252, 86, 174, 178, '#fff7ed', '#ea580c', 1.8, 14));
  put(doc, brush('cd_rna', 'mRNA', 'rna', [{ x: 274, y: 158 }, { x: 404, y: 158 }], '#ea580c', '#fed7aa', 14));
  put(doc, txt('cd_t2', 'mRNA (Fita simples)\nSplicing → Citosol', 262, 206, 154, 8, '#9a3412', 'bold'));

  put(doc, box('cd_c3', 'Proteína', 'roundedRect', 462, 86, 174, 178, '#f0fdfa', '#0f766e', 1.8, 14));
  put(doc, brush('cd_ch', 'Cadeia Polipeptídica', 'chain', [{ x: 486, y: 158 }, { x: 612, y: 158 }], '#0f766e', '#99f6e4', 18));
  put(doc, txt('cd_t3', 'Proteína Funcional\nRibossomo · Dobramento', 472, 206, 154, 8, '#134e4a', 'bold'));

  put(doc, arrow('cd_a1', 216, 175, 252, 175, { srcId: 'cd_c1', srcSide: 'right', tgtId: 'cd_c2', tgtSide: 'left', stroke: '#1d4ed8', sw: 2.2 }));
  put(doc, txt('cd_l1', 'Transcrição', 202, 148, 66, 6.8, '#1d4ed8', 'bold'));
  put(doc, arrow('cd_a2', 426, 175, 462, 175, { srcId: 'cd_c2', srcSide: 'right', tgtId: 'cd_c3', tgtSide: 'left', stroke: '#ea580c', sw: 2.2 }));
  put(doc, txt('cd_l2', 'Tradução', 412, 148, 66, 6.8, '#ea580c', 'bold'));
  put(doc, txt('cd_rep', 'Replicação semiconservativa (DNA polimerase)', 42, 292, 174, 6.8, '#1d4ed8'));
  return doc;
}

/* ============================================================
 * 19. Revisão Sistemática PRISMA 2020 (Editável)
 * ============================================================ */
function buildPrismaFlowchart(): SceneGraph {
  const doc = docBase('Fluxograma PRISMA 2020', 180, 130);
  const W = toCssPx(180, 'mm');
  doc.panels = [{ id: 'pr_p', label: 'A', x: 14, y: 14, width: W - 28, height: toCssPx(130, 'mm') - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('pr_hdr', 'Fluxograma PRISMA 2020 — Seleção de Estudos', 36, 22, W - 72, 9.8, '#0f172a', 'bold'));

  const mainCol = [
    { id: 'pr_1', t: 'Identificação\nRegistros em bases (n = 1.240)\nPubMed · Scopus · Web of Science', y: 60, h: 66, f: '#e0f2fe', c: '#0284c7' },
    { id: 'pr_2', t: 'Triagem (Título e Resumo)\nRegistros avaliados (n = 890)', y: 158, h: 56, f: '#f0fdfa', c: '#0f766e' },
    { id: 'pr_3', t: 'Elegibilidade (Texto Completo)\nArtigos avaliados (n = 142)', y: 248, h: 56, f: '#ede9fe', c: '#7c3aed' },
    { id: 'pr_4', t: 'Estudos Incluídos na Revisão\nSíntese qualitativa / meta-análise (n = 28)', y: 342, h: 62, f: '#dcfce7', c: '#15803d' }
  ];
  mainCol.forEach((b, i) => {
    put(doc, box(b.id, b.t.split('\n')[0]!, 'roundedRect', 72, b.y, 266, b.h, b.f, b.c, 1.7, 10));
    put(doc, txt(`${b.id}_t`, b.t, 82, b.y + 10, 246, 7.6, '#0f172a', 'bold'));
    if (i < mainCol.length - 1) {
      put(doc, arrow(`pr_a${i}`, 205, b.y + b.h, 205, mainCol[i + 1]!.y, { srcId: b.id, srcSide: 'bottom', tgtId: mainCol[i + 1]!.id, tgtSide: 'top', stroke: '#334155' }));
    }
  });

  const excl = [
    { id: 'pr_e1', t: 'Duplicatas removidas\n(n = 350)', y: 66, h: 54 },
    { id: 'pr_e2', t: 'Excluídos na triagem\n(n = 748)', y: 158, h: 56 },
    { id: 'pr_e3', t: 'Excluídos com justificativa\n• Outro desfecho (n = 68)\n• Sem grupo controle (n = 46)', y: 244, h: 66 }
  ];
  excl.forEach((e, i) => {
    put(doc, box(e.id, e.t.split('\n')[0]!, 'roundedRect', 388, e.y, 224, e.h, '#fee2e2', '#be123c', 1.4, 10));
    put(doc, txt(`${e.id}_t`, e.t, 398, e.y + 10, 204, 7.4, '#881337', 'normal'));
    put(doc, arrow(`pr_ae${i}`, 338, mainCol[i]!.y + mainCol[i]!.h / 2, 388, e.y + e.h / 2, { srcId: mainCol[i]!.id, srcSide: 'right', tgtId: e.id, tgtSide: 'left', stroke: '#be123c' }));
  });
  return doc;
}

/* ============================================================
 * 20. Árvore de Decisão Estatística
 * ============================================================ */
function buildStatsDecisionTree(): SceneGraph {
  const doc = docBase('Árvore de Decisão Estatística', 180, 115);
  const W = toCssPx(180, 'mm');
  const H = toCssPx(115, 'mm');
  doc.panels = [{ id: 'st_p', label: 'A', x: 14, y: 14, width: W - 28, height: H - 28, locked: false, backgroundColor: '#f8fafc' }];
  put(doc, txt('st_hdr', 'Guia Rápido: Escolha do Teste Estatístico', 34, 24, W - 68, 9.8, '#0f172a', 'bold'));

  put(doc, box('st_q0', 'Normalidade?', 'roundedRect', 214, 62, 252, 48, '#e0f2fe', '#0284c7', 1.8, 12));
  put(doc, txt('st_q0t', 'Distribuição normal (Shapiro-Wilk)?', 222, 77, 236, 8, '#0c4a6e', 'bold'));

  put(doc, box('st_p1', 'Paramétricos', 'roundedRect', 48, 152, 260, 40, '#dcfce7', '#15803d', 1.8, 10));
  put(doc, txt('st_p1t', 'SIM → Testes Paramétricos', 56, 163, 244, 8, '#14532d', 'bold'));

  put(doc, box('st_np1', 'Não paramétricos', 'roundedRect', 372, 152, 260, 40, '#fef3c7', '#d97706', 1.8, 10));
  put(doc, txt('st_np1t', 'NÃO → Não Paramétricos', 380, 163, 244, 8, '#92400e', 'bold'));

  put(doc, arrow('st_a1', 280, 110, 178, 152, { srcId: 'st_q0', srcSide: 'bottom', tgtId: 'st_p1', tgtSide: 'top', stroke: '#15803d', curveStyle: 'orthogonal' }));
  put(doc, arrow('st_a2', 400, 110, 502, 152, { srcId: 'st_q0', srcSide: 'bottom', tgtId: 'st_np1', tgtSide: 'top', stroke: '#d97706', curveStyle: 'orthogonal' }));

  const leaves = [
    { id: 'st_l1', x: 48, t: '2 grupos indep.\nTeste t (Student/Welch)', f: '#f0fdfa', c: '#0f766e' },
    { id: 'st_l2', x: 186, t: '≥ 3 grupos\nANOVA + Tukey', f: '#f0fdfa', c: '#0f766e' },
    { id: 'st_l3', x: 372, t: '2 grupos indep.\nMann-Whitney U', f: '#fffbeb', c: '#b45309' },
    { id: 'st_l4', x: 510, t: '≥ 3 grupos\nKruskal-Wallis + Dunn', f: '#fffbeb', c: '#b45309' }
  ];
  leaves.forEach((lf, i) => {
    put(doc, box(lf.id, lf.t, 'roundedRect', lf.x, 232, 124, 68, lf.f, lf.c, 1.5, 10));
    put(doc, txt(`${lf.id}_t`, lf.t, lf.x + 6, 248, 112, 7.6, '#0f172a', 'bold'));
    put(doc, arrow(`st_la${i}`, i < 2 ? 178 : 502, 192, lf.x + 62, 232, { srcId: i < 2 ? 'st_p1' : 'st_np1', srcSide: 'bottom', tgtId: lf.id, tgtSide: 'top', stroke: lf.c, curveStyle: 'orthogonal' }));
  });
  put(doc, box('st_corr', 'Correlação', 'roundedRect', 152, 330, 376, 48, '#ede9fe', '#7c3aed', 1.5, 10));
  put(doc, txt('st_corrt', 'Correlação contínua: Pearson (r) normal  ·  Spearman (ρ) não paramétrica', 164, 345, 352, 7.8, '#4c1d95', 'bold'));
  return doc;
}

export const EXTENDED_SCIENTIFIC_TEMPLATES: readonly ScientificTemplateMeta[] = [
  {
    id: 'nature-4panel-plate',
    category: 'artigos',
    namePt: 'Prancha Editorial 2×2 (A–D)',
    nameEn: '2×2 Journal Plate (A–D)',
    descPt: 'Layout multiparte Nature/Cell com painéis A–D, barra de escala e áreas editáveis.',
    descEn: 'Nature/Cell 4-panel layout with A–D frames, scale bar, and editable placeholders.',
    accent: '#0f766e',
    build: buildNature4PanelPlate
  },
  {
    id: 'in-vivo-study-timeline',
    category: 'artigos',
    namePt: 'Cronograma Pré-Clínico (In Vivo)',
    nameEn: 'In Vivo Study Timeline',
    descPt: 'Linha do tempo Dia −7 → 0 → 14 → 15 com grupos, coleta e bloco ético CEUA/IACUC.',
    descEn: 'Day −7 to 15 preclinical timeline with treatment arms, sampling & ethics note.',
    accent: '#0369a1',
    build: buildInVivoStudyTimeline
  },
  {
    id: 'slide-research-overview',
    category: 'apresentacoes',
    namePt: 'Slide 16:9 — Visão Geral & KPIs',
    nameEn: '16:9 Slide — Research Overview',
    descPt: 'Banner executivo, 3 colunas (Problema → Método → Achado) e 4 cartões de KPI.',
    descEn: 'Header banner, 3-column summary (Gap → Approach → Finding) & 4 KPI tiles.',
    accent: '#0f766e',
    build: buildSlideResearchOverview
  },
  {
    id: 'slide-method-comparison',
    category: 'apresentacoes',
    namePt: 'Slide 16:9 — Método A vs. B',
    nameEn: '16:9 Slide — Method A vs. B',
    descPt: 'Comparativo visual lado a lado entre método convencional e protocolo otimizado.',
    descEn: 'Side-by-side comparison between conventional and optimized protocols.',
    accent: '#0284c7',
    build: buildSlideMethodComparison
  },
  {
    id: 'poster-imrad-layout',
    category: 'apresentacoes',
    namePt: 'Pôster Científico IMRaD (A4)',
    nameEn: 'IMRaD Scientific Poster',
    descPt: 'Estrutura vertical pronta para congressos com Introdução, Método, Resultados e Conclusões.',
    descEn: 'Vertical conference poster with Intro, Methods, Results centerpiece & References.',
    accent: '#7c3aed',
    build: buildPosterImrad
  },
  {
    id: 'moa-gpcr-drug',
    category: 'mecanismos',
    namePt: 'Mecanismo GPCR (Agonista / Antag.)',
    nameEn: 'GPCR Drug Mechanism (MoA)',
    descPt: 'Bicamada lipídica, receptor 7TM, proteína Gαs, AMPc, PKA e inibição ⊣.',
    descEn: 'Lipid bilayer, 7TM GPCR, Gαs, cAMP, PKA cascade & antagonist inhibition.',
    accent: '#15803d',
    build: buildMoaGpcrDrug
  },
  {
    id: 'enzyme-inhibition-moa',
    category: 'mecanismos',
    namePt: 'Inibição Enzimática (Km / Vmax)',
    nameEn: 'Enzyme Inhibition (Km / Vmax)',
    descPt: 'Comparação entre inibição competitiva e não competitiva com efeitos cinéticos.',
    descEn: 'Competitive vs. non-competitive inhibition with kinetic Km and Vmax effects.',
    accent: '#be123c',
    build: buildEnzymeInhibitionMoa
  },
  {
    id: 'nanoparticle-delivery',
    category: 'mecanismos',
    namePt: 'Entrega por Lipossoma / Nanopartícula',
    nameEn: 'Liposome / Nanoparticle Delivery',
    descPt: 'Vetor PEG-ligante, reconhecimento de receptor, endossomo e liberação citosólica.',
    descEn: 'Targeted PEG-liposome binding, endocytosis, and cytosolic drug release.',
    accent: '#0284c7',
    build: buildNanoparticleDelivery
  },
  {
    id: 'glycolysis-pathway',
    category: 'metabolismo',
    namePt: 'Via da Glicólise (ATP / NADH)',
    nameEn: 'Glycolysis Pathway (ATP / NADH)',
    descPt: 'Glicose → G3P → Piruvato com enzimas-chave e resumo energético (+2 ATP, +2 NADH).',
    descEn: 'Glucose → G3P → Pyruvate with key enzymes and net energy balance.',
    accent: '#1d4ed8',
    build: buildGlycolysisPathway
  },
  {
    id: 'krebs-cycle',
    category: 'metabolismo',
    namePt: 'Ciclo de Krebs (Ácido Cítrico)',
    nameEn: 'Krebs / Citric Acid Cycle',
    descPt: 'Intermediários mitocondriais, geração de NADH/FADH₂, GTP e liberação de CO₂.',
    descEn: 'Mitochondrial intermediates yielding NADH, FADH₂, GTP and CO₂.',
    accent: '#ea580c',
    build: buildKrebsCycle
  },
  {
    id: 'chemical-synapse',
    category: 'metabolismo',
    namePt: 'Sinapse Química & Neurotransmissão',
    nameEn: 'Chemical Synapse & Signaling',
    descPt: 'Neurônio pré/pós-sináptico, canais de Ca²⁺, vesículas e receptores na fenda.',
    descEn: 'Pre/postsynaptic neurons, Ca²⁺ channels, vesicles & receptor signaling.',
    accent: '#ca8a04',
    build: buildChemicalSynapse
  },
  {
    id: 'lcms-omics-workflow',
    category: 'analitica',
    namePt: 'Fluxo LC-MS/MS (Proteômica/Ômicas)',
    nameEn: 'LC-MS/MS Omics Workflow',
    descPt: 'Digestão/SPE → UHPLC/ESI/Orbitrap → busca em banco FDR 1% e estatística.',
    descEn: 'Digestion/SPE → UHPLC/ESI/Orbitrap → FDR 1% database search & statistics.',
    accent: '#0f766e',
    build: buildLcmsOmicsWorkflow
  },
  {
    id: 'uvvis-titration-protocol',
    category: 'analitica',
    namePt: 'Titulação & Lei de Beer-Lambert',
    nameEn: 'Titration & Beer-Lambert (UV-Vis)',
    descPt: 'Bureta/Erlenmeyer ácido-base e esquema óptico UV-Vis (A = ε·b·c).',
    descEn: 'Acid-base titration setup alongside UV-Vis Beer-Lambert schematic.',
    accent: '#db2777',
    build: buildUvVisTitration
  },
  {
    id: 'crispr-cas9-protocol',
    category: 'protocolos',
    namePt: 'Protocolo CRISPR-Cas9 (NHEJ / HDR)',
    nameEn: 'CRISPR-Cas9 Protocol (NHEJ / HDR)',
    descPt: 'Dupla hélice de DNA, complexo Cas9-sgRNA, quebra DSB e vias de reparo.',
    descEn: 'DNA helix, Cas9-sgRNA complex, DSB cleavage & NHEJ vs. HDR repair.',
    accent: '#0f766e',
    build: buildCrisprCas9Protocol
  },
  {
    id: 'sample-prep-spe',
    category: 'protocolos',
    namePt: 'Preparo SPE & Filtração (Pré-HPLC)',
    nameEn: 'SPE & Syringe Filtration Protocol',
    descPt: 'Condicionamento, carregamento, lavagem, eluição e filtração PTFE 0,22 µm.',
    descEn: 'Conditioning, load, wash, elution, and 0.22 µm PTFE syringe filtration.',
    accent: '#0e7490',
    build: buildSamplePrepSpe
  },
  {
    id: 'mic-ic50-assay',
    category: 'ensaios',
    namePt: 'Microdiluição 96 Poços (IC₅₀ / MIC)',
    nameEn: '96-Well Microdilution (IC₅₀ / MIC)',
    descPt: 'Placa editável com gradiente seriado 1:2, controles C+/C− e legenda lateral.',
    descEn: 'Editable 96-well plate with 1:2 serial dilution, C+/C− controls & legend.',
    accent: '#7c3aed',
    build: buildMicIc50Assay
  },
  {
    id: 'flow-cytometry-assay',
    category: 'ensaios',
    namePt: 'Citometria de Fluxo (Q1–Q4)',
    nameEn: 'Flow Cytometry (Q1–Q4)',
    descPt: 'Marcação Anexina V/PI e dot-plot editável (viáveis, apoptose e necrose).',
    descEn: 'Annexin V/PI staining workflow and editable Q1–Q4 quadrant plot.',
    accent: '#0f766e',
    build: buildFlowCytometryAssay
  },
  {
    id: 'central-dogma',
    category: 'celular',
    namePt: 'Dogma Central (DNA → RNA → Prot.)',
    nameEn: 'Central Dogma (DNA → RNA → Protein)',
    descPt: 'Hélice DNA, fita simples mRNA e cadeia polipeptídica com pincéis paramétricos.',
    descEn: 'DNA double helix, mRNA strand & polypeptide chain with parametric brushes.',
    accent: '#1d4ed8',
    build: buildCentralDogma
  },
  {
    id: 'prisma-flowchart',
    category: 'fluxogramas',
    namePt: 'Fluxograma PRISMA 2020 (Editável)',
    nameEn: 'PRISMA 2020 Flowchart (Editable)',
    descPt: 'Identificação, triagem, elegibilidade, exclusões e estudos incluídos.',
    descEn: 'Identification, screening, eligibility, exclusion boxes & final studies.',
    accent: '#0f766e',
    build: buildPrismaFlowchart
  },
  {
    id: 'stats-decision-tree',
    category: 'fluxogramas',
    namePt: 'Árvore de Decisão Estatística',
    nameEn: 'Statistical Test Decision Tree',
    descPt: 'Normalidade (Shapiro-Wilk) → t/ANOVA vs. Mann-Whitney/Kruskal-Wallis.',
    descEn: 'Normality check → t-test/ANOVA vs. Mann-Whitney/Kruskal-Wallis guide.',
    accent: '#7c3aed',
    build: buildStatsDecisionTree
  }
];
