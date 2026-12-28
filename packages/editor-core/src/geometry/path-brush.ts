import type { PathBrushNode } from '../schema/scene-graph.js';
import type { Point2D } from './geometry.js';

export type PathBrushKind = PathBrushNode['brushKind'];

export interface ArcSample {
  x: number;
  y: number;
  angle: number;
  nx: number;
  ny: number;
  s: number;
  t: number;
}

export type BrushPrimitive =
  | {
      kind: 'polyline';
      points: Point2D[];
      closed?: boolean;
      stroke: string;
      strokeWidth: number;
      fill?: string;
      lineCap?: 'round' | 'butt';
      opacity?: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      strokeWidth: number;
      opacity?: number;
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      rotationDeg: number;
      fill: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    };

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Simplifies raw freehand points by minimum step distance while preserving endpoints.
 */
export function simplifyPoints(points: readonly Point2D[], minDist = 4): Point2D[] {
  if (points.length <= 2) return points.map((p) => ({ x: p.x, y: p.y }));
  const out: Point2D[] = [{ x: points[0]!.x, y: points[0]!.y }];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDist) {
      out.push({ x: p.x, y: p.y });
    }
  }
  const end = points[points.length - 1]!;
  out.push({ x: end.x, y: end.y });
  return out;
}

/**
 * Generates a smooth Catmull-Rom subdivided polyline from control points.
 */
export function smoothPolyline(
  points: readonly Point2D[],
  closed = false,
  segmentsPerSpan = 8
): Point2D[] {
  if (points.length < 2) return points.map((p) => ({ x: p.x, y: p.y }));
  if (points.length === 2) {
    const a = points[0]!;
    const b = points[1]!;
    return closed ? [a, b, a] : [a, b];
  }

  const n = points.length;
  const getPt = (i: number): Point2D => {
    if (closed) return points[((i % n) + n) % n]!;
    if (i < 0) return points[0]!;
    if (i >= n) return points[n - 1]!;
    return points[i]!;
  };

  const out: Point2D[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = getPt(i - 1);
    const p1 = getPt(i);
    const p2 = getPt(i + 1);
    const p3 = getPt(i + 2);
    for (let s = 0; s < segmentsPerSpan; s++) {
      const t = s / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  if (closed) {
    out.push({ x: points[0]!.x, y: points[0]!.y });
  } else {
    out.push({ x: points[n - 1]!.x, y: points[n - 1]!.y });
  }
  return out;
}

/**
 * Resamples a polyline at uniform arc-length spacing `spacing` (in world CSS px).
 * Guarantees repeating scientific motifs (lipids, DNA rungs, monomers) never bunch or stretch.
 */
export function samplePolylineByArcLength(
  points: readonly Point2D[],
  spacing: number,
  closed = false
): { samples: ArcSample[]; totalLength: number; curve: Point2D[] } {
  const safeSpacing = Math.max(4, spacing);
  const curve = smoothPolyline(points, closed, 8);
  if (curve.length < 2) {
    return { samples: [], totalLength: 0, curve };
  }

  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1]!;
    const b = curve[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }
  if (total < 1e-3) return { samples: [], totalLength: 0, curve };

  const count = Math.max(2, Math.floor(total / safeSpacing) + (closed ? 0 : 1));
  const step = closed ? total / count : total / Math.max(1, count - 1);

  const samples: ArcSample[] = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const targetS = Math.min(total, i * step);
    while (seg < cum.length - 2 && cum[seg + 1]! < targetS) {
      seg += 1;
    }
    const s0 = cum[seg]!;
    const s1 = cum[seg + 1]!;
    const span = Math.max(1e-6, s1 - s0);
    const localT = (targetS - s0) / span;
    const p0 = curve[seg]!;
    const p1 = curve[seg + 1]!;
    const x = p0.x + (p1.x - p0.x) * localT;
    const y = p0.y + (p1.y - p0.y) * localT;
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    samples.push({
      x,
      y,
      angle,
      nx: -Math.sin(angle),
      ny: Math.cos(angle),
      s: targetS,
      t: targetS / total
    });
  }

  return { samples, totalLength: total, curve };
}

/**
 * Recomputes a PathBrushNode's bounding box from its control points + stroke padding.
 */
export function computePathBrushBounds(
  points: readonly Point2D[],
  padding = 20
): { x: number; y: number; width: number; height: number } {
  if (points.length === 0) return { x: 0, y: 0, width: 40, height: 40 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: Math.round((minX - padding) * 10) / 10,
    y: Math.round((minY - padding) * 10) / 10,
    width: Math.max(24, Math.round((maxX - minX + padding * 2) * 10) / 10),
    height: Math.max(24, Math.round((maxY - minY + padding * 2) * 10) / 10)
  };
}

/**
 * Generates shared vector primitives for a `PathBrushNode`.
 * Both the live Konva canvas and the standalone SVG serializer consume this exact output.
 */
