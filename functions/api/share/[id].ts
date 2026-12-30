/**
 * Cloudflare Pages Function: GET /api/share/:id
 * Fetches a shared SceneGraph JSON from Cloudflare KV (`SHARE_KV`).
 */

interface KvNamespaceBinding {
  get: (key: string) => Promise<string | null>;
}

interface Env {
  SHARE_KV?: KvNamespaceBinding;
}

const VALID_ID_RE = /^[A-Za-z0-9_-]{6,12}$/;

export async function onRequestGet(context: {
  request: Request;
  env: Env;
  params: { id?: string | string[] };
}): Promise<Response> {
  const { env, params } = context;
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=300'
  };

  const id = Array.isArray(params.id) ? params.id[0] ?? '' : params.id ?? '';
  if (!VALID_ID_RE.test(id)) {
    return new Response(JSON.stringify({ ok: false, error: 'Código de compartilhamento inválido.' }), {
      status: 400,
      headers: { ...headers, 'Cache-Control': 'no-store' }
    });
  }

  if (!env.SHARE_KV) {
    return new Response(
      JSON.stringify({ ok: false, configured: false, error: 'Armazenamento SHARE_KV não configurado.' }),
      { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const raw = await env.SHARE_KV.get(id);
    if (!raw) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Link não encontrado ou expirado.' }),
        { status: 404, headers: { ...headers, 'Cache-Control': 'no-store' } }
      );
    }
    const parsed = JSON.parse(raw) as unknown;
    // Support both v2 envelope ({ v: 2, doc, assets? }) and legacy bare SceneGraph records
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'doc' in parsed
    ) {
      const envObj = parsed as { doc: unknown; assets?: Record<string, string> };
      return new Response(
        JSON.stringify({
          ok: true,
          id,
          doc: envObj.doc,
          ...(envObj.assets && typeof envObj.assets === 'object' ? { assets: envObj.assets } : {})
        }),
        { status: 200, headers }
      );
    }
    return new Response(JSON.stringify({ ok: true, id, doc: parsed }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Erro ao ler figura compartilhada.' }), {
      status: 500,
      headers: { ...headers, 'Cache-Control': 'no-store' }
    });
  }
}
