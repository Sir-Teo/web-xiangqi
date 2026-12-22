"use strict";

// A desktop review shares its positions with helper engines (src/utils/reviewHelpers.ts).
// With the shipped engine: the same game gets the same review with and without them, helpers
// stop with the review and with a cancel, never download the network again, and a helper that
// crashes costs nothing. Run against a server with COOP/COEP.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';
/** A legal game full of mistakes, so the review produces key moments. */
const MOVES = ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'a9b9', 'g3g4', 'g6g5', 'h0g2', 'h7i7',
  'b2b4', 'g7h5', 'b4b1', 'h5i3', 'e0e1', 'b7b2', 'e1e0', 'i7h7', 'g2f4', 'h7f7', 'i0h0', 'i9i8', 'h0h5', 'i8f8'];

async function review(context, cores, { crash = false, cancel = false } = {}) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const downloads = [];
  page.on('request', request => { if (request.url().includes('pikafish.nnue')) downloads.push(request.url()); });
  await page.addInitScript(({ cores, crash }) => {
    // Each review starts without the last one's auto-save.
    if (!sessionStorage.getItem('qa-started')) { localStorage.clear(); sessionStorage.setItem('qa-started', '1'); }
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => cores });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
    window.__engines = [];
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        if (!String(url).includes('pikafish.js')) return;
        const entry = { searches: 0, alive: true, worker: this };
        window.__engines.push(entry);
        const index = window.__engines.length - 1;
        this.addEventListener('message', event => {
          if (typeof event.data !== 'string' || !event.data.startsWith('bestmove')) return;
          entry.searches++;
          // The first helper dies after two positions.
          if (crash && index === 1 && entry.searches === 2) setTimeout(() => this.dispatchEvent(new ErrorEvent('error', { message: 'helper crashed' })), 0);
        });
      }
      terminate() { const entry = window.__engines.find(({ worker }) => worker === this); if (entry) entry.alive = false; super.terminate(); }
    };
  }, { cores, crash });
  await page.goto(`${base}?moves=${MOVES.join('+')}`);
  await page.locator('.xiangqi-board').waitFor();
  await page.getByTestId('start-engine-analysis').click();
  await page.getByRole('tab', { name: 'Review' }).first().click();
  const start = page.getByTestId('start-review-btn');
  await start.waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="start-review-btn"]')?.disabled === false, null, { timeout: 60_000 });
  const began = Date.now();
  await start.click();
  if (cancel) {
    await page.waitForFunction(() => window.__engines.filter(entry => entry.searches > 0).length > 1, null, { timeout: 60_000 });
    await page.getByTestId('cancel-review-btn').click();
    await start.waitFor();
  } else {
    await page.getByTestId('rerun-review-btn').waitFor({ timeout: 120_000 });
  }
  const ms = Date.now() - began;
  await page.waitForFunction(() => window.__engines.filter(entry => entry.alive).length === 1, null, { timeout: 10_000 });
  const engines = await page.evaluate(() => window.__engines.map(({ searches, alive }) => ({ searches, alive })));
  let saved = null;
  if (!cancel) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Save game');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('xiangqi:library:v1') || '[]').length > 0);
    saved = (await page.evaluate(() => { return JSON.parse(localStorage.getItem('xiangqi:library:v1')).at(-1); })).review;
    // The review names the device tier it ran on; the two machines here differ in that only.
    assert.ok(saved.summary.engine.tier);
    delete saved.summary.engine.tier;
    for (const key of ['generatedAt', 'reviewedAt']) { delete saved[key]; if (saved.summary) delete saved.summary[key]; }
  }
  assert.deepEqual(errors, []);
  await page.close();
  return { saved, engines, ms, downloads: downloads.length };
}

(async () => {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const alone = await review(context, 2);
    assert.equal(alone.engines.length, 1, 'A two-core machine must review on one engine');
    const shared = await review(context, 8);
    assert.equal(shared.engines.length, 4);
    assert.ok(shared.engines.filter(engine => engine.searches > 0).length >= 3, `Helpers stayed idle: ${JSON.stringify(shared.engines)}`);
    assert.deepEqual(shared.saved, alone.saved, 'Helpers changed the review');
    assert.ok(alone.saved.annotations.length === MOVES.length);
    assert.equal(shared.downloads, 0, 'A helper downloaded the network');
    const crashed = await review(context, 8, { crash: true });
    assert.deepEqual(crashed.saved, alone.saved, 'A crashed helper changed the review');
    // One more answer can arrive before the crash does.
    assert.ok(crashed.engines[1].searches <= 3, 'The crashed helper went on working');
    await review(context, 8, { cancel: true });
    console.log(`${browserType.name()}: ${MOVES.length} moves identical on 1 engine (${alone.ms} ms) and 4 (${shared.ms} ms); crash and cancel passed`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
