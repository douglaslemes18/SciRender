/**
 * Cloudflare Pages Function: POST /api/ai/diagram
 *
 * Security-hardened server-side proxy for Gemini Vision diagram extraction.
 * - API key MUST be stored as an encrypted Cloudflare Pages Secret (`GEMINI_API_KEY`).
 *   It is NEVER embedded, encrypted client-side, logged, or sent to the browser.
 * - Strict Origin allowlist (scirender.pages.dev, *.scirender.pages.dev, localhost).
 * - Method/Content-Type/MIME/size validation + per-IP sliding-window rate limiting.
 * - Strict JSON output schema validation & truncation before returning to the client.
 * - Uses `x-goog-api-key` header (never puts secrets in URLs or logs).
 */

interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

interface DiagramNodeOut {
  label: string;
  search: string;
  categoryHint?: 'instrument' | 'cell' | 'molecule' | 'assay' | 'organism' | 'general';
}

interface DiagramEdgeOut {
  from: number;
  to: number;
  label?: string;
  kind?: 'activate' | 'inhibit' | 'convert' | 'process';
}

const VALID_CAT_HINTS = new Set(['instrument', 'cell', 'molecule', 'assay', 'organism', 'general']);
const VALID_EDGE_KINDS = new Set(['activate', 'inhibit', 'convert', 'process']);
const MAX_TEXT_LEN = 4000;

