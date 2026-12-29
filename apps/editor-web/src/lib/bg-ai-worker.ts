/**
 * Dedicated Module Web Worker for optional AI background removal
 * using quantized `briaai/RMBG-1.4` via Transformers.js v3 CDN (zero initial bundle bloat).
 * Adds aspect-preserving letterbox padding before inference, crops back to exact aspect,
 * performs soft range normalization, and reports opaque coverage ratio.
 */

const TRANSFORMERS_CDN =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js';
const MODEL_ID = 'briaai/RMBG-1.4';
const MODEL_SIZE = 1024;
const PAD_MARGIN_RATIO = 0.04;

export {};

interface LoadedBgRuntime {
  model: (inputs: unknown) => Promise<{ output: { data: Float32Array; dims: number[] } }>;
  processor: (img: unknown) => Promise<{ pixel_values: unknown }>;
  RawImage: { fromBlob: (blob: Blob) => Promise<{ width: number; height: number }> };
  device: 'webgpu' | 'wasm';
}

let runtimePromise: Promise<LoadedBgRuntime> | null = null;
let loadedRuntime: LoadedBgRuntime | null = null;

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm';
}

async function ensureRuntime(): Promise<LoadedBgRuntime> {
  if (loadedRuntime) return loadedRuntime;
  if (runtimePromise) return runtimePromise;

  runtimePromise = (async () => {
    const tf = (await import(/* @vite-ignore */ TRANSFORMERS_CDN)) as {
      env: { allowLocalModels: boolean; useBrowserCache: boolean };
      AutoModel: {
        from_pretrained: (
          id: string,
          opts: unknown
        ) => Promise<(inp: unknown) => Promise<{ output: { data: Float32Array; dims: number[] } }>>;
      };
      AutoProcessor: {
        from_pretrained: (
          id: string,
          opts?: unknown
        ) => Promise<(img: unknown) => Promise<{ pixel_values: unknown }>>;
      };
      RawImage: { fromBlob: (blob: Blob) => Promise<{ width: number; height: number }> };
    };

    tf.env.allowLocalModels = false;
    tf.env.useBrowserCache = true;

    const device = await detectDevice();
    self.postMessage({ type: 'progress', status: `starting-${device}`, pct: 5 });

    const progressCallback = (info: { status?: string; file?: string; progress?: number }) => {
      self.postMessage({
        type: 'progress',
        status: info.file ? `${info.file.split('/').pop()}` : info.status ?? 'loading',
        pct: typeof info.progress === 'number' ? Math.round(info.progress) : undefined
      });
    };

    const [model, processor] = await Promise.all([
      tf.AutoModel.from_pretrained(MODEL_ID, {
        device,
        dtype: 'q8',
        config: { model_type: 'custom' },
        progress_callback: progressCallback
      }),
      tf.AutoProcessor.from_pretrained(MODEL_ID, {
        config: {
          do_normalize: true,
          do_pad: false,
          do_rescale: true,
          do_resize: true,
          image_mean: [0.5, 0.5, 0.5],
          feature_extractor_type: 'ImageFeatureExtractor',
          image_std: [1, 1, 1],
          resample: 2,
          rescale_factor: 0.00392156862745098,
          size: { width: MODEL_SIZE, height: MODEL_SIZE }
        }
      })
    ]);

    const rt: LoadedBgRuntime = { model, processor, RawImage: tf.RawImage, device };
    loadedRuntime = rt;
    return rt;
  })().catch((err) => {
    runtimePromise = null;
    throw err;
  });

  return runtimePromise;
}

/**
 * Sample average border RGB from a padded/original ImageBitmap so letterbox padding
 * blends seamlessly with the image edges instead of introducing artificial contrast borders.
 */
function sampleEdgeRgb(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number): [number, number, number] {
  try {
    const top = ctx.getImageData(0, 0, w, 1).data;
    const bot = ctx.getImageData(0, Math.max(0, h - 1), w, 1).data;
    const left = ctx.getImageData(0, 0, 1, h).data;
    const right = ctx.getImageData(Math.max(0, w - 1), 0, 1, h).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    const stepX = Math.max(1, Math.floor(w / 16));
    const stepY = Math.max(1, Math.floor(h / 16));
    for (let x = 0; x < w; x += stepX) {
      const i = x * 4;
      if ((top[i + 3] ?? 255) > 20) { r += top[i] ?? 255; g += top[i + 1] ?? 255; b += top[i + 2] ?? 255; count++; }
      if ((bot[i + 3] ?? 255) > 20) { r += bot[i] ?? 255; g += bot[i + 1] ?? 255; b += bot[i + 2] ?? 255; count++; }
    }
    for (let y = 0; y < h; y += stepY) {
      const i = y * 4;
      if ((left[i + 3] ?? 255) > 20) { r += left[i] ?? 255; g += left[i + 1] ?? 255; b += left[i + 2] ?? 255; count++; }
      if ((right[i + 3] ?? 255) > 20) { r += right[i] ?? 255; g += right[i + 1] ?? 255; b += right[i + 2] ?? 255; count++; }
    }
    if (count > 0) {
      return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
    }
  } catch {
    // ignore
  }
  return [255, 255, 255];
}

const SAFE_IMAGE_URL_RE = /^(?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+|blob:)/i;
const MAX_IMAGE_DATA_URL_LEN = 20 * 1024 * 1024;

