/**
 * 100% Free, Zero-Dependency Local Image → Editable SVG Vectorizer.
 *
 * Uses grid-based contour extraction (segment chaining from binary pixel boundaries)
 * + Ramer-Douglas-Peucker simplification + optional k-means color quantization.
 * - Zero API calls, zero credits, zero external libraries (~3 KB minified).
 * - Ideal for cutouts, icons, silhouettes, logos, glassware sketches & flat diagrams.
 */

export type VectorizeMode = 'poster' | 'silhouette';

export interface VectorizeOptions {
  mode: VectorizeMode;
  /** Target max width/height working grid (64..160). Lower = cleaner/smoother SVG, higher = more detail. */
  maxDim?: number;
  /** Number of color layers in `poster` mode (2..8). */
  colors?: number;
  /** Luminance cutoff (20..240) for `silhouette` mode when pixels are opaque. */
  threshold?: number;
  /** Simplification tolerance in grid pixels (0.4..2.5). */
  simplify?: number;
  /** Foreground fill hex for `silhouette` mode. */
  foregroundHex?: string;
}

export interface VectorizeResult {
  svg: string;
  width: number;
  height: number;
  pathCount: number;
  colors: string[];
  bytes: number;
  usedAlpha?: boolean;
}

interface Pt {
  x: number;
  y: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function perpDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpSimplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 3) return pts;
  let maxD = -1;
  let idx = 0;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDist(pts[i]!, first, last);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    const left = rdpSimplify(pts.slice(0, idx + 1), eps);
    const right = rdpSimplify(pts.slice(idx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Extracts clean closed polygon loops from a binary foreground mask `mask[y * w + x] ∈ {0,1}`
 * by emitting directed boundary edges (right-hand rule) and chaining them into polygons.
 */
function traceMaskPolygons(mask: Uint8Array, w: number, h: number, simplifyEps: number): Pt[][] {
  const key = (x: number, y: number) => `${x},${y}`;
  const adj = new Map<string, Pt[]>();
  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const k = key(x0, y0);
    const list = adj.get(k);
    if (list) list.push({ x: x1, y: y1 });
    else adj.set(k, [{ x: x1, y: y1 }]);
  };

  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] ?? 0 : 0);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) addEdge(x, y, x + 1, y); // top edge -> right
      if (!at(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1); // right edge -> down
      if (!at(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1); // bottom edge -> left
      if (!at(x - 1, y)) addEdge(x, y + 1, x, y); // left edge -> up
    }
  }

  const loops: Pt[][] = [];
  for (const [startKey] of adj) {
    while ((adj.get(startKey)?.length ?? 0) > 0) {
      const [sxStr, syStr] = startKey.split(',');
      const sx = Number(sxStr);
      const sy = Number(syStr);
      const path: Pt[] = [{ x: sx, y: sy }];
      let cx = sx;
      let cy = sy;
      let guard = 0;

      while (guard++ < w * h * 4) {
        const k = key(cx, cy);
        const nextList = adj.get(k);
        if (!nextList || nextList.length === 0) break;
        const nxt = nextList.pop()!;
        if (nextList.length === 0) adj.delete(k);
        if (nxt.x === sx && nxt.y === sy) break;
        path.push(nxt);
        cx = nxt.x;
        cy = nxt.y;
      }

      if (path.length >= 4) {
        // Light collinear + RDP simplification
        const closed = [...path, path[0]!];
        const simp = rdpSimplify(closed, simplifyEps).slice(0, -1);
        if (simp.length >= 3) {
          // Drop tiny 1-pixel noise specks
          let area = 0;
          for (let i = 0; i < simp.length; i++) {
            const a = simp[i]!;
            const b = simp[(i + 1) % simp.length]!;
            area += a.x * b.y - b.x * a.y;
          }
          if (Math.abs(area) * 0.5 >= 4) loops.push(simp);
        }
      }
    }
  }
  return loops;
}

