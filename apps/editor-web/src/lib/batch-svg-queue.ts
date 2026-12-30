/**
 * Sequential batch SVG generation queue with cooldown awareness, abort/pause
 * support, variant history preservation, and partial-failure isolation.
 *
 * Security notes:
 * - Every generated SVG passes through `sanitizeSvgClient` before entering state.
 * - Never logs or stores API keys.
 * - Respects the shared free site API cooldown (`getSiteApiCooldownRemainingMs`)
 *   with live countdown ticks while allowing zero-wait execution on BYOK.
 */

import type { SvgStyleId } from '@scifig/editor-core';
import {
  callSciRenderAi,
  getActiveConnectionForMode,
  getSiteApiCooldownRemainingMs
} from './ai-client.js';
import { sanitizeSvgClient } from './sanitize-svg.js';

export type BatchSvgStatus =
  | 'idle'
  | 'queued'
  | 'waiting'
  | 'generating'
  | 'done'
  | 'error'
  | 'canceled';

export type BatchSvgDecision = 'pending' | 'approved' | 'rejected' | 'box' | 'catalog';

export interface BatchSvgVariant {
  id: string;
  title: string;
  svg: string;
  prompt: string;
  style: SvgStyleId;
  providerLabel: string;
  createdAt: number;
}

export interface BatchSvgItem {
  entityId: string;
  label: string;
  prompt: string;
  style: SvgStyleId;
  status: BatchSvgStatus;
  decision: BatchSvgDecision;
  variants: BatchSvgVariant[];
  selectedVariantId: string | null;
  error?: string;
  cooldownSec?: number;
}

/** Server free-tier rate limit is 10 req/min per IP; warn users above 6 SVGs in one batch. */
export const FREE_SITE_BATCH_WARN_THRESHOLD = 6;

export function buildDefaultSvgPrompt(
  label: string,
  searchQuery?: string,
  svgPrompt?: string
): string {
  const custom = (svgPrompt ?? '').trim();
  if (custom.length >= 6) return custom.slice(0, 400);
  const hint = (searchQuery ?? '').trim();
  if (hint && hint.toLowerCase() !== label.trim().toLowerCase()) {
    return `Minimalist scientific icon representing "${label}" (${hint}), clean centered vector symbol`;
  }
  return `Minimalist scientific icon representing "${label}", clean centered vector symbol`;
}

export function estimateBatchSeconds(count: number, usingByok: boolean): number {
  if (count <= 0) return 0;
  // Site API enforces 4s cooldown between calls + ~3s generation; BYOK has zero client cooldown
  return usingByok ? count * 5 : Math.max(4, count * 7 - 2);
}

export function isUsingByokForSvg(): boolean {
  return getActiveConnectionForMode('svg') !== null;
}

export function getSelectedVariant(item: BatchSvgItem): BatchSvgVariant | null {
  if (!item.selectedVariantId) return item.variants[item.variants.length - 1] ?? null;
  return item.variants.find((v) => v.id === item.selectedVariantId) ?? item.variants[item.variants.length - 1] ?? null;
}

export interface BatchQueueCallbacks {
  onItemUpdate: (entityId: string, patch: (prev: BatchSvgItem) => BatchSvgItem) => void;
  onProgress?: (done: number, total: number, currentLabel: string) => void;
}

export interface BatchQueueGenerateResult {
  ok: boolean;
  title?: string;
  svg?: string;
  providerLabel: string;
  error?: string;
  code?: string;
  status?: number;
}