self.onmessage = async (event: MessageEvent<{ reqId: number; imageDataUrl: string }>) => {
  const { reqId, imageDataUrl } = event.data ?? ({} as { reqId: number; imageDataUrl: string });
  try {
    if (
      typeof imageDataUrl !== 'string' ||
      imageDataUrl.length === 0 ||
      imageDataUrl.length > MAX_IMAGE_DATA_URL_LEN ||
      !SAFE_IMAGE_URL_RE.test(imageDataUrl)
    ) {
      throw new Error('Invalid or unsupported image URL passed to background AI worker.');
    }
    const rt = await ensureRuntime();
    self.postMessage({ type: 'progress', reqId, status: 'segmenting', pct: 95 });
    const res = await fetch(imageDataUrl);
    const origBlob = await res.blob();

    // Aspect-preserving letterbox padding into a 1024×1024 canvas when OffscreenCanvas is available
    let inferBlob: Blob = origBlob;
    let crop: { x: number; y: number; w: number; h: number } | null = null;
    if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined') {
      const bmp = await createImageBitmap(origBlob);
      try {
        const srcW = Math.max(1, bmp.width);
        const srcH = Math.max(1, bmp.height);
        const sampleCanvas = new OffscreenCanvas(Math.min(128, srcW), Math.min(128, srcH));
        const sCtx = sampleCanvas.getContext('2d');
        let padRgb: [number, number, number] = [255, 255, 255];
        if (sCtx) {
          sCtx.drawImage(bmp, 0, 0, sampleCanvas.width, sampleCanvas.height);
          padRgb = sampleEdgeRgb(sCtx, sampleCanvas.width, sampleCanvas.height);
        }

        const padCanvas = new OffscreenCanvas(MODEL_SIZE, MODEL_SIZE);
        const pCtx = padCanvas.getContext('2d');
        if (pCtx) {
          pCtx.fillStyle = `rgb(${padRgb[0]},${padRgb[1]},${padRgb[2]})`;
          pCtx.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);
          const usable = Math.round(MODEL_SIZE * (1 - PAD_MARGIN_RATIO * 2));
          const scale = usable / Math.max(srcW, srcH);
          const drawW = Math.max(1, Math.round(srcW * scale));
          const drawH = Math.max(1, Math.round(srcH * scale));
          const drawX = Math.round((MODEL_SIZE - drawW) / 2);
          const drawY = Math.round((MODEL_SIZE - drawH) / 2);
          pCtx.drawImage(bmp, drawX, drawY, drawW, drawH);
          inferBlob = await padCanvas.convertToBlob({ type: 'image/png' });
          crop = { x: drawX, y: drawY, w: drawW, h: drawH };
        }
      } finally {
        bmp.close();
      }
    }

    const img = await rt.RawImage.fromBlob(inferBlob);
    const { pixel_values } = await rt.processor(img);
    const { output } = await rt.model({ input: pixel_values });
    const dims = output.dims;
    const outH = dims[dims.length - 2] ?? MODEL_SIZE;
    const outW = dims[dims.length - 1] ?? MODEL_SIZE;
    const raw = output.data;

    // Extract cropped region matching original image aspect ratio
    const cx = crop ? Math.max(0, Math.round((crop.x / MODEL_SIZE) * outW)) : 0;
    const cy = crop ? Math.max(0, Math.round((crop.y / MODEL_SIZE) * outH)) : 0;
    const cw = crop ? Math.max(1, Math.min(outW - cx, Math.round((crop.w / MODEL_SIZE) * outW))) : outW;
    const ch = crop ? Math.max(1, Math.min(outH - cy, Math.round((crop.h / MODEL_SIZE) * outH))) : outH;

    // Measure min/max in cropped region — only normalize genuinely compressed mid-range logits
    // (never stretch near-solid foreground [0.80, 0.96] or pure background [0.02, 0.18])
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let y = 0; y < ch; y++) {
      const rowOffset = (cy + y) * outW + cx;
      for (let x = 0; x < cw; x++) {
        const v = raw[rowOffset + x] ?? 0;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    const span = maxVal - minVal;
    const shouldNormalize = Number.isFinite(span) && span > 0.35 && minVal > 0.15 && maxVal < 0.85;

    const alpha = new Uint8Array(cw * ch);
    let opaqueCount = 0;
    for (let y = 0; y < ch; y++) {
      const rowOffset = (cy + y) * outW + cx;
      const dstOffset = y * cw;
      for (let x = 0; x < cw; x++) {
        let v = raw[rowOffset + x] ?? 0;
        if (shouldNormalize) {
          v = (v - minVal) / span;
        }
        const clamped = Math.max(0, Math.min(1, v));
        const a = Math.round(clamped * 255);
        alpha[dstOffset + x] = a;
        if (a > 20) opaqueCount++;
      }
    }

    const total = Math.max(1, cw * ch);
    const opaqueRatio = opaqueCount / total;

    self.postMessage(
      { type: 'result', reqId, ok: true, width: cw, height: ch, device: rt.device, alpha, opaqueRatio },
      { transfer: [alpha.buffer] }
    );
  } catch (err) {
    // Clear cached runtime on fatal inference failure so next run can re-initialize cleanly
    loadedRuntime = null;
    runtimePromise = null;
    self.postMessage({
      type: 'result',
      reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    });
  }
};
