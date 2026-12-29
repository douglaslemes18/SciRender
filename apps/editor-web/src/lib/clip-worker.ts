/**
 * Dedicated Module Web Worker running open-source Google **SigLIP**
 * (`Xenova/siglip-base-patch16-224`, vision encoder ONLY) in the browser via Transformers.js v3.
 *
 * Key architectural upgrades over the legacy CLIP-base-patch32 worker:
 * - Saves ~106 MB per user by NOT downloading `text_model.onnx` (multi-prompt concept embeddings
 *   are precomputed offline into `/data/siglip-concepts.bin`, ~40 KB!).
 * - Downloads only `vision_model_int8.onnx` (~89.7 MB vs ~152 MB for legacy CLIP).
 * - Uses Sigmoid-loss SigLIP representations: dramatically better on transparent lab glassware,
 *   empty flasks, white-background photos, and scientific diagrams.
 * - Zero API keys, zero server GPU cost, cached permanently in browser Cache API.
 */

const TRANSFORMERS_CDN =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js';
const MODEL_ID = 'Xenova/siglip-base-patch16-224';

type WorkerReq =
  | { reqId: number; type: 'init' }
  | { reqId: number; type: 'embed'; imageDataUrl: string };

interface LoadedRuntime {
  RawImage: { fromBlob: (b: Blob) => Promise<unknown> };
  processor: (img: unknown) => Promise<unknown>;
  visionModel: (inputs: unknown) => Promise<{
    pooler_output?: { data: Float32Array };
    image_embeds?: { data: Float32Array };
  }>;
  device: 'webgpu' | 'wasm';
}

let runtimePromise: Promise<LoadedRuntime> | null = null;
let loadedRuntime: LoadedRuntime | null = null;

function normalizeVec(raw: ArrayLike<number>): Float32Array {
  const out = new Float32Array(raw.length);
  let sumSq = 0;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i] ?? 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq) || 1;
  for (let i = 0; i < raw.length; i++) out[i] = (raw[i] ?? 0) / norm;
  return out;
}

async function initRuntime(): Promise<LoadedRuntime> {
  if (loadedRuntime) return loadedRuntime;
  if (runtimePromise) return runtimePromise;

  runtimePromise = (async () => {
    const tf = (await import(/* @vite-ignore */ TRANSFORMERS_CDN)) as {
      env: { allowLocalModels: boolean; useBrowserCache: boolean };
      AutoProcessor: { from_pretrained: (id: string) => Promise<(img: unknown) => Promise<unknown>> };
      SiglipVisionModel: {
        from_pretrained: (
          id: string,
          opts: unknown
        ) => Promise<
          (inp: unknown) => Promise<{
            pooler_output?: { data: Float32Array };
            image_embeds?: { data: Float32Array };
          }>
        >;
      };
      RawImage: { fromBlob: (b: Blob) => Promise<unknown> };
    };

    tf.env.allowLocalModels = false;
    tf.env.useBrowserCache = true;

    // IMPORTANT: Always use `wasm` with `dtype: 'q8'` (`vision_model_int8.onnx`, 89.7 MB).
    // In Transformers.js v3.5.1 / onnxruntime-web, `WebGPU` + `q8` on SiglipVisionModel silently
    // produces corrupted embeddings in a different vector space (verified side-by-side in Chrome!).
    // `wasm` + `q8` matches the offline DB index (>99.9% fidelity) in ~1s on every browser & GPU.
    const device: 'wasm' = 'wasm';
    const progressCallback = (info: { status?: string; file?: string; progress?: number }) => {
      self.postMessage({
        type: 'progress',
        status: info.status ?? 'loading',
        file: info.file ?? '',
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined
      });
    };

    self.postMessage({ type: 'progress', status: `starting-${device}`, file: MODEL_ID, progress: 5 });

    // Load vision encoder ONLY — precomputed text embeddings live in /data/siglip-concepts.bin (~38 KB)!
    const [processor, visionModel] = await Promise.all([
      tf.AutoProcessor.from_pretrained(MODEL_ID),
      tf.SiglipVisionModel.from_pretrained(MODEL_ID, {
        device,
        dtype: 'q8',
        progress_callback: progressCallback
      })
    ]);

    const rt: LoadedRuntime = {
      RawImage: tf.RawImage,
      processor,
      visionModel,
      device
    };
    loadedRuntime = rt;
    self.postMessage({ type: 'progress', status: 'ready', file: device, progress: 100 });
    return rt;
  })().catch((err) => {
    runtimePromise = null;
    throw err;
  });

  return runtimePromise;
}

async function computeImageEmbedding(rt: LoadedRuntime, imageDataUrl: string): Promise<Float32Array> {
  const res = await fetch(imageDataUrl);
  const blob = await res.blob();
  const img = await rt.RawImage.fromBlob(blob);
  const inputs = await rt.processor(img);
  const out = await rt.visionModel(inputs);
  const data = out.pooler_output?.data ?? out.image_embeds?.data;
  if (!data || data.length === 0) throw new Error('SigLIP did not return an image embedding');
  const vec = normalizeVec(data);
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i] ?? 0;
    if (!Number.isFinite(v)) throw new Error('SigLIP returned a non-finite embedding');
    sumSq += v * v;
  }
  if (sumSq < 0.5) throw new Error('SigLIP returned a degenerate zero embedding');
  return vec;
}

const SAFE_IMAGE_URL_RE = /^(?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+|blob:)/i;
const MAX_IMAGE_DATA_URL_LEN = 20 * 1024 * 1024;

self.onmessage = async (event: MessageEvent<WorkerReq>) => {
  const msg = event.data;
  try {
    if (msg.type === 'init') {
      const rt = await initRuntime();
      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        ok: true,
        device: rt.device
      });
      return;
    }

    if (!loadedRuntime) {
      throw new Error('SigLIP model is not initialized yet.');
    }

    if (
      typeof msg.imageDataUrl !== 'string' ||
      msg.imageDataUrl.length === 0 ||
      msg.imageDataUrl.length > MAX_IMAGE_DATA_URL_LEN ||
      !SAFE_IMAGE_URL_RE.test(msg.imageDataUrl)
    ) {
      throw new Error('Invalid or unsupported image URL passed to SigLIP worker.');
    }

    if (msg.type === 'embed') {
      const vec = await computeImageEmbedding(loadedRuntime, msg.imageDataUrl);
      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        ok: true,
        embedding: Array.from(vec),
        device: loadedRuntime.device
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'result',
      reqId: msg.reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    });
  }
};
