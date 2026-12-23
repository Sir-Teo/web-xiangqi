/**
 * The Train tab: saved mistakes come back as questions and are rescheduled
 * by the answer, and a classic endgame starts a game against the engine.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-train-browser.cjs
 */
const assert = require('node:assert/strict');
const { openTrainPage } = require('./train-page.cjs');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const QUEUE_KEY = 'xiangqi:mistake-queue:v1';
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const DAY = 24 * 60 * 60 * 1000;

function card(overrides = {}) {
  const now = Date.now();
  return {
    id: 'seed', fen: START, side: 'red', bestMove: 'h2e2', playedMove: 'a0a1', quality: 'mistake',
    evalBefore: 20, source: 'Game reviewed 1 Dec, move 1', addedAt: now - DAY, box: 1, dueAt: now - 1000, reps: 0, lapses: 0,
    ...overrides,
  };
}

async function openWithQueue(browser, cards, viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(({ key, value }) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(key, value);
      sessionStorage.setItem('seeded', '1');
    }
  }, { key: QUEUE_KEY, value: JSON.stringify(cards) });
  await page.goto(base);
  return page;
}

async function play(page, from, to) {
  await page.locator(`button[aria-label^="${from},"]`).first().click();
  await page.locator(`button[aria-label^="${to},"]`).first().click();
}

const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), QUEUE_KEY);

(async () => {
  const browser = await browserType.launch();
  try {
    // Found: the card moves up a box and waits a day.
    {
      const page = await openWithQueue(browser, [card(), card({ bestMove: 'b2e2', dueAt: Date.now() + DAY })]);
      await page.getByTestId('left-panel-tab-train').click();
      assert.match(await page.getByTestId('left-panel-tab-train').innerText(), /Train\s*1/, 'The tab counts due cards only');
      await openTrainPage(page, 'mistakes');
      assert.match(await page.getByTestId('train-due-summary').innerText(), /1 due of 2 saved/);
      await page.getByTestId('train-practise-btn').click();
      const banner = page.locator('.drill-banner');
      await banner.waitFor();
      assert.match(await banner.innerText(), /Your mistakes · 1 \/ 1/i);
      assert.match(await banner.innerText(), /Find a better move than the one you played/);
      await play(page, 'h2', 'e2');
      await page.getByText("is the engine's move").waitFor();
      await page.getByTestId('drill-next-btn').click();
      assert.match(await banner.innerText(), /Done: 1 of 1 found/);
      const [graded] = (await stored(page)).filter((entry) => entry.bestMove === 'h2e2');
      assert.equal(graded.box, 2);
      assert.equal(graded.reps, 1);
      assert.ok(graded.dueAt - Date.now() > DAY - 60_000, 'A found card waits a day');
      await page.getByTestId('drill-close-btn').click();
      assert.equal(await banner.count(), 0);
      await page.close();
    }

    // Missed: repeating the game's move, then seeing the answer, sends the card back to the first box.
    {
      const page = await openWithQueue(browser, [card({ box: 3, reps: 2 })], { width: 390, height: 844 });
      // The phone's Train tab counts due cards too, and says so to a screen reader.
      assert.match(await page.getByTestId('mobile-view-train').innerText(), /Train\s*1/i);
      await page.getByRole('button', { name: 'Train, 1 due', exact: true }).waitFor();
      await page.getByTestId('mobile-view-train').click();
      await openTrainPage(page, 'mistakes');
      await page.getByTestId('train-practise-btn').click();
      await page.locator('.drill-banner').waitFor();
      assert.equal(await page.getByTestId('phone-engine-strip').count(), 0, 'The best line is hidden while the question is open');
      await play(page, 'a0', 'a1');
      await page.getByText('is the move you played before').waitFor();
      await page.getByTestId('drill-show-btn').click();
      await page.getByText("The engine's move was").waitFor();
      await page.getByTestId('drill-next-btn').click();
      const [graded] = await stored(page);
      assert.equal(graded.box, 1);
      assert.equal(graded.lapses, 1);
      assert.ok(graded.dueAt - Date.now() <= 10 * 60_000 + 1000, 'A missed card comes back in ten minutes');
      await page.close();
    }

    // Two columns: the side column's Train tab counts due cards, whole even in the narrowest column.
    for (const width of [1024, 901]) {
      const due = Array.from({ length: 12 }, (_, i) => card({ bestMove: `${'abcdefghi'[i % 9]}0${'abcdefghi'[i % 9]}${1 + Math.floor(i / 9)}` }));
      const page = await openWithQueue(browser, due, { width, height: 768 });
      const tab = page.getByTestId('mobile-analysis-tab-train');
      assert.match(await tab.innerText(), /Train\s*12/, `The side column's Train tab counts due cards at ${width}px`);
      await page.getByRole('tab', { name: 'Train, 12 due', exact: true }).waitFor();
      const fit = await tab.evaluate((button) => {
        const box = button.getBoundingClientRect();
        const count = button.querySelector('.tab-count').getBoundingClientRect();
        return count.left >= box.left && count.right <= box.right - parseFloat(getComputedStyle(button).borderRightWidth);
      });
      assert.equal(fit, true, `The due count is clipped in the side column at ${width}px`);
      await page.close();
    }

    // Loading another position ends the question rather than grading the wrong board.
    {
      const page = await openWithQueue(browser, [card()]);
      await page.getByTestId('left-panel-tab-train').click();
      await openTrainPage(page, 'mistakes');
      await page.getByTestId('train-practise-btn').click();
      await page.locator('.drill-banner').waitFor();
      await page.getByTestId('left-panel-tab-train').click();
      await openTrainPage(page, 'endgames');
      await page.getByTestId('train-endgame-rook-vs-horse').click();
      await page.locator('.drill-banner').waitFor({ state: 'detached' });
      assert.equal((await stored(page))[0].reps, 0, 'An unanswered card is not graded');
      assert.equal(await page.getByTestId('play-opponent-card').isVisible(), true, 'An endgame is a game against the engine');
      assert.equal(await page.locator('button[aria-label^="e8,"]').first().getAttribute('aria-label').then((label) => /horse/i.test(label)), true);
      await page.close();
    }
    // Storage refuses the graded card: the saved card stays as it was and the Train tab says so.
    {
      const page = await openWithQueue(browser, [card()]);
      await page.getByTestId('left-panel-tab-train').click();
      await page.evaluate((key) => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
          if (name === key) throw new DOMException('Full', 'QuotaExceededError');
          return setItem.call(this, name, value);
        };
      }, QUEUE_KEY);
      await openTrainPage(page, 'mistakes');
      await page.getByTestId('train-practise-btn').click();
      await page.locator('.drill-banner').waitFor();
      await play(page, 'h2', 'e2');
      await page.getByText("is the engine's move").waitFor();
      await page.getByTestId('drill-next-btn').click();
      await page.getByTestId('drill-close-btn').click();
      await page.getByTestId('left-panel-tab-train').click();
      await page.getByTestId('train-panel').getByRole('alert').filter({ hasText: 'Could not save your mistakes' }).waitFor();
      assert.equal((await stored(page))[0].reps, 0, 'The saved card is the one storage kept');
      await page.close();
    }
    console.log('PASS: saved mistakes are asked, graded and rescheduled; classic endgames start a game against the engine; a refused save is reported');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
