/**
 * Unified Multi-API AI client for SciRender supporting full BYOK (Bring Your Own Key)
 * with **per-area routing** (`svg`, `text`, `diagram`, `visual`).
 *
 * Security & Replacement Guarantees:
 * 1. Users can connect MULTIPLE APIs (e.g., DeepSeek for text/SVG + Groq/Gemini for vision)
 *    and assign which provider handles each area (`svg`, `diagram`, `text`, `visual`).
 * 2. When an area is mapped to a BYOK connection, 100% of requests for that area route
 *    EXCLUSIVELY to that connection. NEVER falls back silently to `/api/ai/diagram` or to
 *    any other connection.
 * 3. When an area is mapped to `'site'` (or no vault exists), routes to `/api/ai/diagram`.
 * 4. Keys are stored in `sessionStorage` by default (wiped when tab closes), or `localStorage`
 *    ONLY if the user explicitly checks "Remember on this device".
 * 5. Keys are NEVER placed in URLs/query strings, logs, errors, undo/redo, `.scifig`, or `#fig=` links.
 * 6. Direct browser-to-provider calls are the default (all built-in providers support CORS from
 *    https://scirender.pages.dev). An optional stateless relay (`/api/ai/byok`) uses a strict
 *    hardcoded allowlist (zero SSRF) and reads keys only from the `x-user-api-key` header.
 * 7. Custom/OpenAI-compatible endpoints allow `http://` ONLY for localhost / 127.0.0.1 / [::1];
 *    every other host MUST use `https://`.
 * 8. All returned SVGs undergo double sanitization (`sanitizeGeneratedSvg` + DOMPurify `sanitizeSvgClient`).
 */

import { useSyncExternalStore } from 'react';
import {
  buildAiPrompt,
  getModeErrorFallback,
  parseAndValidateAiJson,
  redactSecret,
  type AiMode,
  type DiagramEdgeOut,
  type DiagramNodeOut,
  type SvgStyleId
} from '@scifig/editor-core';
import { apiUrl } from './api.js';
import { sanitizeSvgClient } from './sanitize-svg.js';

export type ByokProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'xai'
  | 'cerebras'
  | 'openai-compat';

export type AiRouteTarget = 'site' | string;

export interface ByokConnection {
  id: string;
  label: string;
  provider: ByokProviderId;
  model: string;
  apiKey: string;
  /** Used only when provider === 'openai-compat'. */
  baseUrl?: string;
  /** Auto-populated from BYOK_PROVIDERS (editable for openai-compat). */
  supportsVision: boolean;
  /** Optional opt-in relay via /api/ai/byok if direct CORS is blocked by browser/firewall. */
  useRelay?: boolean;
}

export interface ByokVault {
  /** Ordered by priority (index 0 = highest fallback priority). */
  connections: ByokConnection[];
  /** Which API is responsible for each of the 4 AI areas. */
  routes: Record<AiMode, AiRouteTarget>;
  /** False = sessionStorage (default, wiped on tab close). True = localStorage. */
  rememberDevice: boolean;
  /** When true (default) and 2+ user APIs are connected, automatically try the next compatible user API on failure (never falls back to site API). */
  autoFailover?: boolean;
}

/** Legacy single-config shape kept for backwards compatibility & simple tests. */
export interface ByokConfig {
  provider: ByokProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
  rememberDevice: boolean;
  useRelay?: boolean;
}

export interface ProviderMeta {
  id: ByokProviderId;
  label: string;
  shortLabel: string;
  defaultModel: string;
  presets: string[];
  defaultBaseUrl?: string;
  endpointUrl?: string;
  supportsVision: boolean;
  supportsRelay: boolean;
  freeTier: boolean;
  keyPlaceholder: string;
  keyHintPt: string;
  keyHintEn: string;
  corsDirect: boolean;
}

export const AI_MODES: readonly AiMode[] = ['svg', 'text', 'diagram', 'visual'] as const;

export const AI_MODE_META: Record<
  AiMode,
  {
    labelPt: string;
    labelEn: string;
    descPt: string;
    descEn: string;
    requiresVision: boolean;
  }
> = {
  svg: {
    labelPt: 'Estúdio SVG (IA)',
    labelEn: 'SVG Studio (AI)',
    descPt: 'Geração de ícones vetoriais (texto + ref. opcional)',
    descEn: 'Vector icon generation (text + optional ref.)',
    requiresVision: false
  },
  text: {
    labelPt: 'Texto → Figura',
    labelEn: 'Text → Figure',
    descPt: 'Methods/Abstract em fluxograma (somente texto)',
    descEn: 'Methods/Abstract to flowchart (text only)',
    requiresVision: false
  },
  diagram: {
    labelPt: 'OCR de Diagrama',
    labelEn: 'Diagram OCR',
    descPt: 'Foto/rascunho em fluxograma (requer visão)',
    descEn: 'Photo/sketch to flowchart (requires vision)',
    requiresVision: true
  },
  visual: {
    labelPt: 'Busca Visual (Foto)',
    labelEn: 'Visual Search (Photo)',
    descPt: 'Identificar objeto em foto (requer visão)',
    descEn: 'Identify object in photo (requires vision)',
    requiresVision: true
  }
};

