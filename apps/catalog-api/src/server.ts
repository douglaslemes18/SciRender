import { lookup as dnsLookup } from 'node:dns/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import {
  cacheNormalizedSvgForRecord,
  CatalogDatabase,
  ingestAllConfiguredSources,
  normalizeSvg,
  SVG_LIMITS
} from '@scifig/asset-pipeline';

type AiDiagramHandler = (ctx: {
  request: Request;
  env: { GEMINI_API_KEY?: string; GEMINI_MODEL?: string };
}) => Promise<Response>;

let cachedAiHandler: AiDiagramHandler | null = null;
async function getLocalAiDiagramHandler(): Promise<AiDiagramHandler> {
  if (cachedAiHandler) return cachedAiHandler;
  const modPath = join(REPO_ROOT, 'functions', 'api', 'ai', 'diagram.ts');
  const mod = (await import(pathToFileURL(modPath).href)) as { onRequestPost: AiDiagramHandler };
  cachedAiHandler = mod.onRequestPost;
  return cachedAiHandler;
}

function loadLocalGeminiEnv(): { GEMINI_API_KEY?: string; GEMINI_MODEL?: string } {
  const env: { GEMINI_API_KEY?: string; GEMINI_MODEL?: string } = {
    GEMINI_API_KEY: process.env['GEMINI_API_KEY'],
    GEMINI_MODEL: process.env['GEMINI_MODEL']
  };
  try {
    const devVarsPath = join(REPO_ROOT, '.dev.vars');
    if (existsSync(devVarsPath)) {
      for (const line of readFileSync(devVarsPath, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0) continue;
        const k = trimmed.slice(0, eq).trim();
        const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        if (k === 'GEMINI_API_KEY' && !env.GEMINI_API_KEY) env.GEMINI_API_KEY = v;
        if (k === 'GEMINI_MODEL' && !env.GEMINI_MODEL) env.GEMINI_MODEL = v;
      }
    }
  } catch {
    // ignore unreadable .dev.vars
  }
  return env;
}

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const DATA_DIR = process.env['SCIFIG_DATA_DIR'] ?? join(REPO_ROOT, 'data');
const DB_PATH = join(DATA_DIR, 'catalog.db');
const SVG_STORE_DIR = join(DATA_DIR, 'svg-store');
const THUMB_DIR = join(DATA_DIR, 'thumbs');
const EDITOR_DIST_DIR = resolve(REPO_ROOT, 'apps', 'editor-web', 'dist');
const PORT = parseInt(process.env['PORT'] ?? '4321', 10);

const STATIC_MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function tryServeEditorStatic(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (pathname.startsWith('/api/')) return false;
  if (!existsSync(join(EDITOR_DIST_DIR, 'index.html'))) return false;

  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(cleanPath);
  } catch {
    sendJson(req, res, 400, { error: 'URL malformada.' });
    return true;
  }
  let candidate = resolve(EDITOR_DIST_DIR, `.${decodedPath}`);
  if (candidate !== EDITOR_DIST_DIR && !candidate.startsWith(EDITOR_DIST_DIR + sep)) {
    return false;
  }

  let isFallback = false;
  if (!existsSync(candidate) || statSync(candidate).isDirectory()) {
    // SPA fallback for /editor and client routes (ignore missing asset files with extension)
    if (extname(cleanPath) && cleanPath !== '/index.html') return false;
    candidate = join(EDITOR_DIST_DIR, 'index.html');
    isFallback = true;
  }

  const ext = extname(candidate).toLowerCase();
  const mime = STATIC_MIME[ext] ?? 'application/octet-stream';
  const buf = readFileSync(candidate);
  const cacheControl =
    !isFallback && pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';

  setCorsHeaders(req, res);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': buf.byteLength,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff'
  });
  if (req.method === 'HEAD') res.end();
  else res.end(buf);
  return true;
}

const db = new CatalogDatabase(DB_PATH);

// Deduplicate concurrent on-demand online fetches for the same assetId
const inflightFetches = new Map<string, Promise<{ svg: string; thumbPath: string | null }>>();

function isAllowedLocalOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  } catch {
    return false;
  }
}

function setCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin && isAllowedLocalOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'X-SciFig-Sanitized, X-SciFig-Cache, Content-Length');
}

function isContainedPath(candidatePath: string, rootDir: string): boolean {
  const root = resolve(rootDir);
  const full = resolve(candidatePath);
  return full.startsWith(root + sep);
}

function isPrivateIpAddress(ip: string): boolean {
  const low = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (low === '::' || low === '::1' || low === '0.0.0.0') return true;
  if (low.startsWith('::ffff:')) {
    return isPrivateIpAddress(low.slice(7));
  }
  if (/^(?:fc|fd)[0-9a-f]{2}:/.test(low) || /^fe[89ab][0-9a-f]:/.test(low)) return true;
  if (/^127\./.test(low)) return true;
  if (/^10\./.test(low)) return true;
  if (/^192\.168\./.test(low)) return true;
  if (/^169\.254\./.test(low)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(low)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(low)) return true;
  return false;
}

