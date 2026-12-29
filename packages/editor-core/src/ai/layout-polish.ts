import { syncAnchoredConnectors } from '../geometry/connectors.js';
import { harmonizeSceneGraphPalette } from '../svg/figure-harmonizer.js';
import { toCssPx } from '../units/units.js';
import type { ConnectorNode, SceneGraph, SceneNode, ShapeNode } from '../schema/scene-graph.js';

function sampleConnectorPolyline(conn: ConnectorNode): Array<{ x: number; y: number }> {
  const sx = conn.sourceAnchor.x;
  const sy = conn.sourceAnchor.y;
  const ex = conn.targetAnchor.x;
  const ey = conn.targetAnchor.y;
  if (conn.curveStyle === 'orthogonal') {
    const midX = (sx + ex) / 2;
    return [
      { x: sx, y: sy },
      { x: midX, y: sy },
      { x: midX, y: ey },
      { x: ex, y: ey }
    ];
  }
  if (conn.curveStyle === 'bezier') {
    const c1 = conn.controlPoints[0] ?? {
      x: sx + (ex - sx) * 0.45,
      y: sy - Math.min(60, Math.abs(ey - sy) * 0.4 + 28)
    };
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const u = 1 - t;
      pts.push({
        x: u * u * sx + 2 * u * t * c1.x + t * t * ex,
        y: u * u * sy + 2 * u * t * c1.y + t * t * ey
      });
    }
    return pts;
  }
  return [
    { x: sx, y: sy },
    { x: ex, y: ey }
  ];
}

export type LayoutIssueKind =
  | 'overlap'
  | 'misaligned'
  | 'arrow-cross'
  | 'palette-clash'
  | 'stroke-inconsistent';

export interface LayoutIssue {
  id: string;
  kind: LayoutIssueKind;
  severity: 'warn' | 'info';
  titlePt: string;
  titleEn: string;
  detailPt: string;
  detailEn: string;
  nodeIds: string[];
  autoFixable: boolean;
}

export interface LayoutAuditReport {
  score: number;
  issues: LayoutIssue[];
  counts: Record<LayoutIssueKind, number>;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function boxesOverlap(a: Box, b: Box, minOverlap = 4): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > minOverlap && oy > minOverlap;
}

function isContainedInside(inner: Box, outer: Box, pad = 2): boolean {
  return (
    inner.x >= outer.x - pad &&
    inner.y >= outer.y - pad &&
    inner.x + inner.w <= outer.x + outer.w + pad &&
    inner.y + inner.h <= outer.y + outer.h + pad
  );
}

function segmentIntersectsRect(x1: number, y1: number, x2: number, y2: number, r: Box): boolean {
  // Liang-Barsky clip test on slightly shrunk box so edge touches don't trigger false positives
  const pad = 4;
  const minX = r.x + pad;
  const minY = r.y + pad;
  const maxX = r.x + r.w - pad;
  const maxY = r.y + r.h - pad;
  if (minX >= maxX || minY >= maxY) return false;
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const checks: Array<[number, number]> = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1]
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function normalizeHex(hex: string | undefined): string | null {
  if (!hex) return null;
  const h = hex.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(h)) return null;
  // Ignore near-white/near-black neutral grays
  const r = parseInt(h.slice(1, 3), 16);
  const g = parseInt(h.slice(3, 5), 16);
  const b = parseInt(h.slice(5, 7), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 18) return null;
  return h;
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Pure, instant visual review of a SciRender SceneGraph (0 MB model, runs in <1 ms).
 */
