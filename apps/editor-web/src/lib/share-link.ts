import { SceneGraphSchema, type SceneGraph } from '@scifig/editor-core';
import { apiUrl } from './api.js';
import { sanitizeSvgClient } from './sanitize-svg.js';

const SHARE_HASH_PREFIX = '#fig=';
export const SHARE_URL_SOFT_LIMIT = 24_000;
export const SHARE_HASH_HARD_LIMIT = 256 * 1024; // 256 KB max URL hash input
export const SHARE_KV_MAX_BYTES = 1024 * 1024; // 1 MB max for Cloudflare KV short link
export const SHARE_DECOMPRESSED_MAX_BYTES = 8 * 1024 * 1024; // 8 MB bomb guard

export interface SharePayload {
  doc: SceneGraph;
  assets: Record<string, string>;
  omittedAssets?: string[];
}

export interface PortableAssetsResult {
  assets: Record<string, string>;
  omittedAssets: string[];
  totalAssetBytes: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function compressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const abPromise = new Response(cs.readable).arrayBuffer();
  const writer = cs.writable.getWriter();
  await writer.write(input as BufferSource);
  await writer.close();
  const ab = await abPromise;
  return new Uint8Array(ab);
}

async function decompressDeflateRaw(input: Uint8Array, maxBytes = SHARE_DECOMPRESSED_MAX_BYTES): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer
    .write(input as BufferSource)
    .then(() => writer.close());
  // Prevent unhandled rejection if reader.cancel() aborts the writable side on overflow
  writePromise.catch(() => {});

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Share payload exceeds maximum allowed size');
        throw new Error('Decompressed share payload exceeds safety limit.');
      }
      chunks.push(value);
    }
    await writePromise;
  } finally {
    try {
      writer.releaseLock();
    } catch {
      // ignore
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function defaultSanitizeSvg(raw: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return raw;
  }
  return sanitizeSvgClient(raw);
}

export function isUserOwnedAssetId(assetId: string, doc: SceneGraph): boolean {
  if (
    assetId.startsWith('upload_') ||
    assetId.startsWith('ai_') ||
    assetId.startsWith('vec_') ||
    assetId.startsWith('paste_')
  ) {
    return true;
  }
  const manifest = doc.assetsManifest?.[assetId];
  return manifest?.source === 'user-upload';
}

function isPortableSvgMarkup(svg: string): boolean {
  const trimmed = svg.trim();
  if (!trimmed.toLowerCase().includes('<svg')) return false;
  // Never share broken ephemeral blob: URLs that won't resolve on another device
  if (/\b(?:href|xlink:href)\s*=\s*["']\s*blob:/i.test(trimmed)) return false;
  return true;
}

/**
 * Collects ONLY the SVG/image assets actually referenced by `icon` nodes in `doc`.
 * Prioritizes non-catalog assets (user uploads, pasted Ctrl+V images, AI-generated SVGs)
 * because catalog icons can be auto-hydrated from the static catalog by the recipient.
 * Never reads localStorage or BYOK keys.
 */
export function collectPortableShareAssets(
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>> = {},
  options?: { includeCatalogAssets?: boolean; maxTotalBytes?: number }
): PortableAssetsResult {
  const includeCatalog = options?.includeCatalogAssets ?? true;
  const maxTotalBytes = options?.maxTotalBytes ?? SHARE_DECOMPRESSED_MAX_BYTES;
  const enc = new TextEncoder();

  const referencedIds = new Set<string>();
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (node && node.type === 'icon' && node.assetId) {
      referencedIds.add(node.assetId);
    }
  }

  const userEntries: Array<{ id: string; svg: string; bytes: number }> = [];
  const catalogEntries: Array<{ id: string; svg: string; bytes: number }> = [];
  const omittedAssets: string[] = [];

  for (const assetId of referencedIds) {
    const raw = svgAssets[assetId];
    if (!raw || !isPortableSvgMarkup(raw)) continue;
    const isUser = isUserOwnedAssetId(assetId, doc);
    if (!isUser && !includeCatalog) {
      omittedAssets.push(assetId);
      continue;
    }
    const bytes = enc.encode(raw).byteLength;
    if (isUser) userEntries.push({ id: assetId, svg: raw, bytes });
    else catalogEntries.push({ id: assetId, svg: raw, bytes });
  }

  // Keep smallest user assets first if hitting budget, then catalog assets
  userEntries.sort((a, b) => a.bytes - b.bytes);
  catalogEntries.sort((a, b) => a.bytes - b.bytes);

  const assets: Record<string, string> = {};
  let totalAssetBytes = 0;

  for (const entry of [...userEntries, ...catalogEntries]) {
    if (totalAssetBytes + entry.bytes > maxTotalBytes) {
      omittedAssets.push(entry.id);
      continue;
    }
    assets[entry.id] = entry.svg;
    totalAssetBytes += entry.bytes;
  }

  return { assets, omittedAssets, totalAssetBytes };
}

function sanitizeIncomingAssets(
  doc: SceneGraph,
  rawAssets: unknown,
  sanitizeFn: (svg: string) => string
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawAssets || typeof rawAssets !== 'object' || Array.isArray(rawAssets)) return out;

  const referencedIds = new Set<string>();
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (node && node.type === 'icon' && node.assetId) {
      referencedIds.add(node.assetId);
    }
  }

  for (const [assetId, val] of Object.entries(rawAssets as Record<string, unknown>)) {
    if (!referencedIds.has(assetId)) continue;
    if (typeof val !== 'string') continue;
    if (!isPortableSvgMarkup(val)) continue;
    try {
      const clean = sanitizeFn(val);
      if (clean && clean.toLowerCase().includes('<svg')) {
        out[assetId] = clean;
      }
    } catch {
      // Skip malformed asset without breaking the rest of the figure
    }
  }
  return out;
}

