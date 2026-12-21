const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

// The wrapper prewarms only as many pthreads as the engine's thread count can use. Running past
// the pool hangs the engine without an error, so this resizes the real threaded core the way a
// review does (N -> 1 -> N), with no pause between, for every count the app asks for.
(async () => {
  const browser = await browserType.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/qa-pool.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Pool QA</title>',
      headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } }));
    await page.goto(new URL('qa-pool.html', base).href);
    assert.ok(await page.evaluate(() => self.crossOriginIsolated), 'Threads need a cross-origin isolated page');
    await page.addScriptTag({ url: new URL('pikafish.js', base).href });
    for (const threads of [1, 2, 3, 4, 6, 8]) {
      const result = await page.evaluate(async ({ threads, basePath }) => {
        const within = (promise, label) => Promise.race([promise,
          new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} did not finish: the pool is too small`)), 30_000))]);
        const engine = await within(window.Pikafish.createWorkerEngine({ basePath, variant: 'threaded-simd', threads, hashMB: 16 }), 'Startup');
        try {
          await within(engine.uci(), 'uci');
          let searches = 0;
          const search = depth => within(new Promise(resolve => {
            const listener = line => {
              if (!line.startsWith('bestmove')) return;
              engine.removeMessageListener(listener); searches++; resolve();
            };
            engine.addMessageListener(listener);
            engine.postMessage('position startpos'); engine.postMessage(`go depth ${depth}`);
          }), 'A search');
          await search(6);
          for (let round = 0; round < 6; round++) {
            for (const count of [1, threads]) engine.postMessage(`setoption name Threads value ${count}`);
            await within(engine.isReady({ timeoutMs: 30_000 }), `Resize ${round + 1}`);
            await search(6);
          }
          return { variant: engine.variant, searches };
        } finally { await engine.terminate(); }
      }, { threads, basePath: base });
      assert.match(result.variant, /^threaded-/);
      assert.equal(result.searches, 7);
    }
    console.log(`${browserType.name()}: the threaded core starts, searches and survives immediate resizes at 1-8 threads`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
