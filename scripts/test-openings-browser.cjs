/**
 * The opening trainer: a line from the board becomes a repertoire for one side; practice plays
 * it from the start, answers for the opponent and grades each first answer; a saved game that
 * left it is named, with the move to practise; and the reader's own game comes back afterwards.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-openings-browser.cjs
 */
const assert = require('node:assert/strict');
const { openTrainPage } = require('./train-page.cjs');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const KEY = 'xiangqi:repertoire:v1';
const LINE = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0'];
const GAME = {
  id: 'left-early', savedAt: Date.UTC(2026, 11, 1), gameMode: 'PvP', label: 'Club game', metadata: { yourSide: 'red' },
  moves: ['h2e2', 'h9g7', 'b0c2', 'i9h9'],
};

const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), KEY);
async function play(page, move) {
  await page.locator(`button[aria-label^="${move.slice(0, 2)},"]`).first().click();
  await page.locator(`button[aria-label^="${move.slice(2, 4)},"]`).first().click();
}
const step = (page, value) => page.locator(`[data-testid="opening-runner"][data-state="asking"][data-step="${value}"]`).waitFor();

(async () => {
  const browser = await browserType.launch();
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 900;
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript((game) => {
        localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true');
        if (!localStorage.getItem('xiangqi:library:v1')) localStorage.setItem('xiangqi:library:v1', JSON.stringify([game]));
      }, GAME);
      const openTrain = async () => {
        if (phone) {
          await page.getByTestId('mobile-view-train').click();
        } else await page.getByTestId('left-panel-tab-train').click();
        await openTrainPage(page, 'openings');
        await page.getByTestId('train-openings').waitFor();
      };
      await page.goto(`${base}?moves=${LINE.join('+')}`);
      await openTrain();
      assert.match(await page.getByTestId('train-opening-source').innerText(), /The board \(5 moves\)/);
      await page.getByTestId('train-opening-side-red').click();
      await page.getByTestId('train-opening-add-btn').click();
      await page.getByText('Added 3 moves.', { exact: true }).waitFor();
      await page.getByTestId('train-opening-add-btn').click();
      await page.getByText(/^Nothing new/).waitFor();
      assert.match(await page.getByTestId('train-opening-summary').innerText(), /3 due of 3 moves/);
      assert.match(await page.getByTestId('train-opening-departure').innerText(), /Club game: at move 2 you played .+; your line has .+\./);

      await page.getByTestId('train-opening-btn').click();
      await step(page, 0);
      await play(page, LINE[0]);
      await step(page, 2);
      assert.match(await page.getByTestId('opening-runner').innerText(), /The reply was/);
      // A wrong move is counted once, taken back, and the right one then goes on.
      await play(page, 'b0c2');
      await page.locator('[data-testid="opening-runner"][data-state="wrong"][data-step="2"]').waitFor();
      await page.waitForFunction(() => !/, empty/.test(document.querySelector('button[aria-label^="b0,"]')?.getAttribute('aria-label') ?? ''));
      await play(page, LINE[2]);
      await step(page, 4);
      await page.getByTestId('opening-show-btn').click();
      await page.locator('[data-testid="opening-runner"][data-state="done"]').waitFor();
      assert.match(await page.getByTestId('opening-runner').innerText(), /1 of 3 right first time/);
      assert.deepEqual((await stored(page)).map((card) => [card.move, card.box, card.reps, card.lapses]), [['h2e2', 2, 1, 0], ['h0g2', 1, 1, 1], ['i0h0', 1, 1, 1]]);
      await page.getByTestId('opening-close-btn').click();
      await page.getByTestId('opening-runner').waitFor({ state: 'detached' });
      assert.equal(await page.getByTestId('repetition-notice').count(), 0);
      await openTrain();
      assert.match(await page.getByTestId('train-opening-source').innerText(), /The board \(5 moves\)/, 'The game on the board came back');

      // The move a game went wrong at can be practised at once.
      await page.getByRole('button', { name: 'Practise the move from Club game', exact: true }).click();
      await step(page, 2);
      await page.getByTestId('opening-close-btn').click();
      await openTrain();
      await page.locator('.train-opening-lines summary').click();
      await page.getByTestId('train-opening-remove').click();
      await page.waitForFunction((key) => localStorage.getItem(key) === '[]', KEY);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(`${browserType.name()}: repertoire from the board, graded practice, departures and removal passed`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
