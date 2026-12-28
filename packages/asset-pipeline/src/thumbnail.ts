import { Resvg } from '@resvg/resvg-js';

/**
 * Renders a normalized SVG into a crisp transparent PNG thumbnail using resvg (Rust N-API).
 */
export function renderSvgThumbnailPng(svgMarkup: string, maxWidth = 160): Buffer {
  const resvg = new Resvg(svgMarkup, {
    fitTo: {
      mode: 'width',
      value: maxWidth
    },
    font: {
      loadSystemFonts: false
    }
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}
