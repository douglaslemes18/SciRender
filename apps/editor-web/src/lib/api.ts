/**
 * Resolves the Catalog API base URL:
 * - If VITE_CATALOG_API_URL is set, use it.
 * - In local Vite dev (`import.meta.env.DEV`), default to the local catalog-api on port 4321.
 * - In production builds (single-port local server OR Cloudflare Pages), use same-origin ('').
 */
export const CATALOG_API_BASE =
  (import.meta.env['VITE_CATALOG_API_URL'] as string | undefined) ??
  (import.meta.env.DEV ? 'http://127.0.0.1:4321' : '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${CATALOG_API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}
