export const SVG_LIMITS = {
  maxBytes: 2 * 1024 * 1024, // 2 MB
  maxNodes: 15_000,
  maxDepth: 64,
  maxUseExpansions: 500
} as const;

export const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textPath',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
  'pattern',
  'marker',
  'filter',
  'feBlend',
  'feColorMatrix',
  'feComponentTransfer',
  'feComposite',
  'feConvolveMatrix',
  'feDiffuseLighting',
  'feDisplacementMap',
  'feDistantLight',
  'feDropShadow',
  'feFlood',
  'feFuncA',
  'feFuncB',
  'feFuncG',
  'feFuncR',
  'feGaussianBlur',
  'feMerge',
  'feMergeNode',
  'feMorphology',
  'feOffset',
  'fePointLight',
  'feSpecularLighting',
  'feSpotLight',
  'feTile',
  'feTurbulence',
  'style',
  'switch'
]);

export const FORBIDDEN_SVG_TAGS = new Set([
  'script',
  'foreignObject',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'audio',
  'video',
  'canvas',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'a'
]);

export const PAINT_PROPERTIES = new Set([
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
  'color'
]);

export const PRESENTATION_PROPERTIES = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'stop-color',
  'stop-opacity',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'color',
  'display',
  'visibility',
  'clip-path',
  'clip-rule',
  'mask',
  'filter',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'marker-start',
  'marker-mid',
  'marker-end',
  'mix-blend-mode',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'color-interpolation',
  'color-interpolation-filters',
  'enable-background'
]);

const SAFE_ILLUSTRATOR_ENTITY_RE =
  /<!ENTITY\s+(?:ns_[a-zA-Z0-9_]+|adobe_[a-zA-Z0-9_]+|stEvt|stRef)\s+"https?:\/\/(?:ns\.adobe\.com|www\.w3\.org|purl\.org)\/[^"&<>]*"\s*>/gi;

/**
 * Strips strictly allowlisted Adobe Illustrator namespace DTD headers (which contain no entity
 * expansion / Billion Laughs risk) before running the strict XML Bomb check.
 */
export function stripSafeDoctypeHeader(rawSvg: string): string {
  return rawSvg.replace(/<!\s*DOCTYPE\s+svg\b[^[>]*\[([\s\S]*?)\]\s*>/gi, (full, body: string) => {
    const remainder = body.replace(SAFE_ILLUSTRATOR_ENTITY_RE, '').replace(/<!--[\s\S]*?-->/g, '').trim();
    // If anything remains inside the internal DTD subset, leave it intact so assertSafeRawSvg rejects it!
    return remainder.length === 0 ? '' : full;
  });
}

export function assertSafeRawSvg(rawSvg: string): void {
  const bytes = Buffer.byteLength(rawSvg, 'utf8');
  if (bytes === 0) {
    throw new Error('SVG vazio.');
  }
  if (bytes > SVG_LIMITS.maxBytes) {
    throw new Error(`SVG excede limite máximo de ${SVG_LIMITS.maxBytes} bytes (${bytes} bytes).`);
  }
  const checked = stripSafeDoctypeHeader(rawSvg);
  if (/<!\s*ENTITY\b/i.test(checked)) {
    throw new Error('SVG rejeitado: contém declaração <!ENTITY> (risco XML Bomb).');
  }
  if (/<!\s*DOCTYPE\b[\s\S]*?\[/i.test(checked)) {
    throw new Error('SVG rejeitado: contém DTD interno em <!DOCTYPE> (risco XML Bomb).');
  }
}

export function isUnsafeUrl(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return false;
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('vbscript:')) return true;
  if (trimmed.startsWith('http:') || trimmed.startsWith('https:') || trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('file:') || trimmed.startsWith('ftp:')) return true;
  if (trimmed.startsWith('data:')) {
    // Only allow safe embedded PNG/JPEG/WebP raster data URLs if encountered in pattern/filter? Block all by default for strict safety.
    return !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(value.trim());
  }
  return false;
}
