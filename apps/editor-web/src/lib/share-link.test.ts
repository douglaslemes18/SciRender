import { describe, expect, it } from 'vitest';
import { createEmptyDocument, type TextNode } from '@scifig/editor-core';
import { buildShareUrl, decodeSceneFromShareHash, encodeSceneToShareHash } from './share-link.js';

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
      lineHeight: 1.25,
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

  it('returns a valid full URL and compression stats', async () => {
    const doc = createEmptyDocument({ title: 'Demo' });
    const res = await buildShareUrl(doc, 'http://127.0.0.1:4321/editor');
    expect(res.url.startsWith('http://127.0.0.1:4321/editor#fig=')).toBe(true);
    expect(res.tooLong).toBe(false);
    expect(res.ratioPct).toBeGreaterThanOrEqual(0);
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