export function buildPathBrushPrimitives(node: PathBrushNode): BrushPrimitive[] {
  const { samples, curve } = samplePolylineByArcLength(node.points, node.spacing, node.closed);
  if (samples.length < 2) return [];
  const prims: BrushPrimitive[] = [];
  const s = Math.max(6, node.spacing);

  if (node.brushKind === 'membrane') {
    const headR = Math.max(2.6, s * 0.28);
    const halfOffset = Math.max(6.5, s * 0.72);
    const tailLen = Math.max(3.5, halfOffset - headR * 1.1);
    const tailSpread = headR * 0.42;

    for (const smp of samples) {
      const tx = Math.cos(smp.angle);
      const ty = Math.sin(smp.angle);
      for (const sign of [-1, 1] as const) {
        const hx = smp.x + smp.nx * halfOffset * sign;
        const hy = smp.y + smp.ny * halfOffset * sign;
        const ex = smp.x + smp.nx * (halfOffset - tailLen) * sign;
        const ey = smp.y + smp.ny * (halfOffset - tailLen) * sign;
        prims.push({
          kind: 'line',
          x1: hx + tx * tailSpread,
          y1: hy + ty * tailSpread,
          x2: ex + tx * (tailSpread * 0.65),
          y2: ey + ty * (tailSpread * 0.65),
          stroke: node.stroke,
          strokeWidth: Math.max(0.9, s * 0.085),
          opacity: 0.75
        });
        prims.push({
          kind: 'line',
          x1: hx - tx * tailSpread,
          y1: hy - ty * tailSpread,
          x2: ex - tx * (tailSpread * 0.65),
          y2: ey - ty * (tailSpread * 0.65),
          stroke: node.stroke,
          strokeWidth: Math.max(0.9, s * 0.085),
          opacity: 0.75
        });
        prims.push({
          kind: 'circle',
          cx: hx,
          cy: hy,
          r: headR,
          fill: node.fill,
          stroke: node.stroke,
          strokeWidth: Math.max(1, s * 0.1)
        });
      }
    }
    return prims;
  }

  if (node.brushKind === 'dna') {
    const amp = Math.max(6, s * 0.68);
    const freq = (Math.PI * 2) / (s * 6);
    const rungColors = ['#0f766e', '#b45309', '#1d4ed8', '#be123c'];
    const strandA: Point2D[] = [];
    const strandB: Point2D[] = [];
    for (const smp of samples) {
      const wave = Math.sin(smp.s * freq) * amp;
      const ax = smp.x + smp.nx * wave;
      const ay = smp.y + smp.ny * wave;
      const bx = smp.x - smp.nx * wave;
      const by = smp.y - smp.ny * wave;
      strandA.push({ x: ax, y: ay });
      strandB.push({ x: bx, y: by });
    }
    // Draw rungs behind backbones
    samples.forEach((smp, i) => {
      const a = strandA[i]!;
      const b = strandB[i]!;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const c1 = rungColors[i % rungColors.length]!;
      const c2 = rungColors[(i + 2) % rungColors.length]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) > 2.5) {
        prims.push({ kind: 'line', x1: a.x, y1: a.y, x2: midX, y2: midY, stroke: c1, strokeWidth: Math.max(1.4, s * 0.16) });
        prims.push({ kind: 'line', x1: midX, y1: midY, x2: b.x, y2: b.y, stroke: c2, strokeWidth: Math.max(1.4, s * 0.16) });
      }
      void smp;
    });
    prims.push({
      kind: 'polyline',
      points: strandA,
      closed: node.closed,
      stroke: node.stroke,
      strokeWidth: Math.max(2, s * 0.22),
      lineCap: 'round'
    });
    prims.push({
      kind: 'polyline',
      points: strandB,
      closed: node.closed,
      stroke: node.fill,
      strokeWidth: Math.max(2, s * 0.22),
      lineCap: 'round'
    });
    return prims;
  }

  if (node.brushKind === 'rna') {
    const baseColors = ['#0f766e', '#d97706', '#2563eb', '#9333ea'];
    const tickLen = Math.max(6, s * 0.65);
    samples.forEach((smp, i) => {
      const tipX = smp.x + smp.nx * tickLen;
      const tipY = smp.y + smp.ny * tickLen;
      prims.push({
        kind: 'line',
        x1: smp.x,
        y1: smp.y,
        x2: tipX,
        y2: tipY,
        stroke: baseColors[i % baseColors.length]!,
        strokeWidth: Math.max(1.5, s * 0.17)
      });
      prims.push({
        kind: 'circle',
        cx: tipX,
        cy: tipY,
        r: Math.max(1.6, s * 0.15),
        fill: baseColors[i % baseColors.length]!
      });
    });
    prims.push({
      kind: 'polyline',
      points: curve,
      closed: node.closed,
      stroke: node.stroke,
      strokeWidth: Math.max(2.2, s * 0.24),
      lineCap: 'round'
    });
    return prims;
  }

  if (node.brushKind === 'vessel') {
    const outerW = Math.max(14, s * 1.35);
    const innerW = Math.max(9, outerW * 0.68);
    prims.push({
      kind: 'polyline',
      points: curve,
      closed: node.closed,
      stroke: node.stroke,
      strokeWidth: outerW,
      lineCap: 'round'
    });
    prims.push({
      kind: 'polyline',
      points: curve,
      closed: node.closed,
      stroke: node.fill,
      strokeWidth: innerW,
      lineCap: 'round'
    });
    // Erythrocytes spaced every 2 units along lumen
    const cellRx = Math.max(3.2, innerW * 0.34);
    const cellRy = Math.max(2, innerW * 0.21);
    for (let i = 1; i < samples.length - 1; i += 2) {
      const smp = samples[i]!;
      const offset = (i % 4 === 1 ? 1 : -1) * innerW * 0.12;
      prims.push({
        kind: 'ellipse',
        cx: smp.x + smp.nx * offset,
        cy: smp.y + smp.ny * offset,
        rx: cellRx,
        ry: cellRy,
        rotationDeg: (smp.angle * 180) / Math.PI,
        fill: '#dc2626',
        stroke: '#991b1b',
        strokeWidth: 0.7,
        opacity: 0.85
      });
    }
    return prims;
  }

  // 'chain' — polymer / peptide bead chain
  prims.push({
    kind: 'polyline',
    points: curve,
    closed: node.closed,
    stroke: node.stroke,
    strokeWidth: Math.max(1.6, s * 0.15),
    lineCap: 'round'
  });
  const beadR = Math.max(3.4, s * 0.36);
  for (const smp of samples) {
    prims.push({
      kind: 'circle',
      cx: smp.x,
      cy: smp.y,
      r: beadR,
      fill: node.fill,
      stroke: node.stroke,
      strokeWidth: Math.max(1.1, s * 0.1)
    });
  }
  return prims;
}

