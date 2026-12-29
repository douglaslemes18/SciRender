/**
 * Pure, DOM-free Global Figure Color Harmonizer for SciRender.
 * Remaps shapes, anchored arrows, and path brushes across an entire SceneGraph
 * into one cohesive journal-ready colorblind-safe palette (like Illustrator
 * Recolor Artwork / BioRender Color Theme), preserving grouping by color,
 * pastel readability on fills, and crisp dark/light ink contrast.
 */

import type { SceneGraph } from '../schema/scene-graph.js';
import { COLORBLIND_PALETTES } from './palettes.js';

export interface HarmonizePalette {
  id: string;
  namePt: string;
  nameEn: string;
  accents: readonly string[];
  arrowInk: string;
}

export const HARMONIZE_PALETTES: readonly HarmonizePalette[] = [
  {
    id: 'okabe-ito',
    namePt: 'Okabe-Ito (Daltônico)',
    nameEn: 'Okabe-Ito (CVD-safe)',
    accents: COLORBLIND_PALETTES.find((p) => p.id === 'okabe-ito')!.colors.filter(
      (c) => c !== '#000000' && c !== '#F0E442'
    ),
    arrowInk: '#334155'
  },
  {
    id: 'nature-teal',
    namePt: 'Nature Teal & Slate',
    nameEn: 'Nature Teal & Slate',
    accents: ['#0f766e', '#0369a1', '#0e7490', '#334155', '#6d28d9', '#d97706'],
    arrowInk: '#0f766e'
  },
  {
    id: 'tol-bright',
    namePt: 'Tol Bright (Alto contraste)',
    nameEn: 'Tol Bright (High contrast)',
    accents: COLORBLIND_PALETTES.find((p) => p.id === 'tol-bright')!.colors.filter((c) => c !== '#BBBBBB'),
    arrowInk: '#334155'
  },
  {
    id: 'viridis',
    namePt: 'Viridis (Científica)',
    nameEn: 'Viridis (Scientific)',
    accents: ['#440154', '#3b528b', '#21918c', '#287c8e', '#5ec962', '#46327E'],
    arrowInk: '#334155'
  },
  {
    id: 'grayscale',
    namePt: 'Escala de cinza (Impressão)',
    nameEn: 'Grayscale (Print B&W)',
    accents: ['#0f172a', '#334155', '#475569', '#64748b'],
    arrowInk: '#0f172a'
  }
];

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

export function tintHex(hex: string, whiteMix = 0.88): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return toHex(
    rgb[0] + (255 - rgb[0]) * whiteMix,
    rgb[1] + (255 - rgb[1]) * whiteMix,
    rgb[2] + (255 - rgb[2]) * whiteMix
  );
}

function isNeutralLightOrWhite(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  return rgb[0] >= 242 && rgb[1] >= 242 && rgb[2] >= 242;
}

function isChromatic(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  const min = Math.min(rgb[0], rgb[1], rgb[2]);
  return max - min >= 18;
}

function isPastelFill(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return lum >= 0.78;
}

/**
 * Harmonizes all mutable vector colors in `draft` into the selected scientific palette.
 * Returns the number of nodes updated.
 */
export function harmonizeSceneGraphPalette(draft: SceneGraph, paletteId: string): number {
  const pal = HARMONIZE_PALETTES.find((p) => p.id === paletteId) ?? HARMONIZE_PALETTES[0]!;
  const groupColorMap = new Map<string, string>();
  let nextIdx = 0;

  const mapAccent = (origHex: string): string => {
    const key = origHex.trim().toLowerCase();
    const existing = groupColorMap.get(key);
    if (existing) return existing;
    const picked = pal.accents[nextIdx % pal.accents.length]!;
    nextIdx += 1;
    groupColorMap.set(key, picked);
    return picked;
  };

  let touched = 0;
  for (const id of draft.nodeOrder) {
    const n = draft.nodes[id];
    if (!n || n.locked) continue;

    if (n.type === 'shape') {
      let changed = false;
      const strokeLow = n.stroke.toLowerCase();
      let mappedStroke: string | null = null;
      if (!isNeutralLightOrWhite(n.stroke) && (isChromatic(n.stroke) || strokeLow !== '#ffffff')) {
        mappedStroke = mapAccent(n.stroke);
        if (n.stroke !== mappedStroke) {
          n.stroke = mappedStroke;
          changed = true;
        }
      }

      if (!isNeutralLightOrWhite(n.fill) && n.fill.toLowerCase() !== 'none') {
        if (isPastelFill(n.fill)) {
          // Preserve light pastel card readability by tinting from the card's mapped stroke accent
          const base = mappedStroke ?? mapAccent(n.fill);
          const nextFill = tintHex(base, 0.88);
          if (n.fill !== nextFill) {
            n.fill = nextFill;
            changed = true;
          }
        } else {
          // Solid badge / button shape
          const nextFill = mappedStroke ?? mapAccent(n.fill);
          if (n.fill !== nextFill) {
            n.fill = nextFill;
            changed = true;
          }
        }
      }
      if (changed) touched += 1;
    } else if (n.type === 'connector') {
      if (n.stroke !== pal.arrowInk) {
        n.stroke = pal.arrowInk;
        touched += 1;
      }
    } else if (n.type === 'pathBrush') {
      const nextStroke = mapAccent(n.stroke);
      const nextFill = tintHex(nextStroke, 0.65);
      if (n.stroke !== nextStroke || n.fill !== nextFill) {
        n.stroke = nextStroke;
        n.fill = nextFill;
        touched += 1;
      }
    }
  }

  return touched;
}
