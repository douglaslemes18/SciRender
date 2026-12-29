/**
 * Cloudflare Pages Function: POST /api/ai/diagram
 *
 * Security-hardened server-side proxy for the site's default Gemini API key.
 * - API key MUST be stored as an encrypted Cloudflare Pages Secret (`GEMINI_API_KEY`).
 *   It is NEVER embedded, encrypted client-side, logged, or sent to the browser.
 * - Strict Origin allowlist (scirender.pages.dev, *.scirender.pages.dev, localhost).
 * - Method/Content-Type/MIME/size validation + per-IP sliding-window rate limiting.
 * - Uses shared prompts, strict JSON schema validation & SVG sanitization.
 * - Uses `x-goog-api-key` header (never puts secrets in URLs or logs).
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

interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
}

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
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite === 'cross-site') {
    return new Response(JSON.stringify({ ok: false, error: 'Requisição cross-site bloqueada.' }), {
      status: 403,
      headers
    });
  }

  // 2. Verify at least one server-side secret exists (never hardcoded!)
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const groqKey = env.GROQ_API_KEY?.trim() ?? '';
  if (!geminiKey && !groqKey) {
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

  let body: { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown; style?: unknown };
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

  let requestParts: Array<Record<string, unknown>>;

  if (mode === 'svg') {
    const userPrompt =
      typeof body.text === 'string' ? body.text.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '';
    const hasRefImg =
      typeof body.mimeType === 'string' &&
      typeof body.dataBase64 === 'string' &&
      body.dataBase64.length > 0;
    if (userPrompt.length < 3 && !hasRefImg) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Descreva o ícone ou envie uma imagem de referência.' }),
        { status: 400, headers }
      );
    }
    if (userPrompt.length > AI_LIMITS.maxSvgPromptLen) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: `Descrição muito longa (máx. ${AI_LIMITS.maxSvgPromptLen} caracteres).`
        }),
        { status: 400, headers }
      );
    }
    const styleKey =
      typeof body.style === 'string' && VALID_SVG_STYLES.has(body.style) ? body.style : 'flat';
    requestParts = [
      { text: buildAiPrompt('svg', { text: userPrompt, style: styleKey, hasRefImage: hasRefImg }) }
    ];
    if (hasRefImg) {
      const mimeType = (body.mimeType as string).toLowerCase();
      const dataBase64 = (body.dataBase64 as string).replace(/\s+/g, '');
      if (!AI_ALLOWED_MIMES.has(mimeType)) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Formato de referência inválido (use PNG/JPG/WebP).' }),
          { status: 400, headers }
        );
      }
      if (dataBase64.length > AI_LIMITS.maxBase64Len || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
        return new Response(JSON.stringify({ ok: false, error: 'Imagem de referência inválida.' }), {
          status: 400,
          headers
        });
      }
      requestParts.push({ inline_data: { mime_type: mimeType, data: dataBase64 } });
    }
  } else if (mode === 'text') {
    const cleanedText =
      typeof body.text === 'string'
        ? body.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').trim()
        : '';
    if (cleanedText.length < 10) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Texto muito curto (mín. 10 caracteres).' }),
        { status: 400, headers }
      );
    }
    if (cleanedText.length > AI_LIMITS.maxTextLen) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: `Texto muito longo (máx. ${AI_LIMITS.maxTextLen} caracteres).`
        }),
        { status: 400, headers }
      );
    }
    requestParts = [{ text: buildAiPrompt('text', { text: cleanedText }) }];
  } else {
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : '';
    const dataBase64 =
      typeof body.dataBase64 === 'string' ? body.dataBase64.replace(/\s+/g, '') : '';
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
    requestParts = [
      { text: buildAiPrompt(mode) },
      { inline_data: { mime_type: mimeType, data: dataBase64 } }
    ];
  }

  // 5. Try Gemini first (if configured), then automatically fall back to Groq (free backup)
  const configuredModel = env.GEMINI_MODEL?.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  const modelCandidates = [
    ...(configuredModel ? [configuredModel] : []),
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-4-hydrogen'
  ].filter((m, idx, arr) => m.length > 0 && arr.indexOf(m) === idx);

  const geminiRequestBody = JSON.stringify({
    contents: [{ parts: requestParts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: mode === 'svg' ? 0.15 : 0.1,
      maxOutputTokens: mode === 'svg' ? 2048 : 4096
    }
  });

  const totalDeadline = Date.now() + 24_000;
  // Reserve ~9s for Groq fallback if both keys are configured
  const geminiDeadline = groqKey ? Date.now() + 14_500 : totalDeadline;
  const perModelCapMs = mode === 'svg' ? 9_500 : 10_500;

  let lastStatus = 0;
  let geminiErrorMsg: string | null = null;

  try {
    if (geminiKey) {
      let payload: {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      } | null = null;

      for (const model of modelCandidates) {
        const remaining = geminiDeadline - Date.now();
        if (remaining < 2_500) break;
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        try {
          const upstream = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey
            },
            body: geminiRequestBody,
            signal: AbortSignal.timeout(Math.min(perModelCapMs, remaining))
          });

          lastStatus = upstream.status;
          if (upstream.ok) {
            payload = (await upstream.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
            };
            break;
          }
          if (upstream.status !== 404 && upstream.status !== 500 && upstream.status !== 503) {
            break;
          }
        } catch {
          lastStatus = 504;
        }
      }

      if (payload) {
        const parts = payload.candidates?.[0]?.content?.parts ?? [];
        const textPart = parts.find(
          (p) => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0
        );
        const parsed = parseAndValidateAiJson(mode, textPart?.text ?? '');
        if (parsed.ok) {
          return new Response(
            JSON.stringify({ ok: true, provider: 'gemini', ...parsed.data }),
            { status: 200, headers }
          );
        }
        geminiErrorMsg = parsed.error;
      }
    }

    // Automatic Groq free fallback (text + vision via qwen/qwen3.8-27b by default)
    if (groqKey) {
      const remaining = totalDeadline - Date.now();
      if (remaining >= 2_500) {
        const groqModel = (env.GROQ_MODEL?.trim() || 'qwen/qwen3.8-27b').replace(/[^a-zA-Z0-9._:/-]/g, '');
        const hasImg =
          typeof body.mimeType === 'string' &&
          typeof body.dataBase64 === 'string' &&
          body.dataBase64.length > 0;
        const promptText = buildAiPrompt(mode, {
          text: typeof body.text === 'string' ? body.text : undefined,
          style: typeof body.style === 'string' ? body.style : 'flat',
          hasRefImage: hasImg
        });
        const content: string | Array<Record<string, unknown>> = hasImg
          ? [
              { type: 'text', text: promptText },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${(body.mimeType as string).toLowerCase()};base64,${(body.dataBase64 as string).replace(/\s+/g, '')}`
                }
              }
            ]
          : promptText;

        try {
          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`
            },
            body: JSON.stringify({
              model: groqModel,
              messages: [{ role: 'user', content }],
              temperature: mode === 'svg' ? 0.15 : 0.1,
              // OTPM-safe cap for Groq free tier
              max_tokens: mode === 'visual' ? 512 : mode === 'text' ? 1024 : 1536
            }),
            signal: AbortSignal.timeout(Math.min(10_000, remaining))
          });

          lastStatus = groqRes.status;
          if (groqRes.ok) {
            const groqJson = (await groqRes.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const parsed = parseAndValidateAiJson(mode, groqJson.choices?.[0]?.message?.content ?? '');
            if (parsed.ok) {
              return new Response(
                JSON.stringify({ ok: true, provider: 'groq', fallback: Boolean(geminiKey), ...parsed.data }),
                { status: 200, headers }
              );
            }
            return new Response(
              JSON.stringify({ ok: false, code: parsed.code, error: parsed.error }),
              { status: 502, headers }
            );
          }
        } catch {
          lastStatus = 504;
        }
      }
    }

    if (geminiErrorMsg) {
      return new Response(
        JSON.stringify({ ok: false, code: 'INVALID_OUTPUT', error: geminiErrorMsg }),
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
