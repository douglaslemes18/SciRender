import DOMPurify from 'dompurify';

/**
 * Second-layer client-side SVG sanitization (defense in depth) before any SVG
 * enters the Canvas bitmap decoder or inline preview.
 */
export function sanitizeSvgClient(rawSvg: string): string {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'link', 'meta', 'a', 'style'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus', 'onanimationstart'],
    ADD_ATTR: ['xlink:href', 'preserveAspectRatio', 'viewBox', 'overflow']
  });
}
