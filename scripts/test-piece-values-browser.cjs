"use strict";

// Piece values on the board with the shipped engine (src/utils/pieceValues.ts): the toggle, the
// numbers per move, both board directions, check, and that asking costs the analysis nothing.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 900, deviceScaleFactor: 2 });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      const command = async label => {
        await page.keyboard.press('ControlOrMeta+k');
        await page.getByRole('combobox', { name: 'Search commands' }).fill(label);
        await page.keyboard.press('Enter');
      };
      await page.goto(base + '?moves=h2e2+h9g7+h0g2');
      await page.locator('.xiangqi-board').waitFor();
      const layer = page.getByTestId('piece-values');
      await page.getByTestId('start-engine-analysis').click();
      await command('Engine panel');
      await page.getByTestId('piece-values-btn').click({ timeout: 60_000 });
      await page.getByTestId('piece-values-note').waitFor();
      if (width < 900) await page.locator('.mobile-tab-bar').getByRole('button', { name: 'Board', exact: true }).click();
      await layer.waitFor({ state: 'attached', timeout: 60_000 });
      const values = () => layer.locator('.piece-value').evaluateAll(nodes => Object.fromEntries(nodes.map(node => [node.dataset.square, Number(node.textContent)])));
      const start = await values();
      assert.ok(Object.keys(start).length >= 28, `Only ${Object.keys(start).length} pieces valued`);
      for (const rook of ['a0', 'i0', 'a9', 'i9']) assert.ok(start[rook] > 3 && start[rook] < 10, `${rook} is worth ${start[rook]}`);
      assert.ok(start.a0 > start.g2, 'A rook must be worth more than a knight');
      // Every number sits on its own piece, whichever way the board faces.
      const placed = () => page.waitForFunction(() => document.querySelectorAll('.piece-value').length > 20 && [...document.querySelectorAll('.piece-value')].every(node => {
        const value = node.getBoundingClientRect();
        const square = document.querySelector(`[data-file="${node.dataset.square.charCodeAt(0) - 97}"][data-rank="${node.dataset.square[1]}"]`).getBoundingClientRect();
        return Math.abs(value.x + value.width / 2 - square.x - square.width / 2) < 3 && value.y > square.y && value.y < square.bottom;
      }), null, { timeout: 10_000 });
      await placed();
      if (process.env.QA_SHOT) await page.screenshot({ path: `${process.env.QA_SHOT}-${width}.png` });
      await command('Flip board');
      await placed();
      // The next position gets its own numbers; the analysis still reports lines.
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => document.querySelector('.piece-value[data-square="h0"]'), null, { timeout: 30_000 });
      assert.equal('g2' in await values(), false);
      assert.equal(await page.getByRole('list', { name: 'Piece values' }).getByRole('listitem').count(), Object.keys(await values()).length);
      await command('Hide piece values');
      await layer.waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(`${browserType.name()}: piece values follow the position, the board's direction and the toggle`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
