/**
 * Cloudflare Pages Function: POST /api/ai/diagram
 *
 * Security-hardened server-side proxy for SciRender's free default AI API.
 * - Mode-aware 3-tier failover chain with fast switching (~7.5s cap on primary):
 *     • `text` mode:                 Groq -> Gemini -> Cloudflare Workers AI (env.AI)
 *     • `svg` / `diagram` / `visual`: Gemini -> Groq -> Cloudflare Workers AI (env.AI)
 * - API keys MUST be stored as encrypted Cloudflare Pages Secrets (`GEMINI_API_KEY`, `GROQ_API_KEY`).
 *   Cloudflare Workers AI (`env.AI` binding) requires NO API key at all.
 * - Strict Origin allowlist (scirender.pages.dev, *.scirender.pages.dev, localhost).
 * - Method/Content-Type/MIME/size validation + per-IP sliding-window rate limiting.
 * - Uses shared prompts, strict JSON schema validation & SVG sanitization.
 */

import {
  AI_ALLOWED_MIMES,
  AI_LIMITS,
  VALID_SVG_STYLES,
  buildAiPrompt,
  getModeErrorFallback,
  parseAndValidateAiJson,
  type AiMode
} from '../../../packages/editor-core/src/ai/cloud-prompts.ts';

interface WorkersAiBinding {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
}

interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  /** Optional Cloudflare Workers AI binding (free 10k Neurons/day, zero API key). */
  AI?: WorkersAiBinding;
  CF_AI_MODEL?: string;
  CF_AI_VISION_MODEL?: string;
}

type ProviderKey = 'gemini' | 'groq' | 'cloudflare-ai';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 10;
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

