/**
 * Cloudflare Pages Function: GET /s/:id
 * Short share link redirect (`https://scirender.pages.dev/s/x7K2p9` -> `/?share=x7K2p9`).
 */

const VALID_ID_RE = /^[A-Za-z0-9_-]{6,12}$/;

export async function onRequestGet(context: {
  request: Request;
  params: { id?: string | string[] };
}): Promise<Response> {
  const id = Array.isArray(context.params.id) ? context.params.id[0] ?? '' : context.params.id ?? '';
  const origin = new URL(context.request.url).origin;
  if (!VALID_ID_RE.test(id)) {
    return Response.redirect(`${origin}/editor`, 302);
  }
  return Response.redirect(`${origin}/editor?share=${encodeURIComponent(id)}`, 302);
}