const MAX_BASE64_LEN = 4 * 1024 * 1024; // ~3 MB binary image cap
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 10;
const ipHits = new Map<string, number[]>();

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true; // same-origin navigation/non-CORS callers handled by Sec-Fetch-Site below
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

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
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

  // 2. Verify server-side secret exists (never hardcoded!)
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return new Response(
      JSON.stringify({ ok: false, configured: false, error: 'Serviço de IA em nuvem não configurado.' }),
      { status: 503, headers }
    );
  }

  // 3. Per-IP sliding-window rate limit (use Cloudflare WAF Rate Limiting Rules in prod too!)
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

  let body: { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > MAX_BASE64_LEN + 2048) {
      return new Response(JSON.stringify({ ok: false, error: 'Imagem muito grande (máx. 3 MB).' }), {
        status: 413,
        headers
      });
    }
    body = JSON.parse(raw) as { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown };
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), {
      status: 400,
      headers
    });
  }

  const mode = body.mode === 'visual' ? 'visual' : body.mode === 'text' ? 'text' : 'diagram';
  let requestParts: Array<Record<string, unknown>>;

  if (mode === 'text') {
    const cleanedText =
      typeof body.text === 'string' ? body.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').trim() : '';
    if (cleanedText.length < 10) {
      return new Response(JSON.stringify({ ok: false, error: 'Texto muito curto (mín. 10 caracteres).' }), {
        status: 400,
        headers
      });
    }
    if (cleanedText.length > MAX_TEXT_LEN) {
      return new Response(JSON.stringify({ ok: false, error: `Texto muito longo (máx. ${MAX_TEXT_LEN} caracteres).` }), {
        status: 400,
        headers
      });
    }
    const textPrompt = [
      'Convert the following scientific Methods or Abstract paragraph (Portuguese or English) into a clean, editable scientific figure draft.',
      'Extract up to 10 key entities/steps/reagents/equipment in exact causal/chronological order and all directed relationships between them.',
      'Keep labels short and in the SAME language as the input text. Give "search" as 1-3 English scientific catalog keywords (e.g., "Agilent HPLC", "erlenmeyer flask", "centrifuge", "spectrophotometer", "dna", "nucleus", "cell", "mitochondria", "antibody", "syringe", "mouse").',
      'Classify each node "categoryHint" as one of: instrument, cell, molecule, assay, organism, general.',
      'Classify each edge "kind" as one of: activate, inhibit, convert, process.',
      'Return ONLY valid JSON matching:',
      '{"nodes":[{"label":"short label","search":"english icon keyword","categoryHint":"instrument"}],"edges":[{"from":0,"to":1,"kind":"process","label":"short verb"}]}',
      'Use 0-based indices for edges. Max 10 nodes and 18 edges.',
      '',
      'TEXT:',
      cleanedText
    ].join('\n');
    requestParts = [{ text: textPrompt }];
  } else {
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : '';
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.replace(/\s+/g, '') : '';
    if (!ALLOWED_MIMES.has(mimeType)) {
      return new Response(JSON.stringify({ ok: false, error: 'Formato de imagem não suportado.' }), {
        status: 400,
        headers
      });
    }
    if (!dataBase64 || dataBase64.length > MAX_BASE64_LEN || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
      return new Response(JSON.stringify({ ok: false, error: 'Dados de imagem inválidos.' }), {
        status: 400,
        headers
      });
    }
    const prompt =
      mode === 'visual'
        ? [
            'Identify the main scientific equipment, glassware, biological structure, cell, organ, or molecule in this photo or illustration.',
            'Return ONLY valid JSON matching this schema:',
            '{"nodes":[{"label":"exact concise name (e.g. Kitasato / Vacuum Filtration Flask, HPLC System, Buchner Funnel, Erlenmeyer Flask, Mitochondrion)","search":"2-4 short English scientific catalog keywords separated by | (e.g. erlenmeyer | flask | filter | buchner)"}],"edges":[]}',
            'If there are 2-3 plausible closely related matches, return up to 3 items in nodes ordered from most specific to broader.'
          ].join('\n')
        : [
            'Analyze this scientific diagram, flowchart, or hand-drawn sketch.',
            'Extract every distinct node/step/equipment in logical reading order and every directed arrow connecting them.',
            'Return ONLY valid JSON matching this schema:',
            '{"nodes":[{"label":"short clean label","search":"1-2 English scientific catalog keywords like bottle, hplc, column, spectrophotometer, vial, cell, dna, nucleus, computer, centrifuge, syringe"}],"edges":[{"from":0,"to":1,"label":"optional short verb"}]}',
            'Fix obvious typos in labels. Use 0-based indices for edges. Max 20 nodes and 32 edges.'
          ].join('\n');
    requestParts = [
      { text: prompt },
      { inline_data: { mime_type: mimeType, data: dataBase64 } }
    ];
  }

  // 5. Call Gemini API server-side using x-goog-api-key header (never leaked to URL or client)
  const configuredModel = env.GEMINI_MODEL?.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  const modelCandidates = [
    ...(configuredModel ? [configuredModel] : []),
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-4-hydrogen'
  ].filter((m, idx, arr) => m.length > 0 && arr.indexOf(m) === idx);

  const requestBody = JSON.stringify({
    contents: [{ parts: requestParts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
      maxOutputTokens: 4096
    }
  });

  try {
    let lastStatus = 0;
    let payload: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    } | null = null;

    for (const model of modelCandidates) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      try {
        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: requestBody,
          signal: AbortSignal.timeout(12_000)
        });

        lastStatus = upstream.status;
        if (upstream.ok) {
          payload = (await upstream.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
          };
          break;
        }

        // Retry with next model when missing/deprecated (404) or temporarily overloaded (500/503)
        if (upstream.status !== 404 && upstream.status !== 500 && upstream.status !== 503) {
          break;
        }
      } catch {
        // Per-model timeout/network glitch: try next candidate
        lastStatus = 504;
      }
    }

    if (!payload) {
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
              ? 'Chave GEMINI_API_KEY recusada pelo Google (verifique se ela é válida e não foi revogada).'
              : code === 'RATE_LIMIT'
              ? 'Limite temporário da API gratuita atingido. Tente em instantes ou use o OCR local.'
              : 'Não foi possível analisar o diagrama agora. Tente novamente ou use o OCR local.'
        }),
        { status: lastStatus === 429 ? 429 : 502, headers }
      );
    }

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const textPart = parts.find((p) => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0);
    const rawText = (textPart?.text ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    const parsed = JSON.parse(rawText) as { nodes?: unknown[]; edges?: unknown[] };

    const nodes: DiagramNodeOut[] = [];
    for (const item of (Array.isArray(parsed.nodes) ? parsed.nodes : []).slice(0, 20)) {
      const obj = item as { label?: unknown; search?: unknown; categoryHint?: unknown };
      const label = sanitizeText(obj?.label, 64);
      const search = sanitizeText(obj?.search, 64) || label;
      const cat = typeof obj?.categoryHint === 'string' && VALID_CAT_HINTS.has(obj.categoryHint)
        ? (obj.categoryHint as DiagramNodeOut['categoryHint'])
        : undefined;
      if (label.length >= 1) nodes.push(cat ? { label, search, categoryHint: cat } : { label, search });
    }

    const edges: DiagramEdgeOut[] = [];
    for (const item of (Array.isArray(parsed.edges) ? parsed.edges : []).slice(0, 32)) {
      const obj = item as { from?: unknown; to?: unknown; label?: unknown; kind?: unknown };
      const from = Number(obj?.from);
      const to = Number(obj?.to);
      if (
        Number.isInteger(from) &&
        Number.isInteger(to) &&
        from >= 0 &&
        to >= 0 &&
        from < nodes.length &&
        to < nodes.length &&
        from !== to
      ) {
        const edgeLabel = sanitizeText(obj?.label, 32);
        const kind = typeof obj?.kind === 'string' && VALID_EDGE_KINDS.has(obj.kind)
          ? (obj.kind as DiagramEdgeOut['kind'])
          : undefined;
        const outEdge: DiagramEdgeOut = { from, to };
        if (edgeLabel) outEdge.label = edgeLabel;
        if (kind) outEdge.kind = kind;
        edges.push(outEdge);
      }
    }

    return new Response(JSON.stringify({ ok: true, nodes, edges }), { status: 200, headers });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'Erro ao processar a resposta da IA. Use o OCR local como alternativa.' }),
      { status: 502, headers }
    );
  }
}