export function analyzeLayout(doc: SceneGraph): LayoutAuditReport {
  const issues: LayoutIssue[] = [];
  const counts: Record<LayoutIssueKind, number> = {
    overlap: 0,
    misaligned: 0,
    'arrow-cross': 0,
    'palette-clash': 0,
    'stroke-inconsistent': 0
  };

  const visibleNodes = doc.nodeOrder
    .map((id) => doc.nodes[id])
    .filter((n): n is SceneNode => Boolean(n && n.visible));

  const contentNodes = visibleNodes.filter(
    (n) => n.type === 'icon' || n.type === 'text' || n.type === 'shape'
  );

  // 1. Overlaps between text/icon/shape (ignore intentional label centered inside a larger container shape)
  const overlapPairs: Array<[SceneNode, SceneNode]> = [];
  for (let i = 0; i < contentNodes.length; i++) {
    for (let j = i + 1; j < contentNodes.length; j++) {
      const a = contentNodes[i]!;
      const b = contentNodes[j]!;
      if (a.type === 'shape' && b.type === 'shape') {
        const ba: Box = { x: a.x, y: a.y, w: a.width, h: a.height };
        const bb: Box = { x: b.x, y: b.y, w: b.width, h: b.height };
        if (isContainedInside(ba, bb) || isContainedInside(bb, ba)) continue;
        if (!boxesOverlap(ba, bb, 8)) continue;
        overlapPairs.push([a, b]);
        continue;
      }
      // Allow text/icon intentionally sitting inside a genuinely larger container shape
      if (
        (a.type === 'shape' && b.type !== 'shape' && a.width * a.height > b.width * b.height * 1.4 && isContainedInside({ x: b.x, y: b.y, w: b.width, h: b.height }, { x: a.x, y: a.y, w: a.width, h: a.height }, 6)) ||
        (b.type === 'shape' && a.type !== 'shape' && b.width * b.height > a.width * a.height * 1.4 && isContainedInside({ x: a.x, y: a.y, w: a.width, h: a.height }, { x: b.x, y: b.y, w: b.width, h: b.height }, 6))
      ) {
        continue;
      }
      // Skip large background ellipse/rect containers framing diagrams
      if ((a.type === 'shape' && a.width * a.height > 28000) || (b.type === 'shape' && b.width * b.height > 28000)) {
        continue;
      }
      if (boxesOverlap({ x: a.x, y: a.y, w: a.width, h: a.height }, { x: b.x, y: b.y, w: b.width, h: b.height }, 5)) {
        overlapPairs.push([a, b]);
      }
    }
  }
  if (overlapPairs.length > 0) {
    const ids = [...new Set(overlapPairs.flatMap(([a, b]) => [a.id, b.id]))];
    counts.overlap = overlapPairs.length;
    issues.push({
      id: 'issue-overlap',
      kind: 'overlap',
      severity: 'warn',
      titlePt: `${overlapPairs.length} sobreposição(ões) de texto/ícones`,
      titleEn: `${overlapPairs.length} overlapping text/icon pair(s)`,
      detailPt: 'Elementos próximos podem dificultar a leitura na redução para coluna de artigo.',
      detailEn: 'Overlapping elements hurt legibility when scaled down to journal column width.',
      nodeIds: ids,
      autoFixable: true
    });
  }

  // 2. Near-misalignments (siblings off by 1.5..10 px on centerY or centerX)
  const misalignIds = new Set<string>();
  const boxNodes = contentNodes.filter((n) => n.width < 320 && n.height < 220);
  for (let i = 0; i < boxNodes.length; i++) {
    for (let j = i + 1; j < boxNodes.length; j++) {
      const a = boxNodes[i]!;
      const b = boxNodes[j]!;
      if (a.type === 'text' && b.type === 'text' && Math.abs(a.y - b.y) > 40) continue;
      const acx = a.x + a.width / 2;
      const bcx = b.x + b.width / 2;
      const acy = a.y + a.height / 2;
      const bcy = b.y + b.height / 2;
      const dy = Math.abs(acy - bcy);
      const dx = Math.abs(acx - bcx);
      if (dy >= 1.5 && dy <= 10 && Math.abs(acx - bcx) < 280 && Math.abs(a.height - b.height) < 60) {
        misalignIds.add(a.id);
        misalignIds.add(b.id);
      } else if (dx >= 1.5 && dx <= 10 && Math.abs(acy - bcy) < 220 && Math.abs(a.width - b.width) < 80) {
        misalignIds.add(a.id);
        misalignIds.add(b.id);
      }
    }
  }
  if (misalignIds.size > 0) {
    counts.misaligned = misalignIds.size;
    issues.push({
      id: 'issue-misaligned',
      kind: 'misaligned',
      severity: 'info',
      titlePt: `${misalignIds.size} elemento(s) levemente desalinhados`,
      titleEn: `${misalignIds.size} slightly misaligned element(s)`,
      detailPt: 'Pequenos desvios (2–10 px) quebram a grade visual; alinhar melhora o acabamento editorial.',
      detailEn: 'Small offsets (2–10 px) break visual rhythm; snapping aligns them crisply.',
      nodeIds: [...misalignIds],
      autoFixable: true
    });
  }

  // 3. Arrows crossing unrelated boxes
  const connectors = visibleNodes.filter((n): n is ConnectorNode => n.type === 'connector');
  const obstacles = visibleNodes.filter(
    (n) => (n.type === 'shape' || n.type === 'icon') && n.width * n.height < 28000
  );
  const crossingConnIds = new Set<string>();
  for (const conn of connectors) {
    const pts = sampleConnectorPolyline(conn);
    for (const obs of obstacles) {
      if (obs.id === conn.sourceAnchor.nodeId || obs.id === conn.targetAnchor.nodeId) continue;
      const box: Box = { x: obs.x, y: obs.y, w: obs.width, h: obs.height };
      let hit = false;
      for (let k = 0; k < pts.length - 1; k++) {
        const p1 = pts[k]!;
        const p2 = pts[k + 1]!;
        if (segmentIntersectsRect(p1.x, p1.y, p2.x, p2.y, box)) {
          hit = true;
          break;
        }
      }
      if (hit) {
        crossingConnIds.add(conn.id);
        break;
      }
    }
  }
  if (crossingConnIds.size > 0) {
    counts['arrow-cross'] = crossingConnIds.size;
    issues.push({
      id: 'issue-arrow-cross',
      kind: 'arrow-cross',
      severity: 'warn',
      titlePt: `${crossingConnIds.size} seta(s) cruzando caixas ou ícones`,
      titleEn: `${crossingConnIds.size} arrow(s) crossing boxes or icons`,
      detailPt: 'Redirecionar com curva suave evita ambiguidade sobre o fluxo da via.',
      detailEn: 'Rerouting with a clean curve avoids ambiguity in the pathway.',
      nodeIds: [...crossingConnIds],
      autoFixable: true
    });
  }

  // 4. Palette clash (>= 7 distinct chromatic hues)
  const hues = new Set<string>();
  for (const n of visibleNodes) {
    if (n.type === 'shape') {
      const f = normalizeHex(n.fill);
      const s = normalizeHex(n.stroke);
      if (f) hues.add(f);
      if (s) hues.add(s);
    } else if (n.type === 'connector') {
      const s = normalizeHex(n.stroke);
      if (s) hues.add(s);
    } else if (n.type === 'text') {
      const f = normalizeHex(n.fill);
      if (f) hues.add(f);
    }
  }
  if (hues.size >= 7) {
    counts['palette-clash'] = hues.size;
    issues.push({
      id: 'issue-palette-clash',
      kind: 'palette-clash',
      severity: 'info',
      titlePt: `Mistura excessiva de cores (${hues.size} tons)`,
      titleEn: `Excessive color mixing (${hues.size} hues)`,
      detailPt: 'Harmonizar para Okabe-Ito deixa a figura coesa e acessível a daltônicos.',
      detailEn: 'Harmonizing to Okabe-Ito makes the figure cohesive and colorblind-safe.',
      nodeIds: [],
      autoFixable: true
    });
  }

  // 5. Stroke width inconsistency
  const connWidths = connectors.map((c) => Math.round(c.strokeWidth * 10) / 10);
  const shapeWidths = visibleNodes
    .filter((n): n is ShapeNode => n.type === 'shape' && n.strokeWidth > 0)
    .map((s) => Math.round(s.strokeWidth * 10) / 10);
  const distinctConnW = new Set(connWidths);
  const distinctShapeW = new Set(shapeWidths);
  const connSpread = connWidths.length >= 2 ? Math.max(...connWidths) - Math.min(...connWidths) : 0;
  const shapeSpread = shapeWidths.length >= 2 ? Math.max(...shapeWidths) - Math.min(...shapeWidths) : 0;
  if ((distinctConnW.size >= 3 && connSpread >= 0.8) || (distinctShapeW.size >= 3 && shapeSpread >= 0.8)) {
    const affected: string[] = [];
    if (distinctConnW.size >= 3) affected.push(...connectors.map((c) => c.id));
    if (distinctShapeW.size >= 3) {
      affected.push(...visibleNodes.filter((n) => n.type === 'shape').map((n) => n.id));
    }
    counts['stroke-inconsistent'] = Math.max(distinctConnW.size, distinctShapeW.size);
    issues.push({
      id: 'issue-stroke-inconsistent',
      kind: 'stroke-inconsistent',
      severity: 'info',
      titlePt: 'Espessura de traço inconsistente',
      titleEn: 'Inconsistent stroke widths',
      detailPt: 'Padronizar traços de setas e contornos dá aspecto editorial imediato.',
      detailEn: 'Normalizing connector and border stroke widths gives instant publication polish.',
      nodeIds: affected,
      autoFixable: true
    });
  }

  const penalty =
    counts.overlap * 14 +
    counts['arrow-cross'] * 12 +
    Math.min(18, counts.misaligned * 4) +
    (counts['palette-clash'] ? 10 : 0) +
    (counts['stroke-inconsistent'] ? 8 : 0);

  return {
    score: Math.max(0, Math.min(100, 100 - penalty)),
    issues,
    counts
  };
}