async function assertPublicResolvedHost(url: URL): Promise<void> {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    if (isPrivateIpAddress(host)) throw new Error('Endereço IP privado bloqueado.');
    return;
  }
  const addrs = await dnsLookup(host, { all: true });
  if (addrs.length === 0) throw new Error('Host não resolvido.');
  for (const a of addrs) {
    if (isPrivateIpAddress(a.address)) {
      throw new Error('Host resolve para endereço IP privado/local bloqueado.');
    }
  }
}

async function safeFetchProxy(initialUrl: URL, maxHops = 3): Promise<Response> {
  let current = initialUrl;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (!LOCAL_PROXY_ALLOWED_HOSTS.has(current.hostname.toLowerCase())) {
      throw new Error('Host de redirecionamento fora da lista permitida.');
    }
    await assertPublicResolvedHost(current);
    const res = await fetch(current.toString(), {
      redirect: 'manual',
      headers: {
        'User-Agent': 'SciRender/1.0 (Open Scientific Illustration Studio)',
        Accept: 'image/svg+xml, image/png, */*'
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc || hop === maxHops) throw new Error('Redirecionamento inválido ou excessivo.');
      const nextUrl = isSafeExternalHttpsUrl(new URL(loc, current).toString());
      if (!nextUrl) throw new Error('Redirecionamento bloqueado por segurança.');
      current = nextUrl;
      continue;
    }
    return res;
  }
  throw new Error('Limite de redirecionamentos excedido.');
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  payload: unknown
): void {
  setCorsHeaders(req, res);
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  const acceptGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip');
  if (acceptGzip && raw.byteLength > 1024) {
    const compressed = gzipSync(raw, { level: 4 });
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Content-Length': compressed.byteLength,
      'Vary': 'Accept-Encoding',
      'X-SciFig-Sanitized': '1'
    });
    res.end(compressed);
    return;
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': raw.byteLength,
    'X-SciFig-Sanitized': '1'
  });
  res.end(raw);
}

function buildChemblSearchCandidates(raw: string): string[] {
  const q = raw.trim().toLowerCase();
  const cands = new Set<string>([q]);
  // Common Portuguese -> English pharmaceutical spelling rules
  const transforms: Array<[RegExp, string]> = [
    [/metasona$/i, 'methasone'],
    [/tasona$/i, 'thasone'],
    [/sona$/i, 'sone'],
    [/ida$/i, 'ide'],
    [/ina$/i, 'ine'],
    [/ato$/i, 'ate'],
    [/ol$/i, 'ol'],
    [/zole$/i, 'zole'],
    [/zol$/i, 'zole'],
    [/sartana$/i, 'sartan'],
    [/prila$/i, 'pril'],
    [/micina$/i, 'mycin'],
    [/cilina$/i, 'cillin'],
    [/morfina$/i, 'morphine'],
    [/fentanila$/i, 'fentanyl'],
    [/anfetamina$/i, 'amphetamine'],
    [/fen/gi, 'phen'],
    [/f(?=[aeiou])/gi, 'ph']
  ];
  for (const [re, rep] of transforms) {
    if (re.test(q)) {
      cands.add(q.replace(re, rep));
    }
  }
  if (q.endsWith('a') && q.length > 5) cands.add(q.slice(0, -1) + 'e');
  if (q.endsWith('o') && q.length > 5) cands.add(q.slice(0, -1) + 'e');
  if (q === 'beclometasona') cands.add('beclomethasone');
  if (q === 'budesonida') cands.add('budesonide');
  if (q === 'salbutamol') cands.add('albuterol');
  return Array.from(cands).filter((s) => s.length >= 3);
}

const chemblSearchCache = new Map<string, number>();

