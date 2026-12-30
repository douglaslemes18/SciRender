/**
 * Shared scientific AI prompt builders, JSON output validators, SVG sanitizer,
 * and secret redaction helpers.
 *
 * Pure TypeScript with zero DOM/Node dependencies so BOTH the browser client
 * (BYOK direct calls) and Cloudflare Pages Functions (`/api/ai/*`) share the
 * exact same security boundaries and schemas.
 */

export type AiMode = 'diagram' | 'visual' | 'text' | 'svg';
export type SvgStyleId = 'flat' | 'lineart' | 'isometric' | 'schematic';
export type AiCategoryHint = 'instrument' | 'cell' | 'molecule' | 'assay' | 'organism' | 'general';
export type AiEdgeKind = 'activate' | 'inhibit' | 'convert' | 'process';

export interface DiagramNodeOut {
  label: string;
  search: string;
  categoryHint?: AiCategoryHint;
  /** Short concrete visual icon prompt in English for batch SVG generation fallback. */
  svgPrompt?: string;
}

export interface DiagramEdgeOut {
  from: number;
  to: number;
  label?: string;
  kind?: AiEdgeKind;
}

export interface AiParsedResult {
  nodes?: DiagramNodeOut[];
  edges?: DiagramEdgeOut[];
  title?: string;
  svg?: string;
}

export const AI_LIMITS = {
  maxTextLen: 4000,
  maxSvgPromptLen: 500,
  maxSvgOutLen: 64 * 1024,
  maxBase64Len: 4 * 1024 * 1024,
  maxDiagramNodes: 20,
  maxDiagramEdges: 32,
  maxTextNodes: 10,
  maxTextEdges: 18
} as const;

export const AI_ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_CAT_HINTS = new Set<string>(['instrument', 'cell', 'molecule', 'assay', 'organism', 'general']);
const VALID_EDGE_KINDS = new Set<string>(['activate', 'inhibit', 'convert', 'process']);
export const VALID_SVG_STYLES = new Set<string>(['flat', 'lineart', 'isometric', 'schematic']);

export function sanitizeAiText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Normalizes a label into a single clean keyword (used when `keywordMode` is active).
 * Strips leading numbering/bullets and trailing punctuation while preserving accents.
 */
export function normalizeSingleKeyword(raw: string, maxLen = 24): string {
  const cleaned = sanitizeAiText(raw, 80)
    .replace(/^\d+[.)\s-]+/, '')
    .replace(/^[-•*–—]+\s*/, '')
    .trim();
  if (!cleaned) return '';
  const firstToken = cleaned.split(/[\s,;/→>]+/)[0] ?? '';
  return firstToken.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿ0-9+-]+$/g, '').slice(0, maxLen);
}

/**
 * Strips any executable, embedding, styling, event-handler, or external-reference
 * constructs from an AI-generated SVG string. Always pair with client-side
 * DOMPurify (`sanitizeSvgClient`) and `<img>` rendering (never `dangerouslySetInnerHTML`).
 */
