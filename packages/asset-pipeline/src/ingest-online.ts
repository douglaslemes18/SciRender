import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { derivePortugueseTags, humanizeSlug } from './bilingual.js';
import type { CatalogDatabase, StoredAssetRecord } from './database.js';
import { SVG_LIMITS } from './limits.js';
import { normalizeSvg } from './normalize.js';
import { renderSvgThumbnailPng } from './thumbnail.js';

export interface IngestSummary {
  source: string;
  status: string;
  indexed: number;
  cachedSvgs: number;
  failedSvgs: number;
  message: string;
}

export interface IngestOptions {
  prefetchSvgCount?: number;
  concurrency?: number;
  svgStoreDir: string;
  thumbDir: string;
  skipThumbnails?: boolean;
  timeoutMs?: number;
}

const BIOICONS_INDEX_URLS = [
  'https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/icons.json',
  'https://bioicons.com/icons/icons.json'
];

interface BioiconsRawEntry {
  name: string;
  category: string;
  author: string;
  license: string;
  source?: string;
}

function makeStableId(source: string, uniqueKey: string): string {
  const h = createHash('sha1').update(`${source}:${uniqueKey}`).digest('hex').slice(0, 12);
  return `${source}_${h}`;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 15_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'SciFig-AssetPipeline/0.1 (open-science catalog indexer)'
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const cl = Number(res.headers.get('content-length') ?? 0);
    if (Number.isFinite(cl) && cl > SVG_LIMITS.maxBytes * 2) {
      throw new Error(`Response exceeds maximum allowed size (${cl} bytes).`);
    }
    const txt = await res.text();
    if (Buffer.byteLength(txt, 'utf8') > SVG_LIMITS.maxBytes * 2) {
      throw new Error('Response body exceeds maximum allowed size.');
    }
    return txt;
  } finally {
    clearTimeout(timer);
  }
}

export async function cacheNormalizedSvgForRecord(
  db: CatalogDatabase,
  assetId: string,
  remoteSvgUrl: string,
  opts: { svgStoreDir: string; thumbDir: string; skipThumbnails?: boolean; timeoutMs?: number }
): Promise<{ svg: string; thumbPath: string | null }> {
  if (!/^[a-zA-Z0-9._-]+$/.test(assetId)) {
    throw new Error('ID de ativo inválido.');
  }
  mkdirSync(opts.svgStoreDir, { recursive: true });
  mkdirSync(opts.thumbDir, { recursive: true });

  const rawSvg = await fetchTextWithTimeout(remoteSvgUrl, opts.timeoutMs ?? 15_000);
  const normalized = normalizeSvg(rawSvg);

  const svgRoot = resolve(opts.svgStoreDir);
  const svgFile = resolve(svgRoot, `${assetId}.svg`);
  if (!svgFile.startsWith(svgRoot + sep)) {
    throw new Error('Caminho de cache SVG inválido.');
  }
  writeFileSync(svgFile, normalized.svg, 'utf8');

  let thumbPath: string | null = null;
  if (!opts.skipThumbnails) {
    try {
      const thumbRoot = resolve(opts.thumbDir);
      const tf = resolve(thumbRoot, `${assetId}.png`);
      if (tf.startsWith(thumbRoot + sep)) {
        const png = renderSvgThumbnailPng(normalized.svg, 160);
        writeFileSync(tf, png);
        thumbPath = tf;
      }
    } catch {
      thumbPath = null;
    }
  }

  db.markAssetCached(assetId, {
    hash: normalized.hash,
    extractedColors: normalized.extractedColors,
    viewBox: normalized.viewBox,
    cachedSvgPath: svgFile,
    cachedThumbPath: thumbPath
  });

  return { svg: normalized.svg, thumbPath };
}

async function runPool<T>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      if (current !== undefined) {
        await worker(current);
      }
    }
  });
  await Promise.all(runners);
}

/**
 * Online adapter for Bioicons (https://bioicons.com/ - GitHub duerrsimon/bioicons).
 * Indexes the full live icons.json metadata into SQLite FTS5, and optionally prefetches
 * & normalizes the first N real SVGs for immediate benchmark / offline resilience.
 */
