import { buildCreditsReport } from '../credits/credits.js';
import { renderPathBrushSvg } from '../geometry/path-brush.js';
import type {
  ConnectorNode,
  IconNode,
  ScaleBarNode,
  SceneGraph,
  SceneNode,
  ShapeNode,
  TextNode
} from '../schema/scene-graph.js';
import { ptToCssPx, textBaselineOffsetPx, toCssPx } from '../units/units.js';
import { applyColorOverrides, namespaceSvgIds, unwrapSvgElement } from './color-overrides.js';
import { parseScientificRuns } from './scientific-text.js';

export interface SvgSerializeOptions {
  includeBackground?: boolean;
  includePanels?: boolean;
  includeMetadata?: boolean;
  includeAnnotations?: boolean;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(4)).toString();
}

function buildNodeTransform(node: SceneNode): string {
  const sx = node.scaleX * (node.flipX ? -1 : 1);
  const sy = node.scaleY * (node.flipY ? -1 : 1);
  const parts = [`translate(${fmt(node.x)} ${fmt(node.y)})`];
  if (node.rotation !== 0) {
    parts.push(`rotate(${fmt(node.rotation)})`);
  }
  if (sx !== 1 || sy !== 1) {
    parts.push(`scale(${fmt(sx)} ${fmt(sy)})`);
  }
  return parts.join(' ');
}

function serializeIconNode(node: IconNode, rawSvg: string | undefined): string {
  if (!rawSvg) {
    return `<g data-node-id="${escapeXml(node.id)}" data-missing-asset="${escapeXml(node.assetId)}" transform="${buildNodeTransform(node)}"><rect width="${fmt(node.width)}" height="${fmt(node.height)}" fill="#fee2e2" stroke="#dc2626" stroke-dasharray="4 2"/></g>`;
  }

  const recolored = applyColorOverrides(rawSvg, node.colorOverrides);
  const namespaced = namespaceSvgIds(recolored, `n_${node.id}`);
  const { inner, viewBox } = unwrapSvgElement(namespaced);
  const vb = viewBox ?? node.sourceViewBox;

  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  return [
    `<g data-node-id="${escapeXml(node.id)}" data-asset-id="${escapeXml(node.assetId)}" transform="${buildNodeTransform(node)}"${opacityAttr}>`,
    `<svg x="0" y="0" width="${fmt(node.width)}" height="${fmt(node.height)}" viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.width)} ${fmt(vb.height)}" preserveAspectRatio="${escapeXml(node.preserveAspectRatio)}" overflow="visible">`,
    inner,
    `</svg>`,
    `</g>`
  ].join('');
}

function serializeShapeNode(node: ShapeNode): string {
  const dashAttr =
    node.strokeStyle === 'dashed'
      ? ` stroke-dasharray="${fmt(node.strokeWidth * 4)} ${fmt(node.strokeWidth * 2.5)}"`
      : '';
  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  const common = `fill="${escapeXml(node.fill)}" stroke="${escapeXml(node.stroke)}" stroke-width="${fmt(node.strokeWidth)}"${dashAttr}`;

  let geom = '';
  if (node.shapeKind === 'ellipse') {
    geom = `<ellipse cx="${fmt(node.width / 2)}" cy="${fmt(node.height / 2)}" rx="${fmt(node.width / 2)}" ry="${fmt(node.height / 2)}" ${common}/>`;
  } else if (node.shapeKind === 'roundedRect') {
    const r = Math.min(node.cornerRadius, node.width / 2, node.height / 2);
    geom = `<rect x="0" y="0" width="${fmt(node.width)}" height="${fmt(node.height)}" rx="${fmt(r)}" ry="${fmt(r)}" ${common}/>`;
  } else if (node.shapeKind === 'polygon') {
    const pts = `${fmt(node.width / 2)},0 ${fmt(node.width)},${fmt(node.height)} 0,${fmt(node.height)}`;
    geom = `<polygon points="${pts}" ${common}/>`;
  } else {
    geom = `<rect x="0" y="0" width="${fmt(node.width)}" height="${fmt(node.height)}" ${common}/>`;
  }
  return `<g data-node-id="${escapeXml(node.id)}" transform="${buildNodeTransform(node)}"${opacityAttr}>${geom}</g>`;
}