async function encodePayloadBytes(json: string): Promise<{
  hash: string;
  rawBytes: number;
  compressedBytes: number;
  codec: 'deflate-raw' | 'raw';
}> {
  const raw = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await compressDeflateRaw(raw);
      return {
        hash: `${SHARE_HASH_PREFIX}z.${bytesToBase64Url(compressed)}`,
        rawBytes: raw.byteLength,
        compressedBytes: compressed.byteLength,
        codec: 'deflate-raw'
      };
    } catch {
      // fall through to uncompressed base64url
    }
  }
  return {
    hash: `${SHARE_HASH_PREFIX}r.${bytesToBase64Url(raw)}`,
    rawBytes: raw.byteLength,
    compressedBytes: raw.byteLength,
    codec: 'raw'
  };
}

/**
 * Encodes a SceneGraph AND its referenced portable SVG/image assets into a URL hash
 * fragment (`#fig=z.<base64url>`) entirely client-side.
 *
 * Strategy:
 * 1. Try embedding all referenced assets (uploads, pasted images, AI SVGs, catalog SVGs).
 * 2. If over the safe URL hash hard limit, drop catalog SVGs (recipient auto-hydrates them).
 * 3. If still over the hard limit (e.g. huge pasted PNGs), drop the largest user assets
 *    one-by-one so the rest of the figure always remains valid and shareable, and report `omittedAssets`.
 */
