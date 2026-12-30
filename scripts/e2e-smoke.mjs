import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://127.0.0.1:4321').replace(/\/$/, '');
const CDP_PORT = Number(process.env.E2E_CDP_PORT || 9511);

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.pending = new Map();
    this.errors = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        this.errors.push(`EXC: ${d?.exception?.description || d?.text}`);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (!txt.includes('favicon') && !txt.includes('ERR_CONNECTION_REFUSED')) {
          this.errors.push(`CONSOLE: ${txt}`);
        }
      }
    };
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
}

async function run() {
  const chrome = findChrome();
  assert(Boolean(chrome), 'Chrome/Chromium binary not found (set CHROME_PATH)');

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scirender-e2e-'));
  const args = [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-gpu-sandbox',
    '--disable-crash-reporter',
    '--disable-extensions',
    'about:blank',
  ];
  let stderrBuf = '';
  let exitCode = null;
  const proc = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr?.on('data', (chunk) => {
    stderrBuf = (stderrBuf + chunk.toString()).slice(-1200);
  });
  proc.on('exit', (code) => {
    exitCode = code;
  });
  try {
    let target;
    for (let i = 0; i < 80; i++) {
      if (exitCode !== null) break;
      await sleep(250);
      try {
        const list = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json());
        target = list.find((t) => t.type === 'page');
        if (target) break;
      } catch {
        // waiting for debugger
      }
    }
    assert(
      Boolean(target),
      `Could not attach to Chrome CDP on port ${CDP_PORT} (bin=${chrome}, exit=${exitCode}${stderrBuf ? `, stderr=${stderrBuf.trim()}` : ''})`
    );

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });
    const cdp = new CdpClient(ws);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    // 1. Desktop landing page check (poll up to 10s to avoid CI cold-start flake)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `${BASE_URL}/` });
    let landingOk = false;
    for (let i = 0; i < 60; i++) {
      landingOk = await cdp.eval(`Boolean(document.body && document.body.innerText && document.body.innerText.includes('SciRender'))`);
      if (landingOk) break;
      await sleep(150);
    }
    if (!landingOk) {
      const diag = await cdp.eval(`({ url: location.href, ready: document.readyState, textLen: (document.body?.innerText || '').length })`).catch(() => ({}));
      throw new Error(`Assertion failed: Landing page did not render SciRender (diag=${JSON.stringify(diag)}, errors=${cdp.errors.join(' | ') || 'none'})`);
    }
    console.log('PASS desktop landing');

    // 2. Desktop editor smoke: dismiss welcome, arrow menu, shortcuts modal, scientific elements modal
    await cdp.send('Page.navigate', { url: `${BASE_URL}/editor` });
    let editorReady = false;
    for (let i = 0; i < 60; i++) {
      editorReady = await cdp.eval(`Boolean(document.querySelector('button[aria-label*="Mais opções de seta"], button[aria-label*="More arrow"], [role="dialog"]'))`);
      if (editorReady) break;
      await sleep(150);
    }
    assert(editorReady, `Editor did not load in time (errors=${cdp.errors.join(' | ') || 'none'})`);
    await sleep(300);
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('[role="dialog"] button')].find(b => /Criar figura|Create figure/i.test(b.textContent || ''));
      if (btn) btn.click();
    })()`);
    await sleep(300);

    // Arrow dropdown has all 5 directions
    await cdp.eval(`(() => {
      const more = document.querySelector('button[aria-label*="Mais opções de seta"], button[aria-label*="More arrow"]');
      if (more) more.click();
    })()`);
    await sleep(250);
    const arrowCount = await cdp.eval(`(() => {
      const menu = document.querySelector('[role="menu"]');
      return menu ? menu.querySelectorAll('[role="menuitem"]').length : 0;
    })()`);
    assert(arrowCount === 6, `Expected 6 arrow menu options (1 manual + 5 auto-connect), got ${arrowCount}`);
    await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(150);
    console.log('PASS desktop auto-arrow menu (1 manual + 5 auto-connect)');

    // Scientific Elements modal opens via event
    await cdp.eval(`window.dispatchEvent(new CustomEvent('scirender:open-sci-elements', { detail: { tab: 'table' } }))`);
    await sleep(500);
    const sciOpen = await cdp.eval(`Boolean(document.querySelector('[role="dialog"]'))`);
    assert(sciOpen, 'ScientificElementsModal did not open');
    await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);
    console.log('PASS desktop ScientificElementsModal');

    // Shortcuts modal includes Ctrl+ç size lock
    await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true }))`);
    await sleep(300);
    const shortcutsText = await cdp.eval(`document.querySelector('[role="dialog"]')?.textContent || ''`);
    assert(/Ctrl/i.test(shortcutsText) && /Ç|ç/.test(shortcutsText), 'ShortcutsModal missing Ctrl+ç size lock');
    await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);
    console.log('PASS desktop ShortcutsModal (Ctrl+ç)');

    // 3. Mobile viewport (390x844) smoke & zero horizontal overflow
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(500);
    const mobileStats = await cdp.eval(`({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      hasNav: Boolean(document.querySelector('nav')),
    })`);
    assert(mobileStats.scrollW <= mobileStats.innerW, `Mobile overflow detected: ${mobileStats.scrollW} > ${mobileStats.innerW}`);
    assert(mobileStats.hasNav, 'Mobile bottom nav did not render');

    // Open mobile '+' sheet and confirm Tabela / Legenda card exists
    await cdp.eval(`(() => {
      const addBtn = [...document.querySelectorAll('nav button')].find(b => /Adicionar|Add|\\+/.test(b.getAttribute('aria-label') || '') || (b.textContent || '').trim() === '+');
      if (addBtn) addBtn.click();
    })()`);
    await sleep(400);
    const sheetText = await cdp.eval(`document.body.innerText || ''`);
    assert(/Tabela \/ Legenda|Table \/ Legend/i.test(sheetText), 'Mobile + sheet missing Tabela / Legenda card');
    console.log('PASS mobile smoke (390x844, 0 overflow, + sheet)');

    assert(cdp.errors.length === 0, `Runtime/console errors: ${cdp.errors.join(' | ')}`);
    console.log('PASS E2E smoke complete — 0 errors');
  } finally {
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('FAIL:', err.message || err);
  process.exit(1);
});