function base64ToByteArray(b64: string): number[] {
  const bin = atob(b64);
  const out = new Array<number>(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  const origin = context.request.headers.get('Origin');
  if (!isAllowedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, { status: 204, headers: baseHeaders(origin) });
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const origin = request.headers.get('Origin');
  const headers = baseHeaders(origin);

  // 1. Origin & cross-site protection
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

  // 2. Verify at least one server-side AI backend exists (never hardcoded!)
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const groqKey = env.GROQ_API_KEY?.trim() ?? '';
  const hasCfAi = Boolean(env.AI && typeof env.AI.run === 'function');
  if (!geminiKey && !groqKey && !hasCfAi) {
    return new Response(
      JSON.stringify({ ok: false, configured: false, error: 'Serviço de IA em nuvem não configurado.' }),
      { status: 503, headers }
    );
  }

  // 3. Per-IP sliding-window rate limit
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!checkRateLimit(ip)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Muitas requisições. Aguarde um minuto.' }),
      { status: 429, headers }
    );
  }

  // 4. Content-Type & payload validation
  const ct = (request.headers.get('Content-Type') ?? '').toLowerCase();
  if (!ct.includes('application/json')) {
    return new Response(JSON.stringify({ ok: false, error: 'Content-Type inválido.' }), {
      status: 415,
      headers
    });
  }

  let body: { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown; style?: unknown; keywordMode?: unknown };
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
    return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), {
      status: 400,
      headers
    });
  }

  const mode: AiMode =
    body.mode === 'visual'
      ? 'visual'
      : body.mode === 'text'
      ? 'text'
      : body.mode === 'svg'
      ? 'svg'
      : 'diagram';

  let hasImg = false;
  let mimeType = '';
  let dataBase64 = '';
  let textInput = '';
  let styleKey = 'flat';

  if (mode === 'svg') {
    textInput = typeof body.text === 'string' ? body.text.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '';
    hasImg = typeof body.mimeType === 'string' && typeof body.dataBase64 === 'string' && body.dataBase64.length > 0;
    if (textInput.length < 3 && !hasImg) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Descreva o ícone ou envie uma imagem de referência.' }),
        { status: 400, headers }
      );
    }
    if (textInput.length > AI_LIMITS.maxSvgPromptLen) {
      return new Response(
        JSON.stringify({ ok: false, error: `Descrição muito longa (máx. ${AI_LIMITS.maxSvgPromptLen} caracteres).` }),
        { status: 400, headers }
      );
    }
    styleKey = typeof body.style === 'string' && VALID_SVG_STYLES.has(body.style) ? body.style : 'flat';
    if (hasImg) {
      mimeType = (body.mimeType as string).toLowerCase();
      dataBase64 = (body.dataBase64 as string).replace(/\s+/g, '');
      if (!AI_ALLOWED_MIMES.has(mimeType) || dataBase64.length > AI_LIMITS.maxBase64Len || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
        return new Response(JSON.stringify({ ok: false, error: 'Imagem de referência inválida.' }), {
          status: 400,
          headers
        });
      }
    }
  } else if (mode === 'text') {
    textInput = typeof body.text === 'string'
      ? body.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').trim()
      : '';
    if (textInput.length < 10) {
      return new Response(JSON.stringify({ ok: false, error: 'Texto muito curto (mín. 10 caracteres).' }), {
        status: 400,
        headers
      });
    }
    if (textInput.length > AI_LIMITS.maxTextLen) {
      return new Response(
        JSON.stringify({ ok: false, error: `Texto muito longo (máx. ${AI_LIMITS.maxTextLen} caracteres).` }),
        { status: 400, headers }
      );
    }
  } else {
    hasImg = true;
    mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : '';
    dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.replace(/\s+/g, '') : '';
    if (!AI_ALLOWED_MIMES.has(mimeType)) {
      return new Response(JSON.stringify({ ok: false, error: 'Formato de imagem não suportado.' }), {
        status: 400,
        headers
      });
    }
    if (!dataBase64 || dataBase64.length > AI_LIMITS.maxBase64Len || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
      return new Response(JSON.stringify({ ok: false, error: 'Dados de imagem inválidos.' }), {
        status: 400,
        headers
      });
    }
  }

  const keywordMode = mode === 'text' && body.keywordMode === true;
  const promptText = buildAiPrompt(mode, { text: textInput, style: styleKey, hasRefImage: hasImg, keywordMode });

  // 5. Mode-aware failover order:
  //    - `text` mode: Groq first (fast & equal quality), then Gemini, then Cloudflare Workers AI
  //    - `svg` / `diagram` / `visual`: Gemini first (best vision & SVG quality), then Groq, then Workers AI
  const orderedProviders: ProviderKey[] = (
    mode === 'text' ? ['groq', 'gemini', 'cloudflare-ai'] : ['gemini', 'groq', 'cloudflare-ai']
  ).filter((p): p is ProviderKey => {
    if (p === 'gemini') return Boolean(geminiKey);
    if (p === 'groq') return Boolean(groqKey);
    return hasCfAi;
  });

  const totalDeadline = Date.now() + 24_000;
  const attempted: string[] = [];
  let lastStatus = 0;
  let lastParseError: string | null = null;

  const tryGemini = async (budgetMs: number): Promise<string | null> => {
    const configuredModel = env.GEMINI_MODEL?.trim().replace(/[^a-zA-Z0-9._-]/g, '');
    const modelCandidates = [
      ...(configuredModel ? [configuredModel] : []),
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
      'gemini-3.8-flash'
    ].filter((m, idx, arr) => m.length > 0 && arr.indexOf(m) === idx);

    const parts: Array<Record<string, unknown>> = [{ text: promptText }];
    if (hasImg) parts.push({ inline_data: { mime_type: mimeType, data: dataBase64 } });

    const reqBody = JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: mode === 'svg' ? 0.15 : 0.1,
        maxOutputTokens: mode === 'svg' ? 2048 : 4096
      }
    });

    const providerDeadline = Date.now() + budgetMs;
    for (const model of modelCandidates) {
      const rem = providerDeadline - Date.now();
      if (rem < 2_000) break;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
          body: reqBody,
          signal: AbortSignal.timeout(Math.min(6_500, rem))
        });
        lastStatus = res.status;
        if (res.ok) {
          const payload = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
          };
          const textPart = payload.candidates?.[0]?.content?.parts?.find(
            (p) => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0
          );
          if (textPart?.text) return textPart.text;
          return null;
        }
        if (res.status !== 404 && res.status !== 500 && res.status !== 503) break;
      } catch {
        lastStatus = 504;
      }
    }
    return null;
  };

  const tryGroq = async (budgetMs: number): Promise<string | null> => {
    const groqModel = (env.GROQ_MODEL?.trim() || 'qwen/qwen3.8-27b').replace(/[^a-zA-Z0-9._:/-]/g, '');
    const content: string | Array<Record<string, unknown>> = hasImg
      ? [
          { type: 'text', text: promptText },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${dataBase64}` } }
        ]
      : promptText;

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: groqModel,
          messages: [{ role: 'user', content }],
          temperature: mode === 'svg' ? 0.15 : 0.1,
          // OTPM-safe output caps for Groq free tier
          max_tokens: mode === 'visual' ? 512 : mode === 'text' ? 1024 : 1536
        }),
        signal: AbortSignal.timeout(Math.min(8_000, budgetMs))
      });
      lastStatus = res.status;
      if (res.ok) {
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        return json.choices?.[0]?.message?.content ?? null;
      }
    } catch {
      lastStatus = 504;
    }
    return null;
  };

  const tryCloudflareAi = async (): Promise<string | null> => {
    if (!env.AI) return null;
    try {
      if (hasImg) {
        const visionModel = env.CF_AI_VISION_MODEL?.trim() || '@cf/meta/llama-3.2-11b-vision-instruct';
        const out = (await env.AI.run(visionModel, {
          prompt: promptText,
          image: base64ToByteArray(dataBase64),
          max_tokens: mode === 'visual' ? 512 : 1024
        })) as { response?: string };
        return typeof out?.response === 'string' ? out.response : null;
      }
      const textModel = env.CF_AI_MODEL?.trim() || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
      const out = (await env.AI.run(textModel, {
        messages: [{ role: 'user', content: promptText }],
        max_tokens: mode === 'svg' ? 1536 : 1024
      })) as { response?: string };
      return typeof out?.response === 'string' ? out.response : null;
    } catch {
      lastStatus = 502;
      return null;
    }
  };

  try {
    for (let i = 0; i < orderedProviders.length; i++) {
      const provider = orderedProviders[i]!;
      const remaining = totalDeadline - Date.now();
      if (remaining < 2_000) break;

      // Fast switching: primary gets at most ~7.5s so secondary/tertiary always have breathing room
      const isPrimary = i === 0;
      const hasMore = i < orderedProviders.length - 1;
      const budgetMs = isPrimary && hasMore ? Math.min(7_500, remaining) : remaining;

      attempted.push(provider);
      const rawOut =
        provider === 'gemini'
          ? await tryGemini(budgetMs)
          : provider === 'groq'
          ? await tryGroq(budgetMs)
          : await tryCloudflareAi();

      if (!rawOut) continue;

      const parsed = parseAndValidateAiJson(mode, rawOut, { keywordMode });
      if (parsed.ok) {
        return new Response(
          JSON.stringify({
            ok: true,
            provider,
            fallback: i > 0,
            attempted,
            ...parsed.data
          }),
          {
            status: 200,
            headers: {
              ...headers,
              'X-SciRender-AI-Provider': provider
            }
          }
        );
      }
      lastParseError = parsed.error;
    }

    if (lastParseError) {
      return new Response(
        JSON.stringify({ ok: false, code: 'INVALID_OUTPUT', attempted, error: lastParseError }),
        { status: 502, headers }
      );
    }

    const code =
      lastStatus === 401 || lastStatus === 403
        ? 'AUTH_ERROR'
        : lastStatus === 429
        ? 'RATE_LIMIT'
        : lastStatus === 404
        ? 'MODEL_NOT_FOUND'
        : 'UPSTREAM_ERROR';
    return new Response(
      JSON.stringify({
        ok: false,
        code,
        upstreamStatus: lastStatus,
        attempted,
        error:
          code === 'AUTH_ERROR'
            ? 'Chave de IA do servidor recusada pelo provedor.'
            : code === 'RATE_LIMIT'
            ? 'Limite temporário das APIs gratuitas atingido. Tente em instantes.'
            : getModeErrorFallback(mode, false)
      }),
      { status: lastStatus === 429 ? 429 : 502, headers }
    );
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: getModeErrorFallback(mode, false) }),
      { status: 502, headers }
    );
  }
}