function serializeTextNode(node: TextNode): string {
  const fontSizePx = ptToCssPx(node.fontSizePt);
  const lineStepPx = fontSizePx * node.lineHeight;
  const baselineOffset = textBaselineOffsetPx(fontSizePx, node.lineHeight);
  const anchor = node.textAlign === 'center' ? 'middle' : node.textAlign === 'right' ? 'end' : 'start';
  const anchorX = node.textAlign === 'center' ? node.width / 2 : node.textAlign === 'right' ? node.width : 0;
  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  const lines = node.text.split(/\r?\n/);

  const tspans = lines
    .map((line, idx) => {
      const y = fmt(baselineOffset + idx * lineStepPx);
      const runs = node.runs && idx === 0 && lines.length === 1 ? node.runs : parseScientificRuns(line);
      const inner = runs
        .map((r) => {
          const weight = r.bold ? ' font-weight="bold"' : '';
          const style = r.italic ? ' font-style="italic"' : '';
          if (r.script === 'sub') {
            return `<tspan baseline-shift="sub" font-size="72%"${weight}${style}>${escapeXml(r.text)}</tspan>`;
          }
          if (r.script === 'super') {
            return `<tspan baseline-shift="super" font-size="72%"${weight}${style}>${escapeXml(r.text)}</tspan>`;
          }
          return `<tspan${weight}${style}>${escapeXml(r.text)}</tspan>`;
        })
        .join('');
      return `<tspan x="${fmt(anchorX)}" y="${y}">${inner}</tspan>`;
    })
    .join('');

  return [
    `<g data-node-id="${escapeXml(node.id)}" transform="${buildNodeTransform(node)}"${opacityAttr}>`,
    `<text font-family="${escapeXml(node.fontFamily)}" font-size="${fmt(fontSizePx)}" font-weight="${node.fontWeight}" font-style="${node.fontStyle}" fill="${escapeXml(node.fill)}" text-anchor="${anchor}" xml:space="preserve">${tspans}</text>`,
    `</g>`
  ].join('');
}

export interface ConnectorGeometry {
  d: string;
  startX: number;
  startY: number;
  startAngle: number;
  endX: number;
  endY: number;
  endAngle: number;
}

/**
 * Shared connector geometry path builder used by BOTH Canvas rendering and SVG export
 * so arrowheads, orthogonal bends, and Bézier curves match pixel-for-pixel.
 */
export function computeConnectorGeometry(node: ConnectorNode): ConnectorGeometry {
  const sx = node.sourceAnchor.x;
  const sy = node.sourceAnchor.y;
  const ex = node.targetAnchor.x;
  const ey = node.targetAnchor.y;

  if (node.curveStyle === 'orthogonal') {
    const midX = (sx + ex) / 2;
    return {
      d: `M ${fmt(sx)} ${fmt(sy)} L ${fmt(midX)} ${fmt(sy)} L ${fmt(midX)} ${fmt(ey)} L ${fmt(ex)} ${fmt(ey)}`,
      startX: sx,
      startY: sy,
      startAngle: Math.atan2(0, sx - midX),
      endX: ex,
      endY: ey,
      endAngle: Math.atan2(0, ex - midX)
    };
  }

  if (node.curveStyle === 'bezier') {
    const dx = ex - sx;
    const dy = ey - sy;
    const c1 = node.controlPoints[0] ?? { x: sx + dx * 0.45, y: sy - Math.min(60, Math.abs(dy) * 0.4 + 28) };
    const c2 = node.controlPoints[1] ?? { x: ex - dx * 0.45, y: ey + Math.min(60, Math.abs(dy) * 0.4 + 28) };
    return {
      d: `M ${fmt(sx)} ${fmt(sy)} C ${fmt(c1.x)} ${fmt(c1.y)}, ${fmt(c2.x)} ${fmt(c2.y)}, ${fmt(ex)} ${fmt(ey)}`,
      startX: sx,
      startY: sy,
      startAngle: Math.atan2(sy - c1.y, sx - c1.x),
      endX: ex,
      endY: ey,
      endAngle: Math.atan2(ey - c2.y, ex - c2.x)
    };
  }

  const angle = Math.atan2(ey - sy, ex - sx);
  return {
    d: `M ${fmt(sx)} ${fmt(sy)} L ${fmt(ex)} ${fmt(ey)}`,
    startX: sx,
    startY: sy,
    startAngle: angle + Math.PI,
    endX: ex,
    endY: ey,
    endAngle: angle
  };
}

