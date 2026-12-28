/**
 * Local typography & custom font manager for SciRender.
 * - Curated scientific/editorial presets (system + on-demand Google Fonts)
 * - Client-side font import (.ttf, .otf, .woff, .woff2) via native FontFace API
 * - Persisted locally in IndexedDB (`scirender-fonts-v1`) so imported fonts work offline
 */

export interface FontPreset {
  family: string;
  label: string;
  group: 'sans' | 'serif' | 'mono';
  googleFamily?: string;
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

export interface CustomFontRecord {
  id: string;
  name: string;
  family: string;
  dataUrl: string;
  createdAt: string;
}

const FONT_DB_NAME = 'scirender-fonts-v1';
const FONT_STORE = 'fonts';
const loadedGoogle = new Set<string>();
const loadedCustom = new Set<string>();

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

export function loadGoogleFontIfNeeded(familyValue: string): void {
  const preset = SCIENTIFIC_FONT_PRESETS.find((p) => p.family === familyValue);
  if (!preset?.googleFamily || loadedGoogle.has(preset.googleFamily)) return;
  loadedGoogle.add(preset.googleFamily);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${preset.googleFamily}&display=swap`;
  document.head.appendChild(link);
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
