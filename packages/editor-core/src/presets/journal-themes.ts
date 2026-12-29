/**
 * Pure, DOM-free 1-click Journal Theme presets for SciRender.
 * Applies publisher dimensions (mm, 300 DPI), colorblind-safe palette harmonization,
 * sans-serif typography, minimum font size (6–7 pt), and consistent arrow stroke widths
 * across the entire SceneGraph in a single undoable command.
 */

import type { SceneGraph } from '../schema/scene-graph.js';
import { HARMONIZE_PALETTES, harmonizeSceneGraphPalette } from '../svg/figure-harmonizer.js';

export type JournalThemeId = 'nature' | 'cell' | 'acs' | 'elsevier';

export interface JournalTheme {
  id: JournalThemeId;
  name: string;
  subtitlePt: string;
  subtitleEn: string;
  widthMm: number;
  heightMm: number;
  dpi: number;
  fontFamily: string;
  minFontPt: number;
  arrowStrokeWidth: number;
  paletteId: string;
  swatchColors: readonly string[];
}

function getPaletteSwatches(paletteId: string): readonly string[] {
  const pal = HARMONIZE_PALETTES.find((p) => p.id === paletteId);
  return pal ? pal.accents.slice(0, 5) : ['#0f766e', '#0369a1', '#334155', '#d97706'];
}

export const JOURNAL_THEMES: readonly JournalTheme[] = [
  {
    id: 'nature',
    name: 'Nature',
    subtitlePt: '180×110 mm · Arial ≥7 pt · seta 1,5 px',
    subtitleEn: '180×110 mm · Arial ≥7 pt · arrow 1.5 px',
    widthMm: 180,
    heightMm: 110,
    dpi: 300,
    fontFamily: 'Arial',
    minFontPt: 7,
    arrowStrokeWidth: 1.5,
    paletteId: 'nature-teal',
    swatchColors: getPaletteSwatches('nature-teal'),
  },
  {
    id: 'cell',
    name: 'Cell',
    subtitlePt: '174×110 mm · Arial ≥6 pt · seta 1,25 px',
    subtitleEn: '174×110 mm · Arial ≥6 pt · arrow 1.25 px',
    widthMm: 174,
    heightMm: 110,
    dpi: 300,
    fontFamily: 'Arial',
    minFontPt: 6,
    arrowStrokeWidth: 1.25,
    paletteId: 'okabe-ito',
    swatchColors: getPaletteSwatches('okabe-ito'),
  },
  {
    id: 'acs',
    name: 'ACS',
    subtitlePt: '177,8×105 mm · Helvetica ≥6 pt · seta 1,5 px',
    subtitleEn: '177.8×105 mm · Helvetica ≥6 pt · arrow 1.5 px',
    widthMm: 177.8,
    heightMm: 105,
    dpi: 300,
    fontFamily: 'Helvetica',
    minFontPt: 6,
    arrowStrokeWidth: 1.5,
    paletteId: 'tol-bright',
    swatchColors: getPaletteSwatches('tol-bright'),
  },
  {
    id: 'elsevier',
    name: 'Elsevier',
    subtitlePt: '190×120 mm · Arial ≥7 pt · seta 1,25 px',
    subtitleEn: '190×120 mm · Arial ≥7 pt · arrow 1.25 px',
    widthMm: 190,
    heightMm: 120,
    dpi: 300,
    fontFamily: 'Arial',
    minFontPt: 7,
    arrowStrokeWidth: 1.25,
    paletteId: 'viridis',
    swatchColors: getPaletteSwatches('viridis'),
  },
];

export interface JournalThemeApplyResult {
  theme: JournalTheme;
  colorsUpdated: number;
  textsUpdated: number;
  connectorsUpdated: number;
}

/**
 * Applies a full Journal Theme to `draft` in place (palette + artboard size +
 * font family + minimum font size in pt + consistent arrow stroke width).
 * Locked nodes are preserved untouched.
 */
export function applyJournalTheme(
  draft: SceneGraph,
  themeId: JournalThemeId
): JournalThemeApplyResult {
  const theme = JOURNAL_THEMES.find((t) => t.id === themeId) ?? JOURNAL_THEMES[0]!;

  draft.document.unit = 'mm';
  draft.document.width = theme.widthMm;
  draft.document.height = theme.heightMm;
  draft.document.dpi = theme.dpi;

  const colorsUpdated = harmonizeSceneGraphPalette(draft, theme.paletteId);

  let textsUpdated = 0;
  let connectorsUpdated = 0;

  for (const id of draft.nodeOrder) {
    const n = draft.nodes[id];
    if (!n || n.locked) continue;

    if (n.type === 'text') {
      let changed = false;
      if (n.fontFamily !== theme.fontFamily) {
        n.fontFamily = theme.fontFamily;
        changed = true;
      }
      if (n.fontSizePt < theme.minFontPt) {
        n.fontSizePt = theme.minFontPt;
        changed = true;
      }
      if (changed) textsUpdated += 1;
    } else if (n.type === 'connector') {
      if (n.strokeWidth !== theme.arrowStrokeWidth) {
        n.strokeWidth = theme.arrowStrokeWidth;
        connectorsUpdated += 1;
      }
    }
  }

  return { theme, colorsUpdated, textsUpdated, connectorsUpdated };
}
