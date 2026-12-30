import {
  applyColorOverrides,
  buildPathBrushPrimitives,
  computeConnectorGeometry,
  dpiScaleFactor,
  parseScientificRuns,
  ptToCssPx,
  runsToPlainText,
  serializeSceneToSvg,
  textBaselineOffsetPx,
  toCssPx,
  toExportPx,
  validateSceneGraph,
  type ConnectorNode,
  type IconNode,
  type PathBrushNode,
  type ScaleBarNode,
  type SceneGraph,
  type ShapeNode,
  type TextNode
} from '@scifig/editor-core';
import { encodeRgbaToEpsBlob, encodeRgbaToTiffBlob } from './tiff-encoder.js';

export interface ExportSvgReport {
  svg: string;
  widthPhysical: string;
  heightPhysical: string;
  uniqueIds: number;
  duplicateIds: number;
  bytes: number;
}

export interface ExportPngReport {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  dpi: number;
  usedOffscreenCanvas: boolean;
}

export interface ExportOptions {
  transparentBackground?: boolean;
  includeAnnotations?: boolean;
  /** Optional custom raster output width in pixels (PNG/TIFF/EPS); preserves aspect ratio (contain, centered). */
  targetWidthPx?: number;
  /** Optional custom raster output height in pixels (PNG/TIFF/EPS); preserves aspect ratio (contain, centered). */
  targetHeightPx?: number;
}

export function buildSceneSvgReport(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  options: ExportOptions = {}
): ExportSvgReport {
  const svg = serializeSceneToSvg(doc, svgAssetsById, {
    includeBackground: !options.transparentBackground,
    includePanels: true,
    includeMetadata: true,
    includeAnnotations: Boolean(options.includeAnnotations)
  });
  const ids = [...svg.matchAll(/(?<![\w-])id="([^"]+)"/g)].map((m) => m[1] ?? '');
  const uniqueIds = new Set(ids).size;
  return {
    svg,
    widthPhysical: `${doc.document.width}${doc.document.unit}`,
    heightPhysical: `${doc.document.height}${doc.document.unit}`,
    uniqueIds,
    duplicateIds: ids.length - uniqueIds,
    bytes: new Blob([svg]).size
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvgFile(svg: string, filename: string): void {
  downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}

export function downloadScifigFile(doc: SceneGraph, filename?: string): void {
  const safeName = (filename ?? doc.document.title)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-|-$/g, '') || 'figura';
  const json = JSON.stringify(doc, null, 2);
  downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), `${safeName}.scifig`);
}

const MAX_SCIFIG_BYTES = 25 * 1024 * 1024;

export async function readScifigFile(file: File): Promise<SceneGraph> {
  if (file.size > MAX_SCIFIG_BYTES) {
    throw new Error('Arquivo .scifig excede o limite de 25 MB.');
  }
  const text = await file.text();
  const parsed: unknown = JSON.parse(text);
  return validateSceneGraph(parsed);
}

/**
 * Exports a real vector PDF (sRGB) via an isolated print popup sized to the
 * exact physical dimensions (`@page { size: W H; margin: 0 }`) containing the clean SVG
 * rendered via an `image/svg+xml` Blob URL inside `<img>` (zero `document.write`,
 * no active SVG script execution, and severed `window.opener`).
 */
export function exportScenePdfVector(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  options: ExportOptions = {}
): void {
  const { svg } = buildSceneSvgReport(doc, svgAssetsById, options);
  const w = `${doc.document.width}${doc.document.unit}`;
  const h = `${doc.document.height}${doc.document.unit}`;
  const safeBg = options.transparentBackground
    ? 'transparent'
    : /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$|^(?:transparent|white|black)$/i.test(
          doc.document.backgroundColor.trim()
        )
      ? doc.document.backgroundColor.trim()
      : '#ffffff';

  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) {
    throw new Error('Pop-up bloqueado pelo navegador. Permita pop-ups para gerar o PDF vetorial.');
  }
  try {
    win.opener = null;
  } catch {
    // Ignore if browser locks opener
  }

  const d = win.document;
  d.title = doc.document.title || 'SciRender Figure';

  // Ensure clean head/body without document.write
  while (d.head.firstChild) d.head.removeChild(d.head.firstChild);
  while (d.body.firstChild) d.body.removeChild(d.body.firstChild);

  const meta = d.createElement('meta');
  meta.setAttribute('charset', 'utf-8');
  d.head.appendChild(meta);

  const style = d.createElement('style');
  style.textContent = `@page { size: ${w} ${h}; margin: 0; }
html, body { margin: 0; padding: 0; width: ${w}; height: ${h}; background: ${safeBg}; overflow: hidden; }
img { display: block; width: ${w}; height: ${h}; object-fit: contain; }`;
  d.head.appendChild(style);

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);
  const img = d.createElement('img');
  img.alt = doc.document.title || 'SciRender Figure';
  img.src = blobUrl;

  const cleanup = () => {
    URL.revokeObjectURL(blobUrl);
  };
  win.addEventListener('beforeunload', cleanup, { once: true });
  img.onload = () => {
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } finally {
        setTimeout(cleanup, 60_000);
      }
    }, 180);
  };
  img.onerror = cleanup;
  d.body.appendChild(img);
}