export interface RunBatchQueueOptions {
  items: readonly BatchSvgItem[];
  en: boolean;
  signal: AbortSignal;
  usingByok?: boolean;
  callbacks: BatchQueueCallbacks;
  /** Optional dependency injection for unit tests. */
  generateOne?: (args: {
    prompt: string;
    style: SvgStyleId;
    en: boolean;
    signal: AbortSignal;
  }) => Promise<BatchQueueGenerateResult>;
  getCooldownMs?: () => number;
  sleepMs?: (ms: number, signal: AbortSignal) => Promise<boolean>;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const t = globalThis.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(t);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function defaultGenerateOne(args: {
  prompt: string;
  style: SvgStyleId;
  en: boolean;
  signal: AbortSignal;
}): Promise<BatchQueueGenerateResult> {
  const res = await callSciRenderAi(
    {
      mode: 'svg',
      text: args.prompt.slice(0, 500),
      style: args.style,
      en: args.en
    },
    { signal: args.signal }
  );
  if (!res.ok || !res.svg) {
    return {
      ok: false,
      providerLabel: res.providerLabel,
      error: res.error,
      code: res.code,
      status: res.status
    };
  }
  const safeSvg = sanitizeSvgClient(res.svg);
  if (!safeSvg.toLowerCase().includes('<svg')) {
    return {
      ok: false,
      providerLabel: res.providerLabel,
      code: 'INVALID_SVG',
      error: args.en
        ? 'Generated SVG was blocked by sanitizer.'
        : 'O SVG retornado foi bloqueado pela sanitização.'
    };
  }
  return {
    ok: true,
    title: res.title,
    svg: safeSvg,
    providerLabel: res.providerLabel
  };
}

/**
 * Generates SVGs sequentially for the supplied items, keeping every already-generated
 * variant intact even if later items fail or the user cancels mid-batch.
 */
export async function runBatchSvgQueue(opts: RunBatchQueueOptions): Promise<{
  succeeded: number;
  failed: number;
  canceled: boolean;
}> {
  const usingByok = opts.usingByok ?? isUsingByokForSvg();
  const generateOne = opts.generateOne ?? defaultGenerateOne;
  const getCooldownMs = opts.getCooldownMs ?? getSiteApiCooldownRemainingMs;
  const sleepMs = opts.sleepMs ?? defaultSleep;
  const total = opts.items.length;

  let succeeded = 0;
  let failed = 0;

  for (const item of opts.items) {
    opts.callbacks.onItemUpdate(item.entityId, (prev) => ({
      ...prev,
      status: 'queued',
      error: undefined,
      cooldownSec: undefined
    }));
  }

  for (let i = 0; i < total; i++) {
    const item = opts.items[i]!;
    if (opts.signal.aborted) {
      for (let j = i; j < total; j++) {
        const rem = opts.items[j]!;
        opts.callbacks.onItemUpdate(rem.entityId, (prev) => ({
          ...prev,
          status: prev.variants.length > 0 ? 'done' : 'canceled',
          cooldownSec: undefined
        }));
      }
      return { succeeded, failed, canceled: true };
    }

    // Free shared site API: wait out client-side 4s cooldown with live countdown ticks
    if (!usingByok) {
      let waitMs = getCooldownMs();
      while (waitMs > 0) {
        if (opts.signal.aborted) break;
        const sec = Math.max(1, Math.ceil(waitMs / 1000));
        opts.callbacks.onItemUpdate(item.entityId, (prev) => ({
          ...prev,
          status: 'waiting',
          cooldownSec: sec
        }));
        const step = Math.min(waitMs, 1_000);
        const ok = await sleepMs(step, opts.signal);
        if (!ok) break;
        waitMs = getCooldownMs();
      }
      if (opts.signal.aborted) {
        for (let j = i; j < total; j++) {
          const rem = opts.items[j]!;
          opts.callbacks.onItemUpdate(rem.entityId, (prev) => ({
            ...prev,
            status: prev.variants.length > 0 ? 'done' : 'canceled',
            cooldownSec: undefined
          }));
        }
        return { succeeded, failed, canceled: true };
      }
    }

    opts.callbacks.onProgress?.(i, total, item.label);
    opts.callbacks.onItemUpdate(item.entityId, (prev) => ({
      ...prev,
      status: 'generating',
      error: undefined,
      cooldownSec: undefined
    }));

    const res = await generateOne({
      prompt: item.prompt,
      style: item.style,
      en: opts.en,
      signal: opts.signal
    });

    if (opts.signal.aborted) {
      for (let j = i; j < total; j++) {
        const rem = opts.items[j]!;
        opts.callbacks.onItemUpdate(rem.entityId, (prev) => ({
          ...prev,
          status: prev.variants.length > 0 ? 'done' : 'canceled',
          cooldownSec: undefined
        }));
      }
      return { succeeded, failed, canceled: true };
    }

    if (res.ok && res.svg) {
      const safeSvg = sanitizeSvgClient(res.svg);
      const variant: BatchSvgVariant = {
        id: `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: (res.title?.trim() || item.label).slice(0, 48),
        svg: safeSvg,
        prompt: item.prompt,
        style: item.style,
        providerLabel: res.providerLabel,
        createdAt: Date.now()
      };
      succeeded++;
      opts.callbacks.onItemUpdate(item.entityId, (prev) => ({
        ...prev,
        status: 'done',
        decision: prev.decision === 'rejected' ? 'pending' : prev.decision,
        variants: [...prev.variants, variant],
        selectedVariantId: variant.id,
        error: undefined,
        cooldownSec: undefined
      }));
    } else {
      failed++;
      opts.callbacks.onItemUpdate(item.entityId, (prev) => ({
        ...prev,
        status: 'error',
        error:
          res.error ||
          (opts.en
            ? 'Could not generate this SVG. Try adjusting the description.'
            : 'Não foi possível gerar este SVG. Tente ajustar a descrição.'),
        cooldownSec: undefined
      }));
    }
  }

  opts.callbacks.onProgress?.(total, total, '');
  return { succeeded, failed, canceled: false };
}
