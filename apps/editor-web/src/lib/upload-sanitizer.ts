import {
  extractColorsFromSvg,
  namespaceSvgIds,
  unwrapSvgElement,
  type ViewBox
} from '@scifig/editor-core';
import { sanitizeSvgClient } from './sanitize-svg.js';

export interface ProcessedUserUpload {
  assetId: string;
  title: string;
  svg: string;
  viewBox: ViewBox;
  extractedColors: string[];
  hash: string;
  neutralizedThreats: number;
}

async function sha16(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return Math.random().toString(16).slice(2, 18);
}

/**
 * Sanitizes a user-uploaded SVG strictly on the client before rendering or saving:
 * counts & strips `<script>`, `<foreignObject>`, inline `on*` handlers, unsafe URLs,
 * namespaces internal IDs, and extracts palette colors.
 */
export async function processUploadedSvgFile(file: File): Promise<ProcessedUserUpload> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('SVG muito grande (máximo 4 MB na sessão local).');
  }
  const raw = await file.text();
  const threatMatches =
    raw.match(/<script\b|<foreignObject\b|<iframe\b|\bon[a-z]+\s*=|javascript:/gi) ?? [];

  const sanitized = sanitizeSvgClient(raw);
  if (!sanitized.toLowerCase().includes('<svg')) {
    throw new Error('Arquivo SVG inválido ou totalmente bloqueado pela sanitização.');
  }

  const hash = await sha16(sanitized);
  const assetId = `upload_svg_${hash}`;
  const namespaced = namespaceSvgIds(sanitized, `up_${hash}`);
  const { viewBox } = unwrapSvgElement(namespaced);
  const resolvedVb: ViewBox = viewBox ?? { x: 0, y: 0, width: 120, height: 120 };
  const extractedColors = extractColorsFromSvg(namespaced);

  return {
    assetId,
    title: file.name.replace(/\.svg$/i, '') || 'SVG enviado',
    svg: namespaced,
    viewBox: resolvedVb,
    extractedColors,
    hash,
    neutralizedThreats: threatMatches.length
  };
}

/**
 * Wraps a user-uploaded raster image (PNG/JPEG/WebP) into a clean embedded SVG
 * so it participates seamlessly in the Scene Graph, transforms, SVG export, and PNG/PDF export.
 */
export async function processUploadedImageFile(file: File): Promise<ProcessedUserUpload> {
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Imagem muito grande (máximo 6 MB na sessão local).');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Falha ao ler imagem local.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 200, h: img.naturalHeight || 200 });
    img.onerror = () => reject(new Error('Imagem inválida ou corrompida.'));
    img.src = dataUrl;
  });

  // Include sampled dataUrl bytes so distinct images with the same name/size/dims never collide
  const sampleHead = dataUrl.slice(0, 256);
  const sampleMid = dataUrl.slice(Math.floor(dataUrl.length / 2), Math.floor(dataUrl.length / 2) + 256);
  const sampleTail = dataUrl.slice(-256);
  const hash = await sha16(`${file.name}:${dims.w}x${dims.h}:${file.size}:${sampleHead}:${sampleMid}:${sampleTail}`);
  const assetId = `upload_img_${hash}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}"><image href="${dataUrl}" width="${dims.w}" height="${dims.h}" preserveAspectRatio="xMidYMid meet"/></svg>`;

  return {
    assetId,
    title: file.name.replace(/\.(png|jpe?g|webp)$/i, '') || 'Imagem enviada',
    svg,
    viewBox: { x: 0, y: 0, width: dims.w, height: dims.h },
    extractedColors: [],
    hash,
    neutralizedThreats: 0
  };
}
