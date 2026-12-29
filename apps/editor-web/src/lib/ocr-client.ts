/**
 * On-demand local scientific OCR powered by Tesseract.js v5 loaded from jsDelivr CDN
 * ONLY after explicit user consent in `OcrSketchModal`.
 * - Zero KB added to initial bundle.
 * - Cached automatically in browser storage by Tesseract.js.
 */

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';

export interface OcrWordBlock {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrRunOptions {
  imageDataUrl: string;
  lang: 'eng' | 'por' | 'eng+por';
  onProgress?: (status: string, progress: number) => void;
  signal?: AbortSignal;
}

interface TesseractWorkerLike {
  recognize: (img: string) => Promise<{
    data?: {
      lines?: Array<{
        text?: string;
        confidence?: number;
        bbox?: { x0: number; y0: number; x1: number; y1: number };
      }>;
    };
  }>;
  terminate: () => Promise<void>;
}

interface TesseractModuleLike {
  createWorker: (
    langs: string,
    oem?: number,
    options?: {
      logger?: (m: { status?: string; progress?: number }) => void;
    }
  ) => Promise<TesseractWorkerLike>;
}

export async function runLocalOcr(opts: OcrRunOptions): Promise<OcrWordBlock[]> {
  if (opts.signal?.aborted) throw new Error('Cancelado pelo usuário');

  const mod = (await import(/* @vite-ignore */ TESSERACT_CDN)) as unknown as {
    default?: TesseractModuleLike;
    createWorker?: TesseractModuleLike['createWorker'];
  };
  const createWorker = mod.createWorker ?? mod.default?.createWorker;
  if (!createWorker) {
    throw new Error('Não foi possível inicializar o motor Tesseract.js.');
  }

  let terminated = false;
  const worker = await createWorker(opts.lang, 1, {
    logger: (m) => {
      if (terminated) return;
      opts.onProgress?.(m.status ?? 'loading', typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0);
    }
  });

  const onAbort = () => {
    terminated = true;
    void worker.terminate().catch(() => {});
  };
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (opts.signal?.aborted) throw new Error('Cancelado pelo usuário');
    const result = await worker.recognize(opts.imageDataUrl);
    if (opts.signal?.aborted) throw new Error('Cancelado pelo usuário');
    const lines = result.data?.lines ?? [];
    return lines
      .map((l) => ({
        text: (l.text ?? '').replace(/\s+/g, ' ').trim(),
        confidence: Math.round(l.confidence ?? 0),
        bbox: l.bbox ?? { x0: 0, y0: 0, x1: 80, y1: 20 }
      }))
      .filter((l) => l.text.length >= 2 && l.confidence >= 25);
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    terminated = true;
    await worker.terminate().catch(() => {});
  }
}

export function detectHardwareProfile(): {
  hasWebGpu: boolean;
  isMobileLike: boolean;
  cores: number;
} {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { gpu?: unknown; hardwareConcurrency?: number }) : null;
  const isCoarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const isMobileUa =
    typeof navigator !== 'undefined' &&
    (/android|iphone|ipad|ipod/i.test(navigator.userAgent ?? '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1));
  return {
    hasWebGpu: Boolean(nav?.gpu),
    isMobileLike: isMobileUa || (isCoarsePointer && typeof window !== 'undefined' && window.innerWidth < 1024),
    cores: nav?.hardwareConcurrency ?? 4
  };
}
