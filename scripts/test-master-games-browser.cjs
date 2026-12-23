"use strict";

// Master games on the graph tab (src/utils/masterOpenings.ts): the numbers at the start, playing a
// move, a mirrored position, a position no master reached, and a file that fails to load once.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 900, deviceScaleFactor: 2 });
      page.setDefaultTimeout(12_000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      // No game to offer back after a reload.
      await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true'); });
      const open = async query => {
        await page.goto(base + query);
        await page.locator('.xiangqi-board').waitFor();
        if (width < 900) {
          await page.getByTestId('mobile-view-analysis').click();
          await page.getByTestId('mobile-analysis-tab-graph').click();
        }
        await page.getByTestId('cloud-book-card').waitFor();
      };
      const card = page.getByTestId('master-games-card');

      await page.route(/masterOpenings[^/]*\.gz/, route => route.abort());
      await open('');
      await page.getByTestId('master-games-retry').waitFor();
      await page.unroute(/masterOpenings[^/]*\.gz/);
      await page.getByTestId('master-games-retry').click();
      await page.getByTestId('master-move-h2e2').waitFor();
      assert.match(await page.getByTestId('master-games-total').innerText(), /^1\d\d,\d{3}$/);
      const moves = () => card.locator('[data-testid^="master-move-"]').evaluateAll(nodes => nodes.map(node => node.dataset.testid.slice(12)));
      assert.ok((await moves()).length >= 5);
      const record = await page.getByTestId('master-move-h2e2').innerText();
      const [red, draw, black] = record.match(/(\d+)%/g).map(text => parseInt(text, 10));
      assert.ok(Math.abs(red + draw + black - 100) <= 1 && red > black, record);
      if (process.env.QA_SHOT) await page.screenshot({ path: `${process.env.QA_SHOT}-${width}.png` });
      const overflow = await card.evaluate(node => node.scrollWidth - node.clientWidth);
      assert.ok(overflow <= 0, `The card is ${overflow}px too wide`);

      await page.getByTestId('master-move-h2e2').click();
      if (width < 900) await page.getByTestId('mobile-analysis-tab-graph').click();
      await page.waitForFunction(() => /H8\+7|h9g7/.test(document.querySelector('[data-testid="master-move-h9g7"]')?.textContent ?? ''));

      await open('?moves=h2e2+h9g7');
      await card.waitFor();
      const right = await moves();
      await open('?moves=b2e2+b9c7');
      await card.waitFor();
      const mirror = uci => uci.replace(/[a-i]/g, file => 'ihgfedcba'['abcdefghi'.indexOf(file)]);
      assert.deepEqual((await moves()).map(mirror), right);

      await open('?moves=a0a1+a9a8+a1a0+a8a9+a0a2');
      await page.waitForTimeout(500);
      assert.equal(await card.count(), 0);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(`${browserType.name()}: master games show, play, mirror, stay away and recover`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
