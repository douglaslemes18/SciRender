/**
 * Cloudflare Pages Function: POST /api/ai/byok
 *
 * Optional STATELESS relay for user-provided API keys (BYOK) in case a browser
 * environment or corporate firewall blocks direct CORS to a provider.
 *
 * Security guarantees:
 * - Reads the user API key ONLY from the `x-user-api-key` header (never body/URL).
 * - Zero persistence, zero logging of headers/body, `Cache-Control: no-store`.
 * - STRICT anti-SSRF allowlist: NEVER accepts arbitrary target URLs from the client.
 *   Only hardcoded HTTPS endpoints for `gemini`, `deepseek`, `openrouter`, and `openai`
 *   are reachable. Custom/localhost endpoints MUST run directly from the browser.
 * - Origin allowlist + `Sec-Fetch-Site` check + per-IP rate limiting.
 */

import {
  AI_ALLOWED_MIMES,
  AI_LIMITS,
  buildAiPrompt,
  getModeErrorFallback,
  parseAndValidateAiJson,
  redactSecret,
  type AiMode
} from '../../../packages/editor-core/src/ai/cloud-prompts.ts';

type RelayProvider = 'gemini' | 'groq' | 'deepseek' | 'openrouter' | 'xai' | 'cerebras' | 'openai';

const ALLOWLIST_ENDPOINTS: Record<Exclude<RelayProvider, 'gemini'>, string> = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions',
  cerebras: 'https://api.cerebras.ai/v1/chat/completions',
  openai: 'https://api.openai.com/v1/chat/completions'
};

const VALID_PROVIDERS = new Set<string>(['gemini', 'groq', 'deepseek', 'openrouter', 'xai', 'cerebras', 'openai']);
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 20;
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
    h['Access-Control-Allow-Headers'] = 'Content-Type, x-user-api-key';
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

function sanitizeModelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9._:/-]/g, '').slice(0, 120);
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  const origin = context.request.headers.get('Origin');
  if (!isAllowedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, { status: 204, headers: baseHeaders(origin) });
}

