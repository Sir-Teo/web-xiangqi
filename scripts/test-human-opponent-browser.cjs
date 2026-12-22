"use strict";

// The computer playing like a person (src/utils/humanOpponent.ts) with the shipped engine: chosen
// in New Game, legal replies, and the engine's own play when the network fails. The same network
// marks the reviewed mistakes many people would make (src/utils/temptingMistakes.ts).
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

(async () => {
  const browser = await browserType.launch();
  try {
    for (const [width, broken] of [[1440, false], [390, true]]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 900, deviceScaleFactor: 2 });
      page.setDefaultTimeout(30_000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      let fetched = 0;
      await page.context().route(/humanNet[^/]*\.bin/, route => { fetched++; return broken ? route.abort() : route.continue(); });
      await page.goto(base);
      await page.locator('.xiangqi-board').waitFor();
      await page.locator('[aria-controls="new-game-menu-dialog"]:visible').first().click();
      const dialog = page.getByTestId('new-game-dialog');
      await dialog.getByRole('button', { name: /You play Red|Red vs/i }).first().click();
      const human = dialog.getByTestId('ai-style-human');
      await dialog.getByRole('button', { name: /^Full strength/ }).click();
      assert.equal(await human.isDisabled(), true, 'Full strength cannot play like a person');
      await dialog.getByRole('button', { name: /^Easy|^Casual|^Beginner/ }).first().click();
      await human.click();
      assert.equal(await human.getAttribute('aria-pressed'), 'true');
      if (process.env.QA_SHOT) await page.screenshot({ path: `${process.env.QA_SHOT}-${width}.png` });
      await dialog.getByTestId('new-game-start-btn').click();
      const ply = () => page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi:preferences:v1') || '{}').aiPlaysHuman);
      assert.equal(await ply(), true);
      const square = name => page.locator(`.hitbox[data-file="${name.charCodeAt(0) - 97}"][data-rank="${name[1]}"]`);
      const pieces = () => page.locator('.hitbox').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label') || '').join('|'));
      for (const move of ['h2e2', 'h0g2', 'c3c4']) {
        await square(move.slice(0, 2)).click();
        await square(move.slice(2)).click();
        const mine = await pieces();
        await page.waitForFunction(before => [...document.querySelectorAll('.hitbox')].map(node => node.getAttribute('aria-label') || '').join('|') !== before, mine);
        await page.waitForTimeout(400);
      }
      assert.ok(fetched >= 1, 'The network was never asked for');
      if (width > 900) assert.match(await page.getByTestId('play-opponent-card').innerText(), /plays like a person/);
      assert.deepEqual(errors, []);
      await page.close();
    }
    // Trading centre pawns with check is what people answer here; it costs a cannon.
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    await page.goto(`${base}?moves=${['h2e2', 'b7e7', 'e2e6', 'e7e3'].join('+')}`);
    await page.getByTestId('start-engine-analysis').click();
    await page.getByRole('tab', { name: 'Review' }).first().click();
    await page.locator('[data-testid="start-review-btn"]:enabled').click({ timeout: 60_000 });
    await page.getByTestId('rerun-review-btn').waitFor({ timeout: 80_000 });
    const note = page.getByTestId('review-tempting-3');
    await note.waitFor({ timeout: 20_000 });
    assert.match(await note.innerText(), /about \d\d% of casual players/);
    await note.scrollIntoViewIfNeeded();
    if (process.env.QA_SHOT) await page.screenshot({ path: `${process.env.QA_SHOT}-review.png` });
    await page.close();
    console.log(`${browserType.name()}: the computer plays like a person, and like the engine without the network`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
