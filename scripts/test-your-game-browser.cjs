/**
 * Your own game while you train. A review asks which side you played and saves only that
 * side's mistakes; a puzzle, a drill over saved mistakes and a classic endgame borrow the
 * board, and leaving one puts back the game, its review and the engine; and a reload or a new
 * game during an exercise loses nothing.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-your-game-browser.cjs
 */
const assert = require('node:assert/strict');
const { openTrainPage } = require('./train-page.cjs');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
// Black gives a chariot for a horse and Red does not take it.
const MOVES = ['h2h9', 'i9h9', 'b2b9', 'a9b9', 'a3a4', 'h7e7', 'g3g4', 'h9h0', 'i3i4', 'h0h1'];
const QUEUE_KEY = 'xiangqi:mistake-queue:v1';

const queue = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), QUEUE_KEY);
const fen = (page) => page.locator('.bottombar-fen').getAttribute('title');
const waitFen = (page, value) => page.waitForFunction((want) => document.querySelector('.bottombar-fen')?.getAttribute('title') === want, value);
const waitSides = (page, side) => page.waitForFunction(({ key, side }) => {
  const cards = JSON.parse(localStorage.getItem(key) || '[]');
  return cards.length > 0 && cards.every((card) => card.side === side);
}, { key: QUEUE_KEY, side });

async function openReviewed(browser, { names, pgn } = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.addInitScript((names) => {
    localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true');
    if (names) localStorage.setItem('xiangqi:player-names:v1', JSON.stringify(names));
  }, names);
  if (pgn) {
    await page.goto(base);
    await page.getByRole('button', { name: 'New Game', exact: true }).first().click();
    await page.getByTestId('new-game-tab-import').click();
    await page.locator('#new-game-line-input').fill(pgn);
    await page.getByTestId('import-uci-line-btn').click();
  } else {
    await page.goto(`${base}?moves=${MOVES.join('+')}`);
  }
  await page.waitForFunction((ply) => new RegExp(`${ply}\\s*/\\s*${ply}`).test(document.querySelector('.wc-meta')?.textContent ?? ''), MOVES.length);
  await page.getByTestId('start-engine-analysis').click();
  await page.getByTestId('analysis-tab-review').click();
  const start = page.getByTestId('start-review-btn');
  await page.waitForFunction(() => document.querySelector('[data-testid="start-review-btn"]')?.disabled === false, null, { timeout: 90000 });
  await start.click();
  await page.getByTestId('bottom-review-summary').waitFor({ timeout: 90000 });
  return page;
}

/** The game, its review and the engine are as they were. */
async function assertRestored(page, position, what) {
  await waitFen(page, position);
  await page.getByTestId('bottom-review-summary').waitFor();
  assert.match(await page.locator('.wc-meta').innerText(), new RegExp(`6\\s*/\\s*${MOVES.length}`), `${what}: the whole line is back, at the same move`);
  assert.equal(await page.getByTestId('start-engine-analysis').count(), 0, `${what}: the engine is back on`);
  assert.equal(await page.getByText(/Recovery drafts/).count(), 0, `${what}: nothing had to be recovered`);
  assert.equal(await page.getByTestId('game-over-modal').count(), 0);
}

(async () => {
  const browser = await browserType.launch();
  try {
    const page = await openReviewed(browser);
    const side = page.getByTestId('review-your-side');
    assert.match(await side.innerText(), /Which side did you play\?/);
    assert.deepEqual(await queue(page), [], 'No mistakes are saved until the side is known');
    await page.getByTestId('review-your-side-red').click();
    await waitSides(page, 'red');
    await page.getByTestId('review-your-side-black').click();
    await waitSides(page, 'black');
    assert.equal(await page.getByTestId('review-your-side-black').getAttribute('aria-pressed'), 'true');
    assert.match(await page.getByTestId('review-black-accuracy').innerText(), /you/i);
    await page.getByTestId('review-your-side-none').click();
    await page.waitForFunction((key) => localStorage.getItem(key) === '[]', QUEUE_KEY);
    await page.getByTestId('review-your-side-red').click();
    await waitSides(page, 'red');

    // Away from the end of the line, so that the place in the game matters too.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => /6\s*\/\s*10/.test(document.querySelector('.wc-meta')?.textContent ?? ''));
    const position = await fen(page);

    await page.getByTestId('left-panel-tab-train').click();
    await openTrainPage(page, 'puzzles');
    await page.getByTestId('train-daily-btn').click();
    await page.getByTestId('puzzle-runner').waitFor();
    assert.notEqual(await fen(page), position);
    await page.getByTestId('puzzle-close-btn').click();
    await page.getByTestId('puzzle-runner').waitFor({ state: 'detached' });
    await assertRestored(page, position, 'After a puzzle');

    // One exercise after another still goes back to the game, not to the first exercise.
    await openTrainPage(page, 'puzzles');
    await page.getByTestId('train-daily-btn').click();
    await page.getByTestId('puzzle-runner').waitFor();
    await openTrainPage(page, 'mistakes');
    await page.getByTestId('train-practise-btn').click();
    await page.getByTestId('drill-stop-btn').waitFor();
    const before = (await queue(page)).length;
    await page.getByTestId('drill-remove-btn').click();
    await page.waitForFunction(({ key, before }) => JSON.parse(localStorage.getItem(key)).length === before - 1, { key: QUEUE_KEY, before });
    await page.locator('[data-testid="drill-stop-btn"], [data-testid="drill-close-btn"]').first().click();
    await page.locator('.drill-banner').waitFor({ state: 'detached' });
    await assertRestored(page, position, 'After a drill');

    await page.getByTestId('left-panel-tab-train').click();
    await openTrainPage(page, 'endgames');
    await page.getByTestId('train-endgame-rook-vs-horse').click();
    await page.getByTestId('return-to-game-btn').click();
    await page.getByTestId('return-to-game').waitFor({ state: 'detached' });
    await assertRestored(page, position, 'After an endgame');

    // A new game during an exercise keeps the waiting one among the recovery drafts, and nothing of the puzzle.
    await page.getByTestId('left-panel-tab-train').click();
    await openTrainPage(page, 'puzzles');
    await page.getByTestId('train-daily-btn').click();
    await page.getByTestId('puzzle-runner').waitFor();
    await page.waitForTimeout(1000); // Past the autosave's delay.
    const saved = await page.evaluate(() => localStorage.getItem('xiangqi:auto-saved-game:v1') ?? '');
    assert.ok(MOVES.every((move) => saved.includes(move)), 'The recovery copy stays the game, not the puzzle');
    await page.reload();
    await page.getByText(/recover|restore/i).first().waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();

    // A name you have claimed answers the question.
    const pgn = `[Red "Someone"]\n[Black "Me"]\n\n${MOVES.join(' ')}`;
    const named = await openReviewed(browser, { names: ['me'], pgn });
    await waitSides(named, 'black');
    assert.equal(await named.getByTestId('review-your-side-black').getAttribute('aria-pressed'), 'true');
    await named.close();
    console.log(`${browserType.name()}: side question, claimed names, and the game back after a puzzle, drill and endgame passed`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
