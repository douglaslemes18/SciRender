import { describe, expect, it } from 'vitest';
import { CatalogDatabase } from './database.js';
import { normalizeSvg } from './normalize.js';
import { REGISTERED_SOURCES } from './sources.js';

describe('asset-pipeline SVG normalization & security', () => {
  it('strips scripts, event handlers, foreignObject, and unsafe URLs', () => {
    const dirty = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">
        <script>fetch('https://evil.test')</script>
        <foreignObject x="0" y="0" width="20" height="20"><div>bad</div></foreignObject>
        <circle cx="50" cy="50" r="40" fill="red" onclick="steal()" />
        <use href="https://evil.test/x.svg#a" />
      </svg>`;
    const res = normalizeSvg(dirty, 'safe_test');
    expect(res.svg).not.toMatch(/<script/i);
    expect(res.svg).not.toMatch(/foreignObject/i);
    expect(res.svg).not.toMatch(/onload=/i);
    expect(res.svg).not.toMatch(/onclick=/i);
    expect(res.svg).not.toMatch(/evil\.test/i);
    expect(res.svg).toContain('#ff0000');
    expect(res.extractedColors).toEqual(['#ff0000']);
  });

  it('rejects XML ENTITY bombs and <use> cycles while allowing benign Illustrator ns_* headers', () => {
    expect(() => normalizeSvg('<!DOCTYPE svg [<!ENTITY lol "lol">]><svg/>')).toThrow(/ENTITY|DTD/i);
    const illustrator = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/"><!ENTITY ns_svg "http://www.w3.org/2000/svg">]><svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>`;
    const ok = normalizeSvg(illustrator, 'ai_test');
    expect(ok.extractedColors).toEqual(['#123456']);
    const cyclic = `<svg viewBox="0 0 10 10"><use id="a" href="#b"/><use id="b" href="#a"/></svg>`;
    expect(() => normalizeSvg(cyclic)).toThrow(/ciclo/i);
  });

  it('inlines <style> blocks respecting CSS specificity and strips <style>', () => {
    const styled = `
      <svg viewBox="0 0 100 100">
        <style>
          rect { fill: #aaaaaa; stroke: #111111; }
          .st0 { fill: rgb(37, 99, 235); }
          #hero { fill: #dc2626; }
        </style>
        <rect class="st0" x="0" y="0" width="20" height="20"/>
        <rect id="hero" class="st0" x="30" y="0" width="20" height="20"/>
        <rect class="st0" style="fill: #16a34a" x="60" y="0" width="20" height="20"/>
      </svg>`;
    const res = normalizeSvg(styled, 'css_test');
    expect(res.svg).not.toMatch(/<style/i);
    expect(res.extractedColors).toContain('#2563eb');
    expect(res.extractedColors).toContain('#dc2626');
    expect(res.extractedColors).toContain('#16a34a');
    expect(res.extractedColors).toContain('#111111');
  });

  it('prefixes colliding IDs deterministically across two distinct SVGs', () => {
    const svgA = `<svg viewBox="0 0 10 10"><defs><linearGradient id="grad1"><stop stop-color="#2563eb"/></linearGradient></defs><rect fill="url(#grad1)" width="10" height="10"/></svg>`;
    const svgB = `<svg viewBox="0 0 10 10"><defs><linearGradient id="grad1"><stop stop-color="#10b981"/></linearGradient></defs><rect fill="url(#grad1)" width="10" height="10"/></svg>`;
    const normA = normalizeSvg(svgA);
    const normB = normalizeSvg(svgB);
    expect(normA.hash).not.toBe(normB.hash);
    const combined = `${normA.svg}\n${normB.svg}`;
    const ids = [...combined.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('CatalogDatabase FTS5 & mandatory licensing', () => {
  it('registers all 12 active working sources and rejects records missing license fields', () => {
    const db = new CatalogDatabase(':memory:');
    const ids = REGISTERED_SOURCES.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'bioicons',
        'servier',
        'scidraw',
        'reactome',
        'phylopic',
        'chembl',
        'lab-equipment',
        'healthicons',
        'colony-care',
        'sbol',
        'ghs-safety',
        'scisvg'
      ])
    );

    expect(() =>
      db.upsertAssets([
        {
          id: 'bad',
          hash: 'h',
          titleEn: 'Bad',
          titlePt: 'Ruim',
          tagsEn: [],
          tagsPt: [],
          categoryPath: ['Test'],
          source: 'bioicons',
          author: '',
          license: 'CC0-1.0',
          sourceUrl: 'https://bioicons.com/',
          remoteSvgUrl: null,
          shareAlike: false,
          citationDoi: null,
          extractedColors: [],
          viewBox: null,
          format: 'svg',
          cachedSvgPath: null,
          cachedThumbPath: null
        }
      ])
    ).toThrow();

    db.upsertAssets([
      {
        id: 'mito1',
        hash: 'h1',
        titleEn: 'Mitochondria',
        titlePt: 'Mitocôndria (organela)',
        tagsEn: ['organelle', 'cell'],
        tagsPt: ['mitocôndria', 'mitocondria', 'organela'],
        categoryPath: ['Componentes Intracelulares'],
        source: 'bioicons',
        author: 'Test Author',
        license: 'CC-BY-4.0',
        sourceUrl: 'https://bioicons.com/',
        remoteSvgUrl: null,
        shareAlike: false,
        citationDoi: null,
        extractedColors: ['#ef4444'],
        viewBox: { x: 0, y: 0, width: 100, height: 100 },
        format: 'svg',
        cachedSvgPath: null,
        cachedThumbPath: null
      }
    ]);

    // Accent-insensitive PT search works via unicode61 remove_diacritics 2
    const resPt = db.searchAssets({ q: 'mitocondria' });
    expect(resPt.total).toBe(1);
    expect(resPt.items[0]?.id).toBe('mito1');

    const resEn = db.searchAssets({ q: 'organelle' });
    expect(resEn.total).toBe(1);
    db.close();
  });
});
