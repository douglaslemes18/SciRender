/**
 * Pure, zero-dependency, 0-MB local OCR-to-Diagram helpers:
 * 1) Lightweight pixel-line detector connecting OCR bounding boxes (finds real drawn arrows!)
 * 2) Spatial block ordering & `ScientificDraftPlan` builder for direct insertion via `insertDraftFromText`.
 */

import type { DraftEntity, DraftRelation, ScientificDraftPlan } from '@scifig/editor-core';
import type { OcrWordBlock } from './ocr-client.js';

export interface DetectedOcrEdge {
  fromIdx: number;
  toIdx: number;
  /** Fraction (0..1) of corridor steps containing dark ink pixels. */
  strength: number;
  source: 'pixels' | 'sequential';
}

export type OcrArrowMode = 'auto' | 'sequential' | 'none';
export type OcrInsertMode = 'icons' | 'boxes' | 'text';

function boxCenter(b: OcrWordBlock['bbox']): { x: number; y: number } {
  return { x: (b.x0 + b.x1) * 0.5, y: (b.y0 + b.y1) * 0.5 };
}

/** Projects the closest point on the perimeter of box `b` facing target point `(tx, ty)`. */
function facingEdgePoint(b: OcrWordBlock['bbox'], tx: number, ty: number): { x: number; y: number } {
  const c = boxCenter(b);
  const dx = tx - c.x;
  const dy = ty - c.y;
  const hw = Math.max(2, (b.x1 - b.x0) * 0.5);
  const hh = Math.max(2, (b.y1 - b.y0) * 0.5);
  if (Math.abs(dx) * hh >= Math.abs(dy) * hw) {
    return { x: c.x + Math.sign(dx || 1) * (hw + 2), y: c.y };
  }
  return { x: c.x, y: c.y + Math.sign(dy || 1) * (hh + 2) };
}

/**
 * Pure pixel-buffer arrow/line detector between OCR bounding boxes (unit-testable, no DOM required).
 * Samples narrow straight corridors (center + ±2 offset lanes) between facing box edges and checks
 * dark-ink continuity while ignoring pixels inside any OCR text box.
 */
export function detectEdgesFromGrayBuffer(
  gray: Uint8Array,
  bufW: number,
  bufH: number,
  origW: number,
  origH: number,
  blocks: readonly OcrWordBlock[],
  inkThreshold = 175
): DetectedOcrEdge[] {
  if (blocks.length < 2 || bufW <= 0 || bufH <= 0) return [];
  const sx = bufW / Math.max(1, origW);
  const sy = bufH / Math.max(1, origH);

  // Build adaptive ink threshold from sampled buffer median background luminance
  const samples: number[] = [];
  const step = Math.max(1, Math.floor((bufW * bufH) / 600));
  for (let i = 0; i < bufW * bufH; i += step) samples.push(gray[i] ?? 255);
  samples.sort((a, b) => a - b);
  const bgMed = samples[Math.floor(samples.length * 0.75)] ?? 255;
  const thresh = Math.min(inkThreshold, Math.max(85, bgMed - 42));

  const scaledBoxes = blocks.map((b) => ({
    x0: b.bbox.x0 * sx,
    y0: b.bbox.y0 * sy,
    x1: b.bbox.x1 * sx,
    y1: b.bbox.y1 * sy
  }));

  const isInsideAnyBox = (x: number, y: number, skipA: number, skipB: number) => {
    for (let k = 0; k < scaledBoxes.length; k++) {
      if (k === skipA || k === skipB) continue;
      const box = scaledBoxes[k]!;
      if (x >= box.x0 - 2 && x <= box.x1 + 2 && y >= box.y0 - 2 && y <= box.y1 + 2) return true;
    }
    return false;
  };

  const hasDarkNear = (cx: number, cy: number, radius = 3): boolean => {
    const ix = Math.round(cx);
    const iy = Math.round(cy);
    for (let dy = -radius; dy <= radius; dy++) {
      const py = iy + dy;
      if (py < 0 || py >= bufH) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const px = ix + dx;
        if (px < 0 || px >= bufW) continue;
        if ((gray[py * bufW + px] ?? 255) < thresh) return true;
      }
    }
    return false;
  };

  const edges: DetectedOcrEdge[] = [];
  const maxDist = Math.hypot(bufW, bufH) * 0.58;

  for (let i = 0; i < scaledBoxes.length; i++) {
    for (let j = i + 1; j < scaledBoxes.length; j++) {
      const bi = scaledBoxes[i]!;
      const bj = scaledBoxes[j]!;
      const ci = boxCenter(bi);
      const cj = boxCenter(bj);
      const pi = facingEdgePoint(bi, cj.x, cj.y);
      const pj = facingEdgePoint(bj, ci.x, ci.y);
      const dist = Math.hypot(pj.x - pi.x, pj.y - pi.y);
      if (dist < 6 || dist > maxDist) continue;

      const steps = Math.max(8, Math.min(40, Math.round(dist / 2.5)));
      let hit = 0;
      let valid = 0;
      let blocked = false;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const x = pi.x + (pj.x - pi.x) * t;
        const y = pi.y + (pj.y - pi.y) * t;
        if (isInsideAnyBox(x, y, i, j)) {
          blocked = true;
          break;
        }
        valid++;
        if (hasDarkNear(x, y, 3)) hit++;
      }
      if (blocked || valid < 4) continue;
      const strength = hit / valid;
      if (strength >= 0.42) {
        // Infer reading direction (left→right, or top→bottom when vertically stacked)
        const dx = cj.x - ci.x;
        const dy = cj.y - ci.y;
        const forward = Math.abs(dx) >= Math.abs(dy) ? dx >= 0 : dy >= 0;
        edges.push({
          fromIdx: forward ? i : j,
          toIdx: forward ? j : i,
          strength,
          source: 'pixels'
        });
      }
    }
  }

  return edges;
}

