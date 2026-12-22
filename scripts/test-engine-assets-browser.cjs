const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { browserType } = require('./qa-browser.cjs');
const wrapper = fs.readFileSync('public/pikafish.js', 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
(async () => {
  const browser = await browserType.launch();
  let server;
  try {
    // The cores and the network change independently, as a core-only rebuild does.
    let version = 1, netVersion = 1, manifestStatus = 200;
    const requests = [];
    const assets = () => ({
      'pikafish-core-single.js': Buffer.from(`self.PikafishCoreSingle = async options => {
        await new Promise(resolve => setTimeout(resolve, 120));
        if (!options.wasmBinary || options.wasmBinary[0] !== ${version}) throw new Error('Wrong WASM');
        const files = new Map();
        return { ccall(_name, _return, _types, [command]) {
          if (command === 'uci') options.listener('uciok');
          if (command === 'isready') options.listener('readyok');
        }, FS: { unlink: name => files.delete(name), writeFile: (name, bytes) => { files.set(name, bytes); files.set('/last-written', bytes); }, readFile: name => files.get(name) } };
      };`),
      'pikafish-core-single.wasm': Buffer.from([version, 2, 3]),
      'pikafish.nnue': Buffer.from([netVersion, 7, 9, 11]),
    });
    const manifest = () => {
      const entries = Object.fromEntries(Object.entries(assets()).map(([name, bytes]) => [name, { sha256: hash(bytes), size: bytes.length }]));
      return { version: 1, buildId: hash(JSON.stringify(entries)), assets: entries };
    };
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost'), name = url.pathname.slice(1);
      requests.push({ name, search: url.search, at: Date.now() });
      const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store' };
      if (name === 'engine-assets.json') { res.writeHead(manifestStatus, { ...headers, 'Content-Type': 'application/json' }); res.end(JSON.stringify(manifest())); return; }
      const bytes = assets()[name];
      const body = name === 'pikafish.js' ? wrapper : bytes || '<!doctype html><script src="/pikafish.js"></script>';
      const send = () => { res.writeHead(200, { ...headers, 'Content-Type': name.endsWith('.js') ? 'application/javascript' : bytes ? 'application/octet-stream' : 'text/html' }); res.end(body); };
      if (name === 'pikafish.nnue') setTimeout(send, 350); else send();
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const expected = [];
    const expectRejection = pattern => { expected.push(pattern); return pattern; };
    const boot = (manifestResponse = 'none') => page.evaluate(async manifestResponse => {
      const timings = [];
      const given = {
        none: () => undefined,
        page: () => fetch('/engine-assets.json'),
        failed: () => Promise.reject(new Error('offline')),
        refused: () => Promise.resolve(new Response('', { status: 503 })),
      }[manifestResponse]();
      window.engine = await window.Pikafish.createWorkerEngine({ manifestResponse: given, variant: 'single', allowSIMD: false, threads: 1, hashMB: 16, onStartupTiming: event => timings.push(event) });
      // The wrapper removes the network's file once the engine has it, so the fake core keeps a copy.
      const bytes = Array.from(await window.engine.readFile('/last-written'));
      const leftover = Array.from(await window.engine.readFile('/pikafish.nnue') || []);
      await window.engine.terminate();
      return { bytes, leftover, timings };
    }, manifestResponse);
    await page.goto(url);
    const cold = await boot();
    assert.deepEqual(cold.bytes, [1, 7, 9, 11]);
    assert.deepEqual(cold.leftover, [], 'The network file stayed in the engine\'s memory after loading');
    const phases = Object.fromEntries(cold.timings.map(event => [event.phase, event.elapsedMs]));
    for (const phase of ['manifest-ready', 'core-download-ready', 'core-start', 'core-ready', 'weights-ready', 'network-installed', 'engine-created']) assert.ok(Number.isFinite(phases[phase]), phase);
    assert.ok(phases['core-ready'] < phases['weights-ready'], 'Core initialization did not overlap weights download');
    const firstAssets = requests.filter(r => r.search.includes('pikafish-sha256'));
    assert.equal(firstAssets.length, 3);
    assert.ok(Math.max(...firstAssets.map(r => r.at)) - Math.min(...firstAssets.map(r => r.at)) < 300, 'Asset requests ran serially');
    requests.length = 0; await page.reload();
    assert.deepEqual((await boot()).bytes, cold.bytes);
    assert.equal(requests.filter(r => r.name === 'engine-assets.json').length, 1, 'Returning visits must refresh the manifest');
    assert.equal(requests.filter(r => r.search.includes('pikafish-sha256')).length, 0, 'Warm boot fetched cached engine bodies');
    // The app asks for the manifest beside the wrapper; the worker asks only if that did not work.
    for (const given of ['page', 'failed', 'refused']) {
      requests.length = 0;
      assert.deepEqual((await boot(given)).bytes, cold.bytes);
      assert.equal(requests.filter(r => r.name === 'engine-assets.json').length, 1, `A manifest from the page (${given}) must be asked for once in all`);
    }
    // Corrupt one persistent body: reject it, remove it, then repair on retry.
    await page.evaluate(async () => {
      const name = (await caches.keys()).find(key => key.startsWith('pikafish-weights-sha256-v1-'));
      const cache = await caches.open(name);
      const request = (await cache.keys()).find(request => new URL(request.url).pathname.endsWith('.nnue'));
      await cache.put(request, new Response(new Uint8Array([0, 0, 0, 0])));
    });
    await assert.rejects(boot(), expectRejection(/integrity mismatch/));
    assert.deepEqual((await boot()).bytes, cold.bytes);
    // A core-only rebuild has a new buildId but the same network, which must not be fetched again.
    version = 2; requests.length = 0;
    assert.deepEqual((await boot()).bytes, [1, 7, 9, 11]);
    const rebuilt = requests.filter(r => r.search.includes('pikafish-sha256')).map(r => r.name).sort();
    assert.deepEqual(rebuilt, ['pikafish-core-single.js', 'pikafish-core-single.wasm'], 'A core-only rebuild fetched the network again');
    netVersion = 2; requests.length = 0;
    assert.deepEqual((await boot()).bytes, [2, 7, 9, 11]);
    assert.equal(requests.filter(r => r.name === 'pikafish.nnue' && r.search.includes('pikafish-sha256')).length, 1, 'A new network reused the old one');
    version = 3; await boot();
    version = 4; await boot();
    const kept = await page.evaluate(async () => {
      const names = await caches.keys();
      const weights = await caches.open(names.find(name => name.startsWith('pikafish-weights-sha256-v1-')));
      return { builds: names.filter(name => name.startsWith('pikafish-assets-v2-')).length, networks: (await weights.keys()).length };
    });
    assert.deepEqual(kept, { builds: 2, networks: 1 }, 'Asset caches grew without a bound');
    // A cache from before the split hands its network over instead of it being downloaded again.
    await page.evaluate(async () => {
      for (const name of await caches.keys()) await caches.delete(name);
      const scope = encodeURIComponent(new URL('.', location.href).pathname);
      const legacy = await caches.open(`pikafish-assets-v1-${scope}-${'0'.repeat(64)}`);
      const manifest = await (await fetch('/engine-assets.json')).json();
      const url = new URL('/pikafish.nnue', location.href);
      url.searchParams.set('pikafish-sha256', manifest.assets['pikafish.nnue'].sha256);
      await legacy.put(url.href, new Response(new Uint8Array([2, 7, 9, 11])));
    });
    requests.length = 0;
    assert.deepEqual((await boot()).bytes, [2, 7, 9, 11]);
    assert.equal(requests.filter(r => r.name === 'pikafish.nnue').length, 0, 'The network was downloaded although an older cache held it');
    assert.deepEqual(await page.evaluate(async () => (await caches.keys()).filter(name => name.startsWith('pikafish-assets-v1-'))), [], 'The pre-split cache was kept');
    manifestStatus = 503;
    await assert.rejects(boot(), expectRejection(/manifest/));
    // Playwright's Firefox also reports an evaluation that rejects as a page error; only those this
    // suite asserted above are expected.
    assert.deepEqual(errors.filter(message => !expected.some(pattern => pattern.test(message))), []);
    console.log(`${browserType.name()}: overlapping startup, phase timing, zero warm asset requests, hash rejection/repair, core-only and network changes, cache bounds, pre-split cache handover and manifest failure passed`);
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
