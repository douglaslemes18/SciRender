import { SceneGraphSchema, type SceneGraph } from '@scifig/editor-core';
import { apiUrl } from './api.js';

const SHARE_HASH_PREFIX = '#fig=';
export const SHARE_URL_SOFT_LIMIT = 24_000;
export const SHARE_HASH_HARD_LIMIT = 256 * 1024; // 256 KB max URL hash input
export const SHARE_DECOMPRESSED_MAX_BYTES = 8 * 1024 * 1024; // 8 MB bomb guard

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

/**
 * Encodes a SceneGraph into a URL hash fragment (`#fig=z.<base64url>`) entirely client-side.
 * Nothing is sent to any server.
 */
export async function encodeSceneToShareHash(doc: SceneGraph): Promise<{
  hash: string;
  rawBytes: number;
  compressedBytes: number;
  codec: 'deflate-raw' | 'raw';
}> {
  const json = JSON.stringify(doc);
  const raw = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await compressDeflateRaw(raw);
      return {
        hash: `${SHARE_HASH_PREFIX}z.${bytesToBase64Url(compressed)}`,
        rawBytes: raw.byteLength,
        compressedBytes: compressed.byteLength,
        codec: 'deflate-raw',
      };
    } catch {
      // fall through to uncompressed base64url
    }
  }
  return {
    hash: `${SHARE_HASH_PREFIX}r.${bytesToBase64Url(raw)}`,
    rawBytes: raw.byteLength,
    compressedBytes: raw.byteLength,
    codec: 'raw',
  };
}

/**
 * Decodes and validates a SceneGraph from a `#fig=...` URL hash fragment.
 * Returns null if the hash is missing, corrupted, or fails schema validation.
 */
export async function decodeSceneFromShareHash(hash: string): Promise<SceneGraph | null> {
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
    const validated = SceneGraphSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export async function buildShareUrl(doc: SceneGraph, baseUrl?: string): Promise<{
  url: string;
  hash: string;
  rawBytes: number;
  compressedBytes: number;
  ratioPct: number;
  tooLong: boolean;
}> {
  const { hash, rawBytes, compressedBytes } = await encodeSceneToShareHash(doc);
  const base =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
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
  };
}

/**
 * Creates a compact short link (`https://scirender.pages.dev/s/x7K2p9`) via
 * Cloudflare Pages KV (`POST /api/share`). Falls back cleanly if not configured.
 */
export async function createShortShareUrl(doc: SceneGraph): Promise<
  | { ok: true; id: string; url: string; expiresInDays: number }
  | { ok: false; configured?: boolean; error: string }
> {
  try {
    const res = await fetch(apiUrl('/api/share'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc })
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
      expiresInDays: data.expiresInDays ?? 90
    };
  } catch {
    return {
      ok: false,
      error: 'Erro de rede ao criar link curto. Use o link privado sem servidor (#fig=).'
    };
  }
}

/**
 * Loads and validates a shared SceneGraph from `/api/share/:id`.
 */
export async function fetchSharedSceneById(id: string): Promise<SceneGraph | null> {
  if (!/^[A-Za-z0-9_-]{6,12}$/.test(id)) return null;
  try {
    const res = await fetch(apiUrl(`/api/share/${encodeURIComponent(id)}`));
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; doc?: unknown };
    if (!data.ok || !data.doc) return null;
    const validated = SceneGraphSchema.safeParse(data.doc);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}
