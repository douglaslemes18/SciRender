/**
 * Offline Precomputed Visual Index Builder for SciRender AI Visual Search.
 *
 * Builds quantized `int8` binary indices stored in `apps/editor-web/public/data/`:
 * - `visual-index-meta.json`   (compact item metadata + per-vector scales + concept IDs)
 * - `visual-index-siglip.bin`  (N × 768 int8 SigLIP image embeddings — real image → icon search!)
 * - `siglip-concepts.bin`      (M × 768 int8 multi-prompt SigLIP concept embeddings — saves ~106 MB in browser!)
 * - `visual-index-struct.bin`  (N × 92  int8 structural fingerprints — instant 0-MB DB validation!)
 *
 * Uses `@huggingface/transformers@3.5.1` and `sharp` (either installed locally or passed via NODE_PATH).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'apps', 'editor-web', 'public', 'data');
const DB_PATH = path.join(ROOT, 'data', 'catalog.db');
const MODEL_ID = 'Xenova/siglip-base-patch16-224';
const STRUCT_DIM = 92;

// Resolve @huggingface/transformers & sharp from optional TOOLS_DIR so repo package.json stays lightweight
const toolsDir = process.env.SIGLIP_TOOLS_DIR;
const req = toolsDir ? createRequire(path.join(toolsDir, 'package.json')) : createRequire(import.meta.url);
const sharp = req('sharp');
const tfMod = await import(
  toolsDir
    ? new URL('file:///' + path.join(toolsDir, 'node_modules', '@huggingface', 'transformers', 'dist', 'transformers.node.mjs').replace(/\\/g, '/')).href
    : '@huggingface/transformers'
);

const { env, AutoProcessor, AutoTokenizer, SiglipVisionModel, SiglipTextModel, RawImage } = tfMod;
env.allowLocalModels = false;

// Load scientific concepts from visual-concepts.ts via tsx-compatible dynamic import or direct import
const { SCIENTIFIC_VISUAL_CONCEPTS } = await import(
  new URL('file:///' + path.join(ROOT, 'apps', 'editor-web', 'src', 'lib', 'visual-concepts.ts').replace(/\\/g, '/')).href
);

function normalizeVec(arr) {
  const out = new Float32Array(arr.length);
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) sumSq += arr[i] * arr[i];
  const norm = Math.sqrt(sumSq) || 1;
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] / norm;
  return out;
}

function averageAndNormalize(vecs) {
  const dim = vecs[0].length;
  const sum = new Float32Array(dim);
  for (const v of vecs) {
    for (let i = 0; i < dim; i++) sum[i] += v[i];
  }
  return normalizeVec(sum);
}

/** Scalar int8 quantization with per-vector float32 scale (>99.95% cosine fidelity). */
function quantizeInt8Batch(vecs, dim) {
  const data = new Int8Array(vecs.length * dim);
  const scales = new Float32Array(vecs.length);
  for (let i = 0; i < vecs.length; i++) {
    const v = vecs[i];
    let maxAbs = 0;
    for (let d = 0; d < dim; d++) {
      const a = Math.abs(v[d]);
      if (a > maxAbs) maxAbs = a;
    }
    const scale = maxAbs > 0 ? maxAbs / 127 : 1;
    scales[i] = scale;
    const inv = 1 / scale;
    const off = i * dim;
    for (let d = 0; d < dim; d++) {
      data[off + d] = Math.max(-127, Math.min(127, Math.round(v[d] * inv)));
    }
  }
  return { data, scales };
}

function float32ToBase64(f32) {
  return Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength).toString('base64');
}

