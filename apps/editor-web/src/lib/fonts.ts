/**
 * Complete local typography & multi-provider font manager for SciRender.
 * - System presets + optional Chromium Local Font Access API (`window.queryLocalFonts()`)
 * - Lazy 200+ Google Fonts / Fontsource catalog (`/data/google-fonts-catalog.json`, 0 KB in JS bundle)
 * - Dual CDN provider (`google` or privacy-friendly `fontsource` via jsDelivr) with auto-fallback
 * - Local custom font upload (.ttf, .otf, .woff, .woff2) persisted in IndexedDB
 * - Favorites, recents (last 10), and curated journal font pairings persisted in localStorage
 */

export type FontCategory = 'sans' | 'serif' | 'mono' | 'display' | 'handwriting';
export type FontProvider = 'google' | 'fontsource';

export interface FontPreset {
  family: string;
  label: string;
  group: 'sans' | 'serif' | 'mono';
  googleFamily?: string;
}

export interface FontCatalogEntry {
  id: string;
  label: string;
  family: string;
  category: FontCategory;
  weights: number[];
  italic: boolean;
  ptBr: boolean;
  sci?: boolean;
  tags?: string[];
}

export interface SystemFontRecord {
  family: string;
  fullName: string;
  label: string;
  category: FontCategory;
  weights: number[];
  italic: boolean;
}

export interface FontPairingPreset {
  id: string;
  namePt: string;
  nameEn: string;
  titleLabel: string;
  titleFamily: string;
  bodyLabel: string;
  bodyFamily: string;
  notePt: string;
  noteEn: string;
}

export const SCIENTIFIC_FONT_PRESETS: readonly FontPreset[] = [
  // Sans-serif (standard for Nature / Science / Cell figures)
  { family: 'Segoe UI, Liberation Sans, Arial, sans-serif', label: 'Segoe UI / Sans', group: 'sans' },
  { family: 'Arial, Helvetica, sans-serif', label: 'Arial / Helvetica', group: 'sans' },
  { family: 'Inter, Arial, sans-serif', label: 'Inter', group: 'sans', googleFamily: 'Inter:wght@400;600;700' },
  { family: 'Roboto, Arial, sans-serif', label: 'Roboto', group: 'sans', googleFamily: 'Roboto:ital,wght@0,400;0,700;1,400' },
  { family: 'Space Grotesk, Arial, sans-serif', label: 'Space Grotesk', group: 'sans', googleFamily: 'Space+Grotesk:wght@400;600;700' },
  // Serif (classic academic / thesis typography)
  { family: 'Georgia, Times New Roman, serif', label: 'Georgia / Times', group: 'serif' },
  { family: 'Times New Roman, Times, serif', label: 'Times New Roman', group: 'serif' },
  { family: 'Merriweather, Georgia, serif', label: 'Merriweather', group: 'serif', googleFamily: 'Merriweather:ital,wght@0,400;0,700;1,400' },
  { family: 'EB Garamond, Georgia, serif', label: 'EB Garamond', group: 'serif', googleFamily: 'EB+Garamond:ital,wght@0,400;0,700;1,400' },
  // Monospace (DNA/RNA sequences, chemical formulas, code)
  { family: 'Consolas, Courier New, monospace', label: 'Consolas / Courier', group: 'mono' },
  { family: 'JetBrains Mono, monospace', label: 'JetBrains Mono', group: 'mono', googleFamily: 'JetBrains+Mono:wght@400;700' }
];

