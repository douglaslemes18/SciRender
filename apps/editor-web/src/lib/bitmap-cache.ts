import { applyColorOverrides, type ViewBox } from '@scifig/editor-core';

export interface CacheStats {
  entries: number;
  estimatedBytes: number;
  hits: number;
  misses: number;
  evictions: number;
  pending: number;
}

interface CacheEntry {
  bitmap: HTMLCanvasElement | HTMLImageElement;
  bytes: number;
  lastUsed: number;
}

function stableOverridesKey(overrides: Readonly<Record<string, string>>): string {
  const keys = Object.keys(overrides).sort();
  if (keys.length === 0) return '';
  return keys.map((k) => `${k}=${overrides[k]}`).join(',');
}

async function decodeSvgToBitmap(
  svgMarkup: string,
  width: number,
  height: number
): Promise<HTMLCanvasElement | HTMLImageElement> {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'sync';
    img.width = w;
    img.height = h;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Falha ao decodificar SVG para bitmap.'));
      img.src = url;
    });

    // Rasterize synchronously onto an offscreen HTMLCanvasElement so Konva.Image
    // always receives a fully painted, detached CanvasImageSource (no blank
    // ImageBitmap races after URL.revokeObjectURL).
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        return canvas;
      }
    }
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * LRU Bitmap Cache for normalized SVGs keyed by `assetId + colorOverrides + LOD bucket`.
 * Prevents re-rasterizing complex SVGs every frame while capping VRAM usage.
 */
export class SvgBitmapCache {
  private map = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<HTMLCanvasElement | HTMLImageElement>>();
  private maxBytes: number;
  private estimatedBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private clock = 0;
  private generation = 0;

  constructor(maxBytes = 128 * 1024 * 1024) {
    this.maxBytes = maxBytes;
  }

  private buildKey(
    assetId: string,
    overrides: Readonly<Record<string, string>>,
    lodBucket: number
  ): string {
    return `${assetId}|${stableOverridesKey(overrides)}|${lodBucket}`;
  }

  get(
    assetId: string,
    overrides: Readonly<Record<string, string>>,
    lodBucket: number
  ): HTMLCanvasElement | HTMLImageElement | null {
    const key = this.buildKey(assetId, overrides, lodBucket);
    const entry = this.map.get(key);
    if (entry) {
      entry.lastUsed = ++this.clock;
      this.hits += 1;
      return entry.bitmap;
    }
    return null;
  }

  ensure(
    assetId: string,
    baseSvg: string,
    viewBox: ViewBox,
    overrides: Readonly<Record<string, string>>,
    lodBucket: number,
    onReady: () => void
  ): HTMLCanvasElement | HTMLImageElement | null {
    const existing = this.get(assetId, overrides, lodBucket);
    if (existing) return existing;

    const key = this.buildKey(assetId, overrides, lodBucket);
    if (this.inflight.has(key)) return null;

    this.misses += 1;
    const aspect = viewBox.height > 0 ? viewBox.width / viewBox.height : 1;
    const targetW = aspect >= 1 ? lodBucket : Math.max(16, Math.round(lodBucket * aspect));
    const targetH = aspect >= 1 ? Math.max(16, Math.round(lodBucket / aspect)) : lodBucket;
    const recolored = applyColorOverrides(baseSvg, overrides);

    const gen = this.generation;
    const promise = decodeSvgToBitmap(recolored, targetW, targetH)
      .then((bmp) => {
        if (gen !== this.generation) return bmp;
        const bytes = targetW * targetH * 4;
        this.map.set(key, { bitmap: bmp, bytes, lastUsed: ++this.clock });
        this.estimatedBytes += bytes;
        this.evictIfNeeded();
        onReady();
        return bmp;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    promise.catch(() => {
      // Ignore individual decode error to avoid unhandled rejection in render loop
    });
    return null;
  }

  clear(): void {
    this.generation += 1;
    this.map.clear();
    this.inflight.clear();
    this.estimatedBytes = 0;
  }

  getStats(): CacheStats {
    return {
      entries: this.map.size,
      estimatedBytes: this.estimatedBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      pending: this.inflight.size
    };
  }

  private evictIfNeeded(): void {
    while (this.estimatedBytes > this.maxBytes && this.map.size > 1) {
      let oldestKey: string | null = null;
      let oldestTick = Infinity;
      for (const [k, v] of this.map.entries()) {
        if (v.lastUsed < oldestTick) {
          oldestTick = v.lastUsed;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const victim = this.map.get(oldestKey);
      if (victim) {
        this.estimatedBytes -= victim.bytes;
        this.map.delete(oldestKey);
        this.evictions += 1;
      }
    }
  }
}