/**
 * Serializes a `PathBrushNode` into standalone SVG markup.
 */
export function renderPathBrushSvg(node: PathBrushNode): string {
  const prims = buildPathBrushPrimitives(node);
  if (prims.length === 0) return '';
  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  const body = prims
    .map((p) => {
      const op = p.opacity !== undefined && p.opacity < 1 ? ` opacity="${fmt(p.opacity)}"` : '';
      if (p.kind === 'line') {
        return `<line x1="${fmt(p.x1)}" y1="${fmt(p.y1)}" x2="${fmt(p.x2)}" y2="${fmt(p.y2)}" stroke="${escapeXml(p.stroke)}" stroke-width="${fmt(p.strokeWidth)}" stroke-linecap="round"${op}/>`;
      }
      if (p.kind === 'circle') {
        const st = p.stroke ? ` stroke="${escapeXml(p.stroke)}" stroke-width="${fmt(p.strokeWidth ?? 1)}"` : '';
        return `<circle cx="${fmt(p.cx)}" cy="${fmt(p.cy)}" r="${fmt(p.r)}" fill="${escapeXml(p.fill)}"${st}${op}/>`;
      }
      if (p.kind === 'ellipse') {
        const st = p.stroke ? ` stroke="${escapeXml(p.stroke)}" stroke-width="${fmt(p.strokeWidth ?? 1)}"` : '';
        const rot = p.rotationDeg !== 0 ? ` transform="rotate(${fmt(p.rotationDeg)} ${fmt(p.cx)} ${fmt(p.cy)})"` : '';
        return `<ellipse cx="${fmt(p.cx)}" cy="${fmt(p.cy)}" rx="${fmt(p.rx)}" ry="${fmt(p.ry)}" fill="${escapeXml(p.fill)}"${st}${rot}${op}/>`;
      }
      const d = p.points
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
        .join(' ');
      const close = p.closed ? ' Z' : '';
      return `<path d="${d}${close}" fill="${escapeXml(p.fill ?? 'none')}" stroke="${escapeXml(p.stroke)}" stroke-width="${fmt(p.strokeWidth)}" stroke-linecap="${p.lineCap ?? 'round'}" stroke-linejoin="round"${op}/>`;
    })
    .join('');

  return `<g data-node-id="${escapeXml(node.id)}" data-brush-kind="${escapeXml(node.brushKind)}"${opacityAttr}>${body}</g>`;
}

/**
 * Default palette preset per scientific brush kind.
 */
export const PATH_BRUSH_DEFAULTS: Readonly<
  Record<PathBrushKind, { labelPt: string; labelEn: string; stroke: string; fill: string; spacing: number }>
> = {
  membrane: { labelPt: 'Bicamada lipídica', labelEn: 'Lipid bilayer', stroke: '#0f766e', fill: '#99f6e4', spacing: 13 },
  dna: { labelPt: 'DNA dupla hélice', labelEn: 'DNA double helix', stroke: '#1d4ed8', fill: '#0284c7', spacing: 10 },
  rna: { labelPt: 'RNA fita simples', labelEn: 'RNA single strand', stroke: '#7c3aed', fill: '#c4b5fd', spacing: 11 },
  vessel: { labelPt: 'Vaso sanguíneo', labelEn: 'Blood vessel', stroke: '#991b1b', fill: '#fecaca', spacing: 12 },
  chain: { labelPt: 'Cadeia / Polímero', labelEn: 'Polymer / Peptide chain', stroke: '#334155', fill: '#bae6fd', spacing: 14 }
};
