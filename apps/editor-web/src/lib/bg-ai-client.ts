/**
 * Lazy Web Worker client for optional quantized `briaai/RMBG-1.4` (~45 MB one-time cache).
 * Supports immediate cancellation via `worker.terminate()`.
 */

export interface BgAiMaskResult {
  width: number;
  height: number;
  alpha: Uint8Array;
  device: 'webgpu' | 'wasm';
}

export async function runAiBackgroundMask(
  imageDataUrl: string,
  opts: {
    onProgress?: (label: string, pct: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<BgAiMaskResult> {
  if (opts.signal?.aborted) throw new Error('Cancelado pelo usuário');

  const worker = new Worker(new URL('./bg-ai-worker.ts', import.meta.url), { type: 'module' });
  const reqId = Date.now();

  return new Promise<BgAiMaskResult>((resolve, reject) => {
    const cleanup = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const onAbort = () => {
      cleanup();
      reject(new Error('Cancelado pelo usuário'));
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    worker.onerror = (ev) => {
      cleanup();
      reject(new Error(ev.message || 'Falha no worker de IA'));
    };

    worker.onmessage = (ev: MessageEvent<{
      type: string;
      reqId?: number;
      status?: string;
      pct?: number;
      ok?: boolean;
      width?: number;
      height?: number;
      device?: 'webgpu' | 'wasm';
      alpha?: Uint8Array;
      error?: string;
    }>) => {
      const msg = ev.data;
      if (msg.type === 'progress') {
        opts.onProgress?.(msg.status ?? 'loading', msg.pct ?? 0);
        return;
      }
      if (msg.type === 'result' && msg.reqId === reqId) {
        cleanup();
        if (msg.ok && msg.alpha && msg.width && msg.height) {
          resolve({
            width: msg.width,
            height: msg.height,
            alpha: msg.alpha,
            device: msg.device ?? 'wasm'
          });
        } else {
          reject(new Error(msg.error || 'Falha na segmentação por IA'));
        }
      }
    };

    worker.postMessage({ reqId, imageDataUrl });
  });
}