export const BYOK_PROVIDERS: Record<ByokProviderId, ProviderMeta> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    presets: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'],
    supportsVision: true,
    supportsRelay: true,
    freeTier: true,
    keyPlaceholder: 'AIza... / AQ....',
    keyHintPt: 'Grátis no AI Studio · texto + visão',
    keyHintEn: 'Free on AI Studio · text + vision',
    corsDirect: true
  },
  groq: {
    id: 'groq',
    label: 'Groq (Grátis · Rápido)',
    shortLabel: 'Groq',
    defaultModel: 'qwen/qwen3.8-27b',
    presets: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
    supportsVision: true,
    supportsRelay: true,
    freeTier: true,
    keyPlaceholder: 'gsk_...',
    keyHintPt: 'Grátis sem cartão · ultra-rápido · texto + visão',
    keyHintEn: 'Free tier, no card · ultra-fast · text + vision',
    corsDirect: true
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (:free)',
    shortLabel: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    presets: [
      'google/gemini-2.5-flash',
      'meta-llama/llama-3.2-11b-vision-instruct:free',
      'qwen/qwen2.5-vl-72b-instruct:free',
      'deepseek/deepseek-chat-v3-0324:free'
    ],
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
    supportsVision: true,
    supportsRelay: true,
    freeTier: true,
    keyPlaceholder: 'sk-or-v1-...',
    keyHintPt: 'Modelos pagos e gratuitos (:free) · texto + visão',
    keyHintEn: 'Paid & :free models · text + vision',
    corsDirect: true
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    presets: ['deepseek-chat', 'deepseek-reasoner'],
    endpointUrl: 'https://api.deepseek.com/chat/completions',
    supportsVision: false,
    supportsRelay: true,
    freeTier: false,
    keyPlaceholder: 'sk-...',
    keyHintPt: 'Somente texto (ótimo p/ Texto→Figura e SVG)',
    keyHintEn: 'Text only (great for Text→Figure & SVG)',
    corsDirect: true
  },
  xai: {
    id: 'xai',
    label: 'Grok (xAI)',
    shortLabel: 'Grok',
    defaultModel: 'grok-4.3',
    presets: ['grok-4.3', 'grok-4.5', 'grok-4.7', 'grok-2-vision-1212'],
    endpointUrl: 'https://api.x.ai/v1/chat/completions',
    supportsVision: true,
    supportsRelay: true,
    freeTier: false,
    keyPlaceholder: 'xai-...',
    keyHintPt: 'Pago (pay-as-you-go) · texto + visão nativa',
    keyHintEn: 'Pay-as-you-go · native text + vision',
    corsDirect: true
  },
  cerebras: {
    id: 'cerebras',
    label: 'Cerebras',
    shortLabel: 'Cerebras',
    defaultModel: 'qwen-3.8-27b',
    presets: ['qwen-3.8-27b', 'gpt-oss-120b'],
    endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
    supportsVision: false,
    supportsRelay: true,
    freeTier: true,
    keyPlaceholder: 'csk-...',
    keyHintPt: 'Somente texto · inferência ultra-rápida',
    keyHintEn: 'Text only · ultra-fast inference',
    corsDirect: true
  },
  'openai-compat': {
    id: 'openai-compat',
    label: 'OpenAI-compatível / Local',
    shortLabel: 'Custom',
    defaultModel: 'gpt-4o-mini',
    presets: ['gpt-4o-mini', 'gpt-4o', 'llama3.2', 'qwen2.5vl:7b'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    supportsVision: true,
    supportsRelay: false, // Anti-SSRF: never relay arbitrary/local URLs
    freeTier: false,
    keyPlaceholder: 'sk-... (opcional em localhost)',
    keyHintPt: 'OpenAI, Ollama, LM Studio (http:// só em localhost)',
    keyHintEn: 'OpenAI, Ollama, LM Studio (http:// localhost only)',
    corsDirect: true
  }
};

export const BYOK_STORAGE_KEY_V2 = 'scirender:byok:v2';
export const BYOK_STORAGE_KEY = 'scirender:byok:v1'; // legacy alias kept for test clarity

const EMPTY_ROUTES: Record<AiMode, AiRouteTarget> = {
  svg: 'site',
  text: 'site',
  diagram: 'site',
  visual: 'site'
};

function makeEmptyVault(rememberDevice = false): ByokVault {
  return {
    connections: [],
    routes: { ...EMPTY_ROUTES },
    rememberDevice,
    autoFailover: true
  };
}

let memoryVault: ByokVault | null = null;
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

