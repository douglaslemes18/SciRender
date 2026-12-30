/**
 * Normalized guide-layout presets & user-saved ruler guide layouts.
 * All ratios are stored in 0..1 relative to the chosen paper/artboard dimensions,
 * so every layout adapts seamlessly across A4, 16:9, 1080×1080, mm, cm, and px.
 */

export type GuidePresetId =
  | 'center'
  | 'thirds'
  | 'safe-center'
  | 'columns-2'
  | 'columns-3'
  | 'modular-4x3';

export interface NormalizedGuide {
  axis: 'x' | 'y';
  /** 0..1 fraction of paper width (for axis 'x') or height (for axis 'y'). */
  ratio: number;
}

export interface WorldGuide {
  axis: 'x' | 'y';
  position: number;
}

export interface SavedGuideLayout {
  id: string;
  name: string;
  guides: NormalizedGuide[];
  createdAt: string;
}

export interface GuideSpacingOptions {
  /** Outer page margin in percent (0..25). */
  marginPct?: number;
  /** Gap/gutter between columns or modular cells in percent (0..15). */
  gutterPct?: number;
}

export interface GuidePresetMeta {
  id: GuidePresetId;
  levelPt: string;
  levelEn: string;
  namePt: string;
  nameEn: string;
  descPt: string;
  descEn: string;
  usesMargin: boolean;
  usesGutter: boolean;
}

export const GUIDE_PRESETS: readonly GuidePresetMeta[] = [
  {
    id: 'center',
    levelPt: 'Simples',
    levelEn: 'Simple',
    namePt: 'Cruz central',
    nameEn: 'Center cross',
    descPt: 'Exatamente no meio do papel (X e Y = 50%)',
    descEn: 'Exact paper center (X and Y = 50%)',
    usesMargin: false,
    usesGutter: false
  },
  {
    id: 'thirds',
    levelPt: 'Simples',
    levelEn: 'Simple',
    namePt: 'Regra dos terços (3×3)',
    nameEn: 'Rule of thirds (3×3)',
    descPt: 'Equilíbrio visual em 33,3% e 66,7%',
    descEn: 'Visual balance at 33.3% and 66.7%',
    usesMargin: false,
    usesGutter: false
  },
  {
    id: 'safe-center',
    levelPt: 'Mediano',
    levelEn: 'Medium',
    namePt: 'Margens seguras + centro',
    nameEn: 'Safe margins + center',
    descPt: '4 margens externas + cruz central do papel',
    descEn: '4 outer margins + exact paper center',
    usesMargin: true,
    usesGutter: false
  },
  {
    id: 'columns-2',
    levelPt: 'Mediano',
    levelEn: 'Medium',
    namePt: '2 colunas com calha (A | B)',
    nameEn: '2 columns w/ gutter (A | B)',
    descPt: 'Comparação lado a lado com espaçamento central',
    descEn: 'Side-by-side comparison with central gutter',
    usesMargin: true,
    usesGutter: true
  },
  {
    id: 'columns-3',
    levelPt: 'Mediano',
    levelEn: 'Medium',
    namePt: '3 colunas com calha (A | B | C)',
    nameEn: '3 columns w/ gutter (A | B | C)',
    descPt: 'Fluxo em 3 etapas com calhas uniformes',
    descEn: '3-step workflow with equal gutters',
    usesMargin: true,
    usesGutter: true
  },
  {
    id: 'modular-4x3',
    levelPt: 'Detalhado',
    levelEn: 'Detailed',
    namePt: 'Grade modular (4×3)',
    nameEn: 'Modular grid (4×3)',
    descPt: 'Pranchas multi-painel com margens e calhas iguais',
    descEn: 'Multi-panel plates with even margins & gutters',
    usesMargin: true,
    usesGutter: true
  }
];