/** Loads an image data URL into a tiny grayscale canvas and detects drawn connecting lines between OCR boxes. */
export async function detectEdgesBetweenOcrBlocks(
  imageDataUrl: string,
  blocks: readonly OcrWordBlock[]
): Promise<DetectedOcrEdge[]> {
  if (blocks.length < 2 || typeof document === 'undefined') return [];
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = imageDataUrl;
    });
    const origW = Math.max(1, img.naturalWidth || 1);
    const origH = Math.max(1, img.naturalHeight || 1);
    const scale = Math.min(1, 360 / Math.max(origW, origH));
    const bufW = Math.max(16, Math.round(origW * scale));
    const bufH = Math.max(16, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = bufW;
    canvas.height = bufH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, bufW, bufH);
    ctx.drawImage(img, 0, 0, bufW, bufH);
    const rgba = ctx.getImageData(0, 0, bufW, bufH).data;
    const gray = new Uint8Array(bufW * bufH);
    for (let i = 0; i < bufW * bufH; i++) {
      const r = rgba[i * 4] ?? 255;
      const g = rgba[i * 4 + 1] ?? 255;
      const b = rgba[i * 4 + 2] ?? 255;
      gray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
    return detectEdgesFromGrayBuffer(gray, bufW, bufH, origW, origH, blocks);
  } catch {
    return [];
  }
}

