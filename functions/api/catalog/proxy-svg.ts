/**
 * Cloudflare Pages Function: GET /api/catalog/proxy-svg?url=<encoded>
 *
 * Strictly allowlisted CORS proxy for audited open scientific SVG sources
 * (Servier SMART, SciDraw/Zenodo, PhyloPic, ChEMBL, Bioicons, Reactome, etc.).
 * Runs on Cloudflare Pages free tier (100,000 req/day).
 */

const ALLOWED_HOSTS = new Set([
  'raw.githubusercontent.com',
  'github.com',
  'api.phylopic.org',
  'images.phylopic.org',
  'www.ebi.ac.uk',
  'reactome.org',
  'smart.servier.com',
  'zenodo.org',
  'api.zenodo.org',
  'files.zenodo.org',
  'upload.wikimedia.org',
  'bioicons.com',
  'scidraw.io',
  'www.scidraw.io'
]);

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const reqUrl = new URL(context.request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target) {
    return new Response('Missing url parameter', { status: 400, headers: CORS_HEADERS });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return new Response('Invalid URL', { status: 400, headers: CORS_HEADERS });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return new Response('Host not in scientific allowlist', { status: 403, headers: CORS_HEADERS });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: 'follow',
      headers: {
        'User-Agent': 'SciRender/1.0 (Open Scientific Illustration Studio)',
        Accept: 'image/svg+xml, image/png, */*'
      }
    });
    if (!upstream.ok) {
      return new Response(`Upstream HTTP ${upstream.status}`, {
        status: upstream.status,
        headers: CORS_HEADERS
      });
    }

    const body = await upstream.arrayBuffer();
    const rawCt = (upstream.headers.get('content-type') ?? '').toLowerCase();
    const looksLikeSvgPath = /\.svg(\/content)?$/i.test(parsed.pathname);
    let contentType = upstream.headers.get('content-type') || 'image/svg+xml; charset=utf-8';
    if (looksLikeSvgPath || rawCt.includes('text/plain')) {
      const head = new TextDecoder('utf-8').decode(body.slice(0, 256)).trimStart().toLowerCase();
      if (looksLikeSvgPath || head.startsWith('<svg') || head.startsWith('<?xml')) {
        contentType = 'image/svg+xml; charset=utf-8';
      }
    }

    return new Response(body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch {
    return new Response('Upstream fetch failed', { status: 502, headers: CORS_HEADERS });
  }
}