export const FONT_PAIRINGS: readonly FontPairingPreset[] = [
  {
    id: 'inter-merri',
    namePt: 'Editorial Moderno',
    nameEn: 'Modern Editorial',
    titleLabel: 'Inter',
    titleFamily: 'Inter, Arial, sans-serif',
    bodyLabel: 'Merriweather',
    bodyFamily: 'Merriweather, Georgia, serif',
    notePt: 'Títulos limpos + rótulos clássicos',
    noteEn: 'Clean headings + classic labels'
  },
  {
    id: 'space-jb',
    namePt: 'Bioinformática & Tech',
    nameEn: 'Bioinformatics & Tech',
    titleLabel: 'Space Grotesk',
    titleFamily: 'Space Grotesk, Arial, sans-serif',
    bodyLabel: 'JetBrains Mono',
    bodyFamily: 'JetBrains Mono, Consolas, monospace',
    notePt: 'Ótimo para sequências e código',
    noteEn: 'Great for sequences & code'
  },
  {
    id: 'arial-times',
    namePt: 'Clássico Acadêmico',
    nameEn: 'Academic Classic',
    titleLabel: 'Arial',
    titleFamily: 'Arial, Helvetica, sans-serif',
    bodyLabel: 'Times New Roman',
    bodyFamily: 'Times New Roman, Times, serif',
    notePt: '100% offline em qualquer PC',
    noteEn: '100% offline on every PC'
  },
  {
    id: 'jakarta-plex',
    namePt: 'Estúdio Científico',
    nameEn: 'Scientific Studio',
    titleLabel: 'Plus Jakarta Sans',
    titleFamily: 'Plus Jakarta Sans, Arial, sans-serif',
    bodyLabel: 'IBM Plex Sans',
    bodyFamily: 'IBM Plex Sans, Arial, sans-serif',
    notePt: 'Clareza editorial em colunas estreitas',
    noteEn: 'Crisp clarity in narrow columns'
  },
  {
    id: 'stix-source',
    namePt: 'Teses & Equações',
    nameEn: 'Theses & Equations',
    titleLabel: 'STIX Two Text',
    titleFamily: 'STIX Two Text, Georgia, serif',
    bodyLabel: 'Source Sans 3',
    bodyFamily: 'Source Sans 3, Arial, sans-serif',
    notePt: 'Excelente cobertura de símbolos',
    noteEn: 'Rich mathematical & Greek coverage'
  },
  {
    id: 'atkinson-mono',
    namePt: 'Alta Legibilidade',
    nameEn: 'High Legibility',
    titleLabel: 'Atkinson Hyperlegible',
    titleFamily: 'Atkinson Hyperlegible, Arial, sans-serif',
    bodyLabel: 'IBM Plex Mono',
    bodyFamily: 'IBM Plex Mono, Consolas, monospace',
    notePt: 'Acessível para baixa visão',
    noteEn: 'Accessible low-vision pairing'
  }
];

export interface CustomFontRecord {
  id: string;
  name: string;
  family: string;
  dataUrl: string;
  createdAt: string;
}

const FONT_DB_NAME = 'scirender-fonts-v1';
const FONT_STORE = 'fonts';
const FAV_FONTS_KEY = 'scirender-fav-fonts-v1';
const RECENT_FONTS_KEY = 'scirender-recent-fonts-v1';
const PROVIDER_KEY = 'scirender-font-provider-v1';
const MAX_RECENTS = 10;

const loadedGoogleSpecs = new Set<string>();
const loadedFontsourceKeys = new Set<string>();
const loadedPreviewKeys = new Set<string>();
const loadedCustom = new Set<string>();
const failedFontFamilies = new Set<string>();

let cachedCatalog: FontCatalogEntry[] | null = null;
let catalogPromise: Promise<FontCatalogEntry[]> | null = null;

export function isFontWeightBold(w: string | number | undefined): boolean {
  if (!w) return false;
  if (w === 'bold') return true;
  const num = Number(w);
  return Number.isFinite(num) && num >= 600;
}

const STATIC_GOOGLE_PREVIEW_SUBSET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789áéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇH₂O→Ca²⁺·µmαβ±';

export function getSavedFontProvider(): FontProvider {
  try {
    return localStorage.getItem(PROVIDER_KEY) === 'google' ? 'google' : 'fontsource';
  } catch {
    return 'fontsource';
  }
}

export function setSavedFontProvider(provider: FontProvider): void {
  try {
    localStorage.setItem(PROVIDER_KEY, provider);
  } catch {}
}

