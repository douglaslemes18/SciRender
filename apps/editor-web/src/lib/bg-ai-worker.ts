/**
 * Dedicated Module Web Worker for optional AI background removal
 * using quantized `briaai/RMBG-1.4` via Transformers.js v3 CDN (zero initial bundle bloat).
 * Falls back gracefully from WebGPU to WASM CPU execution.
 */

const TRANSFORMERS_CDN =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js';
const MODEL_ID = 'briaai/RMBG-1.4';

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
        from_pretrained: (id: string, opts: unknown) => Promise<(inp: unknown) => Promise<{ output: { data: Float32Array; dims: number[] } }>>;
      };
      AutoProcessor: { from_pretrained: (id: string, opts?: unknown) => Promise<(img: unknown) => Promise<{ pixel_values: unknown }>> };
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
          size: { width: 1024, height: 1024 }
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

self.onmessage = async (event: MessageEvent<{ reqId: number; imageDataUrl: string }>) => {
  const { reqId, imageDataUrl } = event.data;
  try {
    const rt = await ensureRuntime();
    self.postMessage({ type: 'progress', status: 'segmenting', pct: 95 });
    const res = await fetch(imageDataUrl);
    const blob = await res.blob();
    const img = await rt.RawImage.fromBlob(blob);
    const { pixel_values } = await rt.processor(img);
    const { output } = await rt.model({ input: pixel_values });
    const dims = output.dims;
    const h = dims[dims.length - 2] ?? 1024;
    const w = dims[dims.length - 1] ?? 1024;
    const raw = output.data;
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      alpha[i] = Math.max(0, Math.min(255, Math.round((raw[i] ?? 0) * 255)));
    }
    self.postMessage(
      { type: 'result', reqId, ok: true, width: w, height: h, device: rt.device, alpha },
      // Transfer ownership for zero-copy performance
      { transfer: [alpha.buffer] }
    );
  } catch (err) {
    self.postMessage({
      type: 'result',
      reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    });
  }
};
