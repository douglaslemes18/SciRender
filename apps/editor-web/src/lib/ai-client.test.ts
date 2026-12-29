import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseAndValidateAiJson,
  redactSecret,
  sanitizeGeneratedSvg
} from '@scifig/editor-core';

// Vitest runs in Node (no DOMParser/window); mock DOMPurify wrapper strictly for unit tests
vi.mock('./sanitize-svg.js', () => ({
  sanitizeSvgClient: (raw: string) => sanitizeGeneratedSvg(raw) ?? ''
}));
import {
  BYOK_STORAGE_KEY_V2,
  callSciRenderAi,
  clearByokConfig,
  deleteByokConnection,
  getByokConfig,
  getByokVault,
  maskApiKey,
  moveByokConnection,
  resetSiteApiCooldown,
  saveByokConfig,
  saveByokConnection,
  setAiRoute,
  setByokAutoFailover,
  validateCustomEndpointUrl
} from './ai-client.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
}

describe('ai-client BYOK security & replacement guarantees', () => {
  const originalFetch = globalThis.fetch;
  let sessionMock: Storage;
  let localMock: Storage;

  beforeEach(() => {
    sessionMock = createMemoryStorage();
    localMock = createMemoryStorage();
    Object.defineProperty(globalThis, 'sessionStorage', { value: sessionMock, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: localMock, configurable: true });
    clearByokConfig();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearByokConfig();
    resetSiteApiCooldown();
    vi.restoreAllMocks();
  });

  it('1. NEVER falls back silently to /api/ai/diagram when BYOK key fails', async () => {
    const saved = saveByokConfig({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'AQ.TEST_USER_SECRET_KEY_123456',
      rememberDevice: false
    });
    expect(saved.ok).toBe(true);
    expect(sessionMock.getItem(BYOK_STORAGE_KEY_V2)).toBeTruthy();
    expect(localMock.getItem(BYOK_STORAGE_KEY_V2)).toBeNull();

    const calledUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);
      return new Response(
        JSON.stringify({ error: { message: 'API key invalid: AQ.TEST_USER_SECRET_KEY_123456' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const res = await callSciRenderAi({ mode: 'text', text: 'Sample treated with buffer and analyzed by HPLC.' });
    expect(res.ok).toBe(false);
    expect(res.source).toBe('byok');
    expect(res.status).toBe(401);
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain('generativelanguage.googleapis.com');
    expect(calledUrls[0]).not.toContain('/api/ai/diagram');
    expect(calledUrls[0]).not.toContain('AQ.TEST_USER_SECRET_KEY_123456');
    // Secret must also be redacted from the returned error message
    expect(res.error).not.toContain('AQ.TEST_USER_SECRET_KEY_123456');
  });

  it('2. calls /api/ai/diagram normally when no BYOK key is configured', async () => {
    expect(getByokConfig()).toBeNull();
    const calledUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);
      return new Response(
        JSON.stringify({ ok: true, nodes: [{ label: 'HPLC', search: 'hplc' }], edges: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const res = await callSciRenderAi({ mode: 'text', text: 'Sample injected into HPLC system.' });
    expect(res.ok).toBe(true);
    expect(res.source).toBe('site');
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain('/api/ai/diagram');
  });

  it('3. enforces HTTPS for remote endpoints and allows HTTP only on localhost (anti-SSRF)', () => {
    expect(validateCustomEndpointUrl('http://evil.example/v1').ok).toBe(false);
    expect(validateCustomEndpointUrl('http://192.168.1.10:11434/v1').ok).toBe(false);
    expect(validateCustomEndpointUrl('ftp://api.openai.com/v1').ok).toBe(false);
    expect(validateCustomEndpointUrl('https://user:pass@api.openai.com/v1').ok).toBe(false);

    const local1 = validateCustomEndpointUrl('http://localhost:11434/v1/');
    expect(local1.ok && local1.isLocal && local1.normalized === 'http://localhost:11434/v1').toBe(true);

    const local2 = validateCustomEndpointUrl('http://127.0.0.1:1234/v1');
    expect(local2.ok && local2.isLocal).toBe(true);

    const remote = validateCustomEndpointUrl('https://api.openai.com/v1');
    expect(remote.ok && !remote.isLocal).toBe(true);

    // saveByokConfig must also reject insecure remote HTTP endpoints
    expect(
      saveByokConfig({
        provider: 'openai-compat',
        baseUrl: 'http://evil.example/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test-1234567890',
        rememberDevice: false
      }).ok
    ).toBe(false);
  });

  it('4. redacts user API keys and common key formats from error messages', () => {
    const secret = 'sk-proj-SUPERSECRETVALUE99999';
    const msg = `Auth failed for Bearer ${secret} and raw ${secret} and AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz`;
    const safe = redactSecret(msg, secret);
    expect(safe).not.toContain(secret);
    expect(safe).not.toContain('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(safe).toContain('[REDACTED]');
  });

  it('5. sanitizes dangerous SVG tags/attrs and malformed JSON from BYOK responses', () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" onload="alert(1)"><script>alert(1)</script><image href="https://evil.example/x.png"/><foreignObject><div>xss</div></foreignObject><circle cx="60" cy="60" r="20" fill="#0f766e" onclick="steal()"/></svg>';
    const clean = sanitizeGeneratedSvg(dirtySvg);
    expect(clean).not.toBeNull();
    expect(clean!).toContain('<circle');
    expect(clean!).not.toMatch(/<script|<image|<foreignObject|onload|onclick|evil\.example/i);

    const badJson = parseAndValidateAiJson('text', 'not json at all');
    expect(badJson.ok).toBe(false);

    const outOfBounds = parseAndValidateAiJson(
      'diagram',
      JSON.stringify({
        nodes: [{ label: '<b>A</b>', search: 'flask' }],
        edges: [
          { from: 0, to: 99 },
          { from: 0, to: 0 }
        ]
      })
    );
    expect(outOfBounds.ok).toBe(true);
    if (outOfBounds.ok) {
      expect(outOfBounds.data.nodes).toHaveLength(1);
      expect(outOfBounds.data.nodes?.[0]?.label).not.toContain('<b>');
      expect(outOfBounds.data.edges).toHaveLength(0);
    }
  });

  it('6. routes each area exclusively to its assigned API (DeepSeek text/svg + Groq visual + site diagram)', async () => {
    const ds = saveByokConnection({
      provider: 'deepseek',
      label: 'DeepSeek',
      model: 'deepseek-chat',
      apiKey: 'sk-deepseek-test-123456'
    });
    const gq = saveByokConnection({
      provider: 'groq',
      label: 'Groq',
      model: 'qwen/qwen3.8-27b',
      apiKey: 'gsk_groq_test_987654'
    });
    expect(ds.ok && gq.ok).toBe(true);
    if (!ds.ok || !gq.ok) return;

    expect(maskApiKey(gq.connection.apiKey)).toBe('••••7654');

    setAiRoute('text', ds.connection.id);
    setAiRoute('svg', ds.connection.id);
    setAiRoute('visual', gq.connection.id);
    setAiRoute('diagram', 'site');

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.includes('/api/ai/diagram')) {
        return new Response(
          JSON.stringify({ ok: true, nodes: [{ label: 'Site', search: 'flask' }], edges: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.deepseek.com') && calls.length === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"title":"Beaker","svg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 120 120\\"><rect x=\\"30\\" y=\\"30\\" width=\\"60\\" height=\\"60\\" fill=\\"#0f766e\\"/></svg>"}'
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"nodes":[{"label":"OK","search":"flask"}],"edges":[]}' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const rText = await callSciRenderAi({ mode: 'text', text: 'A reacts with B.' });
    const rSvg = await callSciRenderAi({ mode: 'svg', text: 'glass beaker' });
    const rVis = await callSciRenderAi({ mode: 'visual', mimeType: 'image/png', dataBase64: 'AA==' });
    const rDiag = await callSciRenderAi({ mode: 'diagram', mimeType: 'image/png', dataBase64: 'AA==' });

    expect(rText.ok && rText.source === 'byok').toBe(true);
    expect(rSvg.ok && rSvg.source === 'byok' && rSvg.svg?.includes('<rect')).toBe(true);
    expect(rVis.ok && rVis.source === 'byok').toBe(true);
    expect(rDiag.ok && rDiag.source === 'site').toBe(true);

    expect(calls[0]).toContain('api.deepseek.com');
    expect(calls[1]).toContain('api.deepseek.com');
    expect(calls[2]).toContain('api.groq.com');
    expect(calls[3]).toContain('/api/ai/diagram');
  });

  it('7. respects autoFailover=false (strict single API) and never falls back to site API', async () => {
    const ds = saveByokConnection({
      provider: 'deepseek',
      model: 'deepseek-chat',
      apiKey: 'sk-ds-fail-123456'
    });
    const gq = saveByokConnection({
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      apiKey: 'gsk_gq_backup_123456'
    });
    if (!ds.ok || !gq.ok) throw new Error('setup failed');
    setAiRoute('text', ds.connection.id);
    setAiRoute('visual', gq.connection.id);
    setByokAutoFailover(false);

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(typeof input === 'string' ? input : input.toString());
      return new Response(JSON.stringify({ error: { message: 'bad key' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;

    const r = await callSciRenderAi({ mode: 'text', text: 'Sample treated with buffer.' });
    expect(r.ok).toBe(false);
    expect(r.status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('api.deepseek.com');
  });

  it('8. resets only the deleted connection routes to site without affecting other APIs', () => {
    const ds = saveByokConnection({
      provider: 'deepseek',
      model: 'deepseek-chat',
      apiKey: 'sk-ds-del-123456'
    });
    const gq = saveByokConnection({
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      apiKey: 'gsk_gq_keep_123456'
    });
    if (!ds.ok || !gq.ok) throw new Error('setup failed');
    setAiRoute('text', ds.connection.id);
    setAiRoute('visual', gq.connection.id);

    deleteByokConnection(ds.connection.id);
    const v = getByokVault();
    expect(v.connections).toHaveLength(1);
    expect(v.connections[0]?.id).toBe(gq.connection.id);
    expect(v.routes.text).toBe('site');
    expect(v.routes.visual).toBe(gq.connection.id);
  });

  it('9. fails over automatically between user APIs in priority order, skipping text-only on vision, and NEVER calls site API', async () => {
    const ds = saveByokConnection({
      provider: 'deepseek',
      label: 'DeepSeek',
      model: 'deepseek-chat',
      apiKey: 'sk-ds-123456'
    });
    const gq = saveByokConnection({
      provider: 'groq',
      label: 'Groq',
      model: 'qwen/qwen3.8-27b',
      apiKey: 'gsk_gq-123456'
    });
    const gm = saveByokConnection({
      provider: 'gemini',
      label: 'Gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'AQ.gm-1234567890'
    });
    if (!ds.ok || !gq.ok || !gm.ok) throw new Error('setup failed');

    // Reorder priority so Gemini is BEFORE Groq: [DeepSeek, Gemini, Groq]
    moveByokConnection(gm.connection.id, 'up');
    expect(getByokVault().connections.map((c) => c.label)).toEqual(['DeepSeek', 'Gemini', 'Groq']);

    setAiRoute('text', ds.connection.id);
    setAiRoute('visual', gq.connection.id);

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.includes('api.deepseek.com')) {
        return new Response(JSON.stringify({ error: { message: 'rate limit' } }), { status: 429 });
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: '{"nodes":[{"label":"OK","search":"flask"}],"edges":[]}' }] } }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'down' } }), { status: 503 });
    }) as typeof fetch;

    // Text mode: DeepSeek (429) -> automatically fails over to Gemini (2nd priority!)
    const rText = await callSciRenderAi({ mode: 'text', text: 'Sample flows through column.' });
    expect(rText.ok).toBe(true);
    expect(rText.source).toBe('byok');
    expect(rText.providerLabel).toBe('Gemini');
    expect(rText.fallbackFrom).toContain('DeepSeek');
    expect(calls[0]).toContain('api.deepseek.com');
    expect(calls[1]).toContain('generativelanguage.googleapis.com');
    expect(calls.some((u) => u.includes('/api/ai/diagram'))).toBe(false);

    // Vision mode when ALL vision APIs fail: skips DeepSeek (text-only) and NEVER touches /api/ai/diagram
    calls.length = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(typeof input === 'string' ? input : input.toString());
      return new Response(JSON.stringify({ error: { message: 'down' } }), { status: 503 });
    }) as typeof fetch;

    const rVis = await callSciRenderAi({ mode: 'visual', mimeType: 'image/png', dataBase64: 'AA==' });
    expect(rVis.ok).toBe(false);
    expect(rVis.source).toBe('byok');
    expect(calls.some((u) => u.includes('api.deepseek.com'))).toBe(false);
    expect(calls.some((u) => u.includes('/api/ai/diagram'))).toBe(false);
    expect(rVis.attemptedProviders).toEqual(['Groq', 'Gemini']);
  });

  it('10. assignCompatible fills only free (site) areas and never overwrites an existing user API', () => {
    const ds = saveByokConnection(
      { provider: 'deepseek', label: 'DeepSeek', model: 'deepseek-chat', apiKey: 'sk-ds-123456' },
      { assignCompatible: true }
    );
    if (!ds.ok) throw new Error('setup failed');
    expect(getByokVault().routes).toEqual({
      svg: ds.connection.id,
      text: ds.connection.id,
      diagram: 'site',
      visual: 'site'
    });

    const gq = saveByokConnection(
      { provider: 'groq', label: 'Groq', model: 'qwen/qwen3.8-27b', apiKey: 'gsk_gq-123456' },
      { assignCompatible: true }
    );
    if (!gq.ok) throw new Error('setup failed');
    expect(getByokVault().connections).toHaveLength(2);
    // DeepSeek MUST keep svg and text; Groq fills ONLY diagram and visual!
    expect(getByokVault().routes).toEqual({
      svg: ds.connection.id,
      text: ds.connection.id,
      diagram: gq.connection.id,
      visual: gq.connection.id
    });
  });

  it('11. applies 4s client cooldown on free site API without throttling BYOK keys', async () => {
    resetSiteApiCooldown();
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, provider: 'groq', nodes: [{ label: 'HPLC', search: 'hplc' }], edges: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as typeof fetch;

    const first = await callSciRenderAi({ mode: 'text', text: 'Sample injected into HPLC.' });
    expect(first.ok).toBe(true);
    expect(first.serverProvider).toBe('groq');

    // Immediate second call on the free site API must be blocked locally by cooldown
    const second = await callSciRenderAi({ mode: 'text', text: 'Sample injected into HPLC.' });
    expect(second.ok).toBe(false);
    expect(second.code).toBe('COOLDOWN');
    expect(second.status).toBe(429);

    // BYOK key must NOT be blocked by the site cooldown
    saveByokConfig({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'AQ.TEST_BYOK_NO_COOLDOWN_1234',
      rememberDevice: false
    });
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: '{"nodes":[{"label":"OK","search":"flask"}],"edges":[]}' }] } }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as typeof fetch;
    const byokRes = await callSciRenderAi({ mode: 'text', text: 'Sample injected into HPLC.' });
    expect(byokRes.ok).toBe(true);
    expect(byokRes.source).toBe('byok');
  });
});
