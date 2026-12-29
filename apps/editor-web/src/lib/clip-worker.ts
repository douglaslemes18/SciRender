/**
 * Dedicated Module Web Worker running open-source CLIP (`Xenova/clip-vit-base-patch32`)
 * entirely in the user's browser via Transformers.js v3 (WebGPU with automatic WASM fallback).
 *
 * - Zero API keys, zero server GPU cost, zero billing.
 * - Lazy-loaded only when the user enables AI Visual Search (`@vite-ignore` CDN import keeps dist tiny).
 * - Model weights are cached automatically in the browser's Cache API for offline reuse.
 */

const TRANSFORMERS_CDN =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js';
const MODEL_ID = 'Xenova/clip-vit-base-patch32';

interface TextPromptInput {
  id: string;
  prompt: string;
}

type WorkerReq =
  | { reqId: number; type: 'init'; prompts: TextPromptInput[] }
  | { reqId: number; type: 'classify-and-embed'; imageDataUrl: string }
  | { reqId: number; type: 'embed-only'; imageDataUrl: string };

interface LoadedRuntime {
  RawImage: { fromURL: (url: string) => Promise<unknown>; fromBlob: (b: Blob) => Promise<unknown> };
  processor: (img: unknown) => Promise<unknown>;
  visionModel: (inputs: unknown) => Promise<{ image_embeds?: { data: Float32Array }; last_hidden_state?: unknown }>;
  device: 'webgpu' | 'wasm';
  textPrompts: Array<{ id: string; vec: Float32Array }>;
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

function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

function softmax(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - maxL));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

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

async function initRuntime(prompts: TextPromptInput[]): Promise<LoadedRuntime> {
  if (loadedRuntime) return loadedRuntime;
  if (runtimePromise) return runtimePromise;

  runtimePromise = (async () => {
    const tf = (await import(/* @vite-ignore */ TRANSFORMERS_CDN)) as {
      env: { allowLocalModels: boolean; useBrowserCache: boolean };
      AutoProcessor: { from_pretrained: (id: string) => Promise<(img: unknown) => Promise<unknown>> };
      AutoTokenizer: { from_pretrained: (id: string) => Promise<(txt: string[], opts: unknown) => unknown> };
      CLIPVisionModelWithProjection: {
        from_pretrained: (id: string, opts: unknown) => Promise<(inp: unknown) => Promise<{ image_embeds?: { data: Float32Array } }>>;
      };
      CLIPTextModelWithProjection: {
        from_pretrained: (id: string, opts: unknown) => Promise<(inp: unknown) => Promise<{ text_embeds?: { data: Float32Array; dims: number[] } }>>;
      };
      RawImage: { fromURL: (url: string) => Promise<unknown>; fromBlob: (b: Blob) => Promise<unknown> };
    };

    tf.env.allowLocalModels = false;
    tf.env.useBrowserCache = true;

    const device = await detectDevice();
    const progressCallback = (info: { status?: string; file?: string; progress?: number }) => {
      self.postMessage({
        type: 'progress',
        status: info.status ?? 'loading',
        file: info.file ?? '',
        progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined
      });
    };

    self.postMessage({ type: 'progress', status: `starting-${device}`, file: MODEL_ID, progress: 5 });

    const [processor, tokenizer, visionModel, textModel] = await Promise.all([
      tf.AutoProcessor.from_pretrained(MODEL_ID),
      tf.AutoTokenizer.from_pretrained(MODEL_ID),
      tf.CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, {
        device,
        // Use quantized q8 on both WASM and WebGPU (~4x smaller download & RAM footprint!)
        dtype: 'q8',
        progress_callback: progressCallback
      }),
      tf.CLIPTextModelWithProjection.from_pretrained(MODEL_ID, {
        device,
        dtype: 'q8',
        progress_callback: progressCallback
      })
    ]);

    // Precompute normalized text embeddings for all scientific taxonomy prompts ONCE
    self.postMessage({ type: 'progress', status: 'encoding-concepts', file: '', progress: 92 });
    const textPrompts: Array<{ id: string; vec: Float32Array }> = [];
    const texts = prompts.map((p) => p.prompt);
    const tokenized = tokenizer(texts, { padding: true, truncation: true });
    const textOut = await textModel(tokenized);
    const dims = textOut.text_embeds?.dims ?? [prompts.length, 512];
    const dim = dims[1] ?? 512;
    const rawArr = textOut.text_embeds?.data ?? new Float32Array(0);
    for (let i = 0; i < prompts.length; i++) {
      const slice = rawArr.subarray(i * dim, (i + 1) * dim);
      textPrompts.push({ id: prompts[i]!.id, vec: normalizeVec(slice) });
    }

    const rt: LoadedRuntime = {
      RawImage: tf.RawImage,
      processor,
      visionModel,
      device,
      textPrompts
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
  const data = out.image_embeds?.data;
  if (!data) throw new Error('CLIP did not return image_embeds');
  return normalizeVec(data);
}

const SAFE_IMAGE_URL_RE = /^(?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+|blob:)/i;
const MAX_IMAGE_DATA_URL_LEN = 20 * 1024 * 1024;

self.onmessage = async (event: MessageEvent<WorkerReq>) => {
  const msg = event.data;
  try {
    if (msg.type === 'init') {
      const rt = await initRuntime(msg.prompts);
      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        ok: true,
        device: rt.device,
        conceptsIndexed: rt.textPrompts.length
      });
      return;
    }

    if (!loadedRuntime) {
      throw new Error('CLIP model is not initialized yet.');
    }

    if (
      typeof msg.imageDataUrl !== 'string' ||
      msg.imageDataUrl.length === 0 ||
      msg.imageDataUrl.length > MAX_IMAGE_DATA_URL_LEN ||
      !SAFE_IMAGE_URL_RE.test(msg.imageDataUrl)
    ) {
      throw new Error('Invalid or unsupported image URL passed to CLIP worker.');
    }

    if (msg.type === 'embed-only') {
      const vec = await computeImageEmbedding(loadedRuntime, msg.imageDataUrl);
      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        ok: true,
        embedding: Array.from(vec)
      });
      return;
    }

    if (msg.type === 'classify-and-embed') {
      const vec = await computeImageEmbedding(loadedRuntime, msg.imageDataUrl);
      // Calibrated CLIP logit scale (`~46 * cosSim`) sharply separates the top scientific match
      // from unrelated classes across our 44-concept taxonomy.
      const logits = loadedRuntime.textPrompts.map((p) => dot(vec, p.vec) * 46);
      const probs = softmax(logits);
      const predictions = loadedRuntime.textPrompts
        .map((p, i) => ({
          id: p.id,
          score: probs[i] ?? 0,
          cosine: dot(vec, p.vec)
        }))
        .sort((a, b) => b.score - a.score);

      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        ok: true,
        embedding: Array.from(vec),
        predictions: predictions.slice(0, 8),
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
