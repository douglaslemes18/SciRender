import { describe, expect, it } from 'vitest';
import { createEmptyDocument, runPublicationPreflight } from './index.js';

describe('publication preflight & auto-caption', () => {
  it('flags small fonts (<6 pt), low DPI, out-of-bounds nodes, and ShareAlike credits', () => {
    const doc = createEmptyDocument({ title: 'HPLC Workflow', unit: 'mm', width: 180, height: 105, dpi: 150 });
    doc.panels = [{ id: 'p1', label: 'A', x: 10, y: 10, width: 200, height: 200, locked: false }];
    doc.nodes['t1'] = {
      id: 't1',
      type: 'text',
      parentId: null,
      x: 20,
      y: 20,
      width: 100,
      height: 20,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      text: 'Sample Prep',
      fontFamily: 'Arial',
      fontSizePt: 4.5,
      fontWeight: 'normal',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.2
    };
    doc.nodes['i1'] = {
      id: 'i1',
      type: 'icon',
      assetId: 'chembl_1',
      parentId: null,
      x: 999,
      y: 20,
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
      colorOverrides: {},
      preserveAspectRatio: 'xMidYMid meet'
    };
    doc.assetsManifest['chembl_1'] = {
      assetId: 'chembl_1',
      hash: 'abc',
      title: 'Aspirin',
      source: 'chembl',
      author: 'EMBL-EBI',
      license: 'CC-BY-SA-3.0',
      sourceUrl: 'https://www.ebi.ac.uk/chembl/',
      shareAlike: true
    };
    doc.nodeOrder = ['t1', 'i1'];

    const report = runPublicationPreflight(doc);
    expect(report.smallTextNodeIds).toEqual(['t1']);
    expect(report.outOfBoundsNodeIds).toEqual(['i1']);
    expect(report.score).toBeLessThan(70);
    expect(report.captionPt).toContain('(A) Sample Prep.');
    expect(report.captionLatexEn).toMatch(/^\\caption\{/);
    expect(report.checks.find((c) => c.id === 'column-width')?.severity).toBe('pass');
    expect(report.checks.find((c) => c.id === 'license')?.severity).toBe('warn');
  });
});