async function searchAndIndexChEMBLOnDemand(rawQuery: string): Promise<number> {
  const key = rawQuery.trim().toLowerCase();
  const cachedAt = chemblSearchCache.get(key);
  if (cachedAt && Date.now() - cachedAt < 10 * 60 * 1000) return 0;
  chemblSearchCache.set(key, Date.now());

  const candidates = buildChemblSearchCandidates(rawQuery);
  const toInsert: Array<{
    id: string;
    hash: string;
    titleEn: string;
    titlePt: string;
    tagsEn: string[];
    tagsPt: string[];
    categoryPath: string[];
    source: string;
    author: string;
    license: string;
    sourceUrl: string;
    remoteSvgUrl: string;
    shareAlike: boolean;
    citationDoi: null;
    extractedColors: string[];
    viewBox: null;
    format: 'svg';
    cachedSvgPath: null;
    cachedThumbPath: null;
  }> = [];
  const seen = new Set<string>();

  for (const term of candidates) {
    try {
      const url = `https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${encodeURIComponent(term)}&limit=6`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SciRender-CatalogAPI/0.1 (open-science lookup)' },
        signal: AbortSignal.timeout(7_000)
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        molecules?: Array<{
          molecule_chembl_id?: string;
          pref_name?: string | null;
          molecule_synonyms?: Array<{ molecule_synonym?: string }>;
          molecule_properties?: { full_molformula?: string | null; full_mwt?: string | null } | null;
        }>;
      };
      for (const m of data.molecules ?? []) {
        const chemblId = m.molecule_chembl_id;
        if (!chemblId || seen.has(chemblId)) continue;
        seen.add(chemblId);
        const prefName = (m.pref_name ?? term).trim();
        const formula = m.molecule_properties?.full_molformula ?? '';
        const synonyms = (m.molecule_synonyms ?? [])
          .map((s) => (s.molecule_synonym ?? '').toLowerCase().trim())
          .filter((s) => s.length > 2)
          .slice(0, 10);
        const titleBase = prefName.charAt(0).toUpperCase() + prefName.slice(1).toLowerCase();
        const displayName =
          key !== prefName.toLowerCase() && !titleBase.toLowerCase().includes(key)
            ? `${rawQuery.trim()} / ${titleBase}${formula ? ` (${formula})` : ''}`
            : `${titleBase}${formula ? ` (${formula})` : ''}`;

        toInsert.push({
          id: `chembl_live_${chemblId.toLowerCase()}`,
          hash: `pending_chembl_${chemblId.toLowerCase()}`,
          titleEn: `${titleBase}${formula ? ` (${formula})` : ''}`,
          titlePt: displayName,
          tagsEn: Array.from(new Set([...titleBase.toLowerCase().split(/\s+/), ...synonyms, term, key, chemblId.toLowerCase(), formula.toLowerCase(), 'chembl', 'molecule', 'drug', 'chemical', '2d'].filter((t) => t.length > 1))),
          tagsPt: Array.from(new Set([key, term, ...synonyms.slice(0, 5), 'farmaco', 'medicamento', 'molecula', 'quimica', 'estrutura', '2d'])),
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
      if (toInsert.length >= 6) break;
    } catch {
      // Ignore network/timeout errors and return local results
    }
  }

  if (toInsert.length > 0) {
    db.upsertAssets(toInsert);
  }
  return toInsert.length;
}

function isSafeExternalHttpsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      isPrivateIpAddress(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const LOCAL_PROXY_ALLOWED_HOSTS = new Set([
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

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 64 * 1024) throw new Error('Payload muito grande.');
    chunks.push(buf);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function slugifyCustomId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28) || 'fonte';
}

function humanizeFileName(fileName: string): string {
  return fileName
    .replace(/\.svg$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim() || 'Ícone';
}

async function importCustomSourceFromUrl(
  rawUrl: string,
  customName?: string,
  customLicense?: string
): Promise<{ ok: boolean; sourceId?: string; name?: string; indexed?: number; license?: string; message: string }> {
  const parsed = isSafeExternalHttpsUrl(rawUrl);
  if (!parsed) {
    return { ok: false, message: 'URL inválida. Use um endereço público começando com https://.' };
  }

  const ua = { 'User-Agent': 'SciRender-CatalogAPI/0.1 (custom source importer)' };
  const urlStr = parsed.toString();

  // Case 1: GitHub repository (or /tree/branch/subfolder)
  const ghMatch = /^https:\/\/github\.com\/([^/]+)\/([^/]+)(?:\/tree\/([^/]+)(?:\/(.*))?)?\/?$/i.exec(urlStr);
  if (ghMatch && ghMatch[1] && ghMatch[2]) {
    const owner = ghMatch[1];
    const repo = ghMatch[2].replace(/\.git$/i, '');
    const explicitBranch = ghMatch[3];
    const subPrefix = (ghMatch[4] ?? '').replace(/^\/|\/$/g, '');

    const infoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: ua,
      signal: AbortSignal.timeout(12_000)
    });
    if (!infoRes.ok) {
      return { ok: false, message: `Não foi possível acessar o repositório GitHub (HTTP ${infoRes.status}). Verifique se ele é público.` };
    }
    const info = (await infoRes.json()) as { default_branch?: string; license?: { spdx_id?: string }; description?: string };
    const branch = explicitBranch || info.default_branch || 'main';
    const license = (customLicense?.trim() || info.license?.spdx_id || 'Verificar licença').replace(/^NOASSERTION$/i, 'Verificar licença');
    const sourceId = `custom_${slugifyCustomId(`${owner}_${repo}`)}`;
    const sourceName = customName?.trim() || `${repo} (${owner})`;

    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {
      headers: ua,
      signal: AbortSignal.timeout(20_000)
    });
    if (!treeRes.ok) {
      return { ok: false, message: `Erro ao listar arquivos do repositório GitHub (HTTP ${treeRes.status}).` };
    }
    const tree = (await treeRes.json()) as { tree?: Array<{ path: string; type: string }> };
    const svgPaths = (tree.tree ?? [])
      .filter((t) => t.type === 'blob' && t.path.toLowerCase().endsWith('.svg'))
      .filter((t) => !subPrefix || t.path.startsWith(`${subPrefix}/`))
      .slice(0, 1500);

    if (svgPaths.length === 0) {
      return { ok: false, message: 'Nenhum arquivo .svg encontrado nesse repositório/pasta do GitHub.' };
    }

    const records = svgPaths.map((t) => {
      const fileName = t.path.split('/').pop() ?? t.path;
      const title = humanizeFileName(fileName);
      const id = `${sourceId}_${Buffer.from(t.path).toString('base64url').slice(0, 20)}`;
      return {
        id,
        hash: `pending_${id}`,
        titleEn: title,
        titlePt: title,
        tagsEn: [...title.toLowerCase().split(/\s+/), repo.toLowerCase(), owner.toLowerCase()].filter((x) => x.length > 1),
        tagsPt: [...title.toLowerCase().split(/\s+/), 'custom', 'fonte'].filter((x) => x.length > 1),
        categoryPath: ['Fontes Personalizadas', sourceName],
        source: sourceId,
        author: owner,
        license,
        sourceUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${t.path}`,
        remoteSvgUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${t.path.split('/').map(encodeURIComponent).join('/')}`,
        shareAlike: /by-sa/i.test(license),
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg' as const,
        cachedSvgPath: null,
        cachedThumbPath: null
      };
    });

    db.registerCustomSource({
      id: sourceId,
      name: sourceName,
      homeUrl: urlStr,
      defaultLicense: license,
      shareAlike: /by-sa/i.test(license),
      lastMessage: `${records.length} ícones SVG importados de ${owner}/${repo} (branch ${branch}).`
    });
    db.upsertAssets(records);

    return {
      ok: true,
      sourceId,
      name: sourceName,
      indexed: records.length,
      license,
      message: `Fonte “${sourceName}” adicionada com ${records.length} ícones SVG (${license})!`
    };
  }

  // Case 2: Direct .svg URL
  if (parsed.pathname.toLowerCase().endsWith('.svg')) {
    const fileName = parsed.pathname.split('/').pop() ?? 'icone.svg';
    const title = customName?.trim() || humanizeFileName(fileName);
    const sourceId = `custom_${slugifyCustomId(parsed.hostname)}`;
    const sourceName = `Link (${parsed.hostname})`;
    const license = customLicense?.trim() || 'Verificar licença';
    const id = `${sourceId}_${Date.now().toString(36)}`;

    db.registerCustomSource({
      id: sourceId,
      name: sourceName,
      homeUrl: parsed.origin,
      defaultLicense: license,
      shareAlike: /by-sa/i.test(license),
      lastMessage: `SVG adicionado via link direto.`
    });
    db.upsertAssets([
      {
        id,
        hash: `direct_${id}`,
        titleEn: title,
        titlePt: title,
        tagsEn: [...title.toLowerCase().split(/\s+/), parsed.hostname.toLowerCase()].filter((x) => x.length > 1),
        tagsPt: [...title.toLowerCase().split(/\s+/), 'custom', 'link'].filter((x) => x.length > 1),
        categoryPath: ['Fontes Personalizadas', sourceName],
        source: sourceId,
        author: parsed.hostname,
        license,
        sourceUrl: urlStr,
        remoteSvgUrl: urlStr,
        shareAlike: /by-sa/i.test(license),
        citationDoi: null,
        extractedColors: [],
        viewBox: null,
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      }
    ]);
    await cacheNormalizedSvgForRecord(db, id, urlStr, {
      svgStoreDir: SVG_STORE_DIR,
      thumbDir: THUMB_DIR
    });

    return {
      ok: true,
      sourceId,
      name: sourceName,
      indexed: 1,
      license,
      message: `SVG “${title}” sanitizado e adicionado em “${sourceName}”!`
    };
  }

  // Case 3: Direct .json index URL
  const res = await fetch(urlStr, { headers: ua, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    return { ok: false, message: `O site respondeu HTTP ${res.status}. Não foi possível ler o conteúdo.` };
  }
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  const body = await res.text();

  if (ct.includes('json') || parsed.pathname.toLowerCase().endsWith('.json')) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(body);
    } catch {
      return { ok: false, message: 'O link retornou um JSON inválido.' };
    }
    const items = Array.isArray(parsedJson)
      ? parsedJson
      : typeof parsedJson === 'object' && parsedJson && Array.isArray((parsedJson as { items?: unknown }).items)
      ? (parsedJson as { items: unknown[] }).items
      : [];
    const sourceId = `custom_${slugifyCustomId(customName || parsed.hostname)}`;
    const sourceName = customName?.trim() || `JSON (${parsed.hostname})`;
    const license = customLicense?.trim() || 'Verificar licença';

    const records = items
      .slice(0, 1000)
      .map((entry, idx) => {
        if (!entry || typeof entry !== 'object') return null;
        const e = entry as Record<string, unknown>;
        const rawSvgUrl = String(e['svgUrl'] ?? e['svg_url'] ?? e['url'] ?? '').trim();
        const safeSvg = isSafeExternalHttpsUrl(rawSvgUrl);
        if (!safeSvg) return null;
        const title = String(e['title'] ?? e['titleEn'] ?? e['name'] ?? `Item ${idx + 1}`).trim();
        const author = String(e['author'] ?? parsed.hostname).trim();
        const itemLic = String(e['license'] ?? license).trim();
        const id = `${sourceId}_${idx}_${slugifyCustomId(title).slice(0, 12)}`;
        return {
          id,
          hash: `pending_${id}`,
          titleEn: title,
          titlePt: String(e['titlePt'] ?? title),
          tagsEn: title.toLowerCase().split(/\s+/).filter((x) => x.length > 1),
          tagsPt: title.toLowerCase().split(/\s+/).filter((x) => x.length > 1),
          categoryPath: ['Fontes Personalizadas', sourceName],
          source: sourceId,
          author,
          license: itemLic,
          sourceUrl: String(e['sourceUrl'] ?? safeSvg.toString()),
          remoteSvgUrl: safeSvg.toString(),
          shareAlike: /by-sa/i.test(itemLic),
          citationDoi: null,
          extractedColors: [],
          viewBox: null,
          format: 'svg' as const,
          cachedSvgPath: null,
          cachedThumbPath: null
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (records.length === 0) {
      return {
        ok: false,
        message: 'JSON lido, mas nenhum item com campo `svgUrl` ou `url` (https://) foi encontrado.'
      };
    }

    db.registerCustomSource({
      id: sourceId,
      name: sourceName,
      homeUrl: urlStr,
      defaultLicense: license,
      shareAlike: /by-sa/i.test(license),
      lastMessage: `${records.length} ícones indexados via feed JSON.`
    });
    db.upsertAssets(records);
    return {
      ok: true,
      sourceId,
      name: sourceName,
      indexed: records.length,
      license,
      message: `Fonte “${sourceName}” adicionada com ${records.length} ícones do feed JSON!`
    };
  }

  // Case 4: Generic HTML page — look for direct public .svg links
  const matches = Array.from(new Set(body.match(/(?:href|src)=["']([^"']+\.svg(?:\?[^"']*)?)["']/gi) ?? []))
    .map((m) => m.replace(/^(?:href|src)=["']|["']$/gi, ''))
    .map((rel) => {
      try {
        return new URL(rel, urlStr).toString();
      } catch {
        return null;
      }
    })
    .filter((u): u is string => Boolean(u && isSafeExternalHttpsUrl(u)))
    .slice(0, 120);

  if (matches.length === 0) {
    return {
      ok: false,
      message:
        'Esse site não expõe um índice público nem links diretos .svg (provavelmente exige login ou usa carregamento dinâmico JS). Dica: use um repositório GitHub público, um link JSON/SVG direto, ou baixe e arraste o SVG para “Meus Uploads”.'
    };
  }

  const sourceId = `custom_${slugifyCustomId(customName || parsed.hostname)}`;
  const sourceName = customName?.trim() || parsed.hostname;
  const license = customLicense?.trim() || 'Verificar licença';
  const records = matches.map((svgUrl, idx) => {
    const fileName = new URL(svgUrl).pathname.split('/').pop() ?? `icon-${idx + 1}.svg`;
    const title = humanizeFileName(fileName);
    const id = `${sourceId}_${idx}_${slugifyCustomId(title).slice(0, 12)}`;
    return {
      id,
      hash: `pending_${id}`,
      titleEn: title,
      titlePt: title,
      tagsEn: [...title.toLowerCase().split(/\s+/), parsed.hostname.toLowerCase()].filter((x) => x.length > 1),
      tagsPt: [...title.toLowerCase().split(/\s+/), 'custom'].filter((x) => x.length > 1),
      categoryPath: ['Fontes Personalizadas', sourceName],
      source: sourceId,
      author: parsed.hostname,
      license,
      sourceUrl: urlStr,
      remoteSvgUrl: svgUrl,
      shareAlike: /by-sa/i.test(license),
      citationDoi: null,
      extractedColors: [],
      viewBox: null,
      format: 'svg' as const,
      cachedSvgPath: null,
      cachedThumbPath: null
    };
  });

  db.registerCustomSource({
    id: sourceId,
    name: sourceName,
    homeUrl: urlStr,
    defaultLicense: license,
    shareAlike: /by-sa/i.test(license),
    lastMessage: `${records.length} links .svg públicos encontrados na página.`
  });
  db.upsertAssets(records);
  return {
    ok: true,
    sourceId,
    name: sourceName,
    indexed: records.length,
    license,
    message: `Fonte “${sourceName}” adicionada com ${records.length} ícones SVG encontrados na página!`
  };
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(req, res);
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (req.method === 'GET' && path === '/api/catalog/health') {
    const total = db.searchAssets({ limit: 1 }).total;
    const cached = db.searchAssets({ onlyCached: true, limit: 1 }).total;
    sendJson(req, res, 200, { ok: true, totalIndexed: total, cachedSvgs: cached });
    return;
  }

  if (req.method === 'GET' && path === '/api/catalog/sources') {
    sendJson(req, res, 200, { sources: db.getSourcesStatus() });
    return;
  }

  if (req.method === 'POST' && path === '/api/catalog/sources/import') {
    try {
      const body = await readJsonBody(req);
      const rawUrl = String(body['url'] ?? '').trim();
      const customName = body['name'] ? String(body['name']) : undefined;
      const customLicense = body['license'] ? String(body['license']) : undefined;
      const out = await importCustomSourceFromUrl(rawUrl, customName, customLicense);
      sendJson(req, res, out.ok ? 200 : 400, out);
    } catch (err) {
      console.error('[sources/import]', err);
      sendJson(req, res, 400, { ok: false, message: 'Erro ao importar fonte.' });
    }
    return;
  }

  if (req.method === 'GET' && path === '/api/catalog/search') {
    const q = url.searchParams.get('q') ?? undefined;
    const source = url.searchParams.get('source') ?? undefined;
    const license = url.searchParams.get('license') ?? undefined;
    const category = url.searchParams.get('category') ?? undefined;
    const onlyCached = url.searchParams.get('onlyCached') === 'true';
    const excludeShareAlike = url.searchParams.get('excludeShareAlike') === 'true';
    const excludeSourcesParam = url.searchParams.get('excludeSources') ?? '';
    const excludeSources = excludeSourcesParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const limit = parseInt(url.searchParams.get('limit') ?? '60', 10);
    const offset = parseInt(url.searchParams.get('offset') ?? '0', 10);

    const parsedLimit = Number.isFinite(limit) ? limit : 60;
    const parsedOffset = Number.isFinite(offset) ? offset : 0;
    const trimmedQ = q && q.trim() ? q.trim() : undefined;
    const normSource = source && source !== 'all' ? source : undefined;
    const normCategory = category && category !== 'all' ? category : undefined;

    let result = db.searchAssets({
      q: trimmedQ,
      source: normSource,
      excludeSources: excludeSources.length > 0 ? excludeSources : undefined,
      license: license && license !== 'all' ? license : undefined,
      category: normCategory,
      onlyCached,
      excludeShareAlike,
      limit: parsedLimit,
      offset: parsedOffset
    });

    // Live fallback to EMBL-EBI ChEMBL (2.4M+ molecules) for pharmaceutical/chemical searches
    const canQueryLiveChembl =
      Boolean(trimmedQ) &&
      trimmedQ!.length >= 4 &&
      !trimmedQ!.includes('|') &&
      parsedOffset === 0 &&
      !onlyCached &&
      !excludeShareAlike &&
      !excludeSources.includes('chembl') &&
      (!normSource || normSource === 'chembl') &&
      (!normCategory || normCategory.includes('Moléculas') || normCategory.includes('Fármacos')) &&
      (result.total === 0 || (normSource === 'chembl' && result.total < 3));

    if (canQueryLiveChembl && trimmedQ) {
      const added = await searchAndIndexChEMBLOnDemand(trimmedQ);
      if (added > 0) {
        result = db.searchAssets({
          q: trimmedQ,
          source: normSource,
          excludeSources: excludeSources.length > 0 ? excludeSources : undefined,
          license: license && license !== 'all' ? license : undefined,
          category: normCategory,
          onlyCached,
          excludeShareAlike,
          limit: parsedLimit,
          offset: parsedOffset
        });
      }
    }

    sendJson(req, res, 200, result);
    return;
  }

  const svgMatch = /^\/api\/catalog\/assets\/([^/]+)\/svg$/.exec(path);
  if (req.method === 'GET' && svgMatch && svgMatch[1]) {
    const assetId = decodeURIComponent(svgMatch[1]);
    const row = db.getAssetRowById(assetId);
    if (!row) {
      sendJson(req, res, 404, { error: 'Ativo não encontrado no catálogo.' });
      return;
    }

    const cachedPath = row['cached_svg_path'] ? String(row['cached_svg_path']) : null;
    if (cachedPath && isContainedPath(cachedPath, SVG_STORE_DIR) && existsSync(cachedPath)) {
      const svg = readFileSync(cachedPath, 'utf8');
      setCorsHeaders(req, res);
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'X-SciFig-Cache': 'HIT',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      });
      res.end(svg);
      return;
    }

    const remoteUrl = row['remote_svg_url'] ? String(row['remote_svg_url']) : null;
    if (!remoteUrl) {
      sendJson(req, res, 404, { error: 'Ativo sem SVG em cache ou URL remota verificada.' });
      return;
    }

    try {
      let pending = inflightFetches.get(assetId);
      if (!pending) {
        pending = cacheNormalizedSvgForRecord(db, assetId, remoteUrl, {
          svgStoreDir: SVG_STORE_DIR,
          thumbDir: THUMB_DIR
        }).finally(() => inflightFetches.delete(assetId));
        inflightFetches.set(assetId, pending);
      }
      const { svg } = await pending;
      setCorsHeaders(req, res);
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'X-SciFig-Cache': 'MISS-FETCHED',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      });
      res.end(svg);
    } catch (err) {
      console.error('[assets/svg]', err);
      sendJson(req, res, 502, {
        error: 'Falha ao coletar e normalizar SVG online.'
      });
    }
    return;
  }

  const thumbMatch = /^\/api\/catalog\/assets\/([^/]+)\/thumb$/.exec(path);
  if (req.method === 'GET' && thumbMatch && thumbMatch[1]) {
    const assetId = decodeURIComponent(thumbMatch[1]);
    const row = db.getAssetRowById(assetId);
    if (!row) {
      sendJson(req, res, 404, { error: 'Ativo não encontrado.' });
      return;
    }

    const cachedThumb = row['cached_thumb_path'] ? String(row['cached_thumb_path']) : null;
    if (cachedThumb && isContainedPath(cachedThumb, THUMB_DIR) && existsSync(cachedThumb)) {
      const png = readFileSync(cachedThumb);
      setCorsHeaders(req, res);
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
        'X-SciFig-Cache': 'HIT',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(png);
      return;
    }

    // Fallback: fetch/normalize SVG on demand and serve PNG thumbnail (or SVG if thumb failed)
    const remoteUrl = row['remote_svg_url'] ? String(row['remote_svg_url']) : null;
    if (remoteUrl) {
      try {
        let pending = inflightFetches.get(assetId);
        if (!pending) {
          pending = cacheNormalizedSvgForRecord(db, assetId, remoteUrl, {
            svgStoreDir: SVG_STORE_DIR,
            thumbDir: THUMB_DIR
          }).finally(() => inflightFetches.delete(assetId));
          inflightFetches.set(assetId, pending);
        }
        const fetched = await pending;
        if (fetched.thumbPath && isContainedPath(fetched.thumbPath, THUMB_DIR) && existsSync(fetched.thumbPath)) {
          setCorsHeaders(req, res);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=86400',
            'X-Content-Type-Options': 'nosniff'
          });
          res.end(readFileSync(fetched.thumbPath));
          return;
        }
        setCorsHeaders(req, res);
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox"
        });
        res.end(fetched.svg);
        return;
      } catch (err) {
        console.error('[assets/thumb]', err);
        sendJson(req, res, 502, { error: 'Falha ao gerar miniatura online.' });
        return;
      }
    }

    sendJson(req, res, 404, { error: 'Miniatura indisponível.' });
    return;
  }

  const metaMatch = /^\/api\/catalog\/assets\/([^/]+)$/.exec(path);
  if (req.method === 'GET' && metaMatch && metaMatch[1]) {
    const assetId = decodeURIComponent(metaMatch[1]);
    const row = db.getAssetRowById(assetId);
    if (!row) {
      sendJson(req, res, 404, { error: 'Ativo não encontrado.' });
      return;
    }
    sendJson(req, res, 200, { item: db.mapRowToCatalogItem(row) });
    return;
  }

  if (req.method === 'POST' && path === '/api/catalog/assets/batch-svg') {
    let body = '';
    for await (const chunk of req) {
      body += chunk.toString();
      if (body.length > 256 * 1024) {
        sendJson(req, res, 413, { error: 'Payload muito grande.' });
        return;
      }
    }
    try {
      const parsed = JSON.parse(body) as { ids?: unknown };
      const ids = Array.isArray(parsed.ids)
        ? parsed.ids.filter((x): x is string => typeof x === 'string').slice(0, 600)
        : [];
      const svgs: Record<string, string> = {};
      for (const id of ids) {
        const row = db.getAssetRowById(id);
        if (!row) continue;
        const rawPath = row['cached_svg_path'] ? String(row['cached_svg_path']) : null;
        if (!rawPath) continue;
        const resolved =
          rawPath && isContainedPath(rawPath, SVG_STORE_DIR) && existsSync(rawPath)
            ? rawPath
            : isContainedPath(join(SVG_STORE_DIR, `${id}.svg`), SVG_STORE_DIR)
              ? join(SVG_STORE_DIR, `${id}.svg`)
              : null;
        if (resolved && existsSync(resolved)) {
          svgs[id] = readFileSync(resolved, 'utf8');
        }
      }
      sendJson(req, res, 200, { count: Object.keys(svgs).length, svgs });
    } catch (err) {
      console.error('[batch-svg]', err);
      sendJson(req, res, 400, { error: 'JSON inválido.' });
    }
    return;
  }

  if (req.method === 'GET' && path === '/api/catalog/proxy-svg') {
    const target = url.searchParams.get('url');
    const parsed = target ? isSafeExternalHttpsUrl(target) : null;
    if (!parsed || !LOCAL_PROXY_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
      sendJson(req, res, 403, { error: 'Host fora da lista científica permitida.' });
      return;
    }
    try {
      const upstream = await safeFetchProxy(parsed, 3);
      if (!upstream.ok) {
        sendJson(req, res, upstream.status, { error: `Upstream HTTP ${upstream.status}` });
        return;
      }
      const cl = Number(upstream.headers.get('content-length') ?? 0);
      if (Number.isFinite(cl) && cl > SVG_LIMITS.maxBytes * 2) {
        sendJson(req, res, 413, { error: 'Arquivo externo excede o limite permitido.' });
        return;
      }
      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.byteLength > SVG_LIMITS.maxBytes * 2) {
        sendJson(req, res, 413, { error: 'Arquivo externo excede o limite permitido.' });
        return;
      }
      const rawCt = (upstream.headers.get('content-type') ?? '').toLowerCase();
      const head = body.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
      const isPng = rawCt.startsWith('image/png') || (body.byteLength >= 8 && body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47);
      const isSvg =
        rawCt.includes('image/svg+xml') ||
        /\.svg(\/content)?$/i.test(parsed.pathname) ||
        head.startsWith('<svg') ||
        head.startsWith('<?xml');

      if (!isPng && !isSvg) {
        sendJson(req, res, 415, { error: 'Tipo de conteúdo não permitido pelo proxy.' });
        return;
      }

      if (isPng) {
        setCorsHeaders(req, res);
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox"
        });
        res.end(body);
        return;
      }

      const normalized = normalizeSvg(body.toString('utf8'));
      setCorsHeaders(req, res);
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'X-SciFig-Sanitized': '1',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      });
      res.end(normalized.svg);
    } catch (err) {
      console.error('[proxy-svg]', err);
      sendJson(req, res, 502, { error: 'Falha ao buscar SVG externo.' });
    }
    return;
  }

  if (req.method === 'POST' && path === '/api/ai/diagram') {
    const chunks: Buffer[] = [];
    let total = 0;
    const maxBytes = 5 * 1024 * 1024;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        sendJson(req, res, 413, { ok: false, error: 'Imagem muito grande (máx. 3 MB).' });
        return;
      }
      chunks.push(buf);
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }
    const webReq = new Request(`http://127.0.0.1:${PORT}/api/ai/diagram`, {
      method: 'POST',
      headers,
      body: Buffer.concat(chunks)
    });
    const handleAiDiagramPost = await getLocalAiDiagramHandler();
    const webRes = await handleAiDiagramPost({ request: webReq, env: loadLocalGeminiEnv() });
    const outBuf = Buffer.from(await webRes.arrayBuffer());
    const outHeaders: Record<string, string> = {};
    webRes.headers.forEach((v, k) => {
      outHeaders[k] = v;
    });
    res.writeHead(webRes.status, outHeaders);
    res.end(outBuf);
    return;
  }

  if (req.method === 'POST' && path === '/api/catalog/sync') {
    try {
      const summaries = await ingestAllConfiguredSources(db, {
        prefetchSvgCount: 100,
        concurrency: 8,
        svgStoreDir: SVG_STORE_DIR,
        thumbDir: THUMB_DIR
      });
      sendJson(req, res, 200, { ok: true, summaries });
    } catch (err) {
      console.error('[catalog/sync]', err);
      sendJson(req, res, 500, { error: 'Falha na sincronização online.' });
    }
    return;
  }

  if (tryServeEditorStatic(req, res, path)) {
    return;
  }

  sendJson(req, res, 404, { error: 'Rota não encontrada.' });
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[catalog-api]', err);
    if (!res.headersSent) {
      sendJson(req, res, 500, { error: 'Erro interno do servidor.' });
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  const stats = db.searchAssets({ limit: 1 }).total;
  const hasDist = existsSync(join(EDITOR_DIST_DIR, 'index.html'));
  console.log(
    `SciRender local ouvindo em http://127.0.0.1:${PORT} (${stats} itens no SQLite FTS5${hasDist ? ' · UI em /editor' : ''})`
  );
});
