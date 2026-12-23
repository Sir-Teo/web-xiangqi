/**
 * Today's practice: one button asks the mistakes due, then opening lines due, then the daily
 * puzzle, and Continue leads from one to the next. Afterwards the reader's game comes back and
 * the Train tab says the day is done.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-today-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const past = Date.now() - 1000;
const mistake = { fen: START, side: 'red', bestMove: 'h2e2', playedMove: 'a0a1', quality: 'mistake', evalBefore: 20, source: '', addedAt: past, box: 1, dueAt: past, reps: 0, lapses: 0 };
const opening = { side: 'red', path: [], move: 'h2e2', addedAt: past, box: 1, dueAt: past, reps: 0, lapses: 0 };

async function play(page, move) {
  await page.locator(`button[aria-label^="${move.slice(0, 2)},"]`).first().click();
  await page.locator(`button[aria-label^="${move.slice(2, 4)},"]`).first().click();
}

(async () => {
  const browser = await browserType.launch();
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 900;
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(([mistakes, openings]) => {
        if (localStorage.getItem('xiangqi:repertoire:v1')) return;
        localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true');
        localStorage.setItem('xiangqi:mistake-queue:v1', JSON.stringify(mistakes));
        localStorage.setItem('xiangqi:repertoire:v1', JSON.stringify(openings));
      }, [[mistake], [opening]]);
      const openTrain = async () => {
        await page.getByTestId(phone ? 'mobile-view-train' : 'left-panel-tab-train').click();
        await page.getByTestId('train-today').waitFor();
      };
      await page.goto(`${base}?moves=b2e2+b9c7`);
      await openTrain();
      await page.locator('[data-testid="train-daily-puzzle"][data-state="open"]').waitFor();
      assert.match(await page.getByTestId('train-today-mistakes').innerText(), /1 due/);
      assert.match(await page.getByTestId('train-today-openings').innerText(), /1 due/);
      assert.match(await page.getByTestId('train-today-puzzle').innerText(), /waiting/);

      await page.getByTestId('train-today-btn').click();
      const drill = page.getByTestId('mistake-drill');
      await drill.waitFor();
      await play(page, 'h2e2');
      await page.getByText("is the engine's move").waitFor();
      await page.getByTestId('drill-next-btn').click();
      await page.getByTestId('drill-close-btn').getByText('Continue', { exact: true }).click();

      await page.locator('[data-testid="opening-runner"][data-state="asking"]').waitFor();
      assert.equal(await drill.count(), 0);
      await play(page, 'h2e2');
      await page.getByTestId('opening-continue-btn').click();

      const puzzle = page.getByTestId('puzzle-runner');
      await puzzle.waitFor();
      assert.match(await puzzle.innerText(), /Daily puzzle/i);
      await page.getByTestId('puzzle-solution-btn').click();
      await page.locator('[data-testid="puzzle-runner"][data-state="shown"]').waitFor();
      await page.getByTestId('puzzle-close-btn').click();
      await puzzle.waitFor({ state: 'detached' });
      // Black's b9 horse has moved in the reader's game.
      await page.waitForFunction(() => /, empty/.test(document.querySelector('button[aria-label^="b9,"]')?.getAttribute('aria-label') ?? ''));

      await openTrain();
      await page.getByTestId('train-today-btn').getByText('Done for today', { exact: true }).waitFor();
      assert.equal(await page.getByTestId('train-today-btn').isDisabled(), true);
      assert.match(await page.getByTestId('train-today-puzzle').innerText(), /solution shown/, 'A shown solution is not a solved puzzle');
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(`${browserType.name()}: today's practice runs mistakes, an opening line and the daily puzzle, then gives the game back`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