/** Strips common Tesseract OCR artifacts (stray pipes, dashes, quotes, leading single-char noise). */
export function cleanOcrLabel(raw: string): string {
  return raw
    .replace(/[|_=~`^[\]{}<>]+/g, ' ')
    .replace(/^[.,;:!?'‘’"“”\-–—\s]+/, '')
    .replace(/[.,;:!?'‘’"“”\-–—\s]+$/, '')
    .replace(/^\s*(?:[A-Za-z]{1,2}\s+)?(?=[A-Z][a-z]{2,})/, '')
    .replace(/\s+(?:[Il|1])\s*$/, '')
    .replace(/^\((.+)\)$/, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const OCR_DOMAIN_SYNONYMS: ReadonlyArray<{ re: RegExp; queries: readonly string[] }> = [
  { re: /\b(solvent|mobile\s*phase|rese[rmn]{1,2}v[ao0i]l?r?|reserv\w*|buffer|tamp[aã]o|fase\s*m[oó]vel)\b/i, queries: ['bottle', 'reagent', 'erlenmeyer', 'flask'] },
  { re: /\b(waste|descarte|lixo|drain)\b/i, queries: ['bottle', 'beaker', 'flask', 'waste'] },
  { re: /\b(pump|bomba|delivery|manager|gradient)\b/i, queries: ['hplc', 'pump', 'Agilent HPLC'] },
  { re: /\b(auto\s*sampler|autosampler|injector|injetor|sample\s*manager)\b/i, queries: ['hplc', 'vial', 'syringe', 'autosampler'] },
  { re: /\b(column|coluna|c18|cartridge)\b/i, queries: ['column', 'hplc column', 'chromatography'] },
  { re: /\b(detector|uv\b|vis\b|dad\b|pda\b|fluoresc|spectrophot|espectro)\b/i, queries: ['spectrophotometer', 'detector', 'uv', 'hplc'] },
  { re: /\b(computer|data|stat(?:io|o)n|pc\b|laptop|monitor|software|chromato?gram|pico)\b/i, queries: ['computer', 'laptop', 'monitor', 'gauss curve'] },
  { re: /\b(centrifug\w*)\b/i, queries: ['centrifuge', 'microcentrifuge'] },
  { re: /\b(microscop\w*|confocal)\b/i, queries: ['microscope'] },
  { re: /\b(filter|filtro|filtrat\w*|seringa|syringe|buchner|kitasato)\b/i, queries: ['filter', 'funnel', 'syringe'] },
  { re: /\b(cell|c[eé]lul\w*|oocyte|embryo|organoid)\b/i, queries: ['cell', 'stem cell'] },
  { re: /\b(dna|rna|mrna|plasmid|gene|nucleic)\b/i, queries: ['dna', 'rna', 'plasmid'] },
  { re: /\b(protein|enzim\w*|enzyme|receptor|kinase|antibody|anticorpo)\b/i, queries: ['protein', 'receptor', 'antibody'] },
  { re: /\b(nucleus|n[uú]cleo)\b/i, queries: ['nucleus'] },
  { re: /\b(mitochondr\w*|mitoc[oô]ndri\w*)\b/i, queries: ['mitochondria'] },
  { re: /\b(pcr|qpcr|thermocycler|termociclador)\b/i, queries: ['pcr', 'thermocycler'] },
  { re: /\b(plate|placa|elisa|microplate|well)\b/i, queries: ['plate', 'microplate'] },
  { re: /\b(blood|sangue|plasma|serum|soro)\b/i, queries: ['blood', 'tube'] },
  { re: /\b(beaker|b[eé]quer|flask|erlenmeyer|vial|tube|tubo|pipett?e|pipeta)\b/i, queries: ['erlenmeyer', 'beaker', 'vial', 'pipette'] }
];

const OCR_NOISE_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'system', 'sistema', 'unit', 'phase', 'manager',
  'delivery', 'mobile', 'data', 'sample', 'staton', 'station', 'pee', 'res', 'auto'
]);

/**
 * Generates a prioritized cascade of search queries from a noisy OCR label
 * so database matching finds real SVGs even when Tesseract produces typos or symbols.
 */
export function buildOcrSearchQueries(raw: string): string[] {
  const cleaned = cleanOcrLabel(raw);
  const queries: string[] = [];
  const push = (q: string) => {
    const t = q.trim();
    if (t.length >= 2 && !queries.includes(t)) queries.push(t);
  };

  if (cleaned.length >= 2) push(cleaned);

  // Domain synonyms (handles HPLC modules, labware, biology & OCR typos like "Resemvol", "Staton")
  for (const rule of OCR_DOMAIN_SYNONYMS) {
    if (rule.re.test(raw) || rule.re.test(cleaned)) {
      for (const q of rule.queries) push(q);
    }
  }

  // Meaningful individual tokens (longest first)
  const words = cleaned
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !OCR_NOISE_WORDS.has(w))
    .sort((a, b) => b.length - a.length);

  for (const w of words.slice(0, 3)) push(w);
  return queries;
}

/** Sorts OCR blocks cleanly into reading order for horizontal or vertical flows. */
export function sortOcrBlocksByLayout(
  blocks: readonly OcrWordBlock[],
  layout: 'horizontal' | 'vertical' | 'snake'
): number[] {
  const indices = blocks.map((_, i) => i);
  if (layout === 'vertical') {
    indices.sort((a, b) => {
      const ca = boxCenter(blocks[a]!.bbox);
      const cb = boxCenter(blocks[b]!.bbox);
      return Math.abs(ca.y - cb.y) > 28 ? ca.y - cb.y : ca.x - cb.x;
    });
  } else {
    indices.sort((a, b) => {
      const ca = boxCenter(blocks[a]!.bbox);
      const cb = boxCenter(blocks[b]!.bbox);
      return Math.abs(ca.x - cb.x) > 28 ? ca.x - cb.x : ca.y - cb.y;
    });
  }
  return indices;
}

/** Builds a canonical `ScientificDraftPlan` from selected OCR blocks and detected/sequential edges. */
export function buildOcrDraftPlan(
  blocks: readonly OcrWordBlock[],
  detectedEdges: readonly DetectedOcrEdge[],
  opts: { layout: 'horizontal' | 'vertical' | 'snake'; arrowMode: OcrArrowMode }
): ScientificDraftPlan {
  const order = sortOcrBlocksByLayout(blocks, opts.layout);
  const idByOrigIdx = new Map<number, string>();
  const entities: DraftEntity[] = order.map((origIdx, pos) => {
    const b = blocks[origIdx]!;
    const id = `ocr_${pos}`;
    idByOrigIdx.set(origIdx, id);
    const label = b.text.trim();
    return {
      id,
      key: `ocr_${pos}`,
      label,
      searchQuery: label,
      categoryHint: 'general'
    };
  });

  const relations: DraftRelation[] = [];
  if (opts.arrowMode === 'auto' && detectedEdges.length > 0) {
    const seen = new Set<string>();
    for (const e of detectedEdges) {
      const fromId = idByOrigIdx.get(e.fromIdx);
      const toId = idByOrigIdx.get(e.toIdx);
      if (!fromId || !toId || fromId === toId) continue;
      const key = `${fromId}->${toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      relations.push({ fromId, toId, kind: 'process', verb: '' });
    }
  } else if (opts.arrowMode === 'sequential' || (opts.arrowMode === 'auto' && detectedEdges.length === 0)) {
    for (let i = 0; i < entities.length - 1; i++) {
      relations.push({
        fromId: entities[i]!.id,
        toId: entities[i + 1]!.id,
        kind: 'process',
        verb: ''
      });
    }
  }

  return { entities, relations };
}