/** Exact replica of `computeStructuralDescriptor` from `visual-descriptor.ts` (92 dims). */
async function computeStructDescriptorFromFile(filePath) {
  const meta = await sharp(filePath).metadata();
  const aspectRatio = Math.max(0.15, Math.min(6, (meta.width || 1) / Math.max(1, meta.height || 1)));

  const SIZE = 64;
  const { data } = await sharp(filePath)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .resize(SIZE, SIZE, { fit: 'contain', background: { r: 255, g: 255, b: 255 } })
    .raw()
    .ensureAlpha()
    .toBuffer({ resolveWithObject: true });

  // Estimate background median color from border pixels
  const bR = [], bG = [], bB = [];
  for (let x = 0; x < SIZE; x += 4) {
    for (const y of [0, SIZE - 1]) {
      const idx = (y * SIZE + x) * 4;
      bR.push(data[idx]); bG.push(data[idx + 1]); bB.push(data[idx + 2]);
    }
  }
  for (let y = 0; y < SIZE; y += 4) {
    for (const x of [0, SIZE - 1]) {
      const idx = (y * SIZE + x) * 4;
      bR.push(data[idx]); bG.push(data[idx + 1]); bB.push(data[idx + 2]);
    }
  }
  const med = (a) => { a.sort((x, y) => x - y); return a[Math.floor(a.length / 2)] ?? 255; };
  const bgR = med(bR), bgG = med(bG), bgB = med(bB);

  // Foreground mask + bounding box
  const lum = new Float32Array(SIZE * SIZE);
  const fg = new Uint8Array(SIZE * SIZE);
  let minX = SIZE, minY = SIZE, maxX = -1, maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = (y * SIZE + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      lum[y * SIZE + x] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      if (dist > 34) {
        fg[y * SIZE + x] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = 0; minY = 0; maxX = SIZE - 1; maxY = SIZE - 1;
  }

  // 1) 64-dim 8×8 occupancy grid inside foreground bbox
  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const grid = new Float32Array(64);
  const counts = new Float32Array(64);
  for (let y = minY; y <= maxY; y++) {
    const gy = Math.min(7, Math.floor(((y - minY) / bh) * 8));
    for (let x = minX; x <= maxX; x++) {
      const gx = Math.min(7, Math.floor(((x - minX) / bw) * 8));
      const gi = gy * 8 + gx;
      const p = y * SIZE + x;
      grid[gi] += fg[p] ? (1 - lum[p] * 0.55) : 0;
      counts[gi] += 1;
    }
  }
  for (let i = 0; i < 64; i++) grid[i] = counts[i] ? grid[i] / counts[i] : 0;
  const gNorm = normalizeVec(grid);

  // 2) 16-dim Sobel edge orientation histogram
  const orient = new Float32Array(16);
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const tl = lum[(y - 1) * SIZE + (x - 1)];
      const tc = lum[(y - 1) * SIZE + x];
      const tr = lum[(y - 1) * SIZE + (x + 1)];
      const ml = lum[y * SIZE + (x - 1)];
      const mr = lum[y * SIZE + (x + 1)];
      const bl = lum[(y + 1) * SIZE + (x - 1)];
      const bc = lum[(y + 1) * SIZE + x];
      const br = lum[(y + 1) * SIZE + (x + 1)];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      if (mag > 0.08) {
        let ang = Math.atan2(gy, gx);
        if (ang < 0) ang += Math.PI;
        const bin = Math.min(15, Math.floor((ang / Math.PI) * 16));
        orient[bin] += mag;
      }
    }
  }
  const oNorm = normalizeVec(orient);

  // 3) 12-dim HSV summary on foreground pixels
  const hsv = new Float32Array(12);
  let fgTotal = 0;
  for (let p = 0; p < SIZE * SIZE; p++) {
    if (!fg[p]) continue;
    const idx = p * 4;
    const r = data[idx] / 255, g = data[idx + 1] / 255, b = data[idx + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const d = mx - mn;
    const s = mx === 0 ? 0 : d / mx;
    const v = mx;
    if (s > 0.16) {
      let h = 0;
      if (d > 0) {
        if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        else if (mx === g) h = ((b - r) / d + 2) / 6;
        else h = ((r - g) / d + 4) / 6;
      }
      const hBin = Math.min(7, Math.floor(h * 8));
      hsv[hBin] += 1;
    }
    hsv[8] += s;
    hsv[9] += v;
    hsv[10] += s < 0.16 ? 1 : 0;
    hsv[11] += v < 0.45 ? 1 : 0;
    fgTotal += 1;
  }
  if (fgTotal > 0) for (let i = 0; i < 12; i++) hsv[i] /= fgTotal;
  const hNorm = normalizeVec(hsv);

  // Fuse weighted to 92-dim normalized vector (matching visual-descriptor.ts balance)
  const fused = new Float32Array(STRUCT_DIM);
  for (let i = 0; i < 64; i++) fused[i] = gNorm[i] * 1.35;
  for (let i = 0; i < 16; i++) fused[64 + i] = oNorm[i] * 1.05;
  for (let i = 0; i < 12; i++) fused[80 + i] = hNorm[i] * 0.45;
  return { vec: normalizeVec(fused), aspectRatio };
}