async function loadSvgImage(svgMarkup: string, pixelW: number, pixelH: number): Promise<HTMLImageElement> {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.width = Math.max(1, Math.round(pixelW));
    img.height = Math.max(1, Math.round(pixelH));
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Falha ao rasterizar SVG na exportação PNG.'));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawShape(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: ShapeNode
): void {
  ctx.fillStyle = node.fill;
  ctx.strokeStyle = node.stroke;
  ctx.lineWidth = node.strokeWidth;
  ctx.setLineDash(node.strokeStyle === 'dashed' ? [node.strokeWidth * 4, node.strokeWidth * 2.5] : []);

  if (node.shapeKind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(node.width / 2, node.height / 2, node.width / 2, node.height / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (node.strokeWidth > 0) ctx.stroke();
  } else if (node.shapeKind === 'roundedRect') {
    drawRoundedRectPath(ctx, 0, 0, node.width, node.height, node.cornerRadius);
    ctx.fill();
    if (node.strokeWidth > 0) ctx.stroke();
  } else if (node.shapeKind === 'polygon') {
    ctx.beginPath();
    ctx.moveTo(node.width / 2, 0);
    ctx.lineTo(node.width, node.height);
    ctx.lineTo(0, node.height);
    ctx.closePath();
    ctx.fill();
    if (node.strokeWidth > 0) ctx.stroke();
  } else {
    ctx.fillRect(0, 0, node.width, node.height);
    if (node.strokeWidth > 0) ctx.strokeRect(0, 0, node.width, node.height);
  }
}

function drawText(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: TextNode
): void {
  const fontSizePx = ptToCssPx(node.fontSizePt);
  const lineStepPx = fontSizePx * node.lineHeight;
  const baselineOffset = textBaselineOffsetPx(fontSizePx, node.lineHeight);
  ctx.fillStyle = node.fill;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const lines = node.text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const runs = node.runs && idx === 0 && lines.length === 1 ? node.runs : parseScientificRuns(line);
    const yBase = baselineOffset + idx * lineStepPx;

    // Measure total line width for center/right alignment
    let totalW = 0;
    const widths: number[] = [];
    for (const r of runs) {
      const sz = r.script === 'normal' ? fontSizePx : fontSizePx * 0.72;
      const w = r.bold ? 'bold' : node.fontWeight;
      const st = r.italic ? 'italic' : node.fontStyle;
      ctx.font = `${st} ${w} ${sz}px ${node.fontFamily}`;
      const rw = ctx.measureText(r.text).width;
      widths.push(rw);
      totalW += rw;
    }

    let cursorX =
      node.textAlign === 'center'
        ? (node.width - totalW) / 2
        : node.textAlign === 'right'
        ? node.width - totalW
        : 0;

    runs.forEach((r, ri) => {
      const sz = r.script === 'normal' ? fontSizePx : fontSizePx * 0.72;
      const w = r.bold ? 'bold' : node.fontWeight;
      const st = r.italic ? 'italic' : node.fontStyle;
      const yShift = r.script === 'sub' ? fontSizePx * 0.22 : r.script === 'super' ? -fontSizePx * 0.32 : 0;
      ctx.font = `${st} ${w} ${sz}px ${node.fontFamily}`;
      ctx.fillText(r.text, cursorX, yBase + yShift);
      cursorX += widths[ri] ?? ctx.measureText(runsToPlainText([r])).width;
    });
  });
}