function renderMarkerSvg(
  marker: ConnectorNode['endMarker'],
  tipX: number,
  tipY: number,
  angleRad: number,
  stroke: string,
  strokeWidth: number
): string {
  if (marker === 'none') return '';
  const size = Math.max(8, strokeWidth * 5.2);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const rot = (lx: number, ly: number): string =>
    `${fmt(tipX + lx * cos - ly * sin)},${fmt(tipY + lx * sin + ly * cos)}`;

  if (marker === 'arrow' || marker === 'double') {
    const head = `<polygon points="${rot(0, 0)} ${rot(-size, -size * 0.46)} ${rot(-size, size * 0.46)}" fill="${escapeXml(stroke)}"/>`;
    if (marker === 'double') {
      const head2 = `<polygon points="${rot(-size * 0.9, 0)} ${rot(-size * 1.9, -size * 0.46)} ${rot(-size * 1.9, size * 0.46)}" fill="${escapeXml(stroke)}"/>`;
      return head + head2;
    }
    return head;
  }

  // Scientific T-bar inhibition marker
  return `<line x1="${(tipX + -size * 0.55 * sin).toFixed(2)}" y1="${(tipY + size * 0.55 * cos).toFixed(2)}" x2="${(tipX + size * 0.55 * sin).toFixed(2)}" y2="${(tipY - size * 0.55 * cos).toFixed(2)}" stroke="${escapeXml(stroke)}" stroke-width="${fmt(strokeWidth * 1.3)}" stroke-linecap="round"/>`;
}

function serializeConnectorNode(node: ConnectorNode): string {
  const g = computeConnectorGeometry(node);
  const dashAttr =
    node.strokeStyle === 'dashed'
      ? ` stroke-dasharray="${fmt(node.strokeWidth * 4.5)} ${fmt(node.strokeWidth * 3)}"`
      : '';
  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  return [
    `<g data-node-id="${escapeXml(node.id)}"${opacityAttr}>`,
    `<path d="${g.d}" fill="none" stroke="${escapeXml(node.stroke)}" stroke-width="${fmt(node.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}/>`,
    renderMarkerSvg(node.startMarker, g.startX, g.startY, g.startAngle, node.stroke, node.strokeWidth),
    renderMarkerSvg(node.endMarker, g.endX, g.endY, g.endAngle, node.stroke, node.strokeWidth),
    `</g>`
  ].join('');
}

function serializeScaleBarNode(node: ScaleBarNode): string {
  const opacityAttr = node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : '';
  const barY = node.height - node.thickness;
  return [
    `<g data-node-id="${escapeXml(node.id)}" transform="${buildNodeTransform(node)}"${opacityAttr}>`,
    `<rect x="0" y="${fmt(barY)}" width="${fmt(node.width)}" height="${fmt(node.thickness)}" fill="${escapeXml(node.color)}"/>`,
    `<text x="${fmt(node.width / 2)}" y="${fmt(Math.max(10, barY - 4))}" font-family="Segoe UI, Liberation Sans, Arial, sans-serif" font-size="11" font-weight="bold" fill="${escapeXml(node.color)}" text-anchor="middle">${escapeXml(node.label)}</text>`,
    `</g>`
  ].join('');
}