async function run() {
  console.log(`Loading SigLIP (${MODEL_ID}) q8 models...`);
  const [processor, tokenizer, visionModel, textModel] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID),
    AutoTokenizer.from_pretrained(MODEL_ID),
    SiglipVisionModel.from_pretrained(MODEL_ID, { dtype: 'q8' }),
    SiglipTextModel.from_pretrained(MODEL_ID, { dtype: 'q8' })
  ]);

  // 1) Encode all multi-prompt scientific concepts
  console.log(`Encoding ${SCIENTIFIC_VISUAL_CONCEPTS.length} concepts (multi-prompt ensemble)...`);
  const conceptIds = [];
  const conceptVecs = [];
  for (const c of SCIENTIFIC_VISUAL_CONCEPTS) {
    const phrasings = [c.prompt, ...(c.prompts ?? [])];
    const inputs = tokenizer(phrasings, { padding: 'max_length', truncation: true });
    const out = await textModel(inputs);
    const pool = out.pooler_output ?? out.text_embeds;
    const dims = pool.dims;
    const dim = dims[dims.length - 1];
    const raw = pool.data;
    const perPrompt = [];
    for (let i = 0; i < phrasings.length; i++) {
      perPrompt.push(normalizeVec(raw.subarray(i * dim, (i + 1) * dim)));
    }
    conceptIds.push(c.id);
    conceptVecs.push(averageAndNormalize(perPrompt));
  }
  const DIM = conceptVecs[0].length;
  console.log(`Concept embeddings ready! dim=${DIM}, count=${conceptVecs.length}`);

  // 2) Select all cached illustrated scientific icons from catalog.db
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  const rows = db.prepare(`
    SELECT id, source, title_en, title_pt, cached_thumb_path
    FROM assets
    WHERE source NOT IN ('phylopic','chembl')
      AND cached_thumb_path IS NOT NULL
    ORDER BY
      CASE source
        WHEN 'lab-equipment' THEN 1
        WHEN 'labicons' THEN 2
        WHEN 'scisvg' THEN 3
        WHEN 'wikimedia-sci' THEN 4
        WHEN 'bioicons' THEN 5
        WHEN 'servier' THEN 6
        WHEN 'colony-care' THEN 7
        WHEN 'scidraw' THEN 8
        WHEN 'healthicons' THEN 9
        WHEN 'ghs-safety' THEN 10
        WHEN 'sbol' THEN 11
        WHEN 'reactome' THEN 12
        ELSE 13
      END,
      id
  `).all();
  db.close();

  const validRows = rows.filter((r) => r.cached_thumb_path && existsSync(r.cached_thumb_path));
  console.log(`Indexing ${validRows.length} cached illustrated PNG thumbnails...`);

  const metaItems = [];
  const siglipVecs = [];
  const structVecs = [];
  const start = Date.now();
  let ok = 0;
  let skipped = 0;

  for (let i = 0; i < validRows.length; i++) {
    const r = validRows[i];
    try {
      // Composite onto clean white 224×224 canvas (matches browser rasterizer!)
      const pngBuf = await sharp(r.cached_thumb_path)
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .resize(224, 224, { fit: 'contain', background: { r: 255, g: 255, b: 255 } })
        .png()
        .toBuffer();

      const struct = await computeStructDescriptorFromFile(r.cached_thumb_path);
      const rawImg = await RawImage.fromBlob(new Blob([pngBuf], { type: 'image/png' }));
      const inputs = await processor(rawImg);
      const out = await visionModel(inputs);
      const pool = out.pooler_output ?? out.image_embeds;
      const vec = normalizeVec(pool.data);

      metaItems.push([r.id, r.source, r.title_en, r.title_pt === r.title_en ? '' : r.title_pt, Number(struct.aspectRatio.toFixed(3))]);
      siglipVecs.push(vec);
      structVecs.push(struct.vec);
      ok += 1;
    } catch {
      skipped += 1;
    }

    if ((i + 1) % 100 === 0 || i + 1 === validRows.length) {
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      const rate = (ok / Math.max(0.1, (Date.now() - start) / 1000)).toFixed(1);
      console.log(`  [${i + 1}/${validRows.length}] ok=${ok} skip=${skipped} ${elapsed}s (${rate} img/s)`);
    }
  }

  // 3) Quantize and write compact binary artifacts
  mkdirSync(OUT_DIR, { recursive: true });
  const qImg = quantizeInt8Batch(siglipVecs, DIM);
  const qCon = quantizeInt8Batch(conceptVecs, DIM);
  const qStr = quantizeInt8Batch(structVecs, STRUCT_DIM);

  const meta = {
    version: 1,
    model: MODEL_ID,
    dim: DIM,
    structDim: STRUCT_DIM,
    count: metaItems.length,
    items: metaItems,
    conceptIds,
    siglipScalesB64: float32ToBase64(qImg.scales),
    conceptScalesB64: float32ToBase64(qCon.scales),
    structScalesB64: float32ToBase64(qStr.scales)
  };

  writeFileSync(path.join(OUT_DIR, 'visual-index-meta.json'), JSON.stringify(meta));
  writeFileSync(path.join(OUT_DIR, 'visual-index-siglip.bin'), qImg.data);
  writeFileSync(path.join(OUT_DIR, 'siglip-concepts.bin'), qCon.data);
  writeFileSync(path.join(OUT_DIR, 'visual-index-struct.bin'), qStr.data);

  console.log('DONE! Files written:');
  console.log(`  visual-index-meta.json  : ${(readFileSync(path.join(OUT_DIR, 'visual-index-meta.json')).length / 1024).toFixed(1)} KB`);
  console.log(`  visual-index-siglip.bin : ${(qImg.data.byteLength / 1024).toFixed(1)} KB`);
  console.log(`  siglip-concepts.bin     : ${(qCon.data.byteLength / 1024).toFixed(1)} KB`);
  console.log(`  visual-index-struct.bin : ${(qStr.data.byteLength / 1024).toFixed(1)} KB`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
