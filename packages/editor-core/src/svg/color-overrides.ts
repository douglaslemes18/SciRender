import { normalizeColorToHex } from './colors.js';

/**
 * Applies a color override map (`originalHex -> replacementColor`) in a SINGLE PASS
 * over SVG paint attributes and inline CSS declarations.
 *
 * Single-pass replacement guarantees that chained mappings such as
 * `{ "#111111": "#222222", "#222222": "#00ff00" }` never interfere with each other.
 */
export function applyColorOverrides(
  svgMarkup: string,
  colorOverrides: Readonly<Record<string, string>>
): string {
  const entries = Object.entries(colorOverrides);
  if (entries.length === 0) return svgMarkup;

  const lookup = new Map<string, string>();
  for (const [orig, next] of entries) {
    const origKey = normalizeColorToHex(orig);
    const trimmedNext = next.trim().toLowerCase();
    const nextVal =
      normalizeColorToHex(next) ??
      (trimmedNext === 'none' || trimmedNext === 'transparent' || trimmedNext === 'currentcolor'
        ? trimmedNext
        : null);
    if (origKey && nextVal) {
      lookup.set(origKey, nextVal);
    }
  }
  if (lookup.size === 0) return svgMarkup;

  // Replace paint presentation attributes in one pass
  const afterAttrs = svgMarkup.replace(
    /\b(fill|stroke|stop-color|flood-color|lighting-color)(\s*=\s*)(["'])([^"']+)\3/gi,
    (full, prop: string, eq: string, quote: string, rawVal: string) => {
      const normalized = normalizeColorToHex(rawVal);
      if (!normalized) return full;
      const replacement = lookup.get(normalized);
      if (!replacement) return full;
      return `${prop}${eq}${quote}${replacement}${quote}`;
    }
  );

  // Replace paint declarations inside style="..." in one pass
  return afterAttrs.replace(/\b(style\s*=\s*)(["'])([^"']*)\2/gi, (_full, attr: string, quote: string, css: string) => {
    const nextCss = css.replace(
      /\b(fill|stroke|stop-color|flood-color|lighting-color)(\s*:\s*)([^;]+)/gi,
      (decl, prop: string, sep: string, rawVal: string) => {
        const cleanVal = rawVal.replace(/\s*!important\s*$/i, '').trim();
        const important = /\s*!important\s*$/i.test(rawVal) ? ' !important' : '';
        const normalized = normalizeColorToHex(cleanVal);
        if (!normalized) return decl;
        const replacement = lookup.get(normalized);
        if (!replacement) return decl;
        return `${prop}${sep}${replacement}${important}`;
      }
    );
    return `${attr}${quote}${nextCss}${quote}`;
  });
}

function sanitizePrefix(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^(\d)/, 'n_$1');
}

/**
 * Deterministically prefixes every internal SVG ID and fragment reference so multiple
 * SVGs (even from distinct sources that all define `id="grad1"` or `id="clip0"`)
 * can coexist inside a single combined SVG document with zero collisions.
 */
export function namespaceSvgIds(svgMarkup: string, rawPrefix: string): string {
  const prefix = sanitizePrefix(rawPrefix);
  const idMap = new Map<string, string>();

  const idDeclRegex = /(?<![\w-])id\s*=\s*(["'])([^"']+)\1/gi;
  for (const match of svgMarkup.matchAll(idDeclRegex)) {
    const originalId = match[2];
    if (!originalId) continue;
    if (!idMap.has(originalId)) {
      idMap.set(originalId, `${prefix}__${originalId}`);
    }
  }

  if (idMap.size === 0) return svgMarkup;

  const mapRefId = (id: string): string => idMap.get(id) ?? id;

  // 1. Prefix id="..." declarations (excluding data-*-id, etc.)
  let out = svgMarkup.replace(
    /(?<![\w-])id\s*=\s*(["'])([^"']+)\1/gi,
    (_full, quote: string, id: string) => `id=${quote}${mapRefId(id)}${quote}`
  );

  // 2. Prefix href="#..." and xlink:href="#..."
  out = out.replace(
    /\b((?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/gi,
    (_full, attr: string, quote: string, id: string) => `${attr}${quote}#${mapRefId(id)}${quote}`
  );

  // 3. Prefix url(#...) everywhere (attributes and inline style="...")
  out = out.replace(/url\(\s*(["']?)#([^)'"\s]+)\1\s*\)/gi, (_full, quote: string, id: string) => {
    return `url(${quote}#${mapRefId(id)}${quote})`;
  });

  // 4. Prefix space-separated ID list attributes (aria-labelledby, aria-describedby)
  out = out.replace(
    /\b(aria-labelledby|aria-describedby)(\s*=\s*)(["'])([^"']+)\3/gi,
    (_full, attr: string, eq: string, quote: string, val: string) => {
      const mapped = val
        .split(/\s+/)
        .filter(Boolean)
        .map(mapRefId)
        .join(' ');
      return `${attr}${eq}${quote}${mapped}${quote}`;
    }
  );

  // 5. Prefix CSS #id selectors if any <style> block remains
  out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_full, open: string, css: string, close: string) => {
    const nextCss = css.replace(/#([a-zA-Z_][\w-]*)/g, (_m, id: string) => `#${mapRefId(id)}`);
    return `${open}${nextCss}${close}`;
  });

  return out;
}

/**
 * Strips the outer `<svg ...>...</svg>` wrapper, returning its inner markup and parsed viewBox.
 */
export function unwrapSvgElement(svgMarkup: string): {
  inner: string;
  viewBox: { x: number; y: number; width: number; height: number } | null;
} {
  const openMatch = /<svg\b([^>]*)>/i.exec(svgMarkup);
  const closeIdx = svgMarkup.toLowerCase().lastIndexOf('</svg>');
  if (!openMatch || closeIdx === -1) {
    return { inner: svgMarkup, viewBox: null };
  }
  const attrs = openMatch[1] ?? '';
  const inner = svgMarkup.slice(openMatch.index + openMatch[0].length, closeIdx);
  const vbMatch = /\bviewBox\s*=\s*["']\s*([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([\d.eE+]+)[,\s]+([\d.eE+]+)\s*["']/i.exec(
    attrs
  );
  if (vbMatch && vbMatch[1] && vbMatch[2] && vbMatch[3] && vbMatch[4]) {
    const width = parseFloat(vbMatch[3]);
    const height = parseFloat(vbMatch[4]);
    if (width > 0 && height > 0) {
      return {
        inner,
        viewBox: {
          x: parseFloat(vbMatch[1]),
          y: parseFloat(vbMatch[2]),
          width,
          height
        }
      };
    }
  }
  return { inner, viewBox: null };
}