export async function onRequestPost(context: { request: Request }): Promise<Response> {
  const { request } = context;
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

  const userApiKey = request.headers.get('x-user-api-key')?.trim() ?? '';
  if (!userApiKey || userApiKey.length < 8 || userApiKey.length > 512) {
    return new Response(
      JSON.stringify({ ok: false, code: 'MISSING_KEY', error: 'Header x-user-api-key ausente ou inválido.' }),
      { status: 400, headers }
    );
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!checkRateLimit(ip)) {
    return new Response(JSON.stringify({ ok: false, error: 'Muitas requisições. Aguarde um minuto.' }), {
      status: 429,
      headers
    });
  }

  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().includes('application/json')) {
    return new Response(JSON.stringify({ ok: false, error: 'Content-Type inválido.' }), {
      status: 415,
      headers
    });
  }

  let body: {
    provider?: unknown;
    model?: unknown;
    mode?: unknown;
    text?: unknown;
    style?: unknown;
    mimeType?: unknown;
    dataBase64?: unknown;
    ping?: unknown;
    keywordMode?: unknown;
  };
  try {
    const raw = await request.text();
    if (raw.length > AI_LIMITS.maxBase64Len + 8192) {
      return new Response(JSON.stringify({ ok: false, error: 'Payload muito grande (máx. 3 MB).' }), {
        status: 413,
        headers
      });
    }
    body = JSON.parse(raw) as typeof body;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), { status: 400, headers });
  }

  // Anti-SSRF: never accept arbitrary base URLs; only fixed allowlisted providers
  const providerRaw = typeof body.provider === 'string' ? body.provider.toLowerCase() : '';
  if (!VALID_PROVIDERS.has(providerRaw)) {
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'DISALLOWED_PROVIDER',
        error: 'Provedor não permitido no relay. Endpoints customizados/locais devem rodar direto no navegador.'
      }),
      { status: 400, headers }
    );
  }
  const provider = providerRaw as RelayProvider;
  const model = sanitizeModelId(body.model);
  if (!model) {
    return new Response(JSON.stringify({ ok: false, error: 'Modelo inválido.' }), { status: 400, headers });
  }

  const mode: AiMode =
    body.mode === 'visual'
      ? 'visual'
      : body.mode === 'text'
      ? 'text'
      : body.mode === 'svg'
      ? 'svg'
      : 'diagram';

  const isPing = body.ping === true;
  const hasImg =
    typeof body.mimeType === 'string' &&
    typeof body.dataBase64 === 'string' &&
    body.dataBase64.length > 0;

  let mimeType = '';
  let dataBase64 = '';
  if (hasImg) {
    mimeType = (body.mimeType as string).toLowerCase();
    dataBase64 = (body.dataBase64 as string).replace(/\s+/g, '');
    if (!AI_ALLOWED_MIMES.has(mimeType) || dataBase64.length > AI_LIMITS.maxBase64Len || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
      return new Response(JSON.stringify({ ok: false, error: 'Dados de imagem inválidos.' }), {
        status: 400,
        headers
      });
    }
  } else if (!isPing && (mode === 'diagram' || mode === 'visual')) {
    return new Response(JSON.stringify({ ok: false, error: 'Imagem obrigatória neste modo.' }), {
      status: 400,
      headers
    });
  }

  const textInput = typeof body.text === 'string' ? body.text.slice(0, AI_LIMITS.maxTextLen) : '';
  const keywordMode = mode === 'text' && body.keywordMode === true;
  const prompt = isPing
    ? 'Reply with exact JSON: {"ok":true}'
    : buildAiPrompt(mode, {
        text: textInput,
        style: typeof body.style === 'string' ? body.style : 'flat',
        hasRefImage: hasImg,
        keywordMode
      });

  const timeoutMs = mode === 'svg' ? 20_000 : 15_000;

  try {
    let rawOut = '';
    let upstreamStatus = 0;

    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (hasImg) parts.push({ inline_data: { mime_type: mimeType, data: dataBase64 } });
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': userApiKey
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: mode === 'svg' ? 0.15 : 0.1,
            maxOutputTokens: isPing ? 32 : mode === 'svg' ? 2048 : 4096
          }
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      upstreamStatus = res.status;
      if (!res.ok) {
        return new Response(
          JSON.stringify({
            ok: false,
            code: upstreamStatus === 401 || upstreamStatus === 403 ? 'AUTH_ERROR' : upstreamStatus === 429 ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
            upstreamStatus,
            error: redactSecret(`Provedor ${provider} retornou HTTP ${upstreamStatus}.`, userApiKey)
          }),
          { status: upstreamStatus === 429 ? 429 : upstreamStatus === 401 || upstreamStatus === 403 ? 401 : 502, headers }
        );
      }
      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      };
      const p = payload.candidates?.[0]?.content?.parts?.find(
        (x) => !x.thought && typeof x.text === 'string' && x.text.trim().length > 0
      );
      rawOut = p?.text ?? '';
    } else {
      const endpoint = ALLOWLIST_ENDPOINTS[provider];
      const userContent: string | Array<Record<string, unknown>> = hasImg
        ? [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${dataBase64}` } }
          ]
        : prompt;
      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userApiKey}`
      };
      if (provider === 'openrouter') {
        reqHeaders['HTTP-Referer'] = 'https://scirender.pages.dev';
        reqHeaders['X-Title'] = 'SciRender';
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: userContent }],
          temperature: mode === 'svg' ? 0.15 : 0.1,
          max_tokens: isPing ? 32 : mode === 'visual' ? 512 : mode === 'text' ? 1024 : 1536
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      upstreamStatus = res.status;
      if (!res.ok) {
        return new Response(
          JSON.stringify({
            ok: false,
            code: upstreamStatus === 401 || upstreamStatus === 403 ? 'AUTH_ERROR' : upstreamStatus === 429 ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
            upstreamStatus,
            error: redactSecret(`Provedor ${provider} retornou HTTP ${upstreamStatus}.`, userApiKey)
          }),
          { status: upstreamStatus === 429 ? 429 : upstreamStatus === 401 || upstreamStatus === 403 ? 401 : 502, headers }
        );
      }
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawOut = payload.choices?.[0]?.message?.content ?? '';
    }

    if (isPing) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }

    const parsed = parseAndValidateAiJson(mode, rawOut, { keywordMode });
    if (!parsed.ok) {
      return new Response(
        JSON.stringify({ ok: false, code: parsed.code, error: redactSecret(parsed.error, userApiKey) }),
        { status: 502, headers }
      );
    }
    return new Response(JSON.stringify({ ok: true, ...parsed.data }), { status: 200, headers });
  } catch (err) {
    const safe = redactSecret(
      err instanceof Error ? err.message : getModeErrorFallback(mode, false),
      userApiKey
    );
    return new Response(JSON.stringify({ ok: false, error: safe || getModeErrorFallback(mode, false) }), {
      status: 502,
      headers
    });
  }
}
