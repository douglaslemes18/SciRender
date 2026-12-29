import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyColorOverrides,
  buildCreditsReport,
  CommandManager,
  createEmptyDocument,
  cullNodesToViewport,
  distributeNodes,
  extractColorsFromSvg,
  fromCssPx,
  getVisibleWorldRect,
  namespaceSvgIds,
  normalizeColorToHex,
  pruneUnusedAssets,
  ptToCssPx,
  serializeSceneToSvg,
  toCssPx,
  toExportPx,
  validateSceneGraph
} from './index.js';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('editor-core architectural guard', () => {
  it('never imports react, konva, or DOM modules', () => {
    const srcDir = join(import.meta.dirname);
    const files = collectTsFiles(srcDir);
    expect(files.length).toBeGreaterThan(3);
    const forbidden = /\bfrom\s+['"](?:react|react-dom|konva|dompurify|node:)/;
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Forbidden import in ${file}`).not.toMatch(forbidden);
      expect(content, `DOM global usage in ${file}`).not.toMatch(/(?<!\.)\b(?:window|document|HTMLElement)\./);
    }
  });
});

describe('units', () => {
  it('converts mm/cm/in/px accurately and computes 300 DPI raster size', () => {
    expect(toCssPx(25.4, 'mm')).toBeCloseTo(96, 5);
    expect(toCssPx(2.54, 'cm')).toBeCloseTo(96, 5);
    expect(toCssPx(1, 'in')).toBe(96);
    expect(fromCssPx(toCssPx(180, 'mm'), 'mm')).toBeCloseTo(180, 5);
    expect(toExportPx(1, 'in', 300)).toBe(300);
    expect(toExportPx(25.4, 'mm', 300)).toBe(300);
    expect(ptToCssPx(12)).toBeCloseTo(16, 5);
  });
});

describe('CommandManager atomic transactions', () => {
  it('compresses continuous drag updates into a single undo/redo step', () => {
    const doc = createEmptyDocument();
    const mgr = new CommandManager(doc);

    mgr.execute('Add shape', (draft) => {
      draft.nodes['s1'] = {
        id: 's1',
        type: 'shape',
        shapeKind: 'rect',
        parentId: null,
        x: 10,
        y: 20,
        width: 50,
        height: 40,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        fill: '#93c5fd',
        stroke: '#1e3a8a',
        strokeWidth: 2,
        strokeStyle: 'solid',
        cornerRadius: 4
      };
      draft.nodeOrder.push('s1');
    });

    expect(mgr.getHistoryInfo().undoCount).toBe(1);

    mgr.beginTransaction('Drag s1');
    for (let i = 1; i <= 25; i++) {
      mgr.updateTransaction((draft) => {
        const n = draft.nodes['s1'];
        if (n) {
          n.x = 10 + i * 2;
          n.y = 20 + i;
        }
      });
    }
    mgr.commitTransaction();

    expect(mgr.getHistoryInfo().undoCount).toBe(2);
    expect(mgr.getState().nodes['s1']?.x).toBe(60);

    mgr.undo();
    expect(mgr.getState().nodes['s1']?.x).toBe(10);
    expect(mgr.getState().nodes['s1']?.y).toBe(20);

    mgr.redo();
    expect(mgr.getState().nodes['s1']?.x).toBe(60);
    expect(mgr.getState().nodes['s1']?.y).toBe(45);
  });

  it('cancels transaction without polluting history', () => {
    const doc = createEmptyDocument();
    const mgr = new CommandManager(doc);
    mgr.beginTransaction('Aborted');
    mgr.updateTransaction((draft) => {
      draft.document.title = 'Changed';
    });
    mgr.cancelTransaction();
    expect(mgr.getState().document.title).toBe('Sem título');
    expect(mgr.getHistoryInfo().undoCount).toBe(0);
  });
});

describe('color normalization & single-pass overrides', () => {
  it('normalizes hex, rgb, hsl and named colors to canonical #rrggbb', () => {
    expect(normalizeColorToHex('#F0A')).toBe('#ff00aa');
    expect(normalizeColorToHex('rgb(255, 0, 128)')).toBe('#ff0080');
    expect(normalizeColorToHex('hsl(120, 100%, 50%)')).toBe('#00ff00');
    expect(normalizeColorToHex('Red')).toBe('#ff0000');
    expect(normalizeColorToHex('none')).toBeNull();
    expect(normalizeColorToHex('url(#grad1)')).toBeNull();
  });

  it('applies cross-mapped overrides in a single pass with zero collision', () => {
    const svg = `<svg viewBox="0 0 100 100"><rect fill="#111111"/><circle style="fill:#222222;stroke:#333333"/></svg>`;
    const result = applyColorOverrides(svg, {
      '#111111': '#222222',
      '#222222': '#00ff00'
    });
    expect(result).toContain('fill="#222222"');
    expect(result).toContain('fill:#00ff00');
    expect(result).toContain('stroke:#333333');
    expect(extractColorsFromSvg(svg)).toEqual(['#111111', '#222222', '#333333']);
  });
});

describe('SVG namespacing, serialization, culling & credits', () => {
  const iconSvg = `<svg viewBox="0 0 100 100"><defs><linearGradient id="grad1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#60a5fa"/></linearGradient></defs><rect width="100" height="100" fill="url(#grad1)"/></svg>`;

  it('namespaces conflicting IDs and serializes distinct recolored instances safely', () => {
    const doc = createEmptyDocument({ width: 100, height: 60, unit: 'mm' });
    doc.assetsManifest['a1'] = {
      assetId: 'a1',
      hash: 'h1',
      title: 'Cell A',
      source: 'bioicons',
      author: 'Alice',
      license: 'CC0-1.0',
      sourceUrl: 'https://bioicons.com/'
    };
    doc.assetsManifest['a2'] = {
      assetId: 'a2',
      hash: 'h2',
      title: 'Cell B',
      source: 'biodraws',
      author: 'Bob',
      license: 'CC-BY-SA-4.0',
      shareAlike: true,
      sourceUrl: 'https://biodraws.com/'
    };

    doc.nodes['i1'] = {
      id: 'i1',
      type: 'icon',
      assetId: 'a1',
      parentId: null,
      x: 10,
      y: 10,
      width: 60,
      height: 60,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      sourceViewBox: { x: 0, y: 0, width: 100, height: 100 },
      colorOverrides: { '#2563eb': '#ef4444' },
      preserveAspectRatio: 'xMidYMid meet'
    };
    doc.nodes['i2'] = {
      id: 'i2',
      type: 'icon',
      assetId: 'a2',
      parentId: null,
      x: 90,
      y: 10,
      width: 60,
      height: 60,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      sourceViewBox: { x: 0, y: 0, width: 100, height: 100 },
      colorOverrides: { '#2563eb': '#10b981' },
      preserveAspectRatio: 'xMidYMid meet'
    };
    doc.nodeOrder.push('i1', 'i2');

    expect(() => validateSceneGraph(doc)).not.toThrow();

    const out = serializeSceneToSvg(doc, { a1: iconSvg, a2: iconSvg });
    expect(out).toContain('width="100mm" height="60mm"');
    expect(out).toContain('id="n_i1__grad1"');
    expect(out).toContain('url(#n_i1__grad1)');
    expect(out).toContain('id="n_i2__grad1"');
    expect(out).toContain('url(#n_i2__grad1)');
    expect(out).toContain('stop-color="#ef4444"');
    expect(out).toContain('stop-color="#10b981"');

    // No duplicate IDs anywhere in the exported combined SVG (ignoring data-*-id attributes!)
    const ids = [...out.matchAll(/(?<![\w-])id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);

    // Credits report lists both and warns about ShareAlike
    const report = buildCreditsReport(doc);
    expect(report.entries).toHaveLength(2);
    expect(report.warnings.some((w) => w.includes('ShareAlike'))).toBe(true);

    // Removing node drops credit
    const mgr = new CommandManager(doc);
    mgr.execute('Delete i2', (draft) => {
      delete draft.nodes['i2'];
      draft.nodeOrder = draft.nodeOrder.filter((id) => id !== 'i2');
      pruneUnusedAssets(draft);
    });
    const afterDelete = buildCreditsReport(mgr.getState());
    expect(afterDelete.entries).toHaveLength(1);
    expect(afterDelete.entries[0]?.assetId).toBe('a1');
    expect(afterDelete.warnings).toHaveLength(0);

    // Viewport culling checks
    const rect = getVisibleWorldRect({ x: 0, y: 0, zoom: 1 }, 80, 80, 0);
    expect(cullNodesToViewport(doc, rect)).toEqual(['i1']);

    // Direct namespace test
    const ns = namespaceSvgIds('<svg><style>#grad1{fill:#000}</style><defs><clipPath id="grad1"/></defs><g clip-path="url(#grad1)"/></svg>', 'pfx');
    expect(ns).toContain('#pfx__grad1');
    expect(ns).toContain('id="pfx__grad1"');
    expect(ns).toContain('url(#pfx__grad1)');
  });
});

describe('distributeNodes equal spacing', () => {
  it('spaces 3+ nodes equally horizontally and vertically while keeping outer nodes fixed', () => {
    const doc = createEmptyDocument();
    const makeShape = (id: string, x: number, y: number, w: number, h: number) => ({
      id,
      type: 'shape' as const,
      shapeKind: 'rect' as const,
      parentId: null,
      x,
      y,
      width: w,
      height: h,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      fill: '#ffffff',
      stroke: '#0f172a',
      strokeWidth: 1,
      strokeStyle: 'solid' as const,
      cornerRadius: 4
    });

    doc.nodes['a'] = makeShape('a', 10, 10, 20, 20);
    doc.nodes['b'] = makeShape('b', 18, 22, 20, 20);
    doc.nodes['c'] = makeShape('c', 90, 100, 20, 20);
    doc.nodeOrder = ['a', 'b', 'c'];

    const mgr = new CommandManager(doc);
    mgr.execute('Distribute H', (draft) => distributeNodes(draft, ['a', 'b', 'c'], 'horizontal'));
    // Outer span 10..110 (100px), total width 60px -> gap = 20px -> b.x = 10+20+20 = 50
    expect(mgr.getState().nodes['a']?.x).toBe(10);
    expect(mgr.getState().nodes['b']?.x).toBe(50);
    expect(mgr.getState().nodes['c']?.x).toBe(90);

    mgr.execute('Distribute V', (draft) => distributeNodes(draft, ['a', 'b', 'c'], 'vertical'));
    // Outer span 10..120 (110px), total height 60px -> gap = 25px -> b.y = 10+20+25 = 55
    expect(mgr.getState().nodes['a']?.y).toBe(10);
    expect(mgr.getState().nodes['b']?.y).toBe(55);
    expect(mgr.getState().nodes['c']?.y).toBe(100);
  });
});
