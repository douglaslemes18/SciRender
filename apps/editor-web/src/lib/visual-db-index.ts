/**
 * Precomputed Database-First Visual Index Loader & Vector Search Engine.
 *
 * Loads compact quantized `int8` binary shards from `/data/` lazily on demand:
 * - `visual-index-meta.json` — compact metadata + per-vector scales + concept IDs
 * - `visual-index-siglip.bin` — N × 768 `int8` SigLIP image embeddings (real image → icon search!)
 * - `siglip-concepts.bin` — M × 768 `int8` SigLIP multi-prompt concept embeddings
 *   (saves every user ~106 MB by never downloading `text_model.onnx` in the browser!)
 * - `visual-index-struct.bin` — N × 92 `int8` structural fingerprints (instant 0-MB fallback!)
 */

export interface PrecomputedVisualMeta {
  version: number;
  model: string;
  dim: number;
  structDim: number;
  count: number;
  /** [id, source, titleEn, titlePt, aspectRatio] */
  items: Array<[string, string, string, string, number]>;
  conceptIds: string[];
  /** Float32 scale per item vector for `int8` dequantization (base64 encoded for compact JSON). */
  siglipScalesB64: string;
  /** Float32 scale per concept vector for `int8` dequantization. */
  conceptScalesB64: string;
  /** Float32 scale per item structural vector. */
  structScalesB64: string;
}

export interface PrecomputedVisualIndex {
  model: string;
  dim: number;
  structDim: number;
  count: number;
  items: PrecomputedVisualMeta['items'];
  conceptIds: string[];
  siglipScales: Float32Array;
  conceptScales: Float32Array;
  structScales: Float32Array;
  siglipVecs: Int8Array | null;
  conceptVecs: Int8Array | null;
  structVecs: Int8Array | null;
}

export interface DatabaseVisualHit {
  id: string;
  source: string;
  titleEn: string;
  titlePt: string;
  aspectRatio: number;
  /** Raw cosine similarity (SigLIP: typically 0.15..0.92; Structural: 0.30..0.96). */
  cosine: number;
  /** Normalized 0..1 visual match score. */
  sim: number;
  engine: 'siglip-db' | 'struct-db';
}

export interface ConceptCosineHit {
  id: string;
  cosine: number;
}