export async function encodeSceneToShareHash(
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>> = {}
): Promise<{
  hash: string;
  rawBytes: number;
  compressedBytes: number;
  codec: 'deflate-raw' | 'raw';
  embeddedAssetsCount: number;
  omittedAssets: string[];
}> {
  const full = collectPortableShareAssets(doc, svgAssets, { includeCatalogAssets: true });
  const makeEnvelope = (assets: Record<string, string>) =>
    Object.keys(assets).length > 0 ? { v: 2 as const, doc, assets } : { v: 2 as const, doc };

  let currentAssets: Record<string, string> = { ...full.assets };
  let omitted = [...full.omittedAssets];
  let encoded = await encodePayloadBytes(JSON.stringify(makeEnvelope(currentAssets)));

  if (encoded.hash.length > SHARE_HASH_HARD_LIMIT && Object.keys(currentAssets).length > 0) {
    // Pass 2: drop catalog SVGs first (recipient can re-fetch from static catalog)
    for (const id of Object.keys(currentAssets)) {
      if (!isUserOwnedAssetId(id, doc)) {
        delete currentAssets[id];
        if (!omitted.includes(id)) omitted.push(id);
      }
    }
    encoded = await encodePayloadBytes(JSON.stringify(makeEnvelope(currentAssets)));
  }

  // Pass 3: if still too large, drop largest remaining assets one by one
  if (encoded.hash.length > SHARE_HASH_HARD_LIMIT && Object.keys(currentAssets).length > 0) {
    const bySizeDesc = Object.entries(currentAssets).sort((a, b) => b[1].length - a[1].length);
    for (const [id] of bySizeDesc) {
      delete currentAssets[id];
      if (!omitted.includes(id)) omitted.push(id);
      encoded = await encodePayloadBytes(JSON.stringify(makeEnvelope(currentAssets)));
      if (encoded.hash.length <= SHARE_HASH_HARD_LIMIT) break;
    }
  }

  return {
    ...encoded,
    embeddedAssetsCount: Object.keys(currentAssets).length,
    omittedAssets: omitted
  };
}

/**
 * Decodes and validates a SceneGraph + portable SVG assets from a `#fig=...` URL hash fragment.
 * Supports both v2 envelope (`{ v: 2, doc, assets }`) and legacy bare `SceneGraph`.
 * Runs client-side SVG sanitization on every hydrated asset.
 */
export async function decodeSharePayloadFromHash(
  hash: string,
  options?: { sanitizeSvg?: (svg: string) => string }
): Promise<SharePayload | null> {
  if (!hash || !hash.startsWith(SHARE_HASH_PREFIX)) return null;
  if (hash.length > SHARE_HASH_HARD_LIMIT) return null;
  const payload = hash.slice(SHARE_HASH_PREFIX.length).trim();
  const dotIdx = payload.indexOf('.');
  if (dotIdx !== 1) return null;
  const codec = payload[0];
  const b64 = payload.slice(2);
  if (!b64) return null;

  try {
    const rawBytes = base64UrlToBytes(b64);
    let jsonBytes: Uint8Array;
    if (codec === 'z') {
      if (typeof DecompressionStream !== 'function') return null;
      jsonBytes = await decompressDeflateRaw(rawBytes);
    } else if (codec === 'r') {
      if (rawBytes.byteLength > SHARE_DECOMPRESSED_MAX_BYTES) return null;
      jsonBytes = rawBytes;
    } else {
      return null;
    }
    const jsonText = new TextDecoder().decode(jsonBytes);
    const parsed = JSON.parse(jsonText) as unknown;
    const sanitizeFn = options?.sanitizeSvg ?? defaultSanitizeSvg;

    // v2 envelope: { v: 2, doc, assets? }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'doc' in parsed) {
      const env = parsed as { doc: unknown; assets?: unknown };
      const validated = SceneGraphSchema.safeParse(env.doc);
      if (!validated.success) return null;
      const assets = sanitizeIncomingAssets(validated.data, env.assets, sanitizeFn);
      return { doc: validated.data, assets };
    }

    // Legacy bare SceneGraph fallback
    const validated = SceneGraphSchema.safeParse(parsed);
    return validated.success ? { doc: validated.data, assets: {} } : null;
  } catch {
    return null;
  }
}

/**
 * Decodes only the SceneGraph from a `#fig=...` URL hash fragment (legacy helper).
 */
export async function decodeSceneFromShareHash(hash: string): Promise<SceneGraph | null> {
  const res = await decodeSharePayloadFromHash(hash);
  return res ? res.doc : null;
}

