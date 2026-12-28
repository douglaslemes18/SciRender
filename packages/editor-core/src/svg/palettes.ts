export interface ColorblindPalette {
  id: string;
  namePt: string;
  nameEn: string;
  colors: readonly string[];
}

/**
 * Publication-ready colorblind-safe palettes recommended by Nature/Science/Cell.
 */
export const COLORBLIND_PALETTES: readonly ColorblindPalette[] = [
  {
    id: 'okabe-ito',
    namePt: 'Okabe-Ito',
    nameEn: 'Okabe-Ito',
    colors: ['#000000', '#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7']
  },
  {
    id: 'viridis',
    namePt: 'Viridis',
    nameEn: 'Viridis',
    colors: ['#440154', '#46327E', '#365C8D', '#277F8E', '#1FA187', '#4AC16D', '#A0DA39', '#FDE725']
  },
  {
    id: 'tol-bright',
    namePt: 'Tol Bright',
    nameEn: 'Tol Bright',
    colors: ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB']
  },
  {
    id: 'grayscale',
    namePt: 'Escala de cinza',
    nameEn: 'Grayscale',
    colors: ['#0F172A', '#334155', '#64748B', '#94A3B8', '#CBD5E1', '#F1F5F9']
  }
];

export type CvdMode = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia' | 'achromatopsia';

export interface CvdModeSpec {
  id: CvdMode;
  labelPt: string;
  labelEn: string;
  /** 20-number SVG feColorMatrix values attribute, or null for normal vision. */
  matrix: string | null;
}

/**
 * SVG feColorMatrix approximations for checking scientific figures under common
 * color vision deficiencies (Machado/Brettel-derived sRGB linear approximations).
 */
export const CVD_MODES: readonly CvdModeSpec[] = [
  { id: 'none', labelPt: 'Visão normal', labelEn: 'Normal vision', matrix: null },
  {
    id: 'deuteranopia',
    labelPt: 'Deuteranopia (verde)',
    labelEn: 'Deuteranopia (green)',
    matrix: '0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0'
  },
  {
    id: 'protanopia',
    labelPt: 'Protanopia (vermelho)',
    labelEn: 'Protanopia (red)',
    matrix: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0'
  },
  {
    id: 'tritanopia',
    labelPt: 'Tritanopia (azul)',
    labelEn: 'Tritanopia (blue)',
    matrix: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0'
  },
  {
    id: 'achromatopsia',
    labelPt: 'Escala de cinza (P&B)',
    labelEn: 'Grayscale (B&W)',
    matrix: '0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0 0 0 1 0'
  }
];
