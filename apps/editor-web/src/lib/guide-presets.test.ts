import { beforeEach, describe, expect, it } from 'vitest';
import {
  GUIDE_PRESETS,
  buildPresetRatioGuides,
  deleteCustomGuideLayout,
  generatePresetGuides,
  loadSavedGuideLayouts,
  materializeRatioGuides,
  normalizeGuidesToRatios,
  saveCustomGuideLayout
} from './guide-presets.js';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear()
  };
}

describe('guide-presets (ruler guide layouts)', () => {
  beforeEach(() => {
    const mem = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mem },
      configurable: true,
      writable: true
    });
  });

  it('exposes the 6 curated preset layouts from simple to detailed', () => {
    expect(GUIDE_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('center');
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('thirds');
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('safe-center');
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('columns-2');
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('columns-3');
    expect(GUIDE_PRESETS.map((p) => p.id)).toContain('modular-4x3');
  });

  it('centers exactly on the chosen paper dimensions (not arbitrary fixed px)', () => {
    const a4 = generatePresetGuides('center', 794, 1123);
    expect(a4).toEqual([
      { axis: 'x', position: 397 },
      { axis: 'y', position: 561.5 }
    ]);

    const hd = generatePresetGuides('center', 1920, 1080);
    expect(hd).toEqual([
      { axis: 'x', position: 960 },
      { axis: 'y', position: 540 }
    ]);
  });

  it('builds thirds, safe-center, columns with gutter, and modular 4x3 grids', () => {
    expect(buildPresetRatioGuides('thirds')).toHaveLength(4);
    expect(buildPresetRatioGuides('safe-center', { marginPct: 8 })).toHaveLength(6);

    const cols2 = buildPresetRatioGuides('columns-2', { marginPct: 5, gutterPct: 4 });
    expect(cols2.filter((g) => g.axis === 'x')).toHaveLength(4);
    expect(cols2.filter((g) => g.axis === 'y')).toHaveLength(2);

    const cols3 = buildPresetRatioGuides('columns-3', { marginPct: 5, gutterPct: 3 });
    expect(cols3.filter((g) => g.axis === 'x')).toHaveLength(6);

    const mod = buildPresetRatioGuides('modular-4x3', { marginPct: 4, gutterPct: 2 });
    expect(mod.filter((g) => g.axis === 'x')).toHaveLength(8);
    expect(mod.filter((g) => g.axis === 'y')).toHaveLength(6);
  });

  it('normalizes and persists user custom layouts proportionally across paper sizes', () => {
    const saved = saveCustomGuideLayout(
      'Meu Elsevier 2 col',
      [
        { axis: 'x', position: 500 },
        { axis: 'y', position: 250 }
      ],
      1000,
      500
    );
    expect(saved).toHaveLength(1);
    expect(loadSavedGuideLayouts()[0]?.name).toBe('Meu Elsevier 2 col');

    const ratios = normalizeGuidesToRatios(
      [
        { axis: 'x', position: 500 },
        { axis: 'y', position: 250 }
      ],
      1000,
      500
    );
    const onNewPaper = materializeRatioGuides(ratios, 1920, 1080);
    expect(onNewPaper).toEqual([
      { axis: 'x', position: 960 },
      { axis: 'y', position: 540 }
    ]);

    const afterDel = deleteCustomGuideLayout(saved[0]!.id);
    expect(afterDel).toHaveLength(0);
  });
});
