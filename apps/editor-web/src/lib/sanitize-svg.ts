import DOMPurify from 'dompurify';

const SAFE_INTERNAL_FRAGMENT_RE = /^#[\w.:-]+$/;
const SAFE_RASTER_DATA_URI_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

let hookRegistered = false;
function ensureUriHook(): void {
  if (hookRegistered) return;
  hookRegistered = true;
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    const attr = data.attrName.toLowerCase();
    if (attr !== 'href' && attr !== 'xlink:href') return;
    const val = (data.attrValue ?? '').trim();
    if (!SAFE_INTERNAL_FRAGMENT_RE.test(val) && !SAFE_RASTER_DATA_URI_RE.test(val)) {
      data.keepAttr = false;
    }
  });
}

/**
 * Second-layer client-side SVG sanitization (defense in depth) before any SVG
 * enters the Canvas bitmap decoder or inline preview.
 * Blocks external `http(s)://`, `javascript:`, `file:`, and `data:image/svg+xml` references.
 */
export function sanitizeSvgClient(rawSvg: string): string {
  ensureUriHook();
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'link', 'meta', 'a', 'style'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus', 'onanimationstart'],
    ADD_ATTR: ['xlink:href', 'preserveAspectRatio', 'viewBox', 'overflow']
  });
}