function drawMarker(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  marker: ConnectorNode['endMarker'],
  tipX: number,
  tipY: number,
  angleRad: number,
  stroke: string,
  strokeWidth: number
): void {
  if (marker === 'none') return;
  const size = Math.max(8, strokeWidth * 5.2);
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angleRad);
  ctx.fillStyle = stroke;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = strokeWidth * 1.3;
  ctx.setLineDash([]);
  if (marker === 'arrow' || marker === 'double') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.46);
    ctx.lineTo(-size, size * 0.46);
    ctx.closePath();
    ctx.fill();
    if (marker === 'double') {
      ctx.beginPath();
      ctx.moveTo(-size * 0.9, 0);
      ctx.lineTo(-size * 1.9, -size * 0.46);
      ctx.lineTo(-size * 1.9, size * 0.46);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.55);
    ctx.lineTo(0, size * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

function drawConnector(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: ConnectorNode
): void {
  const g = computeConnectorGeometry(node);
  ctx.save();
  ctx.strokeStyle = node.stroke;
  ctx.lineWidth = node.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(node.strokeStyle === 'dashed' ? [node.strokeWidth * 4.5, node.strokeWidth * 3] : []);
  if (typeof Path2D !== 'undefined') {
    ctx.stroke(new Path2D(g.d));
  }
  drawMarker(ctx, node.startMarker, g.startX, g.startY, g.startAngle, node.stroke, node.strokeWidth);
  drawMarker(ctx, node.endMarker, g.endX, g.endY, g.endAngle, node.stroke, node.strokeWidth);
  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: ScaleBarNode
): void {
  const barY = node.height - node.thickness;
  ctx.fillStyle = node.color;
  ctx.fillRect(0, barY, node.width, node.thickness);
  ctx.font = 'bold 11px Segoe UI, Liberation Sans, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(node.label, node.width / 2, Math.max(10, barY - 4));
}

async function drawIcon(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: IconNode,
  rawSvg: string | undefined,
  scale: number
): Promise<void> {
  if (!rawSvg) return;
  const recolored = applyColorOverrides(rawSvg, node.colorOverrides);
  const img = await loadSvgImage(
    recolored,
    node.width * Math.abs(node.scaleX) * scale,
    node.height * Math.abs(node.scaleY) * scale
  );
  ctx.drawImage(img, 0, 0, node.width, node.height);
}

function drawPathBrush(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  node: PathBrushNode
): void {
  const prims = buildPathBrushPrimitives(node);
  ctx.setLineDash([]);
  for (const p of prims) {
    ctx.save();
    if (p.opacity !== undefined) ctx.globalAlpha *= p.opacity;
    if (p.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.strokeWidth;
      ctx.lineCap = 'round';
      ctx.stroke();
    } else if (p.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.fill;
      ctx.fill();
      if (p.stroke) {
        ctx.strokeStyle = p.stroke;
        ctx.lineWidth = p.strokeWidth ?? 1;
        ctx.stroke();
      }
    } else if (p.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(p.cx, p.cy, p.rx, p.ry, (p.rotationDeg * Math.PI) / 180, 0, Math.PI * 2);
      ctx.fillStyle = p.fill;
      ctx.fill();
      if (p.stroke) {
        ctx.strokeStyle = p.stroke;
        ctx.lineWidth = p.strokeWidth ?? 1;
        ctx.stroke();
      }
    } else if (p.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(p.points[0]!.x, p.points[0]!.y);
      for (let i = 1; i < p.points.length; i++) {
        ctx.lineTo(p.points[i]!.x, p.points[i]!.y);
      }
      if (p.closed) ctx.closePath();
      if (p.fill) {
        ctx.fillStyle = p.fill;
        ctx.fill();
      }
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.strokeWidth;
      ctx.lineCap = p.lineCap ?? 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }
}

async function renderSceneToRasterCanvas(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  dpi: 150 | 300 | 600,
  options: ExportOptions = {}
): Promise<{
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  widthPx: number;
  heightPx: number;
  usedOffscreen: boolean;
}> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const widthCss = toCssPx(doc.document.width, doc.document.unit);
  const heightCss = toCssPx(doc.document.height, doc.document.unit);
  const hasCustomSize =
    typeof options.targetWidthPx === 'number' &&
    typeof options.targetHeightPx === 'number' &&
    options.targetWidthPx > 0 &&
    options.targetHeightPx > 0;
  const clampPx = (v: number) => Math.max(16, Math.min(12000, Math.round(v)));
  const widthPx = hasCustomSize
    ? clampPx(options.targetWidthPx!)
    : toExportPx(doc.document.width, doc.document.unit, dpi);
  const heightPx = hasCustomSize
    ? clampPx(options.targetHeightPx!)
    : toExportPx(doc.document.height, doc.document.unit, dpi);

  const fitScale = hasCustomSize
    ? Math.min(widthPx / Math.max(1, widthCss), heightPx / Math.max(1, heightCss))
    : widthPx / Math.max(1, widthCss);
  const scale = hasCustomSize ? Math.max(1, fitScale) : dpiScaleFactor(dpi);
  const offsetX = hasCustomSize ? (widthPx - widthCss * fitScale) / 2 : 0;
  const offsetY = hasCustomSize ? (heightPx - heightCss * fitScale) / 2 : 0;

  const usedOffscreen = typeof OffscreenCanvas !== 'undefined';
  const canvas: OffscreenCanvas | HTMLCanvasElement = usedOffscreen
    ? new OffscreenCanvas(widthPx, heightPx)
    : Object.assign(document.createElement('canvas'), { width: widthPx, height: heightPx });

  const ctx = (
    usedOffscreen
      ? (canvas as OffscreenCanvas).getContext('2d')
      : (canvas as HTMLCanvasElement).getContext('2d')
  ) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) {
    throw new Error('Não foi possível inicializar contexto 2D para exportação.');
  }

  // Paint full target canvas background first (so contain letterboxing stays seamless)
  if (!options.transparentBackground) {
    ctx.fillStyle = doc.document.backgroundColor;
    ctx.fillRect(0, 0, widthPx, heightPx);
  }

  ctx.translate(offsetX, offsetY);
  ctx.scale(fitScale, fitScale);

  for (const panel of doc.panels) {
    if (panel.backgroundColor) {
      ctx.fillStyle = panel.backgroundColor;
      drawRoundedRectPath(ctx, panel.x, panel.y, panel.width, panel.height, 6);
      ctx.fill();
    }
    ctx.strokeStyle = '#d5dde7';
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    drawRoundedRectPath(ctx, panel.x, panel.y, panel.width, panel.height, 6);
    ctx.stroke();
    ctx.font = 'bold 15px Segoe UI, Liberation Sans, Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(panel.label, panel.x + 12, panel.y + 22);
  }

  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (!node || !node.visible) continue;
    ctx.save();
    ctx.globalAlpha = node.opacity;
    if (node.type === 'connector') {
      drawConnector(ctx, node);
    } else if (node.type === 'pathBrush') {
      drawPathBrush(ctx, node);
    } else {
      ctx.translate(node.x, node.y);
      if (node.rotation !== 0) {
        ctx.rotate((node.rotation * Math.PI) / 180);
      }
      const sx = node.scaleX * (node.flipX ? -1 : 1);
      const sy = node.scaleY * (node.flipY ? -1 : 1);
      if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

      if (node.type === 'shape') drawShape(ctx, node);
      else if (node.type === 'text') drawText(ctx, node);
      else if (node.type === 'scaleBar') drawScaleBar(ctx, node);
      else if (node.type === 'icon') await drawIcon(ctx, node, svgAssetsById[node.assetId], scale);
    }
    ctx.restore();
  }

  if (options.includeAnnotations && doc.annotations && doc.annotations.length > 0) {
    doc.annotations.forEach((ann, idx) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ann.x, ann.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = ann.resolved ? '#64748b' : ann.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = 'bold 10px Segoe UI, Liberation Sans, Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), ann.x, ann.y + 0.5);
      ctx.restore();
    });
  }

  return { canvas, ctx, widthPx, heightPx, usedOffscreen };
}

