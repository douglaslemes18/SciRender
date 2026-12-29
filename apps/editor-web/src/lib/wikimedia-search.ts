import type { CatalogItem } from '@scifig/editor-core';

interface WikimediaPage {
  pageid: number;
  title: string;
  imageinfo?: Array<{
    url?: string;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: {
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
      ObjectName?: { value?: string };
      ImageDescription?: { value?: string };
    };
  }>;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Free, zero-API-key, CORS-enabled search against Wikimedia Commons for public
 * scientific SVG diagrams & illustrations (`origin=*`).
 * Every returned SVG is routed through `/api/catalog/proxy-svg` and sanitized
 * client-side before insertion onto the SciRender canvas.
 */
export async function searchWikimediaScientificSvgs(
  query: string,
  limit = 8
): Promise<CatalogItem[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const searchExpr = `filetype:svg ${cleaned}`;
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query` +
    `&generator=search&gsrnamespace=6&gsrlimit=${Math.min(16, Math.max(1, limit))}` +
    `&gsrsearch=${encodeURIComponent(searchExpr)}` +
    `&prop=imageinfo&iiprop=url|mime|extmetadata&format=json&origin=*`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(8_000)
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    query?: { pages?: Record<string, WikimediaPage> };
  };
  const pages = Object.values(data.query?.pages ?? {});
  const items: CatalogItem[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info?.url || !info.url.toLowerCase().endsWith('.svg')) continue;
    const rawTitle = page.title.replace(/^File:/i, '').replace(/\.svg$/i, '').replace(/_/g, ' ').trim();
    const meta = info.extmetadata ?? {};
    const licenseRaw = stripHtml(meta.LicenseShortName?.value ?? 'CC-BY-SA');
    const license = licenseRaw || 'CC-BY-SA';
    const shareAlike = /by-sa|sharealike|gfdl|gpl/i.test(license);
    const authorRaw = stripHtml(meta.Artist?.value ?? 'Wikimedia Commons');
    const author = authorRaw.slice(0, 60) || 'Wikimedia Commons';
    const proxyUrl = `/api/catalog/proxy-svg?url=${encodeURIComponent(info.url)}`;

    items.push({
      id: `wikimedia_${page.pageid}`,
      hash: `wiki_${page.pageid}`,
      titleEn: rawTitle,
      titlePt: rawTitle,
      tagsEn: rawTitle.toLowerCase().split(/\s+/).slice(0, 8),
      tagsPt: rawTitle.toLowerCase().split(/\s+/).slice(0, 8),
      categoryPath: ['Wikimedia Commons', 'Public SVG'],
      thumbnailUrl: proxyUrl,
      svgUrl: proxyUrl,
      extractedColors: [],
      source: 'wikimedia',
      author,
      license,
      sourceUrl: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
      shareAlike,
      format: 'svg',
      cached: false
    });
  }

  return items.slice(0, limit);
}