export function sanitizeGeneratedSvg(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const match = /<svg[\s\S]*?<\/svg>/i.exec(cleaned);
  if (!match) return null;
  let svg = match[0];
  if (svg.length > AI_LIMITS.maxSvgOutLen) return null;
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(
      /<(?:iframe|object|embed|image|style|link|meta)\b[\s\S]*?(?:\/>|<\/(?:iframe|object|embed|image|style|link|meta)>)/gi,
      ''
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/data\s*:\s*image\/svg\+xml/gi, '')
    .replace(/url\s*\(\s*['"]?(?!#)[^)]+\)/gi, 'none');
  if (!/^<svg\b/i.test(svg) || !/<\/svg>$/i.test(svg)) return null;
  return svg;
}

export function buildAiPrompt(
  mode: AiMode,
  opts?: { text?: string; style?: SvgStyleId | string; hasRefImage?: boolean; keywordMode?: boolean }
): string {
  if (mode === 'svg') {
    const styleKey = typeof opts?.style === 'string' && VALID_SVG_STYLES.has(opts.style) ? opts.style : 'flat';
    const userPrompt = (opts?.text ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();
    const styleDesc =
      styleKey === 'lineart'
        ? 'clean crisp monochrome scientific line-art vector icon (slate #0f172a strokes, stroke-width 2, transparent/white fills, rounded caps/joins)'
        : styleKey === 'isometric'
        ? 'clean 2.5D isometric flat scientific illustration with soft teal/slate/blue shading facets and crisp outlines'
        : styleKey === 'schematic'
        ? 'minimalist textbook schematic diagram icon with geometric primitives, clean labels only if needed, and high contrast'
        : 'clean modern BioRender-inspired flat scientific vector icon with smooth shapes, soft harmonious teal/sky/amber/slate palette, subtle dark outlines (#1e293b, stroke-width 1.6), and crisp geometric highlights';

    return [
      'You are an expert scientific vector illustrator (BioRender / textbook quality).',
      `Create a single, clean, publication-ready standalone SVG icon in the style of: ${styleDesc}.`,
      userPrompt
        ? `Subject: ${userPrompt}`
        : 'Subject: recreate the main scientific object/equipment shown in the reference image as a clean vector icon.',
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
  }

  if (mode === 'text') {
    const cleanedText = (opts?.text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').trim();
    if (opts?.keywordMode) {
      return [
        'Analyze the following scientific experiment/Methods/Abstract text (Portuguese or English) and distill it into a minimal keyword flowchart.',
        'Extract up to 10 essential conceptual/experimental steps in exact causal or chronological order and all directed arrows between them.',
        'STRICT RULES:',
        '- Each node "label" MUST be EXACTLY ONE SINGLE WORD (no articles, no spaces, no multi-word phrases) in the SAME language as the input text (e.g., "Matriz", "Distorção", "Preparo", "Separação", "Compensação", "Exatidão").',
        '- Give "search" as 1-2 CONCRETE English scientific catalog icon keywords (e.g., "flask", "wave", "centrifuge", "column", "scale", "target", "cell", "dna").',
        '- Give "svgPrompt" as a short concrete English visual icon description (5-12 words) depicting that concept as a crisp minimalist scientific icon, in case no catalog SVG matches (e.g., "sample matrix grid inside laboratory vial icon", "curved distorted spectral signal wave icon", "balanced calibration target checkmark icon").',
        '- Classify each node "categoryHint" as one of: instrument, cell, molecule, assay, organism, general.',
        '- Classify each edge "kind" as one of: activate, inhibit, convert, process.',
        'Return ONLY valid JSON matching:',
        '{"nodes":[{"label":"OneWord","search":"concrete english keyword","svgPrompt":"short concrete visual icon description","categoryHint":"general"}],"edges":[{"from":0,"to":1,"kind":"process","label":"short verb"}]}',
        'Use 0-based indices for edges. Max 10 nodes and 18 edges.',
        '',
        'TEXT:',
        cleanedText
      ].join('\n');
    }
    return [
      'Convert the following scientific Methods or Abstract paragraph (Portuguese or English) into a clean, editable scientific figure draft.',
      'Extract up to 10 key entities/steps/reagents/equipment in exact causal/chronological order and all directed relationships between them.',
      'Keep labels short and in the SAME language as the input text. Give "search" as 1-3 English scientific catalog keywords (e.g., "Agilent HPLC", "erlenmeyer flask", "centrifuge", "spectrophotometer", "dna", "nucleus", "cell", "mitochondria", "antibody", "syringe", "mouse").',
      'Also include "svgPrompt": a short concrete English visual icon description (5-12 words) in case no catalog icon matches.',
      'Classify each node "categoryHint" as one of: instrument, cell, molecule, assay, organism, general.',
      'Classify each edge "kind" as one of: activate, inhibit, convert, process.',
      'Return ONLY valid JSON matching:',
      '{"nodes":[{"label":"short label","search":"english icon keyword","svgPrompt":"short concrete visual icon description","categoryHint":"instrument"}],"edges":[{"from":0,"to":1,"kind":"process","label":"short verb"}]}',
      'Use 0-based indices for edges. Max 10 nodes and 18 edges.',
      '',
      'TEXT:',
      cleanedText
    ].join('\n');
  }

  if (mode === 'visual') {
    return [
      'Identify the main scientific equipment, glassware, biological structure, cell, organ, or molecule in this photo or illustration.',
      'Return ONLY valid JSON matching this schema:',
      '{"nodes":[{"label":"exact concise name (e.g. Kitasato / Vacuum Filtration Flask, HPLC System, Buchner Funnel, Erlenmeyer Flask, Mitochondrion)","search":"2-4 short English scientific catalog keywords separated by | (e.g. erlenmeyer | flask | filter | buchner)"}],"edges":[]}',
      'If there are 2-3 plausible closely related matches, return up to 3 items in nodes ordered from most specific to broader.'
    ].join('\n');
  }

  return [
    'Analyze this scientific diagram, flowchart, or hand-drawn sketch.',
    'Extract every distinct node/step/equipment in logical reading order and every directed arrow connecting them.',
    'Return ONLY valid JSON matching this schema:',
    '{"nodes":[{"label":"short clean label","search":"1-2 English scientific catalog keywords like bottle, hplc, column, spectrophotometer, vial, cell, dna, nucleus, computer, centrifuge, syringe"}],"edges":[{"from":0,"to":1,"label":"optional short verb"}]}',
    'Fix obvious typos in labels. Use 0-based indices for edges. Max 20 nodes and 32 edges.'
  ].join('\n');
}

function stripJsonFences(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  // If a reasoning/chat model added prose around the JSON object, extract the outer object safely
  if (!trimmed.startsWith('{')) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

export function parseAndValidateAiJson(
  mode: AiMode,
  rawText: string,
  opts?: { keywordMode?: boolean }
): { ok: true; data: AiParsedResult } | { ok: false; code: string; error: string } {
  const cleaned = stripJsonFences(rawText);

  if (mode === 'svg') {
    let title = 'AI Icon';
    let svgCandidate = rawText;
    try {
      const parsedSvg = JSON.parse(cleaned) as { title?: unknown; svg?: unknown };
      if (typeof parsedSvg.title === 'string') title = sanitizeAiText(parsedSvg.title, 48) || title;
      if (typeof parsedSvg.svg === 'string') svgCandidate = parsedSvg.svg;
    } catch {
      // Fallback: model may have emitted raw <svg>...</svg> directly
    }
    const safeSvg = sanitizeGeneratedSvg(svgCandidate);
    if (!safeSvg) {
      return {
        ok: false,
        code: 'INVALID_SVG',
        error: 'A IA não retornou um SVG válido. Tente simplificar o pedido.'
      };
    }
    return { ok: true, data: { title, svg: safeSvg } };
  }

  let parsed: { nodes?: unknown[]; edges?: unknown[] };
  try {
    parsed = JSON.parse(cleaned) as { nodes?: unknown[]; edges?: unknown[] };
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      error: 'A resposta da IA não veio em JSON válido. Tente novamente ou ajuste o modelo.'
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      code: 'INVALID_JSON',
      error: 'A resposta da IA está malformada.'
    };
  }

  const maxNodes = mode === 'text' ? AI_LIMITS.maxTextNodes : AI_LIMITS.maxDiagramNodes;
  const maxEdges = mode === 'text' ? AI_LIMITS.maxTextEdges : AI_LIMITS.maxDiagramEdges;

  const nodes: DiagramNodeOut[] = [];
  for (const item of (Array.isArray(parsed.nodes) ? parsed.nodes : []).slice(0, maxNodes)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { label?: unknown; search?: unknown; categoryHint?: unknown; svgPrompt?: unknown };
    const rawLabel = sanitizeAiText(obj.label, 64);
    const label = mode === 'text' && opts?.keywordMode ? normalizeSingleKeyword(rawLabel) || rawLabel : rawLabel;
    const search = sanitizeAiText(obj.search, 64) || label;
    const svgPrompt = sanitizeAiText(obj.svgPrompt, 160);
    const cat =
      typeof obj.categoryHint === 'string' && VALID_CAT_HINTS.has(obj.categoryHint)
        ? (obj.categoryHint as AiCategoryHint)
        : undefined;
    if (label.length >= 1) {
      const node: DiagramNodeOut = { label, search };
      if (cat) node.categoryHint = cat;
      if (svgPrompt) node.svgPrompt = svgPrompt;
      nodes.push(node);
    }
  }

  const edges: DiagramEdgeOut[] = [];
  for (const item of (Array.isArray(parsed.edges) ? parsed.edges : []).slice(0, maxEdges)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { from?: unknown; to?: unknown; label?: unknown; kind?: unknown };
    const from = Number(obj.from);
    const to = Number(obj.to);
    if (
      Number.isInteger(from) &&
      Number.isInteger(to) &&
      from >= 0 &&
      to >= 0 &&
      from < nodes.length &&
      to < nodes.length &&
      from !== to
    ) {
      const edgeLabel = sanitizeAiText(obj.label, 32);
      const kind =
        typeof obj.kind === 'string' && VALID_EDGE_KINDS.has(obj.kind)
          ? (obj.kind as AiEdgeKind)
          : undefined;
      const outEdge: DiagramEdgeOut = { from, to };
      if (edgeLabel) outEdge.label = edgeLabel;
      if (kind) outEdge.kind = kind;
      edges.push(outEdge);
    }
  }

  return { ok: true, data: { nodes, edges } };
}

export function getModeErrorFallback(mode: AiMode, en = false): string {
  if (mode === 'svg') {
    return en
      ? 'Could not generate SVG right now. Try again or use the local Vectorize tab (0 MB).'
      : 'Não foi possível gerar o SVG agora (serviço temporariamente sobrecarregado). Tente novamente ou use a aba Vetorizar (0 MB local).';
  }
  if (mode === 'visual') {
    return en
      ? 'Could not identify the image right now. Try again or use local SigLIP search.'
      : 'Não foi possível identificar a imagem agora. Tente novamente ou use a busca local SigLIP.';
  }
  if (mode === 'text') {
    return en
      ? 'Could not structure the text right now. Try again or use the local parser (0 MB).'
      : 'Não foi possível estruturar o texto agora. Tente novamente ou use o modo local (0 MB).';
  }
  return en
    ? 'Could not analyze the diagram right now. Try again or use local OCR.'
    : 'Não foi possível analisar o diagrama agora. Tente novamente ou use o OCR local.';
}

/**
 * Defense-in-depth redactor ensuring a user's API key (or common key patterns)
 * can never appear in UI error messages, logs, toasts, or debug strings.
 */
export function redactSecret(message: string, secret?: string | null): string {
  let out = String(message ?? '');
  const trimmed = secret?.trim() ?? '';
  if (trimmed.length >= 6) {
    out = out.split(trimmed).join('[REDACTED]');
    const enc = encodeURIComponent(trimmed);
    if (enc !== trimmed) out = out.split(enc).join('[REDACTED]');
  }
  out = out
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9._-]{12,}/g, 'sk-[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]{16,}/g, 'AIza[REDACTED]')
    .replace(/\bAQ\.[A-Za-z0-9._-]{12,}/g, 'AQ.[REDACTED]');
  return out;
}