function loopsToPathD(loops: Pt[][]): string {
  const parts: string[] = [];
  for (const poly of loops) {
    if (poly.length < 3) continue;
    const p0 = poly[0]!;
    let d = `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)}`;
    for (let i = 1; i < poly.length; i++) {
      const prev = poly[i - 1]!;
      const cur = poly[i]!;
      const mx = (prev.x + cur.x) * 0.5;
      const my = (prev.y + cur.y) * 0.5;
      d += i === 1 ? `L${mx.toFixed(1)} ${my.toFixed(1)}` : `Q${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = poly[poly.length - 1]!;
    d += `Q${last.x.toFixed(1)} ${last.y.toFixed(1)} ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}Z`;
    parts.push(d);
  }
  return parts.join('');
}

function detectBorderBg(rgba: Uint8ClampedArray, w: number, h: number): [number, number, number] | null {
  let trans = 0;
  let total = 0;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    total++;
    if ((rgba[i + 3] ?? 255) < 40) {
      trans++;
      return;
    }
    rs.push(rgba[i] ?? 255);
    gs.push(rgba[i + 1] ?? 255);
    bs.push(rgba[i + 2] ?? 255);
  };
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 16))) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 16))) {
    push(0, y);
    push(w - 1, y);
  }
  // If image already has transparent border, use alpha instead of background color removal
  if (trans > total * 0.45) return null;
  if (rs.length === 0) return null;
  const med = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)] ?? 255;
  };
  const mr = med(rs);
  const mg = med(gs);
  const mb = med(bs);
  // Only treat border as solid background if samples are reasonably uniform (prevents punching holes in photos)
  let devSum = 0;
  for (let i = 0; i < rs.length; i++) {
    devSum += Math.abs(rs[i]! - mr) + Math.abs(gs[i]! - mg) + Math.abs(bs[i]! - mb);
  }
  const avgMad = devSum / rs.length;
  if (avgMad > 65) return null;
  return [mr, mg, mb];
}

/**
 * Pure RGBA-buffer vectorizer (unit-testable, zero DOM dependencies).
 */
export function vectorizeRgbaToSvg(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  opts: VectorizeOptions
): VectorizeResult {
  const count = w * h;
  const simplifyEps = Math.max(0.35, Math.min(2.5, opts.simplify ?? 0.9));
  const bg = detectBorderBg(rgba, w, h);

  // Foreground mask (respects alpha first, falls back to border color distance or luminance)
  const fg = new Uint8Array(count);
  let hasAlpha = false;
  for (let i = 0; i < count; i++) {
    if ((rgba[i * 4 + 3] ?? 255) < 200) {
      hasAlpha = true;
      break;
    }
  }

  const lumCut = Math.max(20, Math.min(240, opts.threshold ?? 195));
  const usedAlpha = hasAlpha && bg === null;
  // In silhouette mode on a transparent PNG, let the slider tune alpha cutoff visibly
  const alphaCut = Math.max(12, Math.min(245, 255 - lumCut));
  for (let i = 0; i < count; i++) {
    const r = rgba[i * 4] ?? 255;
    const g = rgba[i * 4 + 1] ?? 255;
    const b = rgba[i * 4 + 2] ?? 255;
    const a = rgba[i * 4 + 3] ?? 255;
    if (opts.mode === 'silhouette' && usedAlpha) {
      if (a >= alphaCut) fg[i] = 1;
      continue;
    }
    if (a < 80) continue;
    if (opts.mode === 'silhouette') {
      if (bg) {
        const dist = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (dist > 45 || lum < lumCut - 35) fg[i] = 1;
      } else {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < lumCut) fg[i] = 1;
      }
    } else {
      if (bg) {
        const dist = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
        if (dist > 34) fg[i] = 1;
      } else {
        fg[i] = 1;
      }
    }
  }

  if (opts.mode === 'silhouette') {
    const loops = traceMaskPolygons(fg, w, h, simplifyEps);
    const d = loopsToPathD(loops);
    const fillHex = /^#[0-9a-f]{6}$/i.test(opts.foregroundHex ?? '') ? opts.foregroundHex! : '#0f766e';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="${fillHex}" fill-rule="evenodd"/></svg>`;
    return {
      svg,
      width: w,
      height: h,
      pathCount: loops.length,
      colors: [fillHex],
      bytes: svg.length,
      usedAlpha
    };
  }

  // Multi-color poster mode: deterministic k-means quantization over foreground pixels
  const k = Math.max(2, Math.min(8, Math.round(opts.colors ?? 5)));
  const fgPts: Array<[number, number, number]> = [];
  const stride = Math.max(1, Math.floor(count / 2400));
  for (let i = 0; i < count; i += stride) {
    if (!fg[i]) continue;
    fgPts.push([rgba[i * 4] ?? 0, rgba[i * 4 + 1] ?? 0, rgba[i * 4 + 2] ?? 0]);
  }
  if (fgPts.length === 0) {
    const empty = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"></svg>`;
    return { svg: empty, width: w, height: h, pathCount: 0, colors: [], bytes: empty.length };
  }

  // Evenly spread initial centroids by luminance for deterministic results
  fgPts.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const centroids: Array<[number, number, number]> = [];
  for (let c = 0; c < k; c++) {
    const pick = fgPts[Math.min(fgPts.length - 1, Math.floor(((c + 0.5) / k) * fgPts.length))]!;
    centroids.push([pick[0], pick[1], pick[2]]);
  }

  for (let iter = 0; iter < 6; iter++) {
    const sumR = new Float64Array(k);
    const sumG = new Float64Array(k);
    const sumB = new Float64Array(k);
    const cnt = new Int32Array(k);
    for (const [r, g, b] of fgPts) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const cc = centroids[c]!;
        const d = (r - cc[0]) ** 2 + (g - cc[1]) ** 2 + (b - cc[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sumR[best]! += r;
      sumG[best]! += g;
      sumB[best]! += b;
      cnt[best]! += 1;
    }
    for (let c = 0; c < k; c++) {
      if (cnt[c]! > 0) {
        centroids[c] = [sumR[c]! / cnt[c]!, sumG[c]! / cnt[c]!, sumB[c]! / cnt[c]!];
      }
    }
  }

  // Assign every foreground pixel to its nearest cluster
  const assign = new Int16Array(count).fill(-1);
  const clusterSizes = new Int32Array(k);
  for (let i = 0; i < count; i++) {
    if (!fg[i]) continue;
    const r = rgba[i * 4] ?? 0;
    const g = rgba[i * 4 + 1] ?? 0;
    const b = rgba[i * 4 + 2] ?? 0;
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const cc = centroids[c]!;
      const d = (r - cc[0]) ** 2 + (g - cc[1]) ** 2 + (b - cc[2]) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    assign[i] = best;
    clusterSizes[best]! += 1;
  }

  // Render largest layers first so fine foreground details sit cleanly on top
  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => clusterSizes[b]! - clusterSizes[a]!);
  const paths: string[] = [];
  const usedColors: string[] = [];
  let totalPaths = 0;

  for (const c of order) {
    if (clusterSizes[c]! < 6) continue;
    const layerMask = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      if (assign[i] === c) layerMask[i] = 1;
    }
    const loops = traceMaskPolygons(layerMask, w, h, simplifyEps);
    if (loops.length === 0) continue;
    const d = loopsToPathD(loops);
    if (!d) continue;
    const cc = centroids[c]!;
    const hex = rgbToHex(cc[0], cc[1], cc[2]);
    // Matching same-color stroke bleed closes hairline seams caused by inward Bézier smoothing between adjacent layers
    paths.push(`<path d="${d}" fill="${hex}" stroke="${hex}" stroke-width="1.05" stroke-linejoin="round" fill-rule="evenodd"/>`);
    if (!usedColors.includes(hex)) usedColors.push(hex);
    totalPaths += loops.length;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${paths.join('')}</svg>`;
  return { svg, width: w, height: h, pathCount: totalPaths, colors: usedColors, bytes: svg.length, usedAlpha };
}

/** Browser helper: loads a PNG/JPG/WebP data URL into a clean working canvas and vectorizes it locally. */
export async function vectorizeImageDataUrl(
  imageDataUrl: string,
  opts: VectorizeOptions
): Promise<VectorizeResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Falha ao carregar imagem para vetorização.'));
    el.src = imageDataUrl;
  });

  const maxDim = Math.max(48, Math.min(180, Math.round(opts.maxDim ?? 120)));
  const nw = Math.max(1, img.naturalWidth || maxDim);
  const nh = Math.max(1, img.naturalHeight || maxDim);
  const scale = maxDim / Math.max(nw, nh);
  const w = Math.max(8, Math.round(nw * scale));
  const h = Math.max(8, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Contexto 2D indisponível.');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  return vectorizeRgbaToSvg(data, w, h, opts);
}