export function getFavoriteFontIds(): string[] {
  try {
    const raw = localStorage.getItem(FAV_FONTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteFontId(id: string): string[] {
  const cur = getFavoriteFontIds();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
  try {
    localStorage.setItem(FAV_FONTS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function getRecentFontFamilies(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_FONTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentFontFamily(family: string): string[] {
  const clean = family.trim();
  if (!clean) return getRecentFontFamilies();
  const next = [clean, ...getRecentFontFamilies().filter((x) => x !== clean)].slice(0, MAX_RECENTS);
  try {
    localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function getPrimaryFontName(familyStack: string): string {
  return (familyStack.split(',')[0] ?? familyStack).replace(/["']/g, '').trim();
}

export function isLocalFontCached(familyStack: string): boolean {
  const primary = getPrimaryFontName(familyStack).toLowerCase();
  if (!primary) return false;
  if (loadedCustom.has(getPrimaryFontName(familyStack))) return true;
  if (
    ['arial', 'helvetica', 'segoe ui', 'liberation sans', 'georgia', 'times new roman', 'times', 'consolas', 'courier new'].includes(
      primary
    )
  ) {
    return true;
  }
  for (const k of loadedGoogleSpecs) {
    if (k.toLowerCase().startsWith(`${primary}:`)) return true;
  }
  for (const k of loadedFontsourceKeys) {
    if (k.toLowerCase().startsWith(`${primary.replace(/\s+/g, '-')}:`)) return true;
  }
  return false;
}

export function isLocalOnlyFontFamily(
  familyStack: string,
  customFonts: readonly CustomFontRecord[],
  systemFonts: readonly SystemFontRecord[] = []
): boolean {
  const primary = getPrimaryFontName(familyStack).toLowerCase();
  if (customFonts.some((f) => f.family === familyStack || f.name.toLowerCase() === primary)) {
    return true;
  }
  if (systemFonts.some((f) => f.family === familyStack || f.label.toLowerCase() === primary)) {
    return true;
  }
  return false;
}

export async function loadFontCatalog(): Promise<FontCatalogEntry[]> {
  if (cachedCatalog) return cachedCatalog;
  if (!catalogPromise) {
    catalogPromise = fetch('/data/google-fonts-catalog.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ fonts: FontCatalogEntry[] }>;
      })
      .then((data) => {
        cachedCatalog = data.fonts ?? [];
        return cachedCatalog;
      })
      .catch((err) => {
        catalogPromise = null;
        throw err;
      });
  }
  return catalogPromise;
}

function loadCssStylesheet(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(`Failed to load ${href}`));
    document.head.appendChild(link);
  });
}

async function loadFromFontsource(slug: string, label: string, weight: number, italic: boolean): Promise<void> {
  const style = italic ? 'italic' : 'normal';
  const key = `${slug}:${weight}:${style}`;
  if (loadedFontsourceKeys.has(key)) return;
  const url = `https://cdn.jsdelivr.net/fontsource/fonts/${encodeURIComponent(slug)}@latest/latin-${weight}-${style}.woff2`;
  const face = new FontFace(label, `url(${url})`, { weight: String(weight), style });
  const loaded = await face.load();
  document.fonts.add(loaded);
  loadedFontsourceKeys.add(key);
}

/**
 * Loads a catalog font on demand using the selected provider (`google` or privacy-friendly `fontsource`).
 * Automatically falls back from Google Fonts -> Fontsource CDN on network/block error.
 */
export async function loadCatalogFont(
  entry: Pick<FontCatalogEntry, 'id' | 'label' | 'weights' | 'italic'>,
  opts: {
    provider?: FontProvider;
    weight?: number;
    italic?: boolean;
    previewText?: string;
  } = {}
): Promise<{ ok: boolean; usedProvider: FontProvider | 'offline-fallback' }> {
  const provider = opts.provider ?? getSavedFontProvider();
  const targetWeight = entry.weights.includes(opts.weight ?? 400)
    ? (opts.weight ?? 400)
    : entry.weights[0] ?? 400;
  const wantItalic = Boolean(opts.italic && entry.italic);
  const preview = opts.previewText?.trim();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, usedProvider: 'offline-fallback' };
  }

  const googleFamilyName = entry.label.replace(/\s+/g, '+');
  const tryGoogle = async (): Promise<void> => {
    const key = preview
      ? `${entry.label}:preview:${targetWeight}`
      : `${entry.label}:full:${entry.weights.join(',')}:${entry.italic ? 'i' : 'n'}`;
    if (preview && loadedPreviewKeys.has(key)) return;
    if (!preview && loadedGoogleSpecs.has(key)) return;

    let spec: string;
    if (preview) {
      spec = `${googleFamilyName}:wght@${targetWeight}`;
      // Never send user-typed manuscript text in external URL query strings
      const href = `https://fonts.googleapis.com/css2?family=${spec}&text=${encodeURIComponent(STATIC_GOOGLE_PREVIEW_SUBSET)}&display=swap`;
      await loadCssStylesheet(href);
      loadedPreviewKeys.add(key);
    } else {
      const tuples: string[] = [];
      for (const w of entry.weights) tuples.push(`0,${w}`);
      if (entry.italic) {
        const itWeights = entry.weights.includes(400) ? [400] : [entry.weights[0] ?? 400];
        if (entry.weights.includes(700) && !itWeights.includes(700)) itWeights.push(700);
        for (const w of itWeights) tuples.push(`1,${w}`);
      }
      tuples.sort();
      spec = entry.italic
        ? `${googleFamilyName}:ital,wght@${tuples.join(';')}`
        : `${googleFamilyName}:wght@${entry.weights.join(';')}`;
      const href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
      await loadCssStylesheet(href);
      loadedGoogleSpecs.add(key);
    }
  };

  const tryFontsource = async (): Promise<void> => {
    if (preview) {
      await loadFromFontsource(entry.id, entry.label, targetWeight, wantItalic);
      return;
    }
    const jobs: Promise<void>[] = [
      loadFromFontsource(entry.id, entry.label, targetWeight, wantItalic)
    ];
    // Warm regular & bold if present so canvas switching feels instant
    if (entry.weights.includes(400) && targetWeight !== 400) {
      jobs.push(loadFromFontsource(entry.id, entry.label, 400, false).catch(() => {}));
    }
    if (entry.weights.includes(700) && targetWeight !== 700) {
      jobs.push(loadFromFontsource(entry.id, entry.label, 700, false).catch(() => {}));
    }
    await Promise.all(jobs);
  };

  try {
    if (provider === 'fontsource') {
      await tryFontsource();
      return { ok: true, usedProvider: 'fontsource' };
    }
    await tryGoogle();
    return { ok: true, usedProvider: 'google' };
  } catch {
    // Only fall back from Google -> Fontsource; never silently send requests to Google
    // when the user chose the privacy-friendly Fontsource provider.
    if (provider === 'google') {
      try {
        await tryFontsource();
        return { ok: true, usedProvider: 'fontsource' };
      } catch {
        // fall through to offline-fallback
      }
    }
    failedFontFamilies.add(entry.label);
    return { ok: false, usedProvider: 'offline-fallback' };
  }
}

export function loadGoogleFontIfNeeded(familyValue: string): void {
  const preset = SCIENTIFIC_FONT_PRESETS.find((p) => p.family === familyValue);
  const provider = getSavedFontProvider();
  if (preset?.googleFamily) {
    const slug = preset.label.toLowerCase().replace(/\s+/g, '-');
    const idKey = `${preset.label}:preset`;
    if (loadedGoogleSpecs.has(idKey) || loadedFontsourceKeys.has(`${slug}:400:normal`)) return;
    if (provider === 'fontsource') {
      void loadFromFontsource(slug, preset.label, 400, false).catch(() => {
        failedFontFamilies.add(preset.label);
      });
    } else {
      loadedGoogleSpecs.add(idKey);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${preset.googleFamily}&display=swap`;
      document.head.appendChild(link);
    }
    return;
  }

  // Also check lazy catalog cache if already fetched
  const primary = getPrimaryFontName(familyValue).toLowerCase();
  const hit = cachedCatalog?.find((c) => c.family === familyValue || c.label.toLowerCase() === primary);
  if (hit) {
    void loadCatalogFont(hit, { provider });
  }
}

export function isLocalFontAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'queryLocalFonts' in window;
}

/**
 * Optional Chromium Local Font Access API (`window.queryLocalFonts()`).
 * Gracefully throws a clear message in Firefox / Safari or on permission denial.
 */
export async function loadSystemFonts(): Promise<SystemFontRecord[]> {
  if (!isLocalFontAccessSupported()) {
    throw new Error('Local Font Access API disponível apenas em navegadores Chromium (Chrome/Edge/Brave).');
  }
  const fn = (window as unknown as {
    queryLocalFonts: () => Promise<Array<{ family: string; fullName: string; style: string }>>;
  }).queryLocalFonts;
  const rows = await fn();
  const byFamily = new Map<string, { italic: boolean; styles: Set<string> }>();
  for (const r of rows) {
    if (!r.family) continue;
    let cur = byFamily.get(r.family);
    if (!cur) {
      cur = { italic: false, styles: new Set() };
      byFamily.set(r.family, cur);
    }
    const st = (r.style ?? '').toLowerCase();
    cur.styles.add(st);
    if (st.includes('italic') || st.includes('oblique')) cur.italic = true;
  }

  const out: SystemFontRecord[] = [];
  for (const [family, info] of byFamily.entries()) {
    const weights = new Set<number>([400]);
    for (const s of info.styles) {
      if (s.includes('thin')) weights.add(100);
      if (s.includes('light')) weights.add(300);
      if (s.includes('medium')) weights.add(500);
      if (s.includes('semibold') || s.includes('demi')) weights.add(600);
      if (s.includes('bold')) weights.add(700);
      if (s.includes('black') || s.includes('heavy')) weights.add(900);
    }
    out.push({
      family: `"${family}", sans-serif`,
      fullName: family,
      label: family,
      category: /mono|consol|courier|code/i.test(family)
        ? 'mono'
        : /serif|georgia|times|garamond|cambria|palatino|baskerville/i.test(family)
        ? 'serif'
        : /script|brush|hand|comic|cursive/i.test(family)
        ? 'handwriting'
        : 'sans',
      weights: [...weights].sort((a, b) => a - b),
      italic: info.italic
    });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(FONT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FONT_STORE)) {
        req.result.createObjectStore(FONT_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function registerFontFace(name: string, dataUrl: string): Promise<void> {
  if (loadedCustom.has(name)) return Promise.resolve();
  const face = new FontFace(name, `url(${dataUrl})`);
  return face.load().then((loaded) => {
    document.fonts.add(loaded);
    loadedCustom.add(name);
  });
}

export async function listCustomFonts(): Promise<CustomFontRecord[]> {
  try {
    const db = await openFontDb();
    const rows = await new Promise<CustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE, 'readonly');
      const req = tx.objectStore(FONT_STORE).getAll();
      req.onsuccess = () => resolve((req.result as CustomFontRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function hydrateCustomFonts(): Promise<CustomFontRecord[]> {
  const fonts = await listCustomFonts();
  for (const f of fonts) {
    try {
      await registerFontFace(f.name, f.dataUrl);
    } catch {
      // Ignore corrupt font entry
    }
  }
  return fonts;
}

export async function importCustomFontFile(file: File): Promise<CustomFontRecord> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
    throw new Error('Formato inválido. Use .ttf, .otf, .woff ou .woff2.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Arquivo de fonte muito grande (máx. 10 MB).');
  }

  const baseName = file.name
    .replace(/\.(ttf|otf|woff2?)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-zA-Z0-9\sÀ-ÿ]/g, '')
    .trim() || 'Fonte Custom';

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler arquivo de fonte.'));
    reader.readAsDataURL(file);
  });

  await registerFontFace(baseName, dataUrl);

  const rec: CustomFontRecord = {
    id: `font_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: baseName,
    family: `"${baseName}", sans-serif`,
    dataUrl,
    createdAt: new Date().toISOString()
  };

  const db = await openFontDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FONT_STORE, 'readwrite');
    tx.objectStore(FONT_STORE).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();

  return rec;
}

export async function deleteCustomFont(id: string): Promise<void> {
  const db = await openFontDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FONT_STORE, 'readwrite');
    tx.objectStore(FONT_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
