"use strict";

// A slow first download: the engine answers on the small network (QUICK_NETWORK in
// templates/pikafish.js), says so, and holds the review back; when the full network has come the
// position is searched again and a review gets the figures it gets without the small network. A
// fast download never asks for it, and neither does a second visit.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

(async () => {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const asked = [];
    let release = () => {};
    let hold = null;
    await context.route(/pikafish(-quick)?\.nnue/, async route => {
      const quick = route.request().url().includes('quick');
      asked.push(quick ? 'quick' : 'full');
      if (!quick && hold) await hold;
      await route.continue();
    });
    const open = async () => {
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        localStorage.clear();
        window.__sent = [];
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker { postMessage(message, ...rest) { if (typeof message === 'string') window.__sent.push(message); super.postMessage(message, ...rest); } };
      });
      await page.goto(`${base}?moves=h2e2+h9g7+h0g2+i9h9+b2b9+a9b9`);
      await page.getByTestId('start-engine-analysis').click();
      return { page, errors };
    };
    const review = async (page, asked = false) => {
      await page.getByRole('tab', { name: 'Review' }).first().click();
      if (!asked) await page.locator('[data-testid="start-review-btn"]:enabled').click();
      await page.getByTestId('rerun-review-btn').waitFor();
      return (await page.locator('.review-moment-card').allInnerTexts()).join('\n') + await page.getByTestId('bottom-review-summary').innerText();
    };

    hold = new Promise(resolve => { release = resolve; });
    const slow = await open();
    await slow.page.getByText(/Quick engine, full one at \d+%/).first().waitFor();
    assert.deepEqual([...asked].sort(), ['full', 'quick']);
    await slow.page.waitForFunction(() => window.__sent.some(command => command.startsWith('go')));
    await slow.page.locator('.eval-bar, [data-testid="eval-bar"]').first().waitFor();
    await slow.page.waitForTimeout(1500);
    if (process.env.QA_SHOT) await slow.page.screenshot({ path: `${process.env.QA_SHOT}-quick.png` });
    await slow.page.getByRole('tab', { name: 'Review' }).first().click();
    const start = slow.page.getByTestId('start-review-btn');
    await start.click();
    await slow.page.locator('[data-testid="start-review-btn"]:disabled').waitFor();
    await slow.page.waitForTimeout(1000);
    assert.equal(await slow.page.getByTestId('cancel-review-btn').count(), 0, 'A review must wait for the full network');
    const searches = await slow.page.evaluate(() => window.__sent.filter(command => command.startsWith('go')).length);
    release();
    await slow.page.getByText('Engine ready').first().waitFor();
    await slow.page.waitForFunction(count => window.__sent.filter(command => command.startsWith('go')).length > count, searches);
    const after = await review(slow.page, true);
    assert.deepEqual(slow.errors, []);
    await slow.page.close();

    hold = null; asked.length = 0;
    const second = await open();
    const usual = await review(second.page);
    assert.deepEqual(asked, [], 'The cached network must be used');
    assert.equal(after, usual, 'The small network left something behind in the review');
    assert.match(usual, /accuracy/);
    await second.page.close();
    console.log(`${browserType.name()}: a slow download starts on the small network; the full one takes over`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
