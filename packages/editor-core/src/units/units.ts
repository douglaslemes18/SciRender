import type { PhysicalUnit } from '../schema/scene-graph.js';

export const CSS_DPI = 96;
export const PT_PER_INCH = 72;
export const MM_PER_INCH = 25.4;
export const CM_PER_INCH = 2.54;

/**
 * Converts a physical length value into canonical CSS pixels (96 px/in).
 * Scene Graph node coordinates (x, y, width, height) are always stored in CSS px.
 */
export function toCssPx(value: number, unit: PhysicalUnit): number {
  switch (unit) {
    case 'px':
      return value;
    case 'in':
      return value * CSS_DPI;
    case 'cm':
      return (value / CM_PER_INCH) * CSS_DPI;
    case 'mm':
      return (value / MM_PER_INCH) * CSS_DPI;
  }
}

/**
 * Converts canonical CSS pixels (96 px/in) back to a physical unit.
 */
export function fromCssPx(cssPx: number, unit: PhysicalUnit): number {
  switch (unit) {
    case 'px':
      return cssPx;
    case 'in':
      return cssPx / CSS_DPI;
    case 'cm':
      return (cssPx / CSS_DPI) * CM_PER_INCH;
    case 'mm':
      return (cssPx / CSS_DPI) * MM_PER_INCH;
  }
}

/**
 * Ratio to multiply CSS pixel dimensions by to obtain raster pixels at target DPI.
 */
export function dpiScaleFactor(dpi: number): number {
  return dpi / CSS_DPI;
}

/**
 * Converts a physical dimension straight to raster pixels at a target DPI (e.g. 150/300/600).
 */
export function toExportPx(value: number, unit: PhysicalUnit, dpi: number): number {
  return Math.round(toCssPx(value, unit) * dpiScaleFactor(dpi));
}

/**
 * Converts typographic points (72 pt/in) into canonical CSS pixels (96 px/in).
 */
export function ptToCssPx(pt: number): number {
  return (pt * CSS_DPI) / PT_PER_INCH;
}

/**
 * Converts canonical CSS pixels (96 px/in) into typographic points (72 pt/in).
 */
export function cssPxToPt(cssPx: number): number {
  return (cssPx * PT_PER_INCH) / CSS_DPI;
}

/**
 * Shared baseline offset from top of text box to alphabetic baseline so Canvas
 * rendering and SVG `<text>` export agree closely regardless of platform defaults.
 * Calibrated for standard sans-serif fonts (ascent ~0.82em, descent ~0.18em).
 */
export function textBaselineOffsetPx(fontSizePx: number, lineHeight = 1.2, ascentRatio = 0.82): number {
  const halfLeading = Math.max(0, (lineHeight - 1) * fontSizePx) / 2;
  return halfLeading + fontSizePx * ascentRatio;
}