function safeStorageGet(kind: 'session' | 'local', key: string): string | null {
  try {
    const store = kind === 'session' ? globalThis.sessionStorage : globalThis.localStorage;
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeStorageSet(kind: 'session' | 'local', key: string, value: string): void {
  try {
    const store = kind === 'session' ? globalThis.sessionStorage : globalThis.localStorage;
    store?.setItem(key, value);
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

function safeStorageRemove(kind: 'session' | 'local', key: string): void {
  try {
    const store = kind === 'session' ? globalThis.sessionStorage : globalThis.localStorage;
    store?.removeItem(key);
  } catch {
    // ignore
  }
}

export function isLocalhostHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

export function validateCustomEndpointUrl(
  raw: string
): { ok: true; normalized: string; isLocal: boolean } | { ok: false; error: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe a URL do endpoint (ex.: https://api.openai.com/v1).' };
  }
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL de endpoint inválida.' };
  }
  if (u.username || u.password) {
    return { ok: false, error: 'Não inclua usuário/senha na URL do endpoint.' };
  }
  const local = isLocalhostHostname(u.hostname);
  if (u.protocol === 'http:') {
    if (!local) {
      return {
        ok: false,
        error: 'Conexões inseguras (http://) são permitidas apenas em localhost/127.0.0.1/[::1]. Use https://.'
      };
    }
  } else if (u.protocol !== 'https:') {
    return { ok: false, error: 'Use apenas https:// (ou http:// em localhost).' };
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  return { ok: true, normalized: `${u.origin}${cleanPath}`, isLocal: local };
}

function buildOpenAiChatCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return clean.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
}

function isValidConnection(raw: unknown): raw is ByokConnection {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Partial<ByokConnection>;
  if (typeof o.id !== 'string' || !o.id.trim()) return false;
  if (!o.provider || !(o.provider in BYOK_PROVIDERS)) return false;
  if (typeof o.model !== 'string' || !o.model.trim()) return false;
  if (typeof o.apiKey !== 'string') return false;
  if (o.provider === 'openai-compat') {
    const check = validateCustomEndpointUrl(o.baseUrl ?? '');
    if (!check.ok) return false;
    if (!check.isLocal && !o.apiKey.trim()) return false;
  } else if (!o.apiKey.trim()) {
    return false;
  }
  return true;
}

function sanitizeVault(raw: unknown, rememberDevice: boolean): ByokVault | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<ByokVault>;
  if (!Array.isArray(o.connections)) return null;
  const validConns = o.connections.filter(isValidConnection).map((c) => {
    const meta = BYOK_PROVIDERS[c.provider];
    return {
      ...c,
      label: (c.label || meta.shortLabel).trim().slice(0, 40),
      model: c.model.trim(),
      apiKey: c.apiKey.trim(),
      supportsVision: c.provider === 'openai-compat' ? c.supportsVision !== false : meta.supportsVision,
      useRelay: Boolean(c.useRelay && meta.supportsRelay)
    };
  });
  const ids = new Set(validConns.map((c) => c.id));
  const routes: Record<AiMode, AiRouteTarget> = { ...EMPTY_ROUTES };
  if (o.routes && typeof o.routes === 'object') {
    for (const m of AI_MODES) {
      const target = (o.routes as Record<string, unknown>)[m];
      routes[m] = typeof target === 'string' && ids.has(target) ? target : 'site';
    }
  }
  return {
    connections: validConns,
    routes,
    rememberDevice,
    autoFailover: o.autoFailover !== false
  };
}

function migrateLegacyV1(raw: string, rememberDevice: boolean): ByokVault | null {
  try {
    const o = JSON.parse(raw) as Partial<ByokConfig>;
    if (!o.provider || !(o.provider in BYOK_PROVIDERS)) return null;
    if (typeof o.model !== 'string' || !o.model.trim()) return null;
    if (typeof o.apiKey !== 'string') return null;
    const meta = BYOK_PROVIDERS[o.provider];
    const id = `conn_${o.provider}_legacy`;
    const conn: ByokConnection = {
      id,
      label: meta.shortLabel,
      provider: o.provider,
      model: o.model.trim(),
      apiKey: o.apiKey.trim(),
      ...(o.baseUrl ? { baseUrl: o.baseUrl } : {}),
      supportsVision: meta.supportsVision,
      useRelay: Boolean(o.useRelay && meta.supportsRelay)
    };
    if (!isValidConnection(conn)) return null;
    return {
      connections: [conn],
      routes: { svg: id, text: id, diagram: id, visual: id },
      rememberDevice
    };
  } catch {
    return null;
  }
}

function persistVault(vault: ByokVault): void {
  const clean: ByokVault = {
    connections: vault.connections,
    routes: { ...vault.routes },
    rememberDevice: Boolean(vault.rememberDevice),
    autoFailover: vault.autoFailover !== false
  };
  hydrated = true;
  memoryVault = clean;

  if (clean.connections.length === 0) {
    safeStorageRemove('session', BYOK_STORAGE_KEY_V2);
    safeStorageRemove('local', BYOK_STORAGE_KEY_V2);
    safeStorageRemove('session', BYOK_STORAGE_KEY);
    safeStorageRemove('local', BYOK_STORAGE_KEY);
    notify();
    return;
  }

  const serialized = JSON.stringify(clean);
  if (clean.rememberDevice) {
    safeStorageRemove('session', BYOK_STORAGE_KEY_V2);
    safeStorageRemove('session', BYOK_STORAGE_KEY);
    safeStorageRemove('local', BYOK_STORAGE_KEY);
    safeStorageSet('local', BYOK_STORAGE_KEY_V2, serialized);
  } else {
    safeStorageRemove('local', BYOK_STORAGE_KEY_V2);
    safeStorageRemove('local', BYOK_STORAGE_KEY);
    safeStorageRemove('session', BYOK_STORAGE_KEY);
    safeStorageSet('session', BYOK_STORAGE_KEY_V2, serialized);
  }
  notify();
}

function hydrateOnce(): void {
  if (hydrated) return;
  hydrated = true;

  // Prefer sessionStorage (ephemeral) over localStorage (remembered)
  for (const kind of ['session', 'local'] as const) {
    const rawV2 = safeStorageGet(kind, BYOK_STORAGE_KEY_V2);
    if (rawV2) {
      try {
        const v = sanitizeVault(JSON.parse(rawV2), kind === 'local');
        if (v) {
          memoryVault = v;
          return;
        }
      } catch {
        safeStorageRemove(kind, BYOK_STORAGE_KEY_V2);
      }
    }
    const rawV1 = safeStorageGet(kind, BYOK_STORAGE_KEY);
    if (rawV1) {
      const migrated = migrateLegacyV1(rawV1, kind === 'local');
      if (migrated) {
        memoryVault = migrated;
        return;
      }
    }
  }
  memoryVault = makeEmptyVault(false);
}

export function getByokVault(): ByokVault {
  hydrateOnce();
  return memoryVault ?? makeEmptyVault(false);
}

export function useByokVault(): ByokVault {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => getByokVault(),
    () => makeEmptyVault(false)
  );
}

export function maskApiKey(key: string): string {
  const t = (key ?? '').trim();
  if (!t) return 'sem chave';
  if (t.length <= 6) return '••••';
  return `••••${t.slice(-4)}`;
}

function makeConnectionId(provider: ByokProviderId): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `conn_${provider}_${rand}`;
}