export async function buildShareUrl(
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>> = {},
  baseUrl?: string
): Promise<{
  url: string;
  hash: string;
  rawBytes: number;
  compressedBytes: number;
  ratioPct: number;
  tooLong: boolean;
  embeddedAssetsCount: number;
  omittedAssets: string[];
}> {
  const { hash, rawBytes, compressedBytes, embeddedAssetsCount, omittedAssets } =
    await encodeSceneToShareHash(doc, svgAssets);
  const base =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}/editor`
      : 'https://scirender.pages.dev/editor');
  const url = `${base}${hash}`;
  const ratioPct = rawBytes > 0 ? Math.max(0, Math.round((1 - compressedBytes / rawBytes) * 100)) : 0;
  return {
    url,
    hash,
    rawBytes,
    compressedBytes,
    ratioPct,
    tooLong: url.length > SHARE_URL_SOFT_LIMIT,
    embeddedAssetsCount,
    omittedAssets
  };
}

/**
 * Creates a compact short link (`https://scirender.pages.dev/s/x7K2p9`) via
 * Cloudflare Pages KV (`POST /api/share`), bundling referenced portable SVG/image assets.
 */
export async function createShortShareUrl(
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>> = {}
): Promise<
  | {
      ok: true;
      id: string;
      url: string;
      expiresInDays: number;
      embeddedAssetsCount: number;
      omittedAssets: string[];
    }
  | { ok: false; configured?: boolean; error: string }
> {
  const docBytes = new TextEncoder().encode(JSON.stringify(doc)).byteLength;
  const budget = Math.max(0, SHARE_KV_MAX_BYTES - docBytes - 16_384);

  // Try including user assets + catalog assets within KV budget; fall back to user-only if tight
  let collected = collectPortableShareAssets(doc, svgAssets, {
    includeCatalogAssets: true,
    maxTotalBytes: budget
  });
  if (collected.omittedAssets.some((id) => isUserOwnedAssetId(id, doc))) {
    collected = collectPortableShareAssets(doc, svgAssets, {
      includeCatalogAssets: false,
      maxTotalBytes: budget
    });
  }

  try {
    const res = await fetch(apiUrl('/api/share'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc,
        ...(Object.keys(collected.assets).length > 0 ? { assets: collected.assets } : {})
      })
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      configured?: boolean;
      id?: string;
      shortUrl?: string;
      expiresInDays?: number;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.shortUrl || !data.id) {
      return {
        ok: false,
        configured: data.configured,
        error: data.error || `HTTP ${res.status}`
      };
    }
    return {
      ok: true,
      id: data.id,
      url: data.shortUrl,
      expiresInDays: data.expiresInDays ?? 90,
      embeddedAssetsCount: Object.keys(collected.assets).length,
      omittedAssets: collected.omittedAssets
    };
  } catch {
    return {
      ok: false,
      error: 'Erro de rede ao criar link curto. Use o link privado sem servidor (#fig=).'
    };
  }
}

/**
 * Loads and validates a shared SceneGraph + portable SVG assets from `/api/share/:id`.
 * Runs client-side SVG sanitization on every hydrated asset.
 */
export async function fetchSharedPayloadById(
  id: string,
  options?: { sanitizeSvg?: (svg: string) => string }
): Promise<SharePayload | null> {
  if (!/^[A-Za-z0-9_-]{6,12}$/.test(id)) return null;
  try {
    const res = await fetch(apiUrl(`/api/share/${encodeURIComponent(id)}`));
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      doc?: unknown;
      assets?: unknown;
    };
    if (!data.ok || !data.doc) return null;
    const validated = SceneGraphSchema.safeParse(data.doc);
    if (!validated.success) return null;
    const sanitizeFn = options?.sanitizeSvg ?? defaultSanitizeSvg;
    const assets = sanitizeIncomingAssets(validated.data, data.assets, sanitizeFn);
    return { doc: validated.data, assets };
  } catch {
    return null;
  }
}

/**
 * Legacy helper returning only the SceneGraph from `/api/share/:id`.
 */
export async function fetchSharedSceneById(id: string): Promise<SceneGraph | null> {
  const res = await fetchSharedPayloadById(id);
  return res ? res.doc : null;
}
