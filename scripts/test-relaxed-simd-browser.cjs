"use strict";

// The wrapper upgrades a SIMD request to the relaxed-SIMD core where WebAssembly.validate
// accepts relaxed SIMD, and falls back to the plain SIMD core where it does not, or when
// the caller opts out. Run against a server with COOP/COEP (Vite dev or preview).
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function search(page, options) {
  return page.evaluate(async options => {
    const engine = await window.Pikafish.createWorkerEngine({ threads: 1, hashMB: 16, ...options });
    try {
      await engine.uci(); await engine.isReady();
      const bestmove = new Promise(resolve => engine.addMessageListener(line => { if (line.startsWith('bestmove ')) resolve(line); }));
      engine.postMessage('position startpos'); engine.postMessage('go depth 6');
      return { variant: engine.variant, bestmove: await bestmove };
    } finally { await engine.terminate(); }
  }, options);
}

async function open(browser, rejectRelaxed, userAgent) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...(userAgent ? { userAgent } : {}) });
  if (rejectRelaxed) {
    // A browser without relaxed SIMD: the page's validate refuses the relaxed dot product.
    await context.addInitScript(() => {
      const validate = WebAssembly.validate;
      WebAssembly.validate = bytes => {
        const view = new Uint8Array(bytes.buffer || bytes);
        for (let i = 0; i + 2 < view.length; i++) if (view[i] === 0xfd && view[i + 1] === 0x93 && view[i + 2] === 0x02) return false;
        return validate.call(WebAssembly, bytes);
      };
    });
  }
  const page = await context.newPage();
  const cores = [];
  page.on('request', request => { const match = request.url().match(/(pikafish-core[a-z-]*)\.wasm/); if (match) cores.push(match[1]); });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.addScriptTag({ url: new URL('pikafish.js', base).href });
  return { context, page, cores, errors };
}

(async () => {
  const browser = await browserType.launch();
  try {
    const capable = await open(browser, false);
    assert.equal(await capable.page.evaluate(() => window.Pikafish.wasmRelaxedSIMDSupported()), true, 'Run this in a browser with relaxed SIMD');
    const threads = await capable.page.evaluate(() => window.Pikafish.wasmThreadsSupported());
    const upgraded = await search(capable.page, { variant: 'single-simd' });
    assert.equal(upgraded.variant, 'single-relaxed-simd');
    assert.match(upgraded.bestmove, /^bestmove [a-i][0-9][a-i][0-9]/);
    const optedOut = await search(capable.page, { variant: 'single-simd', allowRelaxedSIMD: false });
    assert.equal(optedOut.variant, 'single-simd');
    assert.equal(optedOut.bestmove, upgraded.bestmove, 'The relaxed core searched differently');
    if (threads) assert.equal((await search(capable.page, { variant: 'threaded-simd', threads: 2 })).variant, 'threaded-relaxed-simd');
    assert.deepEqual(capable.cores, ['pikafish-core-single-relaxed-simd', 'pikafish-core-single-simd', ...(threads ? ['pikafish-core-relaxed-simd'] : [])]);
    assert.deepEqual(capable.errors, []);
    await capable.context.close();

    const plain = await open(browser, true);
    assert.equal(await plain.page.evaluate(() => window.Pikafish.wasmRelaxedSIMDSupported()), false);
    assert.equal(await plain.page.evaluate(() => window.Pikafish.wasmSIMDSupported()), true);
    const fallback = await search(plain.page, { variant: 'single-simd' });
    assert.equal(fallback.variant, 'single-simd');
    assert.equal(fallback.bestmove, upgraded.bestmove);
    assert.deepEqual(plain.cores, ['pikafish-core-single-simd'], 'The worker loaded a core the page did not choose');
    assert.deepEqual(plain.errors, []);
    await plain.context.close();

    // Safari accepts relaxed SIMD from 27.3 but may answer the dot product wrongly on ARM64.
    const safari = await open(browser, false, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1');
    assert.equal(await safari.page.evaluate(() => window.Pikafish.wasmRelaxedSIMDSupported()), false);
    assert.equal((await search(safari.page, { variant: 'single-simd' })).variant, 'single-simd');
    // Asking for it by name, or allowing it, does not get round the guard either.
    assert.equal((await search(safari.page, { variant: 'single-relaxed-simd', allowRelaxedSIMD: true })).variant, 'single-simd');
    assert.deepEqual([...new Set(safari.cores)], ['pikafish-core-single-simd'], 'Safari loaded a relaxed-SIMD core');
    assert.deepEqual(safari.errors, []);
    await safari.context.close();
    console.log(`${browserType.name()}: relaxed-SIMD upgrade${threads ? ' (single and threaded)' : ''}, opt-out, fallback and the Safari guard passed`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