export function saveByokConnection(
  input: {
    id?: string;
    label?: string;
    provider: ByokProviderId;
    model: string;
    apiKey: string;
    baseUrl?: string;
    supportsVision?: boolean;
    useRelay?: boolean;
  },
  opts?: { assignCompatible?: boolean; assignAll?: boolean; rememberDevice?: boolean }
): { ok: true; connection: ByokConnection } | { ok: false; error: string } {
  const meta = BYOK_PROVIDERS[input.provider];
  if (!meta) return { ok: false, error: 'Provedor inválido.' };
  const model = input.model.trim();
  if (!model) return { ok: false, error: 'Informe o nome do modelo.' };
  const apiKey = input.apiKey.trim();

  let baseUrl: string | undefined;
  let useRelay = Boolean(input.useRelay && meta.supportsRelay);

  if (input.provider === 'openai-compat') {
    const check = validateCustomEndpointUrl(input.baseUrl ?? '');
    if (!check.ok) return check;
    baseUrl = check.normalized;
    useRelay = false; // Anti-SSRF: never relay arbitrary/local URLs
    if (!check.isLocal && !apiKey) {
      return { ok: false, error: 'Informe a chave da API para endpoints remotos.' };
    }
  } else if (!apiKey) {
    return { ok: false, error: 'Informe sua chave de API.' };
  }

  const vault = getByokVault();
  const existingIdx = input.id ? vault.connections.findIndex((c) => c.id === input.id) : -1;
  const id = existingIdx >= 0 ? input.id! : makeConnectionId(input.provider);
  const supportsVision =
    input.provider === 'openai-compat' ? input.supportsVision !== false : meta.supportsVision;

  const conn: ByokConnection = {
    id,
    label: (input.label?.trim() || meta.shortLabel).slice(0, 40),
    provider: input.provider,
    model,
    apiKey,
    ...(baseUrl ? { baseUrl } : {}),
    supportsVision,
    useRelay
  };

  const connections = [...vault.connections];
  if (existingIdx >= 0) connections[existingIdx] = conn;
  else connections.push(conn);

  const routes: Record<AiMode, AiRouteTarget> = { ...vault.routes };
  if (opts?.assignAll) {
    for (const m of AI_MODES) routes[m] = id;
  } else if (opts?.assignCompatible) {
    // Only fill currently unassigned ('site') compatible areas — NEVER overwrite another user API!
    for (const m of AI_MODES) {
      if (routes[m] === 'site' && (!AI_MODE_META[m].requiresVision || supportsVision)) {
        routes[m] = id;
      }
    }
  }

  persistVault({
    connections,
    routes,
    rememberDevice: opts?.rememberDevice ?? vault.rememberDevice,
    autoFailover: vault.autoFailover
  });
  return { ok: true, connection: conn };
}

export function deleteByokConnection(id: string): void {
  const vault = getByokVault();
  const connections = vault.connections.filter((c) => c.id !== id);
  const routes: Record<AiMode, AiRouteTarget> = { ...vault.routes };
  for (const m of AI_MODES) {
    if (routes[m] === id) routes[m] = 'site';
  }
  persistVault({
    connections,
    routes,
    rememberDevice: vault.rememberDevice,
    autoFailover: vault.autoFailover
  });
}

export function moveByokConnection(id: string, direction: 'up' | 'down'): void {
  const vault = getByokVault();
  const idx = vault.connections.findIndex((c) => c.id === id);
  if (idx < 0) return;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= vault.connections.length) return;
  const connections = [...vault.connections];
  const [moved] = connections.splice(idx, 1);
  if (!moved) return;
  connections.splice(swapIdx, 0, moved);
  persistVault({ ...vault, connections });
}

export function setByokAutoFailover(enabled: boolean): void {
  const vault = getByokVault();
  persistVault({ ...vault, autoFailover: enabled });
}

export function setAiRoute(mode: AiMode, target: AiRouteTarget): void {
  const vault = getByokVault();
  const valid = target === 'site' || vault.connections.some((c) => c.id === target);
  persistVault({
    ...vault,
    routes: {
      ...vault.routes,
      [mode]: valid ? target : 'site'
    }
  });
}

export function setAllAiRoutes(target: AiRouteTarget): void {
  const vault = getByokVault();
  const valid = target === 'site' || vault.connections.some((c) => c.id === target);
  const resolved = valid ? target : 'site';
  persistVault({
    ...vault,
    routes: { svg: resolved, text: resolved, diagram: resolved, visual: resolved }
  });
}

export function autoAssignCompatibleRoutes(): void {
  const vault = getByokVault();
  if (vault.connections.length === 0) return;
  const textPref =
    vault.connections.find((c) => c.provider === 'deepseek' || c.provider === 'cerebras') ??
    vault.connections[0]!;
  const visionPref = vault.connections.find((c) => c.supportsVision);
  persistVault({
    ...vault,
    routes: {
      svg: textPref.id,
      text: textPref.id,
      diagram: visionPref ? visionPref.id : 'site',
      visual: visionPref ? visionPref.id : 'site'
    }
  });
}

export function setByokPersistence(rememberDevice: boolean): void {
  const vault = getByokVault();
  persistVault({ ...vault, rememberDevice });
}

export function clearAllByok(): void {
  persistVault(makeEmptyVault(false));
}

export function getActiveConnectionForMode(mode: AiMode): ByokConnection | null {
  const vault = getByokVault();
  const target = vault.routes[mode];
  if (!target || target === 'site') return null;
  return vault.connections.find((c) => c.id === target) ?? null;
}

// --- Legacy single-config wrappers (kept for existing callers & unit tests) ---
export function getByokConfig(): ByokConfig | null {
  const vault = getByokVault();
  const first = vault.connections[0];
  if (!first) return null;
  return {
    provider: first.provider,
    model: first.model,
    apiKey: first.apiKey,
    ...(first.baseUrl ? { baseUrl: first.baseUrl } : {}),
    rememberDevice: vault.rememberDevice,
    useRelay: first.useRelay
  };
}

export function saveByokConfig(cfg: ByokConfig): { ok: true } | { ok: false; error: string } {
  const saved = saveByokConnection(
    {
      id: `conn_${cfg.provider}_default`,
      provider: cfg.provider,
      model: cfg.model,
      apiKey: cfg.apiKey,
      baseUrl: cfg.baseUrl,
      useRelay: cfg.useRelay
    },
    { assignAll: true, rememberDevice: cfg.rememberDevice }
  );
  return saved.ok ? { ok: true } : saved;
}

export function clearByokConfig(): void {
  clearAllByok();
}

export function useByokConfig(): ByokConfig | null {
  const vault = useByokVault();
  const first = vault.connections[0];
  if (!first) return null;
  return {
    provider: first.provider,
    model: first.model,
    apiKey: first.apiKey,
    ...(first.baseUrl ? { baseUrl: first.baseUrl } : {}),
    rememberDevice: vault.rememberDevice,
    useRelay: first.useRelay
  };
}