export async function exportScenePng(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  dpi: 150 | 300 | 600 = 300,
  options: ExportOptions = {}
): Promise<ExportPngReport> {
  const { canvas, widthPx, heightPx, usedOffscreen } = await renderSceneToRasterCanvas(
    doc,
    svgAssetsById,
    dpi,
    options
  );
  const blob =
    canvas instanceof OffscreenCanvas
      ? await canvas.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar PNG.'))), 'image/png')
        );

  return { blob, widthPx, heightPx, dpi, usedOffscreenCanvas: usedOffscreen };
}

export async function exportSceneTiff(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  dpi: 300 | 600 = 600,
  options: ExportOptions = {}
): Promise<{ blob: Blob; widthPx: number; heightPx: number; dpi: number }> {
  const { ctx, widthPx, heightPx } = await renderSceneToRasterCanvas(
    doc,
    svgAssetsById,
    dpi,
    { ...options, transparentBackground: false }
  );
  const imgData = ctx.getImageData(0, 0, widthPx, heightPx);
  const blob = encodeRgbaToTiffBlob(imgData.data, widthPx, heightPx, dpi);
  return { blob, widthPx, heightPx, dpi };
}

export async function exportSceneEps(
  doc: SceneGraph,
  svgAssetsById: Readonly<Record<string, string>>,
  dpi: 150 | 300 | 600 = 300,
  colorMode: 'rgb' | 'cmyk' = 'cmyk',
  options: ExportOptions = {}
): Promise<{ blob: Blob; widthPx: number; heightPx: number; colorMode: 'rgb' | 'cmyk' }> {
  const { ctx, widthPx, heightPx } = await renderSceneToRasterCanvas(
    doc,
    svgAssetsById,
    dpi,
    { ...options, transparentBackground: false }
  );
  const imgData = ctx.getImageData(0, 0, widthPx, heightPx);
  const widthCss = toCssPx(doc.document.width, doc.document.unit);
  const heightCss = toCssPx(doc.document.height, doc.document.unit);
  const widthPt = (widthCss / 96) * 72;
  const heightPt = (heightCss / 96) * 72;
  const blob = encodeRgbaToEpsBlob(
    imgData.data,
    widthPx,
    heightPx,
    widthPt,
    heightPt,
    doc.document.title,
    colorMode
  );
  return { blob, widthPx, heightPx, colorMode };
}

export function downloadGenericBlob(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}
