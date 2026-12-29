/**
 * Pure geometric calibration & pixel-sampling helpers for the lightweight Plot Digitizer.
 * Zero ML models, zero external dependencies.
 */

export interface PlotCalibration {
  x1Px: number;
  x1Val: number;
  x2Px: number;
  x2Val: number;
  y1Px: number;
  y1Val: number;
  y2Px: number;
  y2Val: number;
  logX?: boolean;
  logY?: boolean;
}

export interface DigitizedPoint {
  x: number;
  y: number;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface PixelBufferLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

function rgbDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 1.732;
}

/**
 * Converts image pixel coordinates `(px, py)` into data coordinates `(x, y)`
 * using linear or log10 calibration.
 */
export function pixelToData(px: number, py: number, cal: PlotCalibration): DigitizedPoint {
  const xSpan = cal.x2Px - cal.x1Px || 1;
  const ySpan = cal.y2Px - cal.y1Px || 1;
  const tx = (px - cal.x1Px) / xSpan;
  const ty = (py - cal.y1Px) / ySpan;

  let x: number;
  if (cal.logX && cal.x1Val > 0 && cal.x2Val > 0) {
    const l1 = Math.log10(cal.x1Val);
    const l2 = Math.log10(cal.x2Val);
    x = Math.pow(10, l1 + tx * (l2 - l1));
  } else {
    x = cal.x1Val + tx * (cal.x2Val - cal.x1Val);
  }

  let y: number;
  if (cal.logY && cal.y1Val > 0 && cal.y2Val > 0) {
    const l1 = Math.log10(cal.y1Val);
    const l2 = Math.log10(cal.y2Val);
    y = Math.pow(10, l1 + ty * (l2 - l1));
  } else {
    y = cal.y1Val + ty * (cal.y2Val - cal.y1Val);
  }

  return { x, y };
}

/**
 * Extracts matching-color curve or bar-top points inside the calibrated plot region.
 */
export function extractPointsFromImageData(
  img: PixelBufferLike,
  cal: PlotCalibration,
  target: RgbColor,
  tolerance: number,
  mode: 'line' | 'bar',
  maxBins = 40
): Array<{ px: number; py: number; x: number; y: number }> {
  const minX = Math.max(0, Math.min(img.width - 1, Math.floor(Math.min(cal.x1Px, cal.x2Px))));
  const maxX = Math.max(minX + 1, Math.min(img.width - 1, Math.ceil(Math.max(cal.x1Px, cal.x2Px))));
  const minY = Math.max(0, Math.min(img.height - 1, Math.floor(Math.min(cal.y1Px, cal.y2Px))));
  const maxY = Math.max(minY + 1, Math.min(img.height - 1, Math.ceil(Math.max(cal.y1Px, cal.y2Px))));

  const binCount = Math.max(2, Math.min(maxBins, maxX - minX));
  const binWidth = (maxX - minX) / binCount;
  const out: Array<{ px: number; py: number; x: number; y: number }> = [];

  for (let b = 0; b < binCount; b++) {
    const bx0 = Math.floor(minX + b * binWidth);
    const bx1 = Math.min(maxX, Math.ceil(minX + (b + 1) * binWidth));
    const ys: number[] = [];

    for (let x = bx0; x <= bx1; x++) {
      for (let y = minY; y <= maxY; y++) {
        const i = (y * img.width + x) * 4;
        if ((img.data[i + 3] ?? 255) < 128) continue;
        if (rgbDist(img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0, target.r, target.g, target.b) <= tolerance) {
          ys.push(y);
        }
      }
    }

    if (ys.length === 0) continue;
    ys.sort((a, c) => a - c);
    // For bars, take the top edge (minimum pixel Y assuming standard top-down image coords);
    // for curves, take the median pixel Y to ignore line thickness & grid noise.
    const chosenPy = mode === 'bar' ? ys[0]! : ys[Math.floor(ys.length / 2)]!;
    const chosenPx = (bx0 + bx1) / 2;
    const dataPt = pixelToData(chosenPx, chosenPy, cal);
    out.push({
      px: chosenPx,
      py: chosenPy,
      x: Number(dataPt.x.toPrecision(4)),
      y: Number(dataPt.y.toPrecision(4))
    });
  }

  return out;
}

export function digitizedPointsToCsv(
  points: ReadonlyArray<{ x: number; y: number }>,
  mode: 'line' | 'bar'
): string {
  if (points.length === 0) return '';
  if (mode === 'bar') {
    return points.map((p, i) => `G${i + 1},${p.y}`).join('\n');
  }
  return points.map((p) => `${p.x},${p.y}`).join('\n');
}