function decodeFloat32Base64(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

let metaPromise: Promise<PrecomputedVisualMeta | null> | null = null;
let structIndexPromise: Promise<PrecomputedVisualIndex | null> | null = null;
let siglipIndexPromise: Promise<PrecomputedVisualIndex | null> | null = null;
let cachedIndex: PrecomputedVisualIndex | null = null;

async function fetchMeta(): Promise<PrecomputedVisualMeta | null> {
  if (metaPromise) return metaPromise;
  metaPromise = (async () => {
    try {
      const res = await fetch('/data/visual-index-meta.json');
      if (!res.ok) return null;
      const meta = (await res.json()) as PrecomputedVisualMeta;
      if (!meta || meta.version !== 1 || !Array.isArray(meta.items) || meta.items.length === 0) {
        return null;
      }
      return meta;
    } catch {
      return null;
    }
  })();
  return metaPromise;
}

function ensureContainer(meta: PrecomputedVisualMeta): PrecomputedVisualIndex {
  if (cachedIndex) return cachedIndex;
  cachedIndex = {
    model: meta.model,
    dim: meta.dim,
    structDim: meta.structDim,
    count: meta.count,
    items: meta.items,
    conceptIds: meta.conceptIds,
    siglipScales: decodeFloat32Base64(meta.siglipScalesB64),
    conceptScales: decodeFloat32Base64(meta.conceptScalesB64),
    structScales: decodeFloat32Base64(meta.structScalesB64),
    siglipVecs: null,
    conceptVecs: null,
    structVecs: null
  };
  return cachedIndex;
}

/** Loads the lightweight structural DB index (~145 KB) for instant 0-MB pre-validation. */
export async function loadStructuralVisualIndex(): Promise<PrecomputedVisualIndex | null> {
  if (cachedIndex?.structVecs) return cachedIndex;
  if (structIndexPromise) return structIndexPromise;
  structIndexPromise = (async () => {
    const meta = await fetchMeta();
    if (!meta) return null;
    const container = ensureContainer(meta);
    try {
      const res = await fetch('/data/visual-index-struct.bin');
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      container.structVecs = new Int8Array(buf);
      return container;
    } catch {
      return null;
    }
  })();
  return structIndexPromise;
}

/** Loads the full SigLIP image & concept embedding index (~1.2 MB) lazily. */
export async function loadSiglipVisualIndex(): Promise<PrecomputedVisualIndex | null> {
  if (cachedIndex?.siglipVecs && cachedIndex?.conceptVecs) return cachedIndex;
  if (siglipIndexPromise) return siglipIndexPromise;
  siglipIndexPromise = (async () => {
    const meta = await fetchMeta();
    if (!meta) return null;
    const container = ensureContainer(meta);
    try {
      const [imgRes, txtRes] = await Promise.all([
        fetch('/data/visual-index-siglip.bin'),
        fetch('/data/siglip-concepts.bin')
      ]);
      if (!imgRes.ok) return null;
      container.siglipVecs = new Int8Array(await imgRes.arrayBuffer());
      if (txtRes.ok) {
        container.conceptVecs = new Int8Array(await txtRes.arrayBuffer());
      }
      return container;
    } catch {
      return null;
    }
  })();
  return siglipIndexPromise;
}

/** Fast dot product of query Float32 vector against all quantized int8 SigLIP catalog vectors (< 4 ms). */
export function querySiglipDatabase(
  idx: PrecomputedVisualIndex,
  queryVec: Float32Array | number[],
  topK = 36
): DatabaseVisualHit[] {
  const vecs = idx.siglipVecs;
  if (!vecs || queryVec.length !== idx.dim) return [];
  const dim = idx.dim;
  const count = idx.count;
  const scales = idx.siglipScales;

  const hits: DatabaseVisualHit[] = [];
  for (let i = 0; i < count; i++) {
    const offset = i * dim;
    let dot = 0;
    for (let d = 0; d < dim; d++) {
      dot += (queryVec[d] ?? 0) * (vecs[offset + d] ?? 0);
    }
    const cosine = dot * (scales[i] ?? 0);
    // Empirically calibrated for SigLIP image→icon cosines on 1,571 scientific icons:
    // median unrelated ≈ 0.54, p95 ≈ 0.68, p99 ≈ 0.80, strong match ≥ 0.84.
    const sim = Math.min(1, Math.max(0, (cosine - 0.56) / 0.34));
    const row = idx.items[i]!;
    hits.push({
      id: row[0],
      source: row[1],
      titleEn: row[2],
      titlePt: row[3],
      aspectRatio: row[4],
      cosine,
      sim,
      engine: 'siglip-db'
    });
  }
  hits.sort((a, b) => b.cosine - a.cosine);
  return hits.slice(0, topK);
}

/** Compares query SigLIP image embedding against all precomputed multi-prompt scientific concepts. */
export function querySiglipConcepts(
  idx: PrecomputedVisualIndex,
  queryVec: Float32Array | number[]
): ConceptCosineHit[] {
  const vecs = idx.conceptVecs;
  if (!vecs || queryVec.length !== idx.dim) return [];
  const dim = idx.dim;
  const scales = idx.conceptScales;
  const out: ConceptCosineHit[] = [];
  for (let i = 0; i < idx.conceptIds.length; i++) {
    const offset = i * dim;
    let dot = 0;
    for (let d = 0; d < dim; d++) {
      dot += (queryVec[d] ?? 0) * (vecs[offset + d] ?? 0);
    }
    out.push({
      id: idx.conceptIds[i]!,
      cosine: dot * (scales[i] ?? 0)
    });
  }
  out.sort((a, b) => b.cosine - a.cosine);
  return out;
}

/** Fast structural + aspect-ratio comparison against the precomputed 92-dim DB index (< 3 ms, 0 MB AI). */
export function queryStructuralDatabase(
  idx: PrecomputedVisualIndex,
  queryStructVec: number[],
  queryAspect: number,
  topK = 36
): DatabaseVisualHit[] {
  const vecs = idx.structVecs;
  if (!vecs || queryStructVec.length !== idx.structDim) return [];
  const dim = idx.structDim;
  const count = idx.count;
  const scales = idx.structScales;

  // Build horizontally mirrored version of the 8×8 occupancy grid (first 64 dims)
  const mirrored = queryStructVec.slice();
  if (dim >= 64) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        const a = r * 8 + c;
        const b = r * 8 + (7 - c);
        const tmp = mirrored[a]!;
        mirrored[a] = mirrored[b]!;
        mirrored[b] = tmp;
      }
    }
  }

  const hits: DatabaseVisualHit[] = [];
  for (let i = 0; i < count; i++) {
    const offset = i * dim;
    let dotA = 0;
    let dotB = 0;
    for (let d = 0; d < dim; d++) {
      const v = vecs[offset + d] ?? 0;
      dotA += (queryStructVec[d] ?? 0) * v;
      dotB += (mirrored[d] ?? 0) * v;
    }
    const scale = scales[i] ?? 0;
    const cosine = Math.max(dotA, dotB) * scale;
    const row = idx.items[i]!;
    const aspectDiff = Math.abs(Math.log((queryAspect || 1) / (row[4] || 1)));
    const aspectBonus = Math.max(0, 1 - aspectDiff * 0.55);
    const fused = Math.max(0, cosine) * 0.8 + aspectBonus * 0.2;
    hits.push({
      id: row[0],
      source: row[1],
      titleEn: row[2],
      titlePt: row[3],
      aspectRatio: row[4],
      cosine,
      sim: Math.min(1, Math.max(0, fused)),
      engine: 'struct-db'
    });
  }
  hits.sort((a, b) => b.sim - a.sim);
  return hits.slice(0, topK);
}

/**
 * Votes on which scientific concept matches best by inspecting the titles of the Top-K
 * nearest visual neighbors directly from the database. Used to validate/override noisy guesses!
 */
export function computeDatabaseConsensusTokens(
  hits: readonly DatabaseVisualHit[],
  topN = 10
): Map<string, number> {
  const weights = new Map<string, number>();
  const slice = hits.slice(0, topN);
  for (let i = 0; i < slice.length; i++) {
    const h = slice[i]!;
    // Stronger weight for closer rank AND higher visual similarity
    const w = Math.max(0.1, h.sim) * (1 - (i / Math.max(1, topN)) * 0.55);
    const text = `${h.titleEn} ${h.titlePt}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const seen = new Set<string>();
    for (const tok of text.split(/[^a-z0-9]+/)) {
      if (tok.length < 3 || seen.has(tok)) continue;
      if (/^(the|and|with|for|icon|svg|png|from|left|right|top|view|small|large|red|blue|green|gray|grey|yellow|orange|purple|dark|light|filled|empty)$/.test(tok)) {
        continue;
      }
      seen.add(tok);
      weights.set(tok, (weights.get(tok) ?? 0) + w);
    }
  }
  return weights;
}
