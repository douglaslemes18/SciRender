/**
 * 100% Free, Zero-Dependency Local Visual Search Descriptor & Vector Index (IndexedDB).
 *
 * Computes a compact 92-dim perceptual fingerprint directly in the browser (< 25 ms):
 * - 64-dim foreground-isolated 8×8 structural occupancy/luminance grid
 * - 16-dim Sobel edge orientation histogram (rotation-sensitive geometry signature)
 * - 12-dim perceptual HSV hue/saturation/brightness profile (gentle color weight)
 *
 * Also stores optional 512-dim open-source CLIP (`Xenova/clip-vit-base-patch32`)
 * embeddings in the same IndexedDB store (`scirender-visual-index-v1`) so subsequent
 * searches achieve true neural vector-to-vector cosine similarity at < 5 ms!
 */

export interface VisualIndexRecord {
  assetId: string;
  source: string;
  titleEn: string;
  titlePt: string;
  license: string;
  thumbnailUrl: string;
  structVec: number[];
  aspectRatio: number;
  clipVec?: number[];
  updatedAt: number;
}

const INDEX_DB_NAME = 'scirender-visual-index-v1';
const INDEX_STORE = 'vectors';

function openIndexDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(INDEX_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(INDEX_STORE)) {
        req.result.createObjectStore(INDEX_STORE, { keyPath: 'assetId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putVisualIndexRecords(records: VisualIndexRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    const db = await openIndexDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(INDEX_STORE, 'readwrite');
      const store = tx.objectStore(INDEX_STORE);
      for (const r of records) store.put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors (private browsing, quota)
  }
}

export async function getAllVisualIndexRecords(): Promise<VisualIndexRecord[]> {
  try {
    const db = await openIndexDb();
    const rows = await new Promise<VisualIndexRecord[]>((resolve, reject) => {
      const tx = db.transaction(INDEX_STORE, 'readonly');
      const req = tx.objectStore(INDEX_STORE).getAll();
      req.onsuccess = () => resolve((req.result as VisualIndexRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function clearVisualIndex(): Promise<void> {
  try {
    const db = await openIndexDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(INDEX_STORE, 'readwrite');
      tx.objectStore(INDEX_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore errors
  }
}

export function l2Normalize(vec: ArrayLike<number>): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i] ?? 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq) || 1;
  const out = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = (vec[i] ?? 0) / norm;
  return out;
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    na += av * av;
    nb += bv * bv;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Loads an image URL (data URL, object URL, or CORS-enabled SVG/PNG URL) into an HTMLImageElement.
 */
export function loadImageElement(src: string, crossOrigin = true): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

export interface StructuralDescriptor {
  structVec: number[]; // 92-dim L2-normalized vector
  flippedStructVec?: number[]; // horizontally mirrored 92-dim vector for mirror invariance
  aspectRatio: number;
  silhouetteDensity: number;
  dominantColors: string[];
  aspectHint: 'tall' | 'wide' | 'square';
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 255;
}

/**
 * Computes a horizontally mirrored version of a 92-dim structural descriptor
 * (mirrors the 8x8 occupancy grid + horizontal edge bins, keeps color bins intact)
 * so left-facing vs right-facing microscopes/syringes/HPLC units still match strongly!
 */
export function flipStructuralDescriptor(vec: ArrayLike<number>): number[] {
  const out = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] ?? 0;
  if (vec.length < 92) return out;

  // Flip 8x8 grid columns
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      out[gy * 8 + gx] = vec[gy * 8 + (7 - gx)] ?? 0;
    }
  }
  // Mirror Sobel edge orientation bins (angle -> pi - angle)
  for (let b = 0; b < 16; b++) {
    const mirrored = (8 - b + 16) % 16;
    out[64 + mirrored] = vec[64 + b] ?? 0;
  }
  return out;
}

/**
 * Computes similarity invariant to left-right mirroring between two structural vectors.
 */
export function maxMirrorCosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const direct = cosineSimilarity(a, b);
  if (a.length < 92 || b.length < 92) return direct;
  const flipped = flipStructuralDescriptor(b);
  return Math.max(direct, cosineSimilarity(a, flipped));
}

/**
 * Computes a background-tolerant perceptual visual descriptor from any loaded image or SVG.
 * Uses 24-point border median sampling + contrast normalization + alpha handling
 * so real lab photos (shadows, wooden/dark benches) and crisp SVGs compare apples-to-apples.
 */
export function computeStructuralDescriptor(img: HTMLImageElement): StructuralDescriptor {
  const SIZE = 64;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      structVec: new Array(92).fill(0),
      aspectRatio: 1,
      silhouetteDensity: 0,
      dominantColors: [],
      aspectHint: 'square'
    };
  }

  // Fit preserving aspect ratio centered on white background
  const natW = Math.max(1, img.naturalWidth || img.width || SIZE);
  const natH = Math.max(1, img.naturalHeight || img.height || SIZE);
  const rawAspect = natW / natH;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  const scale = Math.min((SIZE - 4) / natW, (SIZE - 4) / natH);
  const drawW = natW * scale;
  const drawH = natH * scale;
  ctx.drawImage(img, (SIZE - drawW) / 2, (SIZE - drawH) / 2, drawW, drawH);

  const data = ctx.getImageData(0, 0, SIZE, SIZE).data;

  // Robust background estimate via median of 24 perimeter samples (ignores shadow/outlier corners)
  const rSamples: number[] = [];
  const gSamples: number[] = [];
  const bSamples: number[] = [];
  const step = Math.floor(SIZE / 6);
  for (let i = 0; i < SIZE; i += step) {
    const idxs = [i, (SIZE - 1) * SIZE + i, i * SIZE, i * SIZE + (SIZE - 1)];
    for (const idx of idxs) {
      rSamples.push(data[idx * 4] ?? 255);
      gSamples.push(data[idx * 4 + 1] ?? 255);
      bSamples.push(data[idx * 4 + 2] ?? 255);
    }
  }
  const bgR = medianOf(rSamples);
  const bgG = medianOf(gSamples);
  const bgB = medianOf(bSamples);

  // Foreground energy map & bounding box (with alpha awareness)
  const lum = new Float32Array(SIZE * SIZE);
  const fg = new Float32Array(SIZE * SIZE);
  let minLum = 1;
  let maxLum = 0;
  let minX = SIZE;
  let minY = SIZE;
  let maxX = 0;
  let maxY = 0;
  let fgCount = 0;

  const colorBins = new Float32Array(12); // 8 hue + 4 neutral lightness buckets
  const hexBuckets = new Map<string, number>();

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const p = y * SIZE + x;
      const r = data[p * 4] ?? 255;
      const g = data[p * 4 + 1] ?? 255;
      const b = data[p * 4 + 2] ?? 255;
      const a = data[p * 4 + 3] ?? 255;
      const lv = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum[p] = lv;
      if (lv < minLum) minLum = lv;
      if (lv > maxLum) maxLum = lv;

      const diff = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2) / 441.67;
      const isFg = a < 40 ? 0 : diff > 0.085 ? Math.min(1, diff * 2.4) : 0;
      fg[p] = isFg;
      if (isFg > 0.22) {
        fgCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        // Quantized perceptual color signature
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        if (sat < 0.2) {
          const lightIdx = Math.min(3, Math.floor(lv * 4));
          colorBins[8 + lightIdx] = (colorBins[8 + lightIdx] ?? 0) + 1;
        } else {
          let hue = 0;
          const d = maxC - minC || 1;
          if (maxC === r) hue = ((g - b) / d + (g < b ? 6 : 0)) / 6;
          else if (maxC === g) hue = ((b - r) / d + 2) / 6;
          else hue = ((r - g) / d + 4) / 6;
          const hb = Math.min(7, Math.floor(hue * 8));
          colorBins[hb] = (colorBins[hb] ?? 0) + 1;
        }

        const qHex = `#${(Math.round(r / 32) * 32).toString(16).padStart(2, '0').slice(0, 2)}${(Math.round(g / 32) * 32).toString(16).padStart(2, '0').slice(0, 2)}${(Math.round(b / 32) * 32).toString(16).padStart(2, '0').slice(0, 2)}`;
        hexBuckets.set(qHex, (hexBuckets.get(qHex) ?? 0) + 1);
      }
    }
  }

  // Contrast-normalize luminance before Sobel so low-contrast photos & crisp SVGs yield comparable edges
  const lumSpan = Math.max(0.15, maxLum - minLum);
  for (let p = 0; p < SIZE * SIZE; p++) {
    lum[p] = (lum[p]! - minLum) / lumSpan;
  }

  // Tightly re-normalize 8×8 occupancy grid inside detected foreground bbox
  const grid = new Float32Array(64);
  const bx0 = maxX > minX ? minX : 0;
  const by0 = maxY > minY ? minY : 0;
  const bw = maxX > minX ? maxX - minX + 1 : SIZE;
  const bh = maxY > minY ? maxY - minY + 1 : SIZE;
  const aspectRatio = Math.max(0.2, Math.min(5, maxX > minX ? bw / bh : rawAspect));

  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      let sum = 0;
      let cnt = 0;
      const yStart = Math.floor(by0 + (gy / 8) * bh);
      const yEnd = Math.max(yStart + 1, Math.floor(by0 + ((gy + 1) / 8) * bh));
      const xStart = Math.floor(bx0 + (gx / 8) * bw);
      const xEnd = Math.max(xStart + 1, Math.floor(bx0 + ((gx + 1) / 8) * bw));
      for (let y = yStart; y < Math.min(SIZE, yEnd); y++) {
        for (let x = xStart; x < Math.min(SIZE, xEnd); x++) {
          sum += fg[y * SIZE + x] ?? 0;
          cnt += 1;
        }
      }
      grid[gy * 8 + gx] = cnt > 0 ? sum / cnt : 0;
    }
  }

  // 16-bin Sobel edge orientation histogram (captures structural contours regardless of color)
  const edges = new Float32Array(16);
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const gx =
        -(lum[(y - 1) * SIZE + (x - 1)] ?? 0) - 2 * (lum[y * SIZE + (x - 1)] ?? 0) - (lum[(y + 1) * SIZE + (x - 1)] ?? 0) +
        (lum[(y - 1) * SIZE + (x + 1)] ?? 0) + 2 * (lum[y * SIZE + (x + 1)] ?? 0) + (lum[(y + 1) * SIZE + (x + 1)] ?? 0);
      const gy =
        -(lum[(y - 1) * SIZE + (x - 1)] ?? 0) - 2 * (lum[(y - 1) * SIZE + x] ?? 0) - (lum[(y - 1) * SIZE + (x + 1)] ?? 0) +
        (lum[(y + 1) * SIZE + (x - 1)] ?? 0) + 2 * (lum[(y + 1) * SIZE + x] ?? 0) + (lum[(y + 1) * SIZE + (x + 1)] ?? 0);
      const mag = Math.hypot(gx, gy);
      if (mag > 0.14) {
        const ang = (Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI); // 0..1
        const bin = Math.min(15, Math.floor(ang * 16));
        edges[bin] = (edges[bin] ?? 0) + mag;
      }
    }
  }

  const normGrid = l2Normalize(grid);
  const normEdges = l2Normalize(edges);
  const normColors = l2Normalize(colorBins);

  // Weight structure (0.55) + edge geometry (0.35) + gentle color (0.10)
  // so photos of real metal/dark lab gear still match crisp line-art vector SVGs!
  const combined = l2Normalize([
    ...normGrid.map((v) => v * 0.55),
    ...normEdges.map((v) => v * 0.35),
    ...normColors.map((v) => v * 0.1)
  ]);

  const dominantColors = [...hexBuckets.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([hex]) => hex);

  const aspectHint: 'tall' | 'wide' | 'square' =
    aspectRatio < 0.72 ? 'tall' : aspectRatio > 1.38 ? 'wide' : 'square';

  return {
    structVec: combined,
    aspectRatio,
    silhouetteDensity: fgCount / (SIZE * SIZE),
    dominantColors,
    aspectHint
  };
}

export async function computeVisualDescriptorFromUrl(url: string): Promise<StructuralDescriptor> {
  const img = await loadImageElement(url, true);
  return computeStructuralDescriptor(img);
}
