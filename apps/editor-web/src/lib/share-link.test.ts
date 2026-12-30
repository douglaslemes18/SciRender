import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  type ConnectorNode,
  type IconNode,
  type TextNode
} from '@scifig/editor-core';
import {
  buildShareUrl,
  collectPortableShareAssets,
  decodeSceneFromShareHash,
  decodeSharePayloadFromHash,
  encodeSceneToShareHash
} from './share-link.js';

function makeIconNode(id: string, assetId: string, x: number, y: number): IconNode {
  return {
    id,
    type: 'icon',
    name: id,
    assetId,
    sourceViewBox: { x: 0, y: 0, width: 100, height: 100 },
    colorOverrides: {},
    preserveAspectRatio: 'xMidYMid meet',
    parentId: null,
    x,
    y,
    width: 80,
    height: 80,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    opacity: 1,
    visible: true,
    locked: false
  };
}

describe('share-link (serverless URL compression)', () => {
  it('round-trips a SceneGraph losslessly through #fig= hash', async () => {
    const doc = createEmptyDocument({ title: 'Compartilhado' });
    const txt: TextNode = {
      id: 't1',
      type: 'text',
      name: 'Rótulo',
      x: 42,
      y: 64,
      width: 140,
      height: 24,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      opacity: 1,
      visible: true,
      locked: false,
      parentId: null,
      text: 'H₂O → Ca²⁺ · µm',
      fontFamily: 'Arial',
      fontSizePt: 10,
      fontWeight: 'bold',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.25
    };
    doc.nodes['t1'] = txt;
    doc.nodeOrder.push('t1');

    const encoded = await encodeSceneToShareHash(doc);
    expect(encoded.hash.startsWith('#fig=')).toBe(true);
    expect(encoded.compressedBytes).toBeLessThanOrEqual(encoded.rawBytes);

    const decoded = await decodeSceneFromShareHash(encoded.hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.document.title).toBe('Compartilhado');
    expect((decoded?.nodes['t1'] as TextNode).text).toBe('H₂O → Ca²⁺ · µm');
  });

  it('round-trips catalog icon + uploaded SVG + pasted PNG + AI SVG + text + arrow and omits unused assets', async () => {
    const doc = createEmptyDocument({ title: 'Cena Completa' });
    const iconCatalog = makeIconNode('ic_cat', 'bioicons_cell_01', 10, 10);
    const iconUploadSvg = makeIconNode('ic_svg', 'upload_svg_abc123', 110, 10);
    const iconPastePng = makeIconNode('ic_png', 'upload_img_xyz789', 210, 10);
    const iconAi = makeIconNode('ic_ai', 'ai_mito_01', 310, 10);
    const txt: TextNode = {
      id: 't1',
      type: 'text',
      name: 'Legenda',
      x: 10,
      y: 110,
      width: 140,
      height: 24,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      opacity: 1,
      visible: true,
      locked: false,
      parentId: null,
      text: 'Fluxo completo',
      fontFamily: 'Arial',
      fontSizePt: 10,
      fontWeight: 'bold',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.25
    };
    const conn: ConnectorNode = {
      id: 'c1',
      type: 'connector',
      name: 'Seta 1',
      parentId: null,
      x: 90,
      y: 50,
      width: 20,
      height: 10,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      opacity: 1,
      visible: true,
      locked: false,
      sourceAnchor: { nodeId: 'ic_cat', side: 'right', relX: 1, relY: 0.5, x: 90, y: 50 },
      targetAnchor: { nodeId: 'ic_svg', side: 'left', relX: 0, relY: 0.5, x: 110, y: 50 },
      curveStyle: 'straight',
      controlPoints: [],
      stroke: '#0f172a',
      strokeWidth: 2,
      strokeStyle: 'solid',
      startMarker: 'none',
      endMarker: 'arrow'
    };

    doc.nodes = {
      ic_cat: iconCatalog,
      ic_svg: iconUploadSvg,
      ic_png: iconPastePng,
      ic_ai: iconAi,
      t1: txt,
      c1: conn
    };
    doc.nodeOrder = ['ic_cat', 'ic_svg', 'ic_png', 'ic_ai', 't1', 'c1'];

    const catalogSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#0d9488"/></svg>';
    const uploadSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#334155"/></svg>';
    const pastedPngSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><image href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" width="1" height="1"/></svg>';
    const aiSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><ellipse cx="50" cy="50" rx="40" ry="20" fill="#f43f5e"/></svg>';
    const unusedUploadSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>';

    const svgAssets = {
      bioicons_cell_01: catalogSvg,
      upload_svg_abc123: uploadSvg,
      upload_img_xyz789: pastedPngSvg,
      ai_mito_01: aiSvg,
      upload_unused_secret: unusedUploadSvg
    };

    const encoded = await encodeSceneToShareHash(doc, svgAssets);
    expect(encoded.embeddedAssetsCount).toBe(4);
    expect(encoded.omittedAssets).toEqual([]);

    const decoded = await decodeSharePayloadFromHash(encoded.hash, {
      sanitizeSvg: (s) => s.replace(/<script[\s\S]*?<\/script>/gi, '')
    });
    expect(decoded).not.toBeNull();
    expect(decoded?.doc.nodeOrder).toEqual(['ic_cat', 'ic_svg', 'ic_png', 'ic_ai', 't1', 'c1']);
    expect(decoded?.doc.nodes['ic_cat']?.locked).toBe(false);
    expect(decoded?.assets['bioicons_cell_01']).toBe(catalogSvg);
    expect(decoded?.assets['upload_svg_abc123']).toBe(uploadSvg);
    expect(decoded?.assets['upload_img_xyz789']).toBe(pastedPngSvg);
    expect(decoded?.assets['ai_mito_01']).toBe(aiSvg);
    // Unreferenced assets must never leak into the shared payload
    expect(decoded?.assets['upload_unused_secret']).toBeUndefined();
  });

  it('rejects ephemeral blob: SVG references and runs sanitization on decode', async () => {
    const doc = createEmptyDocument({ title: 'Sanitizar' });
    doc.nodes['i1'] = makeIconNode('i1', 'upload_img_blob', 0, 0);
    doc.nodes['i2'] = makeIconNode('i2', 'upload_svg_xss', 100, 0);
    doc.nodeOrder = ['i1', 'i2'];

    const collected = collectPortableShareAssets(doc, {
      upload_img_blob: '<svg xmlns="http://www.w3.org/2000/svg"><image href="blob:https://example.com/123"/></svg>',
      upload_svg_xss: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>'
    });
    expect(collected.assets['upload_img_blob']).toBeUndefined();
    expect(collected.assets['upload_svg_xss']).toBeDefined();

    const encoded = await encodeSceneToShareHash(doc, collected.assets);
    const decoded = await decodeSharePayloadFromHash(encoded.hash, {
      sanitizeSvg: (s) => s.replace(/<script[\s\S]*?<\/script>/gi, '')
    });
    expect(decoded?.assets['upload_svg_xss']).not.toContain('<script');
    expect(decoded?.assets['upload_svg_xss']).toContain('<rect');
  });

  it('decodes legacy bare SceneGraph hashes seamlessly', async () => {
    const doc = createEmptyDocument({ title: 'Legado' });
    const rawJson = JSON.stringify(doc);
    const b64url = btoa(rawJson).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decoded = await decodeSharePayloadFromHash(`#fig=r.${b64url}`);
    expect(decoded?.doc.document.title).toBe('Legado');
    expect(decoded?.assets).toEqual({});
  });

  it('returns a valid full URL and compression stats', async () => {
    const doc = createEmptyDocument({ title: 'Demo' });
    const res = await buildShareUrl(doc, {}, 'http://127.0.0.1:4321/editor');
    expect(res.url.startsWith('http://127.0.0.1:4321/editor#fig=')).toBe(true);
    expect(res.tooLong).toBe(false);
    expect(res.ratioPct).toBeGreaterThanOrEqual(0);
    expect(res.omittedAssets).toEqual([]);
  });

  it('returns null safely for invalid, missing, or tampered hashes', async () => {
    expect(await decodeSceneFromShareHash('')).toBeNull();
    expect(await decodeSceneFromShareHash('#other=abc')).toBeNull();
    expect(await decodeSceneFromShareHash('#fig=z.not-valid-base64!!!')).toBeNull();
    expect(await decodeSceneFromShareHash('#fig=x.AAAA')).toBeNull();
    expect(await decodeSceneFromShareHash('#fig=z.' + 'A'.repeat(300_000))).toBeNull();
  });

  it('rejects decompression bombs exceeding the byte safety cap', async () => {
    // 10 MB of spaces compresses down to ~10 KB via deflate-raw (small URL, huge output)
    const big = new Uint8Array(10 * 1024 * 1024);
    big.fill(0x20);
    const cs = new CompressionStream('deflate-raw');
    const abPromise = new Response(cs.readable).arrayBuffer();
    const writer = cs.writable.getWriter();
    await writer.write(big);
    await writer.close();
    const compressed = new Uint8Array(await abPromise);
    let binary = '';
    for (let i = 0; i < compressed.length; i += 0x8000) {
      binary += String.fromCharCode(...compressed.subarray(i, i + 0x8000));
    }
    const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(b64url.length).toBeLessThan(100_000);
    expect(await decodeSceneFromShareHash(`#fig=z.${b64url}`)).toBeNull();
  });
});
