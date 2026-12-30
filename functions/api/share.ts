/**
 * Cloudflare Pages Function: POST /api/share
 *
 * Stores a validated SceneGraph JSON inside Cloudflare KV (`SHARE_KV` binding)
 * with a 90-day TTL and returns a compact short link (`https://scirender.pages.dev/s/<code>`).
 * Zero third-party APIs; keeps serverless `#fig=` hash links working as a private fallback.
 */

import { SceneGraphSchema } from '../../packages/editor-core/src/schema/scene-graph.ts';

interface KvNamespaceBinding {
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
  get: (key: string) => Promise<string | null>;
}

interface Env {
  SHARE_KV?: KvNamespaceBinding;
}

const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 MB max per shared figure (doc + embedded SVG/raster assets)
const SHARE_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 15;
const ipHits = new Map<string, number[]>();

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    const h = u.hostname.toLowerCase();
    if (h === 'scirender.pages.dev' || h.endsWith('.scirender.pages.dev')) {
      return u.protocol === 'https:';
    }
    if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') {
      return u.protocol === 'http:' || u.protocol === 'https:';
    }
    return false;
  } catch {
    return false;
  }
}

function baseHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json; charset=utf-8'
  };
  if (origin && isAllowedOrigin(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Vary'] = 'Origin';
  }
  return h;
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = ipHits.get(ip) ?? [];
  const recent = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQ) {
    ipHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 5000) {
    for (const [k, list] of ipHits) {
      if (list.every((t) => now - t >= RATE_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return true;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateShortId(len = 7): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  const origin = context.request.headers.get('Origin');
  if (!isAllowedOrigin(origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: baseHeaders(origin) });
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const origin = request.headers.get('Origin');
  const headers = baseHeaders(origin);

  if (!isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({ ok: false, error: 'Origem não autorizada.' }), {
      status: 403,
      headers
    });
  }
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return new Response(JSON.stringify({ ok: false, error: 'Requisição cross-site bloqueada.' }), {
      status: 403,
      headers
    });
  }

  if (!env.SHARE_KV) {
    return new Response(
      JSON.stringify({
        ok: false,
        configured: false,
        error: 'Encurtador ainda não configurado no Cloudflare (falta binding KV SHARE_KV). Use o link privado sem servidor (#fig=).'
      }),
      { status: 503, headers }
    );
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!checkRateLimit(ip)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Muitos links criados em pouco tempo. Aguarde um minuto.' }),
      { status: 429, headers }
    );
  }

  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().includes('application/json')) {
    return new Response(JSON.stringify({ ok: false, error: 'Content-Type inválido.' }), {
      status: 415,
      headers
    });
  }

  let body: { doc?: unknown; assets?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > MAX_PAYLOAD_BYTES) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Figura muito grande para link curto (máx. 1 MB). Exporte em .scifig.' }),
        { status: 413, headers }
      );
    }
    body = JSON.parse(raw) as { doc?: unknown; assets?: unknown };
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), {
      status: 400,
      headers
    });
  }

  const parsed = SceneGraphSchema.safeParse(body?.doc);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Estrutura de figura inválida.' }),
      { status: 400, headers }
    );
  }

  // Only keep portable SVG strings for assetIds actually referenced by icon nodes in the scene
  const referencedIds = new Set<string>();
  for (const id of parsed.data.nodeOrder) {
    const node = parsed.data.nodes[id];
    if (node && node.type === 'icon') {
      referencedIds.add(node.assetId);
    }
  }
  const cleanAssets: Record<string, string> = {};
  if (body.assets && typeof body.assets === 'object' && !Array.isArray(body.assets)) {
    for (const [assetId, val] of Object.entries(body.assets as Record<string, unknown>)) {
      if (!referencedIds.has(assetId)) continue;
      if (typeof val !== 'string') continue;
      const trimmed = val.trim();
      if (!trimmed.toLowerCase().includes('<svg')) continue;
      cleanAssets[assetId] = val;
    }
  }

  const storedEnvelope =
    Object.keys(cleanAssets).length > 0
      ? { v: 2 as const, doc: parsed.data, assets: cleanAssets }
      : { v: 2 as const, doc: parsed.data };
  const serialized = JSON.stringify(storedEnvelope);
  if (serialized.length > MAX_PAYLOAD_BYTES) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Figura muito grande para link curto (máx. 1 MB).' }),
      { status: 413, headers }
    );
  }

  try {
    let code = generateShortId(7);
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await env.SHARE_KV.get(code);
      if (!existing) break;
      code = generateShortId(8);
    }
    await env.SHARE_KV.put(code, serialized, { expirationTtl: SHARE_TTL_SECONDS });

    const reqOrigin = new URL(request.url).origin;
    const shortUrl = `${reqOrigin}/s/${code}`;
    return new Response(
      JSON.stringify({
        ok: true,
        id: code,
        shortUrl,
        expiresInDays: 90
      }),
      { status: 201, headers }
    );
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'Falha ao salvar link curto. Tente o link privado sem servidor.' }),
      { status: 500, headers }
    );
  }
}
