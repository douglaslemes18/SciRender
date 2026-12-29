import { SCIENTIFIC_VISUAL_CONCEPTS } from './visual-concepts.js';

export interface ClipProgressEvent {
  status: string;
  file: string;
  progress?: number;
}

export interface ClipPrediction {
  id: string;
  score: number;
  cosine: number;
}

interface PendingReq {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

let worker: Worker | null = null;
let reqCounter = 1;
let readyDevice: 'webgpu' | 'wasm' | null = null;
let initPromise: Promise<'webgpu' | 'wasm'> | null = null;
const pending = new Map<number, PendingReq>();
const progressListeners = new Set<(ev: ClipProgressEvent) => void>();

export function getClipReadyDevice(): 'webgpu' | 'wasm' | null {
  return readyDevice;
}

export function onClipProgress(cb: (ev: ClipProgressEvent) => void): () => void {
  progressListeners.add(cb);
  return () => progressListeners.delete(cb);
}

function ensureWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./clip-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
      const msg = event.data;
      if (msg['type'] === 'progress') {
        const ev: ClipProgressEvent = {
          status: String(msg['status'] ?? ''),
          file: String(msg['file'] ?? ''),
          progress: typeof msg['progress'] === 'number' ? msg['progress'] : undefined
        };
        for (const cb of progressListeners) cb(ev);
        return;
      }
      if (msg['type'] === 'result') {
        const id = Number(msg['reqId']);
        const handler = pending.get(id);
        if (!handler) return;
        pending.delete(id);
        if (msg['ok']) handler.resolve(msg);
        else handler.reject(new Error(String(msg['error'] ?? 'CLIP worker error')));
      }
    };
    worker.onerror = (err) => {
      const msg = err.message || 'CLIP worker crashed';
      for (const [, h] of pending) h.reject(new Error(msg));
      pending.clear();
    };
  }
  return worker;
}

function sendReq(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const w = ensureWorker();
  const reqId = reqCounter++;
  return new Promise((resolve, reject) => {
    pending.set(reqId, { resolve, reject });
    w.postMessage({ ...payload, reqId });
  });
}

/**
 * Lazily initializes open-source CLIP (`Xenova/clip-vit-base-patch32`) inside a Web Worker.
 * Downloads once from Hugging Face Hub CDN and caches permanently in browser Cache API.
 */
export async function initClipEngine(): Promise<'webgpu' | 'wasm'> {
  if (readyDevice) return readyDevice;
  if (initPromise) return initPromise;

  initPromise = sendReq({
    type: 'init',
    prompts: SCIENTIFIC_VISUAL_CONCEPTS.map((c) => ({ id: c.id, prompt: c.prompt }))
  })
    .then((res) => {
      const dev = res['device'] === 'webgpu' ? 'webgpu' : 'wasm';
      readyDevice = dev;
      return dev;
    })
    .catch((err) => {
      initPromise = null;
      throw err;
    });

  return initPromise;
}

export async function clipClassifyAndEmbed(
  imageDataUrl: string
): Promise<{ embedding: number[]; predictions: ClipPrediction[]; device: 'webgpu' | 'wasm' }> {
  const dev = await initClipEngine();
  const res = await sendReq({ type: 'classify-and-embed', imageDataUrl });
  return {
    embedding: (res['embedding'] as number[]) ?? [],
    predictions: (res['predictions'] as ClipPrediction[]) ?? [],
    device: dev
  };
}

export async function clipEmbedImage(imageDataUrl: string): Promise<number[]> {
  await initClipEngine();
  const res = await sendReq({ type: 'embed-only', imageDataUrl });
  return (res['embedding'] as number[]) ?? [];
}

/**
 * Renders any image/SVG URL into a clean 224×224 white-background PNG data URL
 * so CLIP receives consistent studio-normalized inputs regardless of SVG transparency.
 */
export async function rasterizeUrlToDataUrl(url: string, size = 224): Promise<string> {
  const img = new Image();
  if (!url.startsWith('data:') && !url.startsWith('blob:')) {
    img.crossOrigin = 'anonymous';
  }
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load image for CLIP'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const w = Math.max(1, img.naturalWidth || size);
  const h = Math.max(1, img.naturalHeight || size);
  const scale = Math.min((size - 8) / w, (size - 8) / h);
  ctx.drawImage(img, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
  return canvas.toDataURL('image/png');
}