function dedupeGuides(guides: NormalizedGuide[]): NormalizedGuide[] {
  const seen = new Set<string>();
  const out: NormalizedGuide[] = [];
  for (const g of guides) {
    const r = Math.round(g.ratio * 10000) / 10000;
    if (r < 0 || r > 1) continue;
    const key = `${g.axis}:${r.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ axis: g.axis, ratio: r });
  }
  return out;
}

function buildTrackLines(count: number, margin: number, gutter: number): number[] {
  const lines: number[] = [];
  const totalGutter = gutter * (count - 1);
  const track = (1 - 2 * margin - totalGutter) / count;
  if (track <= 0.01) return [margin, 1 - margin];
  lines.push(margin);
  for (let i = 0; i < count; i++) {
    const start = margin + i * (track + gutter);
    const end = start + track;
    if (i > 0) lines.push(start);
    lines.push(end);
  }
  return lines;
}

export function buildPresetRatioGuides(
  presetId: GuidePresetId,
  opts?: GuideSpacingOptions
): NormalizedGuide[] {
  const m = Math.max(0, Math.min(25, opts?.marginPct ?? 5)) / 100;
  const g = Math.max(0, Math.min(15, opts?.gutterPct ?? 3)) / 100;
  const raw: NormalizedGuide[] = [];

  if (presetId === 'center') {
    raw.push({ axis: 'x', ratio: 0.5 }, { axis: 'y', ratio: 0.5 });
  } else if (presetId === 'thirds') {
    raw.push(
      { axis: 'x', ratio: 1 / 3 },
      { axis: 'x', ratio: 2 / 3 },
      { axis: 'y', ratio: 1 / 3 },
      { axis: 'y', ratio: 2 / 3 }
    );
  } else if (presetId === 'safe-center') {
    raw.push(
      { axis: 'x', ratio: m },
      { axis: 'x', ratio: 0.5 },
      { axis: 'x', ratio: 1 - m },
      { axis: 'y', ratio: m },
      { axis: 'y', ratio: 0.5 },
      { axis: 'y', ratio: 1 - m }
    );
  } else if (presetId === 'columns-2' || presetId === 'columns-3') {
    const cols = presetId === 'columns-2' ? 2 : 3;
    for (const x of buildTrackLines(cols, m, g)) raw.push({ axis: 'x', ratio: x });
    raw.push({ axis: 'y', ratio: m }, { axis: 'y', ratio: 1 - m });
  } else if (presetId === 'modular-4x3') {
    for (const x of buildTrackLines(4, m, g)) raw.push({ axis: 'x', ratio: x });
    for (const y of buildTrackLines(3, m, g)) raw.push({ axis: 'y', ratio: y });
  }

  return dedupeGuides(raw);
}

export function materializeRatioGuides(
  ratios: readonly NormalizedGuide[],
  boardW: number,
  boardH: number
): WorldGuide[] {
  return ratios.map((g) => ({
    axis: g.axis,
    position: Math.round((g.axis === 'x' ? g.ratio * boardW : g.ratio * boardH) * 10) / 10
  }));
}

export function normalizeGuidesToRatios(
  guides: readonly WorldGuide[],
  boardW: number,
  boardH: number
): NormalizedGuide[] {
  const safeW = Math.max(1, boardW);
  const safeH = Math.max(1, boardH);
  return dedupeGuides(
    guides.map((g) => ({
      axis: g.axis,
      ratio: g.axis === 'x' ? g.position / safeW : g.position / safeH
    }))
  );
}

export function generatePresetGuides(
  presetId: GuidePresetId,
  boardW: number,
  boardH: number,
  opts?: GuideSpacingOptions
): WorldGuide[] {
  return materializeRatioGuides(buildPresetRatioGuides(presetId, opts), boardW, boardH);
}

const STORAGE_KEY = 'scirender.customGuideLayouts.v1';

export function loadSavedGuideLayouts(): SavedGuideLayout[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (it): it is SavedGuideLayout =>
          Boolean(
            it &&
              typeof it === 'object' &&
              typeof (it as SavedGuideLayout).id === 'string' &&
              typeof (it as SavedGuideLayout).name === 'string' &&
              Array.isArray((it as SavedGuideLayout).guides)
          )
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveCustomGuideLayout(
  name: string,
  guides: readonly WorldGuide[],
  boardW: number,
  boardH: number
): SavedGuideLayout[] {
  const cleanName = name.trim().slice(0, 48);
  const ratios = normalizeGuidesToRatios(guides, boardW, boardH);
  if (!cleanName || ratios.length === 0) return loadSavedGuideLayouts();
  const next: SavedGuideLayout[] = [
    {
      id: `gl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      guides: ratios,
      createdAt: new Date().toISOString()
    },
    ...loadSavedGuideLayouts()
  ].slice(0, 30);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function deleteCustomGuideLayout(id: string): SavedGuideLayout[] {
  const next = loadSavedGuideLayouts().filter((it) => it.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
