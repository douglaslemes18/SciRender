const NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  aqua: '#00ffff',
  magenta: '#ff00ff',
  fuchsia: '#ff00ff',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  maroon: '#800000',
  olive: '#808000',
  lime: '#00ff00',
  teal: '#008080',
  navy: '#000080',
  purple: '#800080',
  orange: '#ffa500',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  gold: '#ffd700',
  coral: '#ff7f50',
  crimson: '#dc143c',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lightblue: '#add8e6',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  lightgreen: '#90ee90',
  lightpink: '#ffb6c1',
  lightyellow: '#ffffe0',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgray: '#a9a9a9',
  darkgrey: '#a9a9a9',
  darkgreen: '#006400',
  darkred: '#8b0000',
  salmon: '#fa8072',
  skyblue: '#87ceeb',
  slate: '#708090',
  slategray: '#708090',
  slategrey: '#708090',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  tomato: '#ff6347',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  beige: '#f5f5dc',
  chocolate: '#d2691e',
  cornflowerblue: '#6495ed',
  forestgreen: '#228b22',
  hotpink: '#ff69b4',
  limegreen: '#32cd32',
  mediumblue: '#0000cd',
  mediumseagreen: '#3cb371',
  midnightblue: '#191970',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegreen: '#98fb98',
  plum: '#dda0dd',
  royalblue: '#4169e1',
  seagreen: '#2e8b57',
  sienna: '#a0522d',
  springgreen: '#00ff7f'
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function byteToHex(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0');
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s / 100));
  const lig = Math.max(0, Math.min(1, l / 100));
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return `#${byteToHex((r + m) * 255)}${byteToHex((g + m) * 255)}${byteToHex((b + m) * 255)}`;
}

/**
 * Normalizes a CSS/SVG color string into canonical lowercase `#rrggbb`.
 * Returns `null` for non-paint keywords (`none`, `transparent`, `currentColor`, `inherit`, `url(...)`).
 */
export function normalizeColorToHex(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (
    !value ||
    value === 'none' ||
    value === 'transparent' ||
    value === 'currentcolor' ||
    value === 'inherit' ||
    value.startsWith('url(')
  ) {
    return null;
  }

  const named = NAMED_COLORS[value];
  if (named) return named;

  const hex3 = /^#([0-9a-f]{3})$/.exec(value);
  if (hex3 && hex3[1]) {
    const [r, g, b] = hex3[1];
    return `#${r}${r}${g}${g}${b}${b}`;
  }

  const hex4 = /^#([0-9a-f]{4})$/.exec(value);
  if (hex4 && hex4[1]) {
    const [r, g, b, a] = hex4[1];
    if (a === '0') return null;
    return `#${r}${r}${g}${g}${b}${b}`;
  }

  const hex6 = /^#([0-9a-f]{6})$/.exec(value);
  if (hex6 && hex6[1]) {
    return `#${hex6[1]}`;
  }

  const hex8 = /^#([0-9a-f]{8})$/.exec(value);
  if (hex8 && hex8[1]) {
    if (hex8[1].slice(6, 8) === '00') return null;
    return `#${hex8[1].slice(0, 6)}`;
  }

  const rgbMatch = /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/.exec(
    value
  );
  if (rgbMatch && rgbMatch[1] && rgbMatch[2] && rgbMatch[3]) {
    const parseChannel = (token: string): number =>
      token.endsWith('%') ? (parseFloat(token) / 100) * 255 : parseFloat(token);
    if (rgbMatch[4] !== undefined) {
      const alpha = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      if (alpha === 0) return null;
    }
    return `#${byteToHex(parseChannel(rgbMatch[1]))}${byteToHex(parseChannel(rgbMatch[2]))}${byteToHex(
      parseChannel(rgbMatch[3])
    )}`;
  }

  const hslMatch = /^hsla?\(\s*(-?[0-9.]+)(?:deg)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/.exec(
    value
  );
  if (hslMatch && hslMatch[1] && hslMatch[2] && hslMatch[3]) {
    if (hslMatch[4] !== undefined) {
      const alpha = hslMatch[4].endsWith('%') ? parseFloat(hslMatch[4]) / 100 : parseFloat(hslMatch[4]);
      if (alpha === 0) return null;
    }
    return hslToHex(parseFloat(hslMatch[1]), parseFloat(hslMatch[2]), parseFloat(hslMatch[3]));
  }

  return null;
}

export function extractColorsFromSvg(svgMarkup: string): string[] {
  const found = new Set<string>();
  const attrRegex = /\b(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*(["'])([^"']+)\1/gi;
  for (const match of svgMarkup.matchAll(attrRegex)) {
    const raw = match[2];
    if (!raw) continue;
    const hex = normalizeColorToHex(raw);
    if (hex) found.add(hex);
  }
  const stylePropRegex = /\b(?:fill|stroke|stop-color|flood-color|lighting-color)\s*:\s*([^;"'}]+)/gi;
  for (const match of svgMarkup.matchAll(stylePropRegex)) {
    const raw = match[1];
    if (!raw) continue;
    const hex = normalizeColorToHex(raw);
    if (hex) found.add(hex);
  }
  return Array.from(found).sort();
}
