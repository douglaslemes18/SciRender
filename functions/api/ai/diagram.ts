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
const MAX_SVG_PROMPT_LEN = 500;
const MAX_SVG_OUT_LEN = 64 * 1024;
const VALID_SVG_STYLES = new Set(['flat', 'lineart', 'isometric', 'schematic']);

function sanitizeGeneratedSvgServer(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const match = /<svg[\s\S]*?<\/svg>/i.exec(cleaned);
  if (!match) return null;
  let svg = match[0];
  if (svg.length > MAX_SVG_OUT_LEN) return null;
  // Strip executable/embedding/external elements defensively on the server too
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(?:iframe|object|embed|image|style|link|meta)\b[\s\S]*?(?:\/>|<\/(?:iframe|object|embed|image|style|link|meta)>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/url\s*\(\s*['"]?(?!#)[^)]+\)/gi, 'none');
  if (!/^<svg\b/i.test(svg) || !/<\/svg>$/i.test(svg)) return null;
  return svg;
}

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

  let body: { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown; style?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > MAX_BASE64_LEN + 8192) {
      return new Response(JSON.stringify({ ok: false, error: 'Payload muito grande (máx. 3 MB).' }), {
        status: 413,
        headers
      });
    }
    body = JSON.parse(raw) as { mimeType?: unknown; dataBase64?: unknown; mode?: unknown; text?: unknown; style?: unknown };
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), {
      status: 400,
      headers
    });
  }

  const mode =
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
    const hasRefImg = typeof body.mimeType === 'string' && typeof body.dataBase64 === 'string' && body.dataBase64.length > 0;
    if (userPrompt.length < 3 && !hasRefImg) {
      return new Response(JSON.stringify({ ok: false, error: 'Descreva o ícone ou envie uma imagem de referência.' }), {
        status: 400,
        headers
      });
    }
    if (userPrompt.length > MAX_SVG_PROMPT_LEN) {
      return new Response(JSON.stringify({ ok: false, error: `Descrição muito longa (máx. ${MAX_SVG_PROMPT_LEN} caracteres).` }), {
        status: 400,
        headers
      });
    }
    const styleKey = typeof body.style === 'string' && VALID_SVG_STYLES.has(body.style) ? body.style : 'flat';
    const styleDesc =
      styleKey === 'lineart'
        ? 'clean crisp monochrome scientific line-art vector icon (slate #0f172a strokes, stroke-width 2, transparent/white fills, rounded caps/joins)'
        : styleKey === 'isometric'
        ? 'clean 2.5D isometric flat scientific illustration with soft teal/slate/blue shading facets and crisp outlines'
        : styleKey === 'schematic'
        ? 'minimalist textbook schematic diagram icon with geometric primitives, clean labels only if needed, and high contrast'
        : 'clean modern BioRender-inspired flat scientific vector icon with smooth shapes, soft harmonious teal/sky/amber/slate palette, subtle dark outlines (#1e293b, stroke-width 1.6), and crisp geometric highlights';

    const svgPrompt = [
      'You are an expert scientific vector illustrator (BioRender / textbook quality).',
      `Create a single, clean, publication-ready standalone SVG icon in the style of: ${styleDesc}.`,
      userPrompt ? `Subject: ${userPrompt}` : 'Subject: recreate the main scientific object/equipment shown in the reference image as a clean vector icon.',
      'STRICT RULES:',
      '- Use exactly xmlns="http://www.w3.org/2000/svg" and viewBox="0 0 120 120" with balanced padding (fit cleanly inside x:14..106, y:14..106).',
      '- GEOMETRY & PROPORTIONS: Draw accurate, symmetrical scientific shapes (e.g., conical triangular body for Erlenmeyer/Kitasato flasks with smooth continuous transition from neck to body; never put flat wide shoulders sticking out past the neck, never let lines/dashes protrude outside the vessel walls).',
      '- NO GLOBAL STROKE ON <g>: Put stroke attributes explicitly only on elements that should be outlined. Highlights, bubbles, shadows, and liquid fills MUST have stroke="none" so they never look like dark-outlined dots/bullseyes.',
      '- Use <clipPath> whenever placing liquid, menisci, shading, or internal details inside a flask, cylinder, filter, or cell.',
      '- Keep it crisp and minimal (8 to 20 clean vector primitives). Spell scientific terms accurately (e.g., "Kitasato", not "Kitazato").',
      '- Use ONLY pure vector primitives (<path>, <circle>, <ellipse>, <rect>, <polygon>, <polyline>, <line>, <g>, <defs>, <linearGradient>, <stop>, <clipPath>).',
      '- Do NOT include <script>, <foreignObject>, <image>, <style>, external URLs, comments, or event handlers.',
      '- Return ONLY valid JSON: {"title":"short accurate name","svg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 120 120\\">...</svg>"}'
    ].join('\n');

    requestParts = [{ text: svgPrompt }];
    if (hasRefImg) {
      const mimeType = (body.mimeType as string).toLowerCase();
      const dataBase64 = (body.dataBase64 as string).replace(/\s+/g, '');
      if (!ALLOWED_MIMES.has(mimeType)) {
        return new Response(JSON.stringify({ ok: false, error: 'Formato de referência inválido (use PNG/JPG/WebP).' }), {
          status: 400,
          headers
        });
      }
      if (dataBase64.length > MAX_BASE64_LEN || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
        return new Response(JSON.stringify({ ok: false, error: 'Imagem de referência inválida.' }), {
          status: 400,
          headers
        });
      }
      requestParts.push({ inline_data: { mime_type: mimeType, data: dataBase64 } });
    }
  } else if (mode === 'text') {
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
      temperature: mode === 'svg' ? 0.15 : 0.1,
      maxOutputTokens: mode === 'svg' ? 2048 : 4096
    }
  });

  const totalBudgetMs = 24_000;
  const deadline = Date.now() + totalBudgetMs;
  const perModelCapMs = mode === 'svg' ? 10_000 : 12_000;

  try {
    let lastStatus = 0;
    let payload: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    } | null = null;

    for (const model of modelCandidates) {
      const remaining = deadline - Date.now();
      if (remaining < 2_500) break;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      try {
        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: requestBody,
          signal: AbortSignal.timeout(Math.min(perModelCapMs, remaining))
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
      const genericMsg =
        mode === 'svg'
          ? 'Não foi possível gerar o SVG agora (serviço temporariamente sobrecarregado). Tente novamente ou use a aba Vetorizar (0 MB local).'
          : mode === 'visual'
          ? 'Não foi possível identificar a imagem agora. Tente novamente ou use a busca local SigLIP.'
          : mode === 'text'
          ? 'Não foi possível estruturar o texto agora. Tente novamente ou use o modo local (0 MB).'
          : 'Não foi possível analisar o diagrama agora. Tente novamente ou use o OCR local.';
      return new Response(
        JSON.stringify({
          ok: false,
          code,
          upstreamStatus: lastStatus,
          error:
            code === 'AUTH_ERROR'
              ? 'Chave GEMINI_API_KEY recusada pelo Google (verifique se ela é válida e não foi revogada).'
              : code === 'RATE_LIMIT'
              ? 'Limite temporário da API gratuita atingido. Tente em instantes.'
              : genericMsg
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

    if (mode === 'svg') {
      let title = 'AI Icon';
      let svgCandidate = rawText;
      try {
        const parsedSvg = JSON.parse(rawText) as { title?: unknown; svg?: unknown };
        if (typeof parsedSvg.title === 'string') title = sanitizeText(parsedSvg.title, 48) || title;
        if (typeof parsedSvg.svg === 'string') svgCandidate = parsedSvg.svg;
      } catch {
        // Fallback: model may have emitted raw <svg>...</svg> directly
      }
      const safeSvg = sanitizeGeneratedSvgServer(svgCandidate);
      if (!safeSvg) {
        return new Response(
          JSON.stringify({ ok: false, code: 'INVALID_SVG', error: 'A IA não retornou um SVG válido. Tente simplificar o pedido.' }),
          { status: 502, headers }
        );
      }
      return new Response(JSON.stringify({ ok: true, title, svg: safeSvg }), { status: 200, headers });
    }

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
    const catchMsg =
      mode === 'svg'
        ? 'Erro ao processar o SVG retornado pela IA. Tente novamente ou use a aba Vetorizar (0 MB local).'
        : 'Erro ao processar a resposta da IA. Use o modo local como alternativa.';
    return new Response(
      JSON.stringify({ ok: false, error: catchMsg }),
      { status: 502, headers }
    );
  }
}