/**
 * Applies safe, undoable automatic polish fixes for detected layout issues.
 */
export function autoPolishLayout(sourceDoc: SceneGraph): {
  doc: SceneGraph;
  changesPt: string[];
  changesEn: string[];
  fixCount: number;
} {
  let doc: SceneGraph = structuredClone(sourceDoc);
  const changesPt: string[] = [];
  const changesEn: string[] = [];
  const boardW = toCssPx(doc.document.width, doc.document.unit);
  const boardH = toCssPx(doc.document.height, doc.document.unit);

  const report = analyzeLayout(doc);
  if (report.issues.length === 0) {
    return { doc, changesPt, changesEn, fixCount: 0 };
  }

  // Fix 1: Normalize stroke widths to median values
  if (report.counts['stroke-inconsistent'] > 0) {
    const conns = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter((n): n is ConnectorNode => Boolean(n && n.visible && n.type === 'connector'));
    if (conns.length >= 2) {
      const target = Math.max(1.2, Math.min(2.5, Math.round(median(conns.map((c) => c.strokeWidth)) * 2) / 2));
      for (const c of conns) {
        if (!c.locked) c.strokeWidth = target;
      }
    }
    const shapes = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter((n): n is ShapeNode => Boolean(n && n.visible && n.type === 'shape' && n.strokeWidth > 0));
    if (shapes.length >= 2) {
      const target = Math.max(1, Math.min(2.2, Math.round(median(shapes.map((s) => s.strokeWidth)) * 2) / 2));
      for (const s of shapes) {
        if (!s.locked) s.strokeWidth = target;
      }
    }
    changesPt.push('Espessuras de traço padronizadas');
    changesEn.push('Normalized stroke widths');
  }

  // Fix 2: Resolve overlapping text/icons FIRST so near-alignment doesn't stack identical elements
  if (report.counts.overlap > 0) {
    const content = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter((n): n is SceneNode => Boolean(n && n.visible && !n.locked && (n.type === 'icon' || n.type === 'text' || (n.type === 'shape' && n.width * n.height < 28000))));
    let nudged = 0;
    for (let i = 0; i < content.length; i++) {
      for (let j = i + 1; j < content.length; j++) {
        const a = content[i]!;
        const b = content[j]!;
        const ba: Box = { x: a.x, y: a.y, w: a.width, h: a.height };
        const bb: Box = { x: b.x, y: b.y, w: b.width, h: b.height };
        if (
          (a.type === 'shape' && b.type !== 'shape' && ba.w * ba.h > bb.w * bb.h * 1.4 && isContainedInside(bb, ba, 6)) ||
          (b.type === 'shape' && a.type !== 'shape' && bb.w * bb.h > ba.w * ba.h * 1.4 && isContainedInside(ba, bb, 6))
        ) {
          continue;
        }
        if (!boxesOverlap(ba, bb, 5)) continue;
        const mover = b.type === 'text' ? b : a.type === 'text' ? a : b;
        const anchor = mover === b ? a : b;
        const nextY = anchor.y + anchor.height + 8;
        if (nextY + mover.height <= boardH - 4) {
          mover.y = nextY;
        } else {
          mover.x = Math.min(boardW - mover.width - 4, anchor.x + anchor.width + 10);
        }
        nudged++;
      }
    }
    if (nudged > 0) {
      changesPt.push(`${nudged} sobreposição(ões) afastada(s)`);
      changesEn.push(`Separated ${nudged} overlapping pair(s)`);
    }
  }

  // Fix 3: Snap near-misaligned siblings onto exact cluster centerY / centerX (skipping pairs that would overlap)
  if (report.counts.misaligned > 0) {
    const movable = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter((n): n is SceneNode => Boolean(n && n.visible && !n.locked && (n.type === 'icon' || n.type === 'shape' || n.type === 'text') && n.width < 320 && n.height < 220));
    let alignedCount = 0;

    // Group rows by centerY proximity (<= 10 px)
    const rowVisited = new Set<string>();
    for (const seed of movable) {
      if (rowVisited.has(seed.id)) continue;
      const scy = seed.y + seed.height / 2;
      const row = movable.filter((o) => !rowVisited.has(o.id) && Math.abs(o.y + o.height / 2 - scy) <= 10 && Math.abs(o.height - seed.height) < 60);
      if (row.length >= 2) {
        const targetCy = median(row.map((r) => r.y + r.height / 2));
        for (const r of row) {
          rowVisited.add(r.id);
          const nextY = Math.max(4, Math.min(boardH - r.height - 4, Math.round((targetCy - r.height / 2) * 2) / 2));
          if (Math.abs(nextY - r.y) >= 1) {
            r.y = nextY;
            alignedCount++;
          }
        }
      }
    }

    // Group columns by centerX proximity (<= 10 px)
    const colVisited = new Set<string>();
    for (const seed of movable) {
      if (colVisited.has(seed.id)) continue;
      const scx = seed.x + seed.width / 2;
      const col = movable.filter((o) => !colVisited.has(o.id) && Math.abs(o.x + o.width / 2 - scx) <= 10 && Math.abs(o.width - seed.width) < 80);
      if (col.length >= 2) {
        const targetCx = median(col.map((c) => c.x + c.width / 2));
        for (const c of col) {
          colVisited.add(c.id);
          const nextX = Math.max(4, Math.min(boardW - c.width - 4, Math.round((targetCx - c.width / 2) * 2) / 2));
          if (Math.abs(nextX - c.x) >= 1) {
            c.x = nextX;
            alignedCount++;
          }
        }
      }
    }

    if (alignedCount > 0) {
      changesPt.push(`${alignedCount} elemento(s) realinhado(s)`);
      changesEn.push(`Aligned ${alignedCount} element(s)`);
    }
  }

  // Sync anchored connectors before checking arrow crossings
  syncAnchoredConnectors(doc);

  // Fix 4: Reroute crossing arrows with an orthogonal/bezier arc away from obstacles
  if (report.counts['arrow-cross'] > 0) {
    const crossIssue = report.issues.find((x) => x.kind === 'arrow-cross');
    let rerouted = 0;
    for (const id of crossIssue?.nodeIds ?? []) {
      const n = doc.nodes[id];
      if (!n || n.type !== 'connector' || n.locked) continue;
      const sx = n.sourceAnchor.x;
      const sy = n.sourceAnchor.y;
      const tx = n.targetAnchor.x;
      const ty = n.targetAnchor.y;
      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.hypot(dx, dy) || 1;
      // Offset perpendicular by ~38 px toward the clearer side of the artboard
      const nx = -dy / len;
      const ny = dx / len;
      const midX = (sx + tx) / 2;
      const midY = (sy + ty) / 2;
      const sign = midY > boardH * 0.5 ? -1 : 1;
      const cx = Math.max(12, Math.min(boardW - 12, midX + nx * 42 * sign));
      const cy = Math.max(12, Math.min(boardH - 12, midY + ny * 42 * sign));
      n.curveStyle = 'bezier';
      n.controlPoints = [{ x: Math.round(cx), y: Math.round(cy) }];
      rerouted++;
    }
    if (rerouted > 0) {
      changesPt.push(`${rerouted} seta(s) desviada(s) em curva`);
      changesEn.push(`Rerouted ${rerouted} crossing arrow(s)`);
    }
  }

  // Fix 5: Harmonize clashing palettes to accessible Okabe-Ito
  if (report.counts['palette-clash'] > 0) {
    const touched = harmonizeSceneGraphPalette(doc, 'okabe-ito');
    if (touched > 0) {
      changesPt.push('Paleta harmonizada (Okabe-Ito)');
      changesEn.push('Harmonized palette (Okabe-Ito)');
    }
  }

  return {
    doc,
    changesPt,
    changesEn,
    fixCount: changesPt.length
  };
}