/** Formats badge text for a specific mode (or summary across vault) WITHOUT ever exposing any key. */
export function getByokBadgeLabel(cfg: ByokConnection | ByokConfig | null, en: boolean): string {
  if (!cfg) return en ? 'Site API (free)' : 'API do site (gratuita)';
  const p = BYOK_PROVIDERS[cfg.provider];
  const shortModel = cfg.model.length > 22 ? `${cfg.model.slice(0, 20)}…` : cfg.model;
  return en ? `Your API: ${p.shortLabel} · ${shortModel}` : `Sua API: ${p.shortLabel} · ${shortModel}`;
}

export function getByokVaultSummaryLabel(vault: ByokVault, en: boolean): string {
  const activeIds = new Set(Object.values(vault.routes).filter((t) => t !== 'site'));
  if (vault.connections.length === 0 || activeIds.size === 0) {
    return en ? 'Site API (free)' : 'API do site (gratuita)';
  }
  if (activeIds.size === 1) {
    const onlyId = Array.from(activeIds)[0]!;
    const conn = vault.connections.find((c) => c.id === onlyId);
    if (conn) return getByokBadgeLabel(conn, en);
  }
  return en ? `${activeIds.size} APIs routed` : `${activeIds.size} APIs roteadas`;
}

export interface AiClientRequest {
  mode: AiMode;
  text?: string;
  style?: SvgStyleId;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp' | string;
  dataBase64?: string;
  en?: boolean;
  /** When true on `mode: 'text'`, asks for strictly 1-word keyword nodes + concrete `svgPrompt`. */
  keywordMode?: boolean;
}

export interface AiClientResponse {
  ok: boolean;
  source: 'byok' | 'site';
  providerLabel: string;
  /** Which server backend answered when source === 'site' (e.g., 'gemini', 'groq', 'cloudflare-ai'). */
  serverProvider?: string;
  serverFallback?: boolean;
  status: number;
  code?: string;
  error?: string;
  /** Populated when automatic user-API failover succeeded after an earlier user API failed. */
  fallbackFrom?: string;
  attemptedProviders?: string[];
  nodes?: DiagramNodeOut[];
  edges?: DiagramEdgeOut[];
  title?: string;
  svg?: string;
}

// Client-side cooldown & in-flight deduplication ONLY for the free shared site API (BYOK is never throttled)
export const SITE_API_COOLDOWN_MS = 4_000;
const siteInFlightModes = new Set<AiMode>();
let siteLastCallAt = 0;

/** Returns remaining milliseconds before the free shared site API cooldown expires (0 if ready). */
export function getSiteApiCooldownRemainingMs(): number {
  return Math.max(0, SITE_API_COOLDOWN_MS - (Date.now() - siteLastCallAt));
}

/** Test helper to reset client-side site cooldown between isolated unit tests. */
export function resetSiteApiCooldown(): void {
  siteInFlightModes.clear();
  siteLastCallAt = 0;
}

function combineSignals(timeoutMs: number, external?: AbortSignal): { signal: AbortSignal; cancel: () => void } {
  const ac = new AbortController();
  const timer = globalThis.setTimeout(() => ac.abort(), timeoutMs);
  const onAbort = () => ac.abort();
  if (external) {
    if (external.aborted) ac.abort();
    else external.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ac.signal,
    cancel: () => {
      globalThis.clearTimeout(timer);
      external?.removeEventListener('abort', onAbort);
    }
  };
}

function formatHttpError(
  status: number,
  providerLabel: string,
  secret: string,
  mode: AiMode,
  en: boolean,
  detail?: string
): string {
  const safeDetail = detail ? ` (${redactSecret(detail, secret).slice(0, 140)})` : '';
  if (status === 401 || status === 403) {
    return en
      ? `Your ${providerLabel} key was rejected (HTTP ${status}). Check your key/permissions in "My API (BYOK)" or use the local 0 MB mode.${safeDetail}`
      : `Sua chave ${providerLabel} foi recusada (HTTP ${status}). Revise a chave/permissões em "Minha API (BYOK)" ou use o modo local (0 MB).${safeDetail}`;
  }
  if (status === 404) {
    return en
      ? `Model or endpoint not found on ${providerLabel} (HTTP 404). Check the model name in "My API (BYOK)".${safeDetail}`
      : `Modelo ou endpoint não encontrado em ${providerLabel} (HTTP 404). Confira o nome do modelo em "Minha API (BYOK)".${safeDetail}`;
  }
  if (status === 429) {
    return en
      ? `${providerLabel} rate limit or quota reached (HTTP 429). Wait a moment or check your billing/quota.${safeDetail}`
      : `Limite/cota atingido em ${providerLabel} (HTTP 429). Aguarde um instante ou revise sua cota.${safeDetail}`;
  }
  return redactSecret(
    `${providerLabel} HTTP ${status}${safeDetail}. ${getModeErrorFallback(mode, en)}`,
    secret
  );
}

function doubleSanitizeSvg(rawSvg: string): string | null {
  try {
    const safe = sanitizeSvgClient(rawSvg);
    return safe && safe.toLowerCase().includes('<svg') ? safe : null;
  } catch {
    return null;
  }
}