/**
 * Pure, DOM-free serializer converting a `SceneGraph` v1 document into a clean,
 * standalone SVG preserving physical dimensions (`mm`/`cm`/`in`/`px`), z-order,
 * panels, shapes, scientific sub/superscript runs, connectors with geometric markers,
 * scale bars, single-pass `colorOverrides`, unique per-node ID namespaces, and
 * embedded license/attribution metadata.
 */
export function serializeSceneToSvg(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  options: SvgSerializeOptions = {}
): string {
  const {
    includeBackground = true,
    includePanels = true,
    includeMetadata = true,
    includeAnnotations = false
  } = options;

  const widthCss = toCssPx(doc.document.width, doc.document.unit);
  const heightCss = toCssPx(doc.document.height, doc.document.unit);
  const physicalW = `${fmt(doc.document.width)}${doc.document.unit}`;
  const physicalH = `${fmt(doc.document.height)}${doc.document.unit}`;

  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${physicalW}" height="${physicalH}" viewBox="0 0 ${fmt(widthCss)} ${fmt(heightCss)}">`,
    `<title>${escapeXml(doc.document.title)}</title>`
  ];

  if (includeMetadata) {
    const credits = buildCreditsReport(doc);
    parts.push(
      `<metadata>`,
      escapeXml(JSON.stringify({ schemaVersion: doc.schemaVersion, credits: credits.entries })),
      `</metadata>`
    );
  }

  if (includeBackground) {
    parts.push(
      `<rect width="${fmt(widthCss)}" height="${fmt(heightCss)}" fill="${escapeXml(doc.document.backgroundColor)}"/>`
    );
  }

  if (includePanels && doc.panels.length > 0) {
    parts.push(`<g data-layer="panels">`);
    for (const panel of doc.panels) {
      const fill = panel.backgroundColor ?? 'none';
      parts.push(
        `<g data-panel-id="${escapeXml(panel.id)}">`,
        `<rect x="${fmt(panel.x)}" y="${fmt(panel.y)}" width="${fmt(panel.width)}" height="${fmt(panel.height)}" rx="6" fill="${escapeXml(fill)}" stroke="#d5dde7" stroke-width="1"/>`,
        `<text x="${fmt(panel.x + 12)}" y="${fmt(panel.y + 22)}" font-family="Segoe UI, Liberation Sans, Arial, sans-serif" font-size="15" font-weight="bold" fill="#0f172a">${escapeXml(panel.label)}</text>`,
        `</g>`
      );
    }
    parts.push(`</g>`);
  }

  parts.push(`<g data-layer="nodes">`);
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (!node || !node.visible) continue;
    switch (node.type) {
      case 'icon':
        parts.push(serializeIconNode(node, svgAssetsById[node.assetId]));
        break;
      case 'shape':
        parts.push(serializeShapeNode(node));
        break;
      case 'text':
        parts.push(serializeTextNode(node));
        break;
      case 'connector':
        parts.push(serializeConnectorNode(node));
        break;
      case 'scaleBar':
        parts.push(serializeScaleBarNode(node));
        break;
      case 'pathBrush':
        parts.push(renderPathBrushSvg(node));
        break;
      case 'group':
        break;
    }
  }
  parts.push(`</g>`);

  if (includeAnnotations && doc.annotations && doc.annotations.length > 0) {
    parts.push(`<g data-layer="annotations">`);
    doc.annotations.forEach((ann, idx) => {
      const fill = ann.resolved ? '#64748b' : ann.color;
      parts.push(
        `<g data-annotation-id="${escapeXml(ann.id)}">`,
        `<circle cx="${fmt(ann.x)}" cy="${fmt(ann.y)}" r="10" fill="${escapeXml(fill)}" stroke="#ffffff" stroke-width="2"/>`,
        `<text x="${fmt(ann.x)}" y="${fmt(ann.y + 3.5)}" font-family="Segoe UI, Liberation Sans, Arial, sans-serif" font-size="10" font-weight="bold" fill="#ffffff" text-anchor="middle">${idx + 1}</text>`,
        `</g>`
      );
    });
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return parts.join('');
}