export async function ingestBioicons(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  let rawJson = '';
  let lastErr: unknown = null;
  for (const url of BIOICONS_INDEX_URLS) {
    try {
      rawJson = await fetchTextWithTimeout(url, opts.timeoutMs ?? 20_000);
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawJson) {
    const msg = `Falha ao acessar índice online do Bioicons: ${String(lastErr)}`;
    db.updateSourceStatus('bioicons', 'error', msg);
    return { source: 'bioicons', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  const parsed = JSON.parse(rawJson) as unknown;
  if (!Array.isArray(parsed)) {
    const msg = 'Formato inesperado de icons.json do Bioicons.';
    db.updateSourceStatus('bioicons', 'error', msg);
    return { source: 'bioicons', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  const records: StoredAssetRecord[] = [];
  let servierCount = 0;
  for (const entry of parsed as BioiconsRawEntry[]) {
    if (!entry?.name || !entry?.category || !entry?.author || !entry?.license) continue;
    const enc = (s: string) => encodeURIComponent(s.replace(/ /g, '_'));
    const svgPath = `${enc(entry.license)}/${enc(entry.category)}/${enc(entry.author)}/${enc(entry.name)}.svg`;
    const remoteSvgUrl = `https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/${svgPath}`;
    const isServier = entry.author.toLowerCase().includes('servier');
    if (isServier) servierCount += 1;

    const sourceId = isServier ? 'servier' : 'bioicons';
    const titleEn = humanizeSlug(entry.name);
    const { titlePt, tagsPt, categoryPt } = derivePortugueseTags(titleEn, entry.category);
    const tagsEn = [
      ...titleEn.toLowerCase().split(' '),
      ...humanizeSlug(entry.category).toLowerCase().split(' '),
      entry.author.toLowerCase()
    ].filter((t) => t.length > 1);

    const licenseNormalized = entry.license.toUpperCase() === 'CC-0'
      ? 'CC0-1.0'
      : entry.license.toUpperCase() === 'CC-BY-3.0'
      ? 'CC-BY-3.0'
      : entry.license.toUpperCase() === 'CC-BY-4.0'
      ? 'CC-BY-4.0'
      : entry.license;

    const sourceUrl = isServier
      ? 'https://smart.servier.com/'
      : `https://bioicons.com/?icon=${enc(entry.name)}`;

    records.push({
      id: makeStableId(sourceId, `${entry.license}/${entry.category}/${entry.author}/${entry.name}`),
      hash: `pending_${makeStableId(sourceId, entry.name)}`,
      titleEn,
      titlePt,
      tagsEn: Array.from(new Set(tagsEn)),
      tagsPt,
      categoryPath: [categoryPt, humanizeSlug(entry.category)],
      source: sourceId,
      author: isServier ? `${entry.author} (via Bioicons)` : entry.author,
      license: licenseNormalized,
      sourceUrl,
      remoteSvgUrl,
      shareAlike: /by-sa/i.test(licenseNormalized),
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);

  const prefetchTarget = opts.prefetchSvgCount ?? 0;
  let cachedSvgs = 0;
  let failedSvgs = 0;

  if (prefetchTarget > 0) {
    // Pick a diverse spread across categories and sources (including Servier!)
    const picked: StoredAssetRecord[] = [];
    const byCat = new Map<string, StoredAssetRecord[]>();
    for (const r of records) {
      const cat = r.categoryPath[1] ?? 'general';
      const arr = byCat.get(cat) ?? [];
      arr.push(r);
      byCat.set(cat, arr);
    }
    const buckets = Array.from(byCat.values());
    let round = 0;
    while (picked.length < prefetchTarget) {
      let addedAny = false;
      for (const b of buckets) {
        if (round < b.length && picked.length < prefetchTarget) {
          picked.push(b[round]!);
          addedAny = true;
        }
      }
      if (!addedAny) break;
      round += 1;
    }

    await runPool(picked, opts.concurrency ?? 10, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const bioOnly = records.length - servierCount;
  const msg = `Indexados ${bioOnly} ícones Bioicons + ${servierCount} Servier (via Bioicons); ${cachedSvgs} SVGs normalizados em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('bioicons', 'synced', msg);
  db.updateSourceStatus(
    'servier',
    servierCount > 0 ? 'synced-via-bioicons' : 'pending',
    servierCount > 0
      ? `${servierCount} ícones Servier Medical Art (CC-BY) indexados via espelho Bioicons; smart.servier.com não expõe API JSON pública.`
      : 'smart.servier.com não expõe API JSON pública.'
  );

  return { source: 'bioicons', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Checks Reactome Icon Library live metadata availability (https://reactome.org/icon-lib).
 * Records honest status without bypassing site restrictions.
 */
export async function probeOnlineSource(
  db: CatalogDatabase,
  sourceId: 'reactome' | 'bioart' | 'scidraw' | 'biodraws',
  probeUrl: string,
  note: string
): Promise<IngestSummary> {
  try {
    const html = await fetchTextWithTimeout(probeUrl, 12_000);
    // Count SVG links exposed publicly if any
    const svgMatches = html.match(/href\s*=\s*["']([^"']+\.svg)["']/gi) ?? [];
    const status = svgMatches.length > 0 ? 'online-reachable' : 'manual-connector-ready';
    const message = `${note} (HTTP 200; ${svgMatches.length} links .svg diretos detectados na página inicial).`;
    db.updateSourceStatus(sourceId, status, message);
    return { source: sourceId, status, indexed: 0, cachedSvgs: 0, failedSvgs: 0, message };
  } catch (err) {
    const message = `${note} (Verificação online indisponível: ${String(err)}).`;
    db.updateSourceStatus(sourceId, 'unreachable', message);
    return { source: sourceId, status: 'unreachable', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message };
  }
}

/**
 * Seeds the 2 adversarial collision-test fixtures into the database so Scene B
 * exercises real conflicting `id="grad1"` / `.st0` / `<script>` / `onload` / `<foreignObject>`
 * through the exact same normalization + API serving path.
 */
export function seedAdversarialFixtures(
  db: CatalogDatabase,
  opts: { svgStoreDir: string; thumbDir: string; skipThumbnails?: boolean }
): StoredAssetRecord[] {
  mkdirSync(opts.svgStoreDir, { recursive: true });
  mkdirSync(opts.thumbDir, { recursive: true });

  const fixtures: Array<{
    id: string;
    titleEn: string;
    titlePt: string;
    source: string;
    author: string;
    license: string;
    shareAlike: boolean;
    sourceUrl: string;
    rawSvg: string;
  }> = [
    {
      id: 'fixture_conflict_alpha',
      titleEn: 'Conflict Cell Alpha (grad1 + .st0)',
      titlePt: 'Célula Conflito Alfa (grad1 + .st0)',
      source: 'adversarial-fixture',
      author: 'SciFig QA Suite',
      license: 'CC0-1.0',
      shareAlike: false,
      sourceUrl: 'https://bioicons.com/',
      rawSvg: `<svg viewBox="0 0 120 120" width="120" height="120">
        <script>alert("xss-alpha")</script>
        <style>
          .st0 { fill: rgb(37, 99, 235); stroke: #1e3a8a; stroke-width: 4; }
          .st1 { fill: url(#grad1); }
          path.st0 { stroke-width: 5; }
        </style>
        <defs>
          <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#2563eb"/>
            <stop offset="100%" stop-color="#93c5fd"/>
          </linearGradient>
          <clipPath id="clip1"><circle cx="60" cy="60" r="52"/></clipPath>
        </defs>
        <g clip-path="url(#clip1)" onload="alert('bad')">
          <circle class="st1" cx="60" cy="60" r="50"/>
          <path class="st0" d="M32 62 C32 40, 88 40, 88 62 C88 84, 32 84, 32 62 Z"/>
        </g>
        <foreignObject x="0" y="0" width="10" height="10"><div>evil</div></foreignObject>
      </svg>`
    },
    {
      id: 'fixture_conflict_beta',
      titleEn: 'Conflict Cell Beta (grad1 + .st0)',
      titlePt: 'Célula Conflito Beta (grad1 + .st0)',
      source: 'adversarial-fixture',
      author: 'SciFig QA Suite',
      license: 'CC-BY-SA-4.0',
      shareAlike: true,
      sourceUrl: 'https://biodraws.com/',
      rawSvg: `<svg viewBox="0 0 120 120" width="120" height="120">
        <style>
          .st0 { fill: #059669; stroke: #064e3b; stroke-width: 4; }
          .st1 { fill: url(#grad1); }
        </style>
        <defs>
          <linearGradient id="grad1" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#10b981"/>
            <stop offset="100%" stop-color="#a7f3d0"/>
          </linearGradient>
          <clipPath id="clip1"><rect x="8" y="8" width="104" height="104" rx="22"/></clipPath>
        </defs>
        <g clip-path="url(#clip1)">
          <rect class="st1" x="10" y="10" width="100" height="100" rx="20"/>
          <polygon class="st0" points="60,26 92,86 28,86"/>
        </g>
      </svg>`
    }
  ];

  const records: StoredAssetRecord[] = [];
  for (const fx of fixtures) {
    const normalized = normalizeSvg(fx.rawSvg, `fx_${fx.id.slice(-5)}`);
    const svgPath = join(opts.svgStoreDir, `${fx.id}.svg`);
    writeFileSync(svgPath, normalized.svg, 'utf8');

    let thumbPath: string | null = null;
    if (!opts.skipThumbnails) {
      try {
        const png = renderSvgThumbnailPng(normalized.svg, 160);
        const tf = join(opts.thumbDir, `${fx.id}.png`);
        writeFileSync(tf, png);
        thumbPath = tf;
      } catch {
        thumbPath = null;
      }
    }

    records.push({
      id: fx.id,
      hash: normalized.hash,
      titleEn: fx.titleEn,
      titlePt: fx.titlePt,
      tagsEn: ['conflict', 'fixture', 'grad1', 'st0', 'qa'],
      tagsPt: ['conflito', 'teste', 'grad1', 'st0', 'colisao'],
      categoryPath: ['QA', 'Colisão SVG'],
      source: fx.source,
      author: fx.author,
      license: fx.license,
      sourceUrl: fx.sourceUrl,
      remoteSvgUrl: null,
      shareAlike: fx.shareAlike,
      citationDoi: null,
      extractedColors: normalized.extractedColors,
      viewBox: normalized.viewBox,
      format: 'svg',
      cachedSvgPath: svgPath,
      cachedThumbPath: thumbPath
    });
  }

  db.upsertAssets(records);
  return records;
}

interface ZenodoFileEntry {
  key: string;
  links?: { self?: string };
}

interface ZenodoRecord {
  id: number;
  doi?: string;
  doi_url?: string;
  metadata?: {
    title?: string;
    description?: string;
    keywords?: string[];
    creators?: Array<{ name?: string }>;
    license?: { id?: string };
    access_right?: string;
  };
  files?: ZenodoFileEntry[];
}

interface ZenodoResponse {
  hits?: {
    total?: number;
    hits?: ZenodoRecord[];
  };
}

/**
 * Online adapter for SciDraw (https://www.scidraw.io/) via Zenodo public REST API.
 * Every SciDraw drawing is archived on Zenodo with a persistent DOI, CC-BY 4.0 license,
 * and direct open-access SVG file URL.
 */
export async function ingestSciDraw(
  db: CatalogDatabase,
  opts: IngestOptions & { maxPages?: number; pageSize?: number }
): Promise<IngestSummary> {
  const pageSize = opts.pageSize ?? 25;
  const maxPages = opts.maxPages ?? 30;
  const records: StoredAssetRecord[] = [];
  let lastErr: unknown = null;

  for (let page = 1; page <= maxPages; page += 1) {
    const url = `https://zenodo.org/api/records?q=${encodeURIComponent('metadata.description:"scidraw.io"')}&size=${pageSize}&page=${page}&sort=mostrecent`;
    let payload: ZenodoResponse;
    try {
      const raw = await fetchTextWithTimeout(url, opts.timeoutMs ?? 20_000);
      payload = JSON.parse(raw) as ZenodoResponse;
    } catch (err) {
      lastErr = err;
      break;
    }

    const hits = payload.hits?.hits ?? [];
    if (hits.length === 0) break;

    for (const rec of hits) {
      const svgFile = (rec.files ?? []).find((f) => f.key.toLowerCase().endsWith('.svg'));
      if (!svgFile?.links?.self) continue;
      if (rec.metadata?.access_right && rec.metadata.access_right !== 'open') continue;

      const rawTitle = (rec.metadata?.title ?? svgFile.key.replace(/\.svg$/i, '')).trim();
      if (!rawTitle || rawTitle.toLowerCase() === 'scidraw icon') {
        // Fallback to filename when Zenodo title is generic
      }
      const cleanTitle =
        rawTitle.toLowerCase() === 'scidraw icon'
          ? humanizeSlug(svgFile.key.replace(/\.svg$/i, ''))
          : rawTitle;
      const authorRaw = (rec.metadata?.creators ?? [])
        .map((c) => (c.name ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim())
        .filter(Boolean)
        .join('; ');
      const author = authorRaw || 'SciDraw Contributor';
      const rawLicense = (rec.metadata?.license?.id ?? 'cc-by-4.0').toUpperCase();
      const license = rawLicense === 'CC-BY-4.0' ? 'CC-BY-4.0' : rawLicense;
      const { titlePt, tagsPt, categoryPt } = derivePortugueseTags(cleanTitle, 'scidraw');
      const kw = (rec.metadata?.keywords ?? []).map((k) => k.toLowerCase().trim()).filter((k) => k.length > 1);
      const tagsEn = Array.from(
        new Set([...cleanTitle.toLowerCase().split(/\s+/), ...kw, 'scidraw', 'zenodo'].filter((t) => t.length > 1))
      );

      records.push({
        id: makeStableId('scidraw', String(rec.id)),
        hash: `pending_${makeStableId('scidraw', String(rec.id))}`,
        titleEn: cleanTitle,
        titlePt,
        tagsEn,
        tagsPt,
        categoryPath: [categoryPt, 'SciDraw (Zenodo)'],
        source: 'scidraw',
        author,
        license,
        sourceUrl: rec.doi_url ?? `https://zenodo.org/records/${rec.id}`,
        remoteSvgUrl: svgFile.links.self,
        shareAlike: /by-sa/i.test(license),
        citationDoi: rec.doi ?? null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    }

    if (hits.length < pageSize) break;
  }

  if (records.length === 0) {
    const msg = `Falha ao indexar SciDraw via Zenodo API: ${String(lastErr ?? 'nenhum registro SVG encontrado')}`;
    db.updateSourceStatus('scidraw', 'error', msg);
    return { source: 'scidraw', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  db.upsertAssets(records);

  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 0);
  let cachedSvgs = 0;
  let failedSvgs = 0;

  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 6, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} ícones SciDraw (CC-BY-4.0 + DOI) via API pública do Zenodo; ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('scidraw', 'synced', msg);
  return { source: 'scidraw', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

interface ReactomeEntry {
  stId?: string;
  id?: string;
  name?: string;
  iconName?: string;
  iconCategories?: string[];
  iconDesignerName?: string;
  summation?: string;
}

interface ReactomeQueryResponse {
  entries?: ReactomeEntry[];
  results?: Array<{ entries?: ReactomeEntry[] }>;
}

/**
 * Online adapter for Reactome Icon Library (CC-BY-4.0).
 * Combines the official GitHub SVG repository (`reactome/reactome_illustrations/icons/*.svg`)
 * with metadata (names, categories, designers) from `reactome.org/ContentService/search/icon/query`.
 */
export async function ingestReactome(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  let treePaths = new Set<string>();
  try {
    const rawTree = await fetchTextWithTimeout(
      'https://api.github.com/repos/reactome/reactome_illustrations/git/trees/main?recursive=1',
      opts.timeoutMs ?? 20_000
    );
    const parsedTree = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
    for (const item of parsedTree.tree ?? []) {
      if (item.path.startsWith('icons/') && item.path.endsWith('.svg')) {
        treePaths.add(item.path.slice('icons/'.length, -4));
      }
    }
  } catch (err) {
    const msg = `Falha ao ler árvore GitHub do Reactome: ${String(err)}`;
    db.updateSourceStatus('reactome', 'error', msg);
    return { source: 'reactome', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  if (treePaths.size === 0) {
    const msg = 'Nenhum SVG encontrado em reactome/reactome_illustrations/icons.';
    db.updateSourceStatus('reactome', 'error', msg);
    return { source: 'reactome', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  // Fetch human-readable metadata from Reactome ContentService in batches
  const metaById = new Map<string, ReactomeEntry>();
  const batchSize = 200;
  for (let start = 0; start < 3200; start += batchSize) {
    try {
      const url = `https://reactome.org/ContentService/search/icon/query?query=*&types=Icon&cluster=false&StartRow=${start}&rows=${batchSize}`;
      const raw = await fetchTextWithTimeout(url, opts.timeoutMs ?? 15_000);
      const data = JSON.parse(raw) as ReactomeQueryResponse;
      const entries = data.entries ?? data.results?.[0]?.entries ?? [];
      if (entries.length === 0) break;
      for (const e of entries) {
        const key = (e.stId ?? e.id ?? '').trim();
        if (key) metaById.set(key, e);
      }
      if (entries.length < batchSize) break;
    } catch {
      break;
    }
  }

  const records: StoredAssetRecord[] = [];
  for (const stId of treePaths) {
    const meta = metaById.get(stId);
    const cleanName = (meta?.iconName ?? meta?.name ?? stId).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const rawCat = meta?.iconCategories?.[0] ?? 'pathway';
    const { titlePt, tagsPt, categoryPt } = derivePortugueseTags(cleanName, rawCat);
    const tagsEn = Array.from(
      new Set([
        ...cleanName.toLowerCase().split(/\s+/),
        ...(meta?.iconCategories ?? []).map((c) => c.toLowerCase().replace(/_/g, ' ')),
        'reactome',
        stId.toLowerCase()
      ].filter((t) => t.length > 1))
    );

    records.push({
      id: makeStableId('reactome', stId),
      hash: `pending_${makeStableId('reactome', stId)}`,
      titleEn: cleanName || stId,
      titlePt,
      tagsEn,
      tagsPt,
      categoryPath: [categoryPt, humanizeSlug(rawCat)],
      source: 'reactome',
      author: meta?.iconDesignerName ? `${meta.iconDesignerName} (Reactome)` : 'Reactome',
      license: 'CC-BY-4.0',
      sourceUrl: `https://reactome.org/content/detail/${stId}`,
      remoteSvgUrl: `https://raw.githubusercontent.com/reactome/reactome_illustrations/main/icons/${stId}.svg`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);

  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 0);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} ícones oficiais Reactome (CC-BY-4.0) via GitHub + ContentService; ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('reactome', 'synced', msg);
  return { source: 'reactome', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

interface PhyloPicItem {
  _links?: {
    self?: { href?: string; title?: string };
    contributor?: { title?: string };
    generalNode?: { title?: string };
    specificNode?: { title?: string };
    license?: { href?: string };
    vectorFile?: { href?: string };
  };
}

interface PhyloPicResponse {
  build?: number;
  _embedded?: { items?: PhyloPicItem[] };
}

function normalizePhyloPicLicense(href: string | undefined): string {
  if (!href) return 'CC0-1.0';
  if (href.includes('publicdomain/zero/1.0')) return 'CC0-1.0';
  if (href.includes('licenses/by/4.0')) return 'CC-BY-4.0';
  if (href.includes('licenses/by/3.0')) return 'CC-BY-3.0';
  if (href.includes('licenses/by-sa/4.0')) return 'CC-BY-SA-4.0';
  if (href.includes('licenses/by-nc/4.0')) return 'CC-BY-NC-4.0';
  if (href.includes('licenses/by-nc/3.0')) return 'CC-BY-NC-3.0';
  if (href.includes('publicdomain/mark/1.0')) return 'CC0-1.0';
  return 'CC-BY-4.0';
}

/**
 * Online adapter for PhyloPic API v2 (https://www.phylopic.org/).
 * Serves as an open-access vector silhouette library (open alternative for API-less BioDraws).
 */
export async function ingestPhyloPic(
  db: CatalogDatabase,
  opts: IngestOptions & { maxPages?: number; pageSize?: number }
): Promise<IngestSummary> {
  // Discover current build index automatically
  let build = 564;
  try {
    const probe = await fetch('https://api.phylopic.org/images?page=0&pageSize=1', {
      headers: { 'User-Agent': 'SciFig-AssetPipeline/0.1 (open-science catalog indexer)' },
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000)
    });
    const text = await probe.text();
    const parsed = JSON.parse(text) as PhyloPicResponse;
    if (typeof parsed.build === 'number') build = parsed.build;
  } catch {
    // Keep fallback build
  }

  const pageSize = opts.pageSize ?? 50;
  const maxPages = opts.maxPages ?? 6;
  const records: StoredAssetRecord[] = [];
  let lastErr: unknown = null;

  for (let page = 0; page < maxPages; page += 1) {
    const url = `https://api.phylopic.org/images?build=${build}&page=${page}&pageSize=${pageSize}&embed_items=true`;
    let payload: PhyloPicResponse;
    try {
      const raw = await fetchTextWithTimeout(url, opts.timeoutMs ?? 20_000);
      payload = JSON.parse(raw) as PhyloPicResponse;
    } catch (err) {
      lastErr = err;
      break;
    }

    const items = payload._embedded?.items ?? [];
    if (items.length === 0) break;

    for (const item of items) {
      const vectorHref = item._links?.vectorFile?.href;
      const selfHref = item._links?.self?.href ?? '';
      if (!vectorHref) continue;

      const uuidMatch = selfHref.match(/\/images\/([0-9a-f-]+)/i);
      const uuid = uuidMatch?.[1];
      if (!uuid) continue;

      // Filter strictly to open commercial-safe licenses (CC0, CC-BY)
      const license = normalizePhyloPicLicense(item._links?.license?.href);
      if (license.includes('NC')) continue;

      const titleEn = (item._links?.specificNode?.title ?? item._links?.self?.title ?? item._links?.generalNode?.title ?? uuid).trim();
      const generalNode = (item._links?.generalNode?.title ?? '').trim();
      const author = (item._links?.contributor?.title ?? 'PhyloPic Contributor').trim();
      const { titlePt, tagsPt } = derivePortugueseTags(titleEn, 'organisms');
      const tagsEn = Array.from(
        new Set([...titleEn.toLowerCase().split(/\s+/), ...generalNode.toLowerCase().split(/\s+/), 'phylopic', 'silhouette', 'organism'].filter((t) => t.length > 1))
      );

      records.push({
        id: makeStableId('phylopic', uuid),
        hash: `pending_${makeStableId('phylopic', uuid)}`,
        titleEn,
        titlePt,
        tagsEn,
        tagsPt,
        categoryPath: ['Organismos', generalNode || 'Silhuetas'],
        source: 'phylopic',
        author,
        license,
        sourceUrl: `https://www.phylopic.org/images/${uuid}`,
        remoteSvgUrl: vectorHref,
        shareAlike: /by-sa/i.test(license),
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    }

    if (items.length < pageSize) break;
  }

  if (records.length === 0) {
    const msg = `Falha ao indexar PhyloPic v2: ${String(lastErr ?? 'nenhuma silhueta aberta encontrada')}`;
    db.updateSourceStatus('phylopic', 'error', msg);
    return { source: 'phylopic', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  db.upsertAssets(records);

  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 0);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 6, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexadas ${records.length} silhuetas científicas PhyloPic (CC0/CC-BY) via API v2; ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('phylopic', 'synced', msg);
  return { source: 'phylopic', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

interface ChEMBLMolecule {
  molecule_chembl_id?: string;
  pref_name?: string | null;
  molecule_properties?: {
    full_molformula?: string | null;
    full_mwt?: string | null;
  } | null;
}

interface ChEMBLSearchResponse {
  molecules?: ChEMBLMolecule[];
}

const ESSENTIAL_MOLECULES: ReadonlyArray<{ en: string; pt: string; category: string; tagsPt: string[] }> = [
  // Energy & Nucleotides
  { en: 'adenosine triphosphate', pt: 'ATP (Trifosfato de adenosina)', category: 'Energia & Nucleotídeos', tagsPt: ['atp', 'energia', 'nucleotideo', 'molecula', 'quimica'] },
  { en: 'adenosine diphosphate', pt: 'ADP (Difosfato de adenosina)', category: 'Energia & Nucleotídeos', tagsPt: ['adp', 'energia', 'nucleotideo', 'molecula'] },
  { en: 'adenosine monophosphate', pt: 'AMP (Monofosfato de adenosina)', category: 'Energia & Nucleotídeos', tagsPt: ['amp', 'nucleotideo', 'molecula'] },
  { en: 'cyclic amp', pt: 'AMP cíclico (cAMP)', category: 'Energia & Nucleotídeos', tagsPt: ['camp', 'sinalizacao', 'molecula'] },
  { en: 'adenine', pt: 'Adenina', category: 'Energia & Nucleotídeos', tagsPt: ['adenina', 'base', 'dna', 'rna', 'nucleobase'] },
  { en: 'guanine', pt: 'Guanina', category: 'Energia & Nucleotídeos', tagsPt: ['guanina', 'base', 'dna', 'rna', 'nucleobase'] },
  { en: 'cytosine', pt: 'Citosina', category: 'Energia & Nucleotídeos', tagsPt: ['citosina', 'base', 'dna', 'rna', 'nucleobase'] },
  { en: 'thymine', pt: 'Timina', category: 'Energia & Nucleotídeos', tagsPt: ['timina', 'base', 'dna', 'nucleobase'] },
  { en: 'uracil', pt: 'Uracila', category: 'Energia & Nucleotídeos', tagsPt: ['uracila', 'base', 'rna', 'nucleobase'] },
  { en: 'nad+', pt: 'NAD+ (Nicotinamida adenina dinucleotídeo)', category: 'Energia & Nucleotídeos', tagsPt: ['nad', 'coenzima', 'metabolismo', 'molecula'] },
  { en: 'flavin adenine dinucleotide', pt: 'FAD', category: 'Energia & Nucleotídeos', tagsPt: ['fad', 'coenzima', 'metabolismo'] },
  // Amino acids (20)
  { en: 'glycine', pt: 'Glicina', category: 'Aminoácidos', tagsPt: ['glicina', 'aminoacido', 'proteina', 'molecula'] },
  { en: 'alanine', pt: 'Alanina', category: 'Aminoácidos', tagsPt: ['alanina', 'aminoacido', 'proteina'] },
  { en: 'valine', pt: 'Valina', category: 'Aminoácidos', tagsPt: ['valina', 'aminoacido', 'proteina'] },
  { en: 'leucine', pt: 'Leucina', category: 'Aminoácidos', tagsPt: ['leucina', 'aminoacido', 'proteina'] },
  { en: 'isoleucine', pt: 'Isoleucina', category: 'Aminoácidos', tagsPt: ['isoleucina', 'aminoacido', 'proteina'] },
  { en: 'proline', pt: 'Prolina', category: 'Aminoácidos', tagsPt: ['prolina', 'aminoacido', 'proteina'] },
  { en: 'phenylalanine', pt: 'Fenilalanina', category: 'Aminoácidos', tagsPt: ['fenilalanina', 'aminoacido', 'proteina'] },
  { en: 'tyrosine', pt: 'Tirosina', category: 'Aminoácidos', tagsPt: ['tirosina', 'aminoacido', 'proteina'] },
  { en: 'tryptophan', pt: 'Triptofano', category: 'Aminoácidos', tagsPt: ['triptofano', 'aminoacido', 'proteina'] },
  { en: 'serine', pt: 'Serina', category: 'Aminoácidos', tagsPt: ['serina', 'aminoacido', 'proteina'] },
  { en: 'threonine', pt: 'Treonina', category: 'Aminoácidos', tagsPt: ['treonina', 'aminoacido', 'proteina'] },
  { en: 'cysteine', pt: 'Cisteína', category: 'Aminoácidos', tagsPt: ['cisteina', 'aminoacido', 'proteina'] },
  { en: 'methionine', pt: 'Metionina', category: 'Aminoácidos', tagsPt: ['metionina', 'aminoacido', 'proteina'] },
  { en: 'asparagine', pt: 'Asparagina', category: 'Aminoácidos', tagsPt: ['asparagina', 'aminoacido', 'proteina'] },
  { en: 'glutamine', pt: 'Glutamina', category: 'Aminoácidos', tagsPt: ['glutamina', 'aminoacido', 'proteina'] },
  { en: 'aspartic acid', pt: 'Ácido aspártico', category: 'Aminoácidos', tagsPt: ['aspartato', 'aminoacido', 'proteina'] },
  { en: 'glutamic acid', pt: 'Ácido glutâmico (Glutamato)', category: 'Aminoácidos', tagsPt: ['glutamato', 'aminoacido', 'neurotransmissor'] },
  { en: 'lysine', pt: 'Lisina', category: 'Aminoácidos', tagsPt: ['lisina', 'aminoacido', 'proteina'] },
  { en: 'arginine', pt: 'Arginina', category: 'Aminoácidos', tagsPt: ['arginina', 'aminoacido', 'proteina'] },
  { en: 'histidine', pt: 'Histidina', category: 'Aminoácidos', tagsPt: ['histidina', 'aminoacido', 'proteina'] },
  // Metabolism & Sugars
  { en: 'd-glucose', pt: 'Glicose', category: 'Metabolismo', tagsPt: ['glicose', 'acucar', 'carboidrato', 'metabolismo', 'molecula'] },
  { en: 'd-fructose', pt: 'Frutose', category: 'Metabolismo', tagsPt: ['frutose', 'acucar', 'metabolismo'] },
  { en: 'sucrose', pt: 'Sacarose', category: 'Metabolismo', tagsPt: ['sacarose', 'acucar', 'dissacarideo'] },
  { en: 'pyruvic acid', pt: 'Ácido pirúvico (Piruvato)', category: 'Metabolismo', tagsPt: ['piruvato', 'glicolise', 'metabolismo'] },
  { en: 'lactic acid', pt: 'Ácido lático (Lactato)', category: 'Metabolismo', tagsPt: ['lactato', 'acido latico', 'metabolismo'] },
  { en: 'citric acid', pt: 'Ácido cítrico (Citrato)', category: 'Metabolismo', tagsPt: ['citrato', 'krebs', 'acido citrico', 'metabolismo'] },
  { en: 'succinic acid', pt: 'Ácido succínico (Succinato)', category: 'Metabolismo', tagsPt: ['succinato', 'krebs', 'metabolismo'] },
  { en: 'cholesterol', pt: 'Colesterol', category: 'Lipídios', tagsPt: ['colesterol', 'lipidio', 'membrana', 'esteroides', 'molecula'] },
  { en: 'palmitic acid', pt: 'Ácido palmítico', category: 'Lipídios', tagsPt: ['acido palmitico', 'acido graxo', 'lipidio'] },
  { en: 'oleic acid', pt: 'Ácido oleico', category: 'Lipídios', tagsPt: ['acido oleico', 'acido graxo', 'lipidio'] },
  { en: 'arachidonic acid', pt: 'Ácido araquidônico', category: 'Lipídios', tagsPt: ['acido araquidonico', 'inflamacao', 'lipidio'] },
  // Neurotransmitters & Hormones
  { en: 'dopamine', pt: 'Dopamina', category: 'Neurotransmissores', tagsPt: ['dopamina', 'neurotransmissor', 'cerebro', 'molecula'] },
  { en: 'serotonin', pt: 'Serotonina', category: 'Neurotransmissores', tagsPt: ['serotonina', 'neurotransmissor', 'cerebro'] },
  { en: 'acetylcholine', pt: 'Acetilcolina', category: 'Neurotransmissores', tagsPt: ['acetilcolina', 'neurotransmissor', 'sinapse'] },
  { en: 'epinephrine', pt: 'Adrenalina (Epinefrina)', category: 'Neurotransmissores', tagsPt: ['adrenalina', 'epinefrina', 'hormonio'] },
  { en: 'norepinephrine', pt: 'Noradrenalina (Norepinefrina)', category: 'Neurotransmissores', tagsPt: ['noradrenalina', 'neurotransmissor'] },
  { en: 'gaba', pt: 'GABA (Ácido gama-aminobutírico)', category: 'Neurotransmissores', tagsPt: ['gaba', 'neurotransmissor', 'inibitorio'] },
  { en: 'histamine', pt: 'Histamina', category: 'Neurotransmissores', tagsPt: ['histamina', 'imunologia', 'alergia'] },
  { en: 'cortisol', pt: 'Cortisol', category: 'Hormônios', tagsPt: ['cortisol', 'hormonio', 'estresse', 'esteroide'] },
  { en: 'testosterone', pt: 'Testosterona', category: 'Hormônios', tagsPt: ['testosterona', 'hormonio', 'esteroide'] },
  { en: 'estradiol', pt: 'Estradiol', category: 'Hormônios', tagsPt: ['estradiol', 'estrogenio', 'hormonio'] },
  { en: 'melatonin', pt: 'Melatonina', category: 'Hormônios', tagsPt: ['melatonina', 'hormonio', 'sono'] },
  // Vitamins
  { en: 'ascorbic acid', pt: 'Vitamina C (Ácido ascórbico)', category: 'Vitaminas', tagsPt: ['vitamina c', 'acido ascorbico', 'antioxidante'] },
  { en: 'folic acid', pt: 'Ácido fólico (Vitamina B9)', category: 'Vitaminas', tagsPt: ['acido folico', 'vitamina b9', 'folato'] },
  { en: 'retinol', pt: 'Vitamina A (Retinol)', category: 'Vitaminas', tagsPt: ['vitamina a', 'retinol', 'visao'] },
  { en: 'cholecalciferol', pt: 'Vitamina D3', category: 'Vitaminas', tagsPt: ['vitamina d', 'colecalciferol'] },
  { en: 'riboflavin', pt: 'Vitamina B2 (Riboflavina)', category: 'Vitaminas', tagsPt: ['vitamina b2', 'riboflavina'] },
  // Essential Drugs & Pharmacology
  { en: 'caffeine', pt: 'Cafeína', category: 'Fármacos & Compostos', tagsPt: ['cafeina', 'farmaco', 'alcaloide', 'molecula', 'quimica'] },
  { en: 'aspirin', pt: 'Aspirina (Ácido acetilsalicílico)', category: 'Fármacos & Compostos', tagsPt: ['aspirina', 'aas', 'antiinflamatorio', 'farmaco'] },
  { en: 'ibuprofen', pt: 'Ibuprofeno', category: 'Fármacos & Compostos', tagsPt: ['ibuprofeno', 'antiinflamatorio', 'farmaco'] },
  { en: 'acetaminophen', pt: 'Paracetamol (Acetaminofeno)', category: 'Fármacos & Compostos', tagsPt: ['paracetamol', 'analgesico', 'farmaco'] },
  { en: 'penicillin g', pt: 'Penicilina G', category: 'Fármacos & Compostos', tagsPt: ['penicilina', 'antibiotico', 'farmaco'] },
  { en: 'metformin', pt: 'Metformina', category: 'Fármacos & Compostos', tagsPt: ['metformina', 'diabetes', 'farmaco'] },
  { en: 'morphine', pt: 'Morfina', category: 'Fármacos & Compostos', tagsPt: ['morfina', 'opioide', 'analgesico', 'farmaco'] },
  { en: 'doxorubicin', pt: 'Doxorrubicina', category: 'Fármacos & Compostos', tagsPt: ['doxorrubicina', 'quimioterapia', 'cancer', 'farmaco'] },
  { en: 'paclitaxel', pt: 'Paclitaxel (Taxol)', category: 'Fármacos & Compostos', tagsPt: ['paclitaxel', 'taxol', 'quimioterapia', 'farmaco'] },
  { en: 'rapamycin', pt: 'Rapamicina (Sirolimo)', category: 'Fármacos & Compostos', tagsPt: ['rapamicina', 'mtor', 'imunossupressor'] },
  { en: 'remdesivir', pt: 'Remdesivir', category: 'Fármacos & Compostos', tagsPt: ['remdesivir', 'antiviral', 'farmaco'] },
  // Lab Reagents & Organic Chemistry
  { en: 'ethanol', pt: 'Etanol (Álcool etílico)', category: 'Química Orgânica & Lab', tagsPt: ['etanol', 'alcool', 'solvente', 'quimica'] },
  { en: 'methanol', pt: 'Metanol', category: 'Química Orgânica & Lab', tagsPt: ['metanol', 'alcool', 'solvente', 'quimica'] },
  { en: 'glycerol', pt: 'Glicerol (Glicerina)', category: 'Química Orgânica & Lab', tagsPt: ['glicerol', 'glicerina', 'lipidio', 'quimica'] },
  { en: 'urea', pt: 'Ureia', category: 'Química Orgânica & Lab', tagsPt: ['ureia', 'metabolismo', 'quimica'] },
  { en: 'benzene', pt: 'Benzeno', category: 'Química Orgânica & Lab', tagsPt: ['benzeno', 'aromatico', 'quimica', 'organica'] },
  { en: 'phenol', pt: 'Fenol', category: 'Química Orgânica & Lab', tagsPt: ['fenol', 'aromatico', 'quimica'] },
  { en: 'acetone', pt: 'Acetona', category: 'Química Orgânica & Lab', tagsPt: ['acetona', 'cetona', 'solvente', 'quimica'] },
  { en: 'dimethyl sulfoxide', pt: 'DMSO (Dimetilsulfóxido)', category: 'Química Orgânica & Lab', tagsPt: ['dmso', 'solvente', 'laboratorio', 'quimica'] },
  { en: 'edta', pt: 'EDTA', category: 'Química Orgânica & Lab', tagsPt: ['edta', 'quelante', 'tampao', 'laboratorio'] },
  { en: 'hepes', pt: 'HEPES (Tampão)', category: 'Química Orgânica & Lab', tagsPt: ['hepes', 'tampao', 'cultura', 'laboratorio'] },
  { en: 'tromethamine', pt: 'Tris (Trometamina)', category: 'Química Orgânica & Lab', tagsPt: ['tris', 'tampao', 'biologia molecular', 'laboratorio'] },
  { en: 'formaldehyde', pt: 'Formaldeído', category: 'Química Orgânica & Lab', tagsPt: ['formaldeido', 'fixador', 'quimica'] },
  { en: 'acetic acid', pt: 'Ácido acético', category: 'Química Orgânica & Lab', tagsPt: ['acido acetico', 'vinagre', 'quimica'] }
];

/**
 * Online adapter for EMBL-EBI ChEMBL (CC-BY-SA-3.0).
 * Indexes curated essential chemical molecules (amino acids, nucleobases, metabolites,
 * neurotransmitters, vitamins, drugs, reagents) with crisp 2D vector SVGs.
 */
export async function ingestChEMBL(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const records: StoredAssetRecord[] = [];
  const seenChembl = new Set<string>();

  await runPool(ESSENTIAL_MOLECULES, opts.concurrency ?? 6, async (mol) => {
    try {
      const searchUrl = `https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${encodeURIComponent(mol.en)}&limit=5`;
      const raw = await fetchTextWithTimeout(searchUrl, opts.timeoutMs ?? 15_000);
      const data = JSON.parse(raw) as ChEMBLSearchResponse;
      const list = data.molecules ?? [];
      if (list.length === 0) return;

      const targetLower = mol.en.toLowerCase();
      const match =
        list.find((m) => (m.pref_name ?? '').toLowerCase() === targetLower) ??
        list[0];
      const chemblId = match?.molecule_chembl_id;
      if (!chemblId || seenChembl.has(chemblId)) return;
      seenChembl.add(chemblId);

      const formula = match.molecule_properties?.full_molformula ?? '';
      const mw = match.molecule_properties?.full_mwt ?? '';
      const titleEn = match.pref_name
        ? `${humanizeSlug(match.pref_name.toLowerCase())}${formula ? ` (${formula})` : ''}`
        : `${humanizeSlug(mol.en)}${formula ? ` (${formula})` : ''}`;
      const titlePt = `${mol.pt}${formula ? ` (${formula})` : ''}`;

      const tagsEn = Array.from(
        new Set([
          ...mol.en.toLowerCase().split(/\s+/),
          chemblId.toLowerCase(),
          formula.toLowerCase(),
          'chembl',
          'molecule',
          'chemical',
          'structure',
          '2d'
        ].filter((t) => t.length > 1))
      );

      records.push({
        id: makeStableId('chembl', chemblId),
        hash: `pending_${makeStableId('chembl', chemblId)}`,
        titleEn,
        titlePt,
        tagsEn,
        tagsPt: Array.from(new Set([...mol.tagsPt, 'quimica', 'molecula', 'estrutura', '2d', ...(mw ? [`mw${Math.round(Number(mw))}`] : [])])),
        categoryPath: ['Moléculas Químicas', mol.category],
        source: 'chembl',
        author: 'EMBL-EBI ChEMBL',
        license: 'CC-BY-SA-3.0',
        sourceUrl: `https://www.ebi.ac.uk/chembl/compound_report_card/${chemblId}/`,
        remoteSvgUrl: `https://www.ebi.ac.uk/chembl/api/data/image/${chemblId}.svg`,
        shareAlike: true,
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    } catch {
      // Skip individual molecule lookup error
    }
  });

  if (records.length === 0) {
    const msg = 'Falha ao consultar moléculas na API pública EMBL-EBI ChEMBL.';
    db.updateSourceStatus('chembl', 'error', msg);
    return { source: 'chembl', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  db.upsertAssets(records);

  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? records.length);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 6, async (rec) => {
    if (!rec.remoteSvgUrl) return;
    try {
      await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
      cachedSvgs += 1;
    } catch {
      failedSvgs += 1;
    }
  });

  const msg = `Indexadas ${records.length} moléculas químicas 2D (EMBL-EBI ChEMBL, CC-BY-SA-3.0); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('chembl', 'synced', msg);
  return { source: 'chembl', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

const LAB_PT_KEYWORDS: ReadonlyArray<[RegExp, string, string[]]> = [
  [/column.*packed.*small.*capped/i, 'Coluna empacotada pequena (tampada)', ['coluna', 'cromatografia', 'hplc', 'analitica']],
  [/column.*packed.*capped/i, 'Coluna empacotada (tampada)', ['coluna', 'cromatografia', 'hplc', 'analitica']],
  [/column.*packed.*small/i, 'Coluna empacotada pequena', ['coluna', 'cromatografia', 'hplc', 'analitica']],
  [/column.*packed/i, 'Coluna de cromatografia empacotada', ['coluna', 'cromatografia', 'hplc', 'analitica']],
  [/column.*open/i, 'Coluna de cromatografia aberta', ['coluna', 'cromatografia', 'analitica']],
  [/column.*cap/i, 'Tampa de coluna cromatográfica', ['coluna', 'cromatografia', 'hplc']],
  [/niaffinitycolumn/i, 'Coluna de afinidade Ni-NTA', ['coluna', 'afinidade', 'cromatografia', 'purificacao', 'hplc']],
  [/cyclicvoltammetry/i, 'Voltametria cíclica', ['voltametria', 'eletroquimica', 'analitica', 'eletrodo']],
  [/burette/i, 'Bureta analítica', ['bureta', 'titulacao', 'analitica', 'vidraria']],
  [/separatoryfunnel/i, 'Funil de separação', ['funil', 'extracao', 'separacao', 'vidraria', 'analitica']],
  [/graduatedcylinder/i, 'Proveta graduada', ['proveta', 'vidraria', 'analitica']],
  [/beaker/i, 'Béquer', ['bequer', 'vidraria', 'analitica']],
  [/vial/i, 'Vial (frasco HPLC/autosampler)', ['vial', 'hplc', 'amostra', 'autosampler', 'analitica']],
  [/glasssyringe/i, 'Seringa de vidro (injeção HPLC)', ['seringa', 'injecao', 'hplc', 'analitica']],
  [/plasticsyringe/i, 'Seringa plástica', ['seringa', 'laboratorio']],
  [/condenser/i, 'Condensador', ['condensador', 'destilacao', 'vidraria', 'quimica']],
  [/funnel/i, 'Funil de filtração', ['funil', 'filtracao', 'vidraria']],
  [/flask/i, 'Balão de vidro', ['balao', 'vidraria', 'quimica']],
  [/testtube/i, 'Tubo de ensaio', ['tubo', 'ensaio', 'vidraria']],
  [/microtube/i, 'Micrôtubo (Eppendorf)', ['microtubo', 'eppendorf', 'centrifuga']],
  [/wellplate/i, 'Microplaca de poços', ['microplaca', 'placa', 'elisa', 'ensaio']],
  [/schlenk|vacuumadapter/i, 'Adaptador Schlenk / vácuo', ['schlenk', 'vacuo', 'vidraria', 'quimica']],
  [/washbottle/i, 'Pisseta (frasco lavador)', ['pisseta', 'solvente', 'laboratorio']],
  [/stirrerbar/i, 'Barra magnética (peixinho)', ['barra', 'agitador', 'magnetico']],
  [/pipette/i, 'Ponteira de micropipeta', ['pipeta', 'micropipeta', 'ponteira']],
  [/spps/i, 'Tubo para síntese em fase sólida (SPPS)', ['spps', 'peptideo', 'sintese', 'coluna']],
  [/stopper/i, 'Rolha / septo', ['rolha', 'septo', 'vedacao']]
];

function deriveLabPt(name: string): { titlePt: string; tagsPt: string[] } {
  for (const [re, label, tags] of LAB_PT_KEYWORDS) {
    if (re.test(name)) {
      return { titlePt: label, tagsPt: [...tags, 'laboratorio', 'equipamento'] };
    }
  }
  const derived = derivePortugueseTags(humanizeSlug(name), 'lab equipment');
  return { titlePt: derived.titlePt, tagsPt: [...derived.tagsPt, 'laboratorio', 'analitica'] };
}

const WIKIMEDIA_ANALYTICAL_FILES: ReadonlyArray<{ fileTitle: string; titleEn: string; titlePt: string; tagsPt: string[]; tagsEn: string[] }> = [
  {
    fileTitle: 'File:202004_HPLC_column.svg',
    titleEn: 'HPLC Column (Vector Diagram)',
    titlePt: 'Coluna de HPLC (cromatografia líquida)',
    tagsPt: ['hplc', 'coluna', 'cromatografia', 'analitica', 'fase estacionaria', 'equipamento'],
    tagsEn: ['hplc', 'column', 'chromatography', 'analytical', 'liquid chromatography']
  },
  {
    fileTitle: 'File:HPLC_apparatus.svg',
    titleEn: 'HPLC System Apparatus (Schematic)',
    titlePt: 'Sistema HPLC completo (esquema)',
    tagsPt: ['hplc', 'sistema', 'bomba', 'detector', 'injetor', 'coluna', 'cromatografia', 'analitica'],
    tagsEn: ['hplc', 'apparatus', 'system', 'pump', 'detector', 'chromatography', 'analytical']
  },
  {
    fileTitle: 'File:Gas_chromatograph-vector.svg',
    titleEn: 'Gas Chromatograph (GC Schematic)',
    titlePt: 'Cromatógrafo a gás (GC)',
    tagsPt: ['gc', 'cromatografia', 'gas', 'coluna', 'analitica', 'detector', 'equipamento'],
    tagsEn: ['gc', 'gas', 'chromatograph', 'chromatography', 'analytical', 'column']
  },
  {
    fileTitle: 'File:PCR.svg',
    titleEn: 'PCR Thermal Cycling Diagram',
    titlePt: 'PCR (reação em cadeia da polimerase)',
    tagsPt: ['pcr', 'dna', 'amplificacao', 'biologia molecular', 'termociclador', 'analitica'],
    tagsEn: ['pcr', 'polymerase', 'dna', 'amplification', 'molecular biology']
  }
];

/**
 * Online adapter for analytical chemistry & lab equipment SVGs:
 * 1) `KYU49/SvgCollectionOfLabEquipment` (CC-BY-4.0, ~90 modular lab/chromatography SVGs)
 * 2) Verified Wikimedia Commons analytical SVG diagrams (HPLC column, HPLC apparatus).
 */
export async function ingestAnalyticalLab(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const records: StoredAssetRecord[] = [];

  // 1) KYU49/SvgCollectionOfLabEquipment
  try {
    const rawTree = await fetchTextWithTimeout(
      'https://api.github.com/repos/KYU49/SvgCollectionOfLabEquipment/git/trees/main?recursive=1',
      opts.timeoutMs ?? 20_000
    );
    const parsedTree = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
    const svgPaths = (parsedTree.tree ?? [])
      .map((t) => t.path)
      .filter((p) => p.startsWith('svg/') && p.endsWith('.svg') && !p.toLowerCase().includes('summary.svg'));

    for (const path of svgPaths) {
      const baseName = path.slice(4, -4);
      const titleEn = humanizeSlug(baseName);
      const { titlePt, tagsPt } = deriveLabPt(baseName);
      const tagsEn = Array.from(
        new Set([
          ...titleEn.toLowerCase().split(/\s+/),
          'lab',
          'equipment',
          'analytical',
          'chemistry',
          ...(/(column|vial|syringe|burette|voltammetry)/i.test(baseName) ? ['hplc', 'chromatography'] : [])
        ].filter((t) => t.length > 1))
      );

      records.push({
        id: makeStableId('lab-equipment', `kyu49:${baseName}`),
        hash: `pending_${makeStableId('lab-equipment', `kyu49:${baseName}`)}`,
        titleEn,
        titlePt,
        tagsEn,
        tagsPt,
        categoryPath: ['Química Analítica', 'Equipamentos & Vidraria'],
        source: 'lab-equipment',
        author: 'KYU49 (SvgCollectionOfLabEquipment)',
        license: 'CC-BY-4.0',
        sourceUrl: `https://github.com/KYU49/SvgCollectionOfLabEquipment/blob/main/${path}`,
        remoteSvgUrl: `https://raw.githubusercontent.com/KYU49/SvgCollectionOfLabEquipment/main/${path}`,
        shareAlike: false,
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    }
  } catch {
    // Continue to Wikimedia Commons entries
  }

  // 2) Wikimedia Commons analytical instruments (HPLC column & HPLC apparatus)
  try {
    const titles = WIKIMEDIA_ANALYTICAL_FILES.map((f) => f.fileTitle).join('|');
    const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles)}&prop=imageinfo&iiprop=url|mime|extmetadata&format=json`;
    const raw = await fetchTextWithTimeout(url, opts.timeoutMs ?? 15_000);
    const data = JSON.parse(raw) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              mime?: string;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    for (const meta of WIKIMEDIA_ANALYTICAL_FILES) {
      const normalizedTarget = meta.fileTitle.replace(/_/g, ' ').toLowerCase();
      const page = pages.find((p) => (p.title ?? '').toLowerCase() === normalizedTarget);
      const info = page?.imageinfo?.[0];
      if (!info?.url || info.mime !== 'image/svg+xml') continue;

      const rawLic = (info.extmetadata?.LicenseShortName?.value ?? 'CC BY-SA 3.0').trim();
      const lic = rawLic.replace(/\s+/g, '-').toUpperCase();
      const artist = (info.extmetadata?.Artist?.value ?? 'Wikimedia Commons Contributor')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      records.push({
        id: makeStableId('lab-equipment', `wm:${meta.fileTitle}`),
        hash: `pending_${makeStableId('lab-equipment', `wm:${meta.fileTitle}`)}`,
        titleEn: meta.titleEn,
        titlePt: meta.titlePt,
        tagsEn: meta.tagsEn,
        tagsPt: meta.tagsPt,
        categoryPath: ['Química Analítica', 'HPLC & Cromatografia'],
        source: 'lab-equipment',
        author: artist || 'Wikimedia Commons Contributor',
        license: lic,
        sourceUrl: `https://commons.wikimedia.org/wiki/${meta.fileTitle}`,
        remoteSvgUrl: info.url.split('?')[0] ?? info.url,
        shareAlike: /by-sa/i.test(lic),
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    }
  } catch {
    // Continue gracefully
  }

  if (records.length === 0) {
    const msg = 'Falha ao indexar equipamentos analíticos.';
    db.updateSourceStatus('lab-equipment', 'error', msg);
    return { source: 'lab-equipment', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: msg };
  }

  db.upsertAssets(records);

  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? records.length);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 6, async (rec) => {
    if (!rec.remoteSvgUrl) return;
    try {
      await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
      cachedSvgs += 1;
    } catch {
      failedSvgs += 1;
    }
  });

  const msg = `Indexados ${records.length} equipamentos analíticos (HPLC, colunas, vials, seringas e vidraria); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('lab-equipment', 'synced', msg);
  return { source: 'lab-equipment', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

const HEALTH_CAT_PT: Readonly<Record<string, string>> = {
  blood: 'Sangue & Hematologia',
  body: 'Anatomia & Corpo Humano',
  conditions: 'Condições & Doenças',
  contraceptives: 'Saúde Reprodutiva & Contraceptivos',
  devices: 'Dispositivos Médicos',
  diagnostics: 'Diagnósticos & Exames',
  emotions: 'Saúde Mental & Emoções',
  exercise: 'Atividade Física',
  graphs: 'Gráficos Clínicos',
  medications: 'Medicamentos & Farmácia',
  nutrition: 'Nutrição',
  objects: 'Objetos Clínicos',
  people: 'Pessoas & Pacientes',
  places: 'Unidades de Saúde',
  ppe: 'EPIs & Biossegurança',
  shapes: 'Formas & Marcadores',
  specialties: 'Especialidades Médicas',
  symbols: 'Símbolos Médicos',
  typography: 'Tipografia Clínica',
  vehicles: 'Transporte Médico',
  zoonoses: 'Zoonoses & Vetores'
};

/**
 * Online adapter for Health Icons (`resolvetosavelives/healthicons`, CC0-1.0 Public Domain).
 * Indexes the 775 unique `filled` medical, anatomical, reproductive, diagnostic, lab & medication SVGs.
 */
export async function ingestHealthIcons(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const rawTree = await fetchTextWithTimeout(
    'https://api.github.com/repos/resolvetosavelives/healthicons/git/trees/main?recursive=1',
    opts.timeoutMs ?? 20_000
  );
  const parsed = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
  const paths = (parsed.tree ?? [])
    .map((t) => t.path)
    .filter((p) => p.startsWith('public/icons/svg/filled/') && p.endsWith('.svg'));

  const records: StoredAssetRecord[] = [];
  for (const path of paths) {
    const parts = path.split('/');
    const catRaw = parts[4] ?? 'objects';
    const baseName = (parts[parts.length - 1] ?? '').replace(/\.svg$/i, '');
    if (!baseName) continue;

    const titleEn = humanizeSlug(baseName);
    const catPt = HEALTH_CAT_PT[catRaw] ?? humanizeSlug(catRaw);
    const { titlePt, tagsPt } = derivePortugueseTags(titleEn, catRaw);
    const isRepro = catRaw === 'contraceptives' || /(uterus|ovary|sperm|pregna|fetus|placenta|mamm|breast|prostate|vagina|testis|pelv|cervic|embryo)/i.test(baseName);

    records.push({
      id: makeStableId('healthicons', path),
      hash: `pending_${makeStableId('healthicons', path)}`,
      titleEn,
      titlePt,
      tagsEn: Array.from(new Set([...titleEn.toLowerCase().split(/\s+/), catRaw, 'healthicons', 'medical', 'clinical', ...(isRepro ? ['reproductive'] : [])].filter((t) => t.length > 1))),
      tagsPt: Array.from(new Set([...tagsPt, catPt.toLowerCase(), 'saude', 'clinico', 'medico', ...(isRepro ? ['reprodutivo', 'reproducao', 'aparelho reprodutivo'] : [])])),
      categoryPath: ['Saúde & Medicina', catPt],
      source: 'healthicons',
      author: 'Health Icons (Resolve to Save Lives)',
      license: 'CC0-1.0',
      sourceUrl: `https://healthicons.org/`,
      remoteSvgUrl: `https://raw.githubusercontent.com/resolvetosavelives/healthicons/main/${path}`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 40);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} ícones Health Icons (CC0-1.0); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('healthicons', 'synced', msg);
  return { source: 'healthicons', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Online adapter for Colony-Care Lab Icons (`Colony-Care/lab-icons`, CC-BY-4.0).
 * Indexes unique `duotone`, `species`, and `views` SVGs (skipping redundant outline/solid/inverse clones).
 */
export async function ingestColonyCare(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const rawTree = await fetchTextWithTimeout(
    'https://api.github.com/repos/Colony-Care/lab-icons/git/trees/main?recursive=1',
    opts.timeoutMs ?? 20_000
  );
  const parsed = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
  const paths = (parsed.tree ?? [])
    .map((t) => t.path)
    .filter((p) => /^icons\/(duotone|species|views)\/.+\.svg$/i.test(p));

  const records: StoredAssetRecord[] = [];
  for (const path of paths) {
    const parts = path.split('/');
    const sub = parts[1] ?? 'duotone';
    const baseName = (parts[parts.length - 1] ?? '').replace(/\.svg$/i, '');
    const titleEn = humanizeSlug(baseName);
    const catPt = sub === 'species' ? 'Espécies Modelo' : sub === 'views' ? 'Vistas Anatômicas' : 'Animais & Lab';
    const { titlePt, tagsPt } = derivePortugueseTags(titleEn, sub);

    records.push({
      id: makeStableId('colony-care', path),
      hash: `pending_${makeStableId('colony-care', path)}`,
      titleEn: `${titleEn}${sub === 'views' ? ' (View)' : ''}`,
      titlePt,
      tagsEn: Array.from(new Set([...titleEn.toLowerCase().split(/\s+/), sub, 'colony-care', 'lab', 'animal', 'anatomy'].filter((t) => t.length > 1))),
      tagsPt: Array.from(new Set([...tagsPt, 'laboratorio', 'animal', 'anatomia', 'modelo'])),
      categoryPath: ['Animais de Lab & Anatomia', catPt],
      source: 'colony-care',
      author: 'Colony-Care',
      license: 'CC-BY-4.0',
      sourceUrl: `https://github.com/Colony-Care/lab-icons/blob/main/${path}`,
      remoteSvgUrl: `https://raw.githubusercontent.com/Colony-Care/lab-icons/main/${path}`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 40);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} ícones Colony-Care (CC-BY-4.0); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('colony-care', 'synced', msg);
  return { source: 'colony-care', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Online adapter for SBOL Visual (`SynBioDex/SBOL-visual`, CC0-1.0 glyphs).
 * Indexes standardized synthetic biology & genetic circuit symbols (excluding deprecated & spec diagrams).
 */
export async function ingestSBOLVisual(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const rawTree = await fetchTextWithTimeout(
    'https://api.github.com/repos/SynBioDex/SBOL-visual/git/trees/master?recursive=1',
    opts.timeoutMs ?? 20_000
  );
  const parsed = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
  const paths = (parsed.tree ?? [])
    .map((t) => t.path)
    .filter(
      (p) =>
        p.startsWith('Glyphs/') &&
        p.endsWith('.svg') &&
        !p.endsWith('-specification.svg') &&
        !p.endsWith('-example.svg') &&
        !p.includes('/Deprecated/')
    );

  const records: StoredAssetRecord[] = [];
  const seenNames = new Set<string>();
  for (const path of paths) {
    const baseName = (path.split('/').pop() ?? '').replace(/\.svg$/i, '');
    if (!baseName || seenNames.has(baseName.toLowerCase())) continue;
    seenNames.add(baseName.toLowerCase());
    const grp = path.split('/')[1] ?? 'SequenceFeatures';
    const titleEn = humanizeSlug(baseName);
    const { titlePt, tagsPt } = derivePortugueseTags(titleEn, grp);

    records.push({
      id: makeStableId('sbol', path),
      hash: `pending_${makeStableId('sbol', path)}`,
      titleEn: `SBOL: ${titleEn}`,
      titlePt: `SBOL: ${titlePt}`,
      tagsEn: Array.from(new Set([...titleEn.toLowerCase().split(/\s+/), grp.toLowerCase(), 'sbol', 'synthetic biology', 'genetic', 'circuit', 'dna', 'gene'].filter((t) => t.length > 1))),
      tagsPt: Array.from(new Set([...tagsPt, 'sbol', 'biologia sintetica', 'genetica', 'circuito', 'promotor', 'dna', 'gene'])),
      categoryPath: ['Biologia Sintética (SBOL)', humanizeSlug(grp)],
      source: 'sbol',
      author: 'SBOL Visual Consortium',
      license: 'CC0-1.0',
      sourceUrl: `https://github.com/SynBioDex/SBOL-visual/blob/master/${path}`,
      remoteSvgUrl: `https://raw.githubusercontent.com/SynBioDex/SBOL-visual/master/${path}`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? records.length);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} glifos SBOL Visual (CC0-1.0); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('sbol', 'synced', msg);
  return { source: 'sbol', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Online adapter for GHS & ADR/UN chemical safety pictograms (`karlnorling/ghs-hazard-pictograms`, MIT).
 */
export async function ingestGHSSafety(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const rawTree = await fetchTextWithTimeout(
    'https://api.github.com/repos/karlnorling/ghs-hazard-pictograms/git/trees/main?recursive=1',
    opts.timeoutMs ?? 20_000
  );
  const parsed = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
  const paths = (parsed.tree ?? [])
    .map((t) => t.path)
    .filter((p) => p.endsWith('.svg') && !/_\d+x\d+\.svg$/.test(p) && !p.endsWith('sprite.svg'));

  const records: StoredAssetRecord[] = [];
  const seenFiles = new Set<string>();
  for (const path of paths) {
    const fileName = path.split('/').pop() ?? '';
    const baseName = fileName.replace(/\.svg$/i, '');
    if (!baseName || seenFiles.has(baseName.toLowerCase())) continue;
    seenFiles.add(baseName.toLowerCase());

    const titleEn = humanizeSlug(baseName.replace(/^GHS-pictogram-/i, 'GHS '));
    const isGhs = /ghs/i.test(baseName);
    records.push({
      id: makeStableId('ghs-safety', baseName),
      hash: `pending_${makeStableId('ghs-safety', baseName)}`,
      titleEn,
      titlePt: `Segurança: ${titleEn}`,
      tagsEn: Array.from(new Set([...titleEn.toLowerCase().split(/\s+/), 'ghs', 'hazard', 'safety', 'chemical', 'pictogram', 'adr', 'un'].filter((t) => t.length > 1))),
      tagsPt: ['seguranca', 'perigo', 'risco', 'quimica', 'ghs', 'pictograma', 'laboratorio', ...(isGhs ? ['sinalizacao'] : ['transporte'])],
      categoryPath: ['Segurança Química (GHS)', isGhs ? 'Pictogramas GHS' : 'Transporte ADR/ONU'],
      source: 'ghs-safety',
      author: 'GHS Hazard Pictograms (karlnorling)',
      license: 'MIT',
      sourceUrl: `https://github.com/karlnorling/ghs-hazard-pictograms/blob/main/${path}`,
      remoteSvgUrl: `https://raw.githubusercontent.com/karlnorling/ghs-hazard-pictograms/main/${encodeURI(path)}`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? records.length);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} pictogramas GHS/ADR (MIT); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('ghs-safety', 'synced', msg);
  return { source: 'ghs-safety', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Online adapter for SciSVG (`SaveenaSolanki/SciSVG`, MIT).
 */
export async function ingestSciSVG(db: CatalogDatabase, opts: IngestOptions): Promise<IngestSummary> {
  const rawTree = await fetchTextWithTimeout(
    'https://api.github.com/repos/SaveenaSolanki/SciSVG/git/trees/main?recursive=1',
    opts.timeoutMs ?? 20_000
  );
  const parsed = JSON.parse(rawTree) as { tree?: Array<{ path: string }> };
  const paths = (parsed.tree ?? [])
    .map((t) => t.path)
    .filter((p) => p.startsWith('assets/') && p.endsWith('.svg'));

  const records: StoredAssetRecord[] = [];
  for (const path of paths) {
    const parts = path.split('/');
    const domain = parts[1] ?? 'general';
    const baseName = (parts[parts.length - 1] ?? '').replace(/\.svg$/i, '');
    const titleEn = humanizeSlug(baseName);
    const { titlePt, tagsPt, categoryPt } = derivePortugueseTags(titleEn, domain);
    const catGroup =
      domain === 'bioinformatics'
        ? 'Bioinformática & Genômica'
        : domain === 'chemistry'
        ? 'Química'
        : domain === 'laboratory'
        ? 'Equipamentos de Laboratório'
        : categoryPt;

    records.push({
      id: makeStableId('scisvg', path),
      hash: `pending_${makeStableId('scisvg', path)}`,
      titleEn,
      titlePt,
      tagsEn: Array.from(new Set([...titleEn.toLowerCase().split(/\s+/), domain, 'scisvg', 'science'].filter((t) => t.length > 1))),
      tagsPt: Array.from(new Set([...tagsPt, 'scisvg', 'ciencia'])),
      categoryPath: [catGroup, humanizeSlug(parts[2] ?? domain)],
      source: 'scisvg',
      author: 'Saveena Solanki (SciSVG)',
      license: 'MIT',
      sourceUrl: `https://github.com/SaveenaSolanki/SciSVG/blob/main/${path}`,
      remoteSvgUrl: `https://raw.githubusercontent.com/SaveenaSolanki/SciSVG/main/${path}`,
      shareAlike: false,
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg',
      cachedSvgPath: null,
      cachedThumbPath: null
    });
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? records.length);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 8, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const msg = `Indexados ${records.length} ícones SciSVG (MIT); ${cachedSvgs} SVGs em cache (${failedSvgs} falhas).`;
  db.updateSourceStatus('scisvg', 'synced', msg);
  return { source: 'scisvg', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

/**
 * Expands ChEMBL with clinically approved small-molecule drugs (`max_phase=4`)
 * using ChEMBL's public REST API (CC-BY-SA-3.0, pure 2D vector SVGs).
 */
export async function ingestChEMBLApprovedDrugs(
  db: CatalogDatabase,
  opts: IngestOptions & { maxCount?: number }
): Promise<IngestSummary> {
  const maxCount = opts.maxCount ?? 1000;
  const pageSize = 200;
  const records: StoredAssetRecord[] = [];
  const seen = new Set<string>();

  for (let offset = 0; offset < maxCount; offset += pageSize) {
    const url = `https://www.ebi.ac.uk/chembl/api/data/molecule.json?max_phase=4&molecule_type=Small+molecule&limit=${pageSize}&offset=${offset}`;
    let payload: ChEMBLSearchResponse;
    try {
      const raw = await fetchTextWithTimeout(url, opts.timeoutMs ?? 20_000);
      payload = JSON.parse(raw) as ChEMBLSearchResponse;
    } catch {
      break;
    }
    const list = payload.molecules ?? [];
    if (list.length === 0) break;

    for (const m of list) {
      const chemblId = m.molecule_chembl_id;
      const prefName = m.pref_name?.trim();
      if (!chemblId || !prefName || seen.has(chemblId)) continue;
      seen.add(chemblId);
      const formula = m.molecule_properties?.full_molformula ?? '';
      const mw = m.molecule_properties?.full_mwt ?? '';
      const cleanName = humanizeSlug(prefName.toLowerCase());
      const titleEn = `${cleanName}${formula ? ` (${formula})` : ''}`;

      records.push({
        id: makeStableId('chembl', chemblId),
        hash: `pending_${makeStableId('chembl', chemblId)}`,
        titleEn,
        titlePt: titleEn,
        tagsEn: Array.from(new Set([...cleanName.toLowerCase().split(/\s+/), chemblId.toLowerCase(), formula.toLowerCase(), 'drug', 'approved', 'chembl', 'molecule', 'chemical', '2d'].filter((t) => t.length > 1))),
        tagsPt: Array.from(new Set(['farmaco', 'medicamento', 'molecula', 'quimica', 'estrutura', '2d', ...(mw ? [`mw${Math.round(Number(mw))}`] : [])])),
        categoryPath: ['Moléculas Químicas', 'Fármacos Aprovados (ChEMBL)'],
        source: 'chembl',
        author: 'EMBL-EBI ChEMBL',
        license: 'CC-BY-SA-3.0',
        sourceUrl: `https://www.ebi.ac.uk/chembl/compound_report_card/${chemblId}/`,
        remoteSvgUrl: `https://www.ebi.ac.uk/chembl/api/data/image/${chemblId}.svg`,
        shareAlike: true,
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      });
    }
    if (list.length < pageSize) break;
  }

  if (records.length === 0) {
    return { source: 'chembl', status: 'error', indexed: 0, cachedSvgs: 0, failedSvgs: 0, message: 'Nenhum fármaco aprovado retornado pelo ChEMBL.' };
  }

  db.upsertAssets(records);
  const prefetchTarget = Math.min(records.length, opts.prefetchSvgCount ?? 0);
  let cachedSvgs = 0;
  let failedSvgs = 0;
  if (prefetchTarget > 0) {
    await runPool(records.slice(0, prefetchTarget), opts.concurrency ?? 6, async (rec) => {
      if (!rec.remoteSvgUrl) return;
      try {
        await cacheNormalizedSvgForRecord(db, rec.id, rec.remoteSvgUrl, opts);
        cachedSvgs += 1;
      } catch {
        failedSvgs += 1;
      }
    });
  }

  const totalChembl = db.searchAssets({ source: 'chembl', limit: 1 }).total;
  const msg = `ChEMBL expandido: +${records.length} fármacos aprovados (${totalChembl} moléculas 2D no total, CC-BY-SA-3.0).`;
  db.updateSourceStatus('chembl', 'synced', msg);
  return { source: 'chembl', status: 'synced', indexed: records.length, cachedSvgs, failedSvgs, message: msg };
}

export async function ingestAllConfiguredSources(
  db: CatalogDatabase,
  opts: IngestOptions
): Promise<IngestSummary[]> {
  const results: IngestSummary[] = [];
  seedAdversarialFixtures(db, opts);

  results.push(await ingestBioicons(db, opts));
  results.push(
    await ingestSciDraw(db, {
      ...opts,
      prefetchSvgCount: Math.min(60, opts.prefetchSvgCount ?? 40)
    })
  );
  results.push(
    await ingestReactome(db, {
      ...opts,
      prefetchSvgCount: Math.min(60, opts.prefetchSvgCount ?? 40)
    })
  );
  results.push(
    await ingestPhyloPic(db, {
      ...opts,
      maxPages: 25,
      pageSize: 48,
      prefetchSvgCount: Math.min(60, opts.prefetchSvgCount ?? 40)
    })
  );
  results.push(
    await ingestChEMBL(db, {
      ...opts,
      prefetchSvgCount: 90
    })
  );
  results.push(
    await ingestChEMBLApprovedDrugs(db, {
      ...opts,
      maxCount: 1000,
      prefetchSvgCount: 30
    })
  );
  results.push(
    await ingestAnalyticalLab(db, {
      ...opts,
      prefetchSvgCount: 100
    })
  );
  results.push(await ingestHealthIcons(db, { ...opts, prefetchSvgCount: 40 }));
  results.push(await ingestColonyCare(db, { ...opts, prefetchSvgCount: 40 }));
  results.push(await ingestSBOLVisual(db, { ...opts, prefetchSvgCount: 80 }));
  results.push(await ingestGHSSafety(db, { ...opts, prefetchSvgCount: 40 }));
  results.push(await ingestSciSVG(db, { ...opts, prefetchSvgCount: 40 }));

  // Probe the remaining manual-only portals honestly (without scraping past bot walls)
  const probes: Array<['bioart' | 'biodraws', string, string]> = [
    ['bioart', 'https://bioart.niaid.nih.gov/', 'NIH NIAID BioArt (Public Domain) — portal Next.js sem API JSON pública; use o botão “Upload SVG/PNG” após baixar do portal'],
    ['biodraws', 'https://biodraws.com/', 'BioDraws (CC-BY-SA 4.0) — sem REST API pública; coberto pela alternativa aberta PhyloPic ou importação manual']
  ];

  for (const [id, url, note] of probes) {
    results.push(await probeOnlineSource(db, id, url, note));
  }

  db.updateSourceStatus(
    'protein-imager',
    'companion-tool',
    'Ferramenta 3D complementar (PDB/CIF -> PNG/mesh). Não fornece índice estático de SVGs.'
  );

  return results;
}