async function callDirectProvider(
  cfg: ByokConnection,
  req: AiClientRequest,
  externalSignal?: AbortSignal
): Promise<AiClientResponse> {
  const en = Boolean(req.en);
  const meta = BYOK_PROVIDERS[cfg.provider];
  const providerLabel = cfg.label || meta.shortLabel;
  const hasImg = Boolean(req.mimeType && req.dataBase64);

  if (hasImg && !cfg.supportsVision && (req.mode === 'diagram' || req.mode === 'visual')) {
    return {
      ok: false,
      source: 'byok',
      providerLabel,
      status: 400,
      code: 'NO_VISION',
      error: en
        ? `${providerLabel} (${meta.shortLabel}) is text-only and does not support image input. Assign a vision provider (Gemini, Groq, OpenRouter, Grok) to this area in "My API (BYOK)".`
        : `${providerLabel} (${meta.shortLabel}) é somente texto e não aceita imagens. Atribua uma API com visão (Gemini, Groq, OpenRouter, Grok) para esta área em "Minha API (BYOK)".`
    };
  }

  const prompt = buildAiPrompt(req.mode, {
    text: req.text,
    style: req.style,
    hasRefImage: hasImg,
    keywordMode: Boolean(req.keywordMode)
  });
  const timeoutMs = req.mode === 'svg' ? 20_000 : 15_000;
  const { signal, cancel } = combineSignals(timeoutMs, externalSignal);

  try {
    let rawOut = '';

    if (cfg.provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (hasImg) {
        parts.push({ inline_data: { mime_type: req.mimeType, data: req.dataBase64 } });
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: req.mode === 'svg' ? 0.15 : 0.1,
            maxOutputTokens: req.mode === 'svg' ? 2048 : 4096
          }
        }),
        signal
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        return {
          ok: false,
          source: 'byok',
          providerLabel,
          status: res.status,
          code: res.status === 401 || res.status === 403 ? 'AUTH_ERROR' : res.status === 429 ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
          error: formatHttpError(res.status, providerLabel, cfg.apiKey, req.mode, en, errJson?.error?.message)
        };
      }
      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      };
      const textPart = payload.candidates?.[0]?.content?.parts?.find(
        (p) => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0
      );
      rawOut = textPart?.text ?? '';
    } else {
      let endpoint: string;
      if (meta.endpointUrl) {
        endpoint = meta.endpointUrl;
      } else {
        const check = validateCustomEndpointUrl(cfg.baseUrl ?? '');
        if (!check.ok) {
          return {
            ok: false,
            source: 'byok',
            providerLabel,
            status: 400,
            code: 'INVALID_ENDPOINT',
            error: check.error
          };
        }
        endpoint = buildOpenAiChatCompletionsUrl(check.normalized);
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cfg.apiKey.trim()) headers['Authorization'] = `Bearer ${cfg.apiKey.trim()}`;
      if (cfg.provider === 'openrouter') {
        headers['HTTP-Referer'] =
          typeof globalThis.location !== 'undefined' ? globalThis.location.origin : 'https://scirender.pages.dev';
        headers['X-Title'] = 'SciRender';
      }

      const content: string | Array<Record<string, unknown>> =
        hasImg && cfg.supportsVision
          ? [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${req.mimeType};base64,${req.dataBase64}` } }
            ]
          : prompt;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: cfg.model,
          messages: [{ role: 'user', content }],
          temperature: req.mode === 'svg' ? 0.15 : 0.1,
          // Keep output token cap tight so free tiers (e.g. Groq OTPM) never reject with 429
          max_tokens:
            req.mode === 'visual' ? 512 : req.mode === 'text' ? 1024 : 1536
        }),
        signal
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        return {
          ok: false,
          source: 'byok',
          providerLabel,
          status: res.status,
          code: res.status === 401 || res.status === 403 ? 'AUTH_ERROR' : res.status === 429 ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
          error: formatHttpError(res.status, providerLabel, cfg.apiKey, req.mode, en, errJson?.error?.message)
        };
      }
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawOut = payload.choices?.[0]?.message?.content ?? '';
    }

    const parsed = parseAndValidateAiJson(req.mode, rawOut, { keywordMode: Boolean(req.keywordMode) });
    if (!parsed.ok) {
      return {
        ok: false,
        source: 'byok',
        providerLabel,
        status: 502,
        code: parsed.code,
        error: redactSecret(parsed.error, cfg.apiKey)
      };
    }

    if (req.mode === 'svg' && parsed.data.svg) {
      const safeSvg = doubleSanitizeSvg(parsed.data.svg);
      if (!safeSvg) {
        return {
          ok: false,
          source: 'byok',
          providerLabel,
          status: 502,
          code: 'INVALID_SVG',
          error: en ? 'Generated SVG was blocked by sanitizer.' : 'O SVG retornado foi bloqueado pela sanitização.'
        };
      }
      return {
        ok: true,
        source: 'byok',
        providerLabel,
        status: 200,
        title: parsed.data.title,
        svg: safeSvg
      };
    }

    return {
      ok: true,
      source: 'byok',
      providerLabel,
      status: 200,
      nodes: parsed.data.nodes,
      edges: parsed.data.edges
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const rawMsg = isAbort
      ? en
        ? `Request to ${providerLabel} timed out.`
        : `Tempo esgotado ao aguardar ${providerLabel}.`
      : en
      ? `Network/CORS error calling ${providerLabel}. Check your connection or try enabling the stateless relay in "My API (BYOK)".`
      : `Erro de rede/CORS ao chamar ${providerLabel}. Verifique a conexão ou ative o relay sem log em "Minha API (BYOK)".`;
    return {
      ok: false,
      source: 'byok',
      providerLabel,
      status: isAbort ? 504 : 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: redactSecret(rawMsg, cfg.apiKey)
    };
  } finally {
    cancel();
  }
}

async function callByokRelay(
  cfg: ByokConnection,
  req: AiClientRequest,
  externalSignal?: AbortSignal
): Promise<AiClientResponse> {
  const en = Boolean(req.en);
  const meta = BYOK_PROVIDERS[cfg.provider];
  const providerLabel = cfg.label || meta.shortLabel;
  const relayProvider = cfg.provider === 'openai-compat' ? 'openai' : cfg.provider;
  const timeoutMs = req.mode === 'svg' ? 20_000 : 15_000;
  const { signal, cancel } = combineSignals(timeoutMs, externalSignal);

  try {
    const res = await fetch(apiUrl('/api/ai/byok'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-api-key': cfg.apiKey
      },
      body: JSON.stringify({
        provider: relayProvider,
        model: cfg.model,
        mode: req.mode,
        ...(req.text ? { text: req.text } : {}),
        ...(req.style ? { style: req.style } : {}),
        ...(req.keywordMode ? { keywordMode: true } : {}),
        ...(req.mimeType && req.dataBase64
          ? { mimeType: req.mimeType, dataBase64: req.dataBase64 }
          : {})
      }),
      signal
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      error?: string;
      title?: string;
      svg?: string;
      nodes?: DiagramNodeOut[];
      edges?: DiagramEdgeOut[];
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        source: 'byok',
        providerLabel,
        status: res.status,
        code: data.code,
        error: redactSecret(
          data.error || formatHttpError(res.status, providerLabel, cfg.apiKey, req.mode, en),
          cfg.apiKey
        )
      };
    }
    if (req.mode === 'svg' && data.svg) {
      const safeSvg = doubleSanitizeSvg(data.svg);
      if (!safeSvg) {
        return {
          ok: false,
          source: 'byok',
          providerLabel,
          status: 502,
          code: 'INVALID_SVG',
          error: en ? 'Generated SVG was blocked by sanitizer.' : 'O SVG retornado foi bloqueado pela sanitização.'
        };
      }
      return { ok: true, source: 'byok', providerLabel, status: 200, title: data.title, svg: safeSvg };
    }
    return {
      ok: true,
      source: 'byok',
      providerLabel,
      status: 200,
      nodes: data.nodes,
      edges: data.edges
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      source: 'byok',
      providerLabel,
      status: isAbort ? 504 : 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: redactSecret(
        isAbort
          ? en ? 'Relay request timed out.' : 'Tempo esgotado no relay.'
          : en ? 'Network error calling relay.' : 'Erro de rede ao chamar o relay.',
        cfg.apiKey
      )
    };
  } finally {
    cancel();
  }
}

async function callSiteProxy(
  req: AiClientRequest,
  externalSignal?: AbortSignal
): Promise<AiClientResponse> {
  const en = Boolean(req.en);

  // Protect shared free-tier quotas from accidental rapid double-clicks
  if (siteInFlightModes.has(req.mode)) {
    return {
      ok: false,
      source: 'site',
      providerLabel: 'SciRender',
      status: 429,
      code: 'IN_FLIGHT',
      error: en
        ? 'A request is already running — please wait for it to finish.'
        : 'Já existe uma requisição em andamento — aguarde finalizar.'
    };
  }
  const waitMs = SITE_API_COOLDOWN_MS - (Date.now() - siteLastCallAt);
  if (waitMs > 0) {
    const secs = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      ok: false,
      source: 'site',
      providerLabel: 'SciRender',
      status: 429,
      code: 'COOLDOWN',
      error: en
        ? `Please wait ${secs}s before calling the free site API again (or connect your own key in BYOK).`
        : `Aguarde ${secs}s antes de chamar a API gratuita novamente (ou conecte sua própria chave em BYOK).`
    };
  }

  siteInFlightModes.add(req.mode);
  siteLastCallAt = Date.now();

  const timeoutMs = req.mode === 'svg' ? 25_000 : 22_000;
  const { signal, cancel } = combineSignals(timeoutMs, externalSignal);

  try {
    const payload: Record<string, string | boolean> = { mode: req.mode };
    if (req.text) payload.text = req.text;
    if (req.style) payload.style = req.style;
    if (req.keywordMode) payload.keywordMode = true;
    if (req.mimeType && req.dataBase64) {
      payload.mimeType = req.mimeType;
      payload.dataBase64 = req.dataBase64;
    }
    const res = await fetch(apiUrl('/api/ai/diagram'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      configured?: boolean;
      provider?: string;
      fallback?: boolean;
      code?: string;
      error?: string;
      title?: string;
      svg?: string;
      nodes?: DiagramNodeOut[];
      edges?: DiagramEdgeOut[];
    };
    if (!res.ok || !data.ok) {
      if (res.status === 503 || data.configured === false) {
        return {
          ok: false,
          source: 'site',
          providerLabel: 'SciRender',
          status: 503,
          code: 'NOT_CONFIGURED',
          error: en
            ? 'Site AI key is not configured on this server. Add your own key in "My API (BYOK)" or use local mode.'
            : 'A chave do site não está configurada neste ambiente. Adicione sua chave em "Minha API (BYOK)" ou use o modo local.'
        };
      }
      return {
        ok: false,
        source: 'site',
        providerLabel: 'SciRender',
        status: res.status,
        code: data.code,
        error: data.error || getModeErrorFallback(req.mode, en)
      };
    }

    if (req.mode === 'svg' && data.svg) {
      const safeSvg = doubleSanitizeSvg(data.svg);
      if (!safeSvg) {
        return {
          ok: false,
          source: 'site',
          providerLabel: 'SciRender',
          status: 502,
          code: 'INVALID_SVG',
          error: en ? 'Generated SVG was blocked by sanitizer.' : 'O SVG retornado foi bloqueado pela sanitização.'
        };
      }
      return {
        ok: true,
        source: 'site',
        providerLabel: data.provider ? data.provider : 'SciRender',
        serverProvider: data.provider,
        serverFallback: Boolean(data.fallback),
        status: 200,
        title: data.title,
        svg: safeSvg
      };
    }

    return {
      ok: true,
      source: 'site',
      providerLabel: data.provider ? data.provider : 'SciRender',
      serverProvider: data.provider,
      serverFallback: Boolean(data.fallback),
      status: 200,
      nodes: data.nodes,
      edges: data.edges
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      source: 'site',
      providerLabel: 'SciRender',
      status: isAbort ? 504 : 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: isAbort
        ? en ? 'Request timed out.' : 'Tempo esgotado na requisição.'
        : getModeErrorFallback(req.mode, en)
    };
  } finally {
    siteInFlightModes.delete(req.mode);
    cancel();
  }
}

/**
 * Main entry point used by all 4 AI modals (`svg`, `diagram`, `text`, `visual`).
 * Routes to `vault.routes[req.mode]`. When `autoFailover` is enabled (default) and
 * 2+ user APIs are connected, automatically tries the next compatible USER API in
 * priority order on failure. NEVER falls back silently to the site API (`/api/ai/diagram`).
 */
export async function callSciRenderAi(
  req: AiClientRequest,
  opts?: { signal?: AbortSignal }
): Promise<AiClientResponse> {
  const vault = getByokVault();
  const primary = getActiveConnectionForMode(req.mode);
  if (!primary) {
    return callSiteProxy(req, opts?.signal);
  }

  const requiresVisionImg =
    Boolean(req.mimeType && req.dataBase64) && (req.mode === 'diagram' || req.mode === 'visual');

  const candidates: ByokConnection[] = [primary];
  if (vault.autoFailover !== false && vault.connections.length > 1) {
    for (const c of vault.connections) {
      if (c.id === primary.id) continue;
      if (requiresVisionImg && !c.supportsVision) continue;
      candidates.push(c);
    }
  }

  const en = Boolean(req.en);
  const attemptedProviders: string[] = [];
  const failureNotes: string[] = [];
  let lastRes: AiClientResponse | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const conn = candidates[i]!;
    const label = conn.label || BYOK_PROVIDERS[conn.provider].shortLabel;
    attemptedProviders.push(label);

    const res =
      conn.useRelay && BYOK_PROVIDERS[conn.provider].supportsRelay
        ? await callByokRelay(conn, req, opts?.signal)
        : await callDirectProvider(conn, req, opts?.signal);

    if (res.ok) {
      if (i > 0) {
        return {
          ...res,
          fallbackFrom: failureNotes.join(' → '),
          attemptedProviders
        };
      }
      return { ...res, attemptedProviders };
    }

    lastRes = res;
    failureNotes.push(`${label} (${res.status || res.code || 'err'})`);
    if (opts?.signal?.aborted) break;
  }

  if (lastRes && attemptedProviders.length > 1) {
    const summary = en
      ? `All ${attemptedProviders.length} connected APIs failed [${failureNotes.join(' → ')}]. Last error: ${lastRes.error}`
      : `Todas as ${attemptedProviders.length} APIs conectadas falharam [${failureNotes.join(' → ')}]. Último erro: ${lastRes.error}`;
    return {
      ...lastRes,
      error: summary,
      attemptedProviders
    };
  }
  return lastRes ?? {
    ok: false,
    source: 'byok',
    providerLabel: primary.label,
    status: 502,
    error: getModeErrorFallback(req.mode, en)
  };
}

/**
 * Sends a minimal real test request to verify provider credentials, endpoint, and model.
 */
export async function testByokConnection(
  cfg: ByokConfig,
  en = false
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = Date.now();
  const meta = BYOK_PROVIDERS[cfg.provider];
  if (!cfg.model.trim()) {
    return { ok: false, latencyMs: 0, message: en ? 'Enter a model name.' : 'Informe o nome do modelo.' };
  }
  if (cfg.provider === 'openai-compat') {
    const check = validateCustomEndpointUrl(cfg.baseUrl ?? '');
    if (!check.ok) return { ok: false, latencyMs: 0, message: check.error };
    if (!check.isLocal && !cfg.apiKey.trim()) {
      return {
        ok: false,
        latencyMs: 0,
        message: en ? 'API key required for remote endpoints.' : 'Chave obrigatória para endpoints remotos.'
      };
    }
  } else if (!cfg.apiKey.trim()) {
    return { ok: false, latencyMs: 0, message: en ? 'Enter your API key.' : 'Informe sua chave de API.' };
  }

  const { signal, cancel } = combineSignals(12_000);
  try {
    if (cfg.useRelay && meta.supportsRelay) {
      const res = await fetch(apiUrl('/api/ai/byok'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-api-key': cfg.apiKey.trim()
        },
        body: JSON.stringify({
          provider: cfg.provider,
          model: cfg.model.trim(),
          mode: 'text',
          ping: true
        }),
        signal
      });
      const ms = Date.now() - t0;
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          latencyMs: ms,
          message: redactSecret(data.error || `HTTP ${res.status}`, cfg.apiKey)
        };
      }
      return {
        ok: true,
        latencyMs: ms,
        message: en ? `Connected via relay (${ms} ms).` : `Conectado via relay (${ms} ms).`
      };
    }

    if (cfg.provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model.trim())}:generateContent`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey.trim()
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply with {"ok":true}' }] }],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 16 }
        }),
        signal
      });
      const ms = Date.now() - t0;
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        return {
          ok: false,
          latencyMs: ms,
          message: formatHttpError(res.status, meta.shortLabel, cfg.apiKey, 'text', en, errJson?.error?.message)
        };
      }
      return {
        ok: true,
        latencyMs: ms,
        message: en ? `Connected to ${meta.shortLabel} (${ms} ms).` : `Conectado a ${meta.shortLabel} (${ms} ms).`
      };
    }

    let endpoint: string;
    if (meta.endpointUrl) endpoint = meta.endpointUrl;
    else {
      const check = validateCustomEndpointUrl(cfg.baseUrl ?? '');
      if (!check.ok) return { ok: false, latencyMs: 0, message: check.error };
      endpoint = buildOpenAiChatCompletionsUrl(check.normalized);
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (cfg.apiKey.trim()) headers['Authorization'] = `Bearer ${cfg.apiKey.trim()}`;
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] =
        typeof globalThis.location !== 'undefined' ? globalThis.location.origin : 'https://scirender.pages.dev';
      headers['X-Title'] = 'SciRender';
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model.trim(),
        messages: [{ role: 'user', content: 'Reply with {"ok":true}' }],
        max_tokens: 16
      }),
      signal
    });
    const ms = Date.now() - t0;
    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      return {
        ok: false,
        latencyMs: ms,
        message: formatHttpError(res.status, meta.shortLabel, cfg.apiKey, 'text', en, errJson?.error?.message)
      };
    }
    return {
      ok: true,
      latencyMs: ms,
      message: en ? `Connected to ${meta.shortLabel} (${ms} ms).` : `Conectado a ${meta.shortLabel} (${ms} ms).`
    };
  } catch (err) {
    const ms = Date.now() - t0;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      latencyMs: ms,
      message: redactSecret(
        isAbort
          ? en ? 'Connection timed out.' : 'Tempo esgotado ao testar conexão.'
          : en
          ? `Network/CORS error calling ${meta.shortLabel}.`
          : `Erro de rede/CORS ao testar ${meta.shortLabel}.`,
        cfg.apiKey
      )
    };
  } finally {
    cancel();
  }
}
