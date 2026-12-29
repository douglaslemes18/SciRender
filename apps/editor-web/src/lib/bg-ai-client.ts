/**
 * Lazy singleton Web Worker client for optional quantized `briaai/RMBG-1.4` (~45 MB one-time cache).
 * Serializes concurrent calls (preventing worker termination from hanging another caller),
 * filters progress by `reqId`, and resets cleanly on fatal worker errors.
 */

export interface BgAiMaskResult {
  width: number;
  height: number;
  alpha: Uint8Array;
  device: 'webgpu' | 'wasm';
  opaqueRatio: number;
}

let sharedWorker: Worker | null = null;
let seq = 1;
let activeReject: ((err: Error) => void) | null = null;

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./bg-ai-worker.ts', import.meta.url), { type: 'module' });
  }
  return sharedWorker;
}

function resetWorker(reason = 'Worker reiniciado') {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  if (activeReject) {
    const rej = activeReject;
    activeReject = null;
    rej(new Error(reason));
  }
}

export async function runAiBackgroundMask(
  imageDataUrl: string,
  opts: {
    onProgress?: (label: string, pct: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<BgAiMaskResult> {
  if (opts.signal?.aborted) throw new Error('Cancelado pelo usuário');

  // If another request is somehow still in flight, cancel it cleanly instead of hanging it
  if (activeReject) {
    resetWorker('Substituído por nova solicitação');
  }

  const worker = getWorker();
  const reqId = seq++;

  return new Promise<BgAiMaskResult>((resolve, reject) => {
    let settled = false;

    const detach = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      if (activeReject === failWith) activeReject = null;
    };

    const failWith = (err: Error) => {
      if (settled) return;
      settled = true;
      detach();
      reject(err);
    };

    const onAbort = () => {
      resetWorker('Cancelado pelo usuário');
    };

    const onError = (ev: ErrorEvent) => {
      resetWorker(ev.message || 'Falha no worker de IA');
    };

    const onMessage = (
      ev: MessageEvent<{
        type: string;
        reqId?: number;
        status?: string;
        pct?: number;
        ok?: boolean;
        width?: number;
        height?: number;
        device?: 'webgpu' | 'wasm';
        alpha?: Uint8Array;
        opaqueRatio?: number;
        error?: string;
      }>
    ) => {
      const msg = ev.data;
      if (msg.type === 'progress') {
        if (msg.reqId === undefined || msg.reqId === reqId) {
          opts.onProgress?.(msg.status ?? 'loading', msg.pct ?? 0);
        }
        return;
      }
      if (msg.type === 'result' && msg.reqId === reqId) {
        if (settled) return;
        settled = true;
        detach();
        if (msg.ok && msg.alpha && msg.width && msg.height) {
          let opaqueRatio = msg.opaqueRatio;
          if (typeof opaqueRatio !== 'number') {
            let opaque = 0;
            for (let i = 0; i < msg.alpha.length; i++) {
              if ((msg.alpha[i] ?? 0) > 20) opaque++;
            }
            opaqueRatio = opaque / Math.max(1, msg.alpha.length);
          }
          resolve({
            width: msg.width,
            height: msg.height,
            alpha: msg.alpha,
            device: msg.device ?? 'wasm',
            opaqueRatio
          });
        } else {
          // Reset worker after fatal model failure so next run re-initializes cleanly
          resetWorker(msg.error || 'Falha na segmentação por IA');
          reject(new Error(msg.error || 'Falha na segmentação por IA'));
        }
      }
    };

    activeReject = failWith;
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ reqId, imageDataUrl });
  });
}
