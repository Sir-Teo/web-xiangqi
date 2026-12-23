/**
 * Your patterns: reviewed games whose side is known give accuracy by side, phase and opening
 * and the commonest mistakes, each with practice: the saved mistakes themselves, or a puzzle
 * once they have left the queue. Games with no side are counted, not guessed.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-patterns-browser.cjs
 */
const assert = require('node:assert/strict');
const { openTrainPage } = require('./train-page.cjs');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const MOVES = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7'];
const BEFORE_MOVE_3 = 'rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR w';

const moment = (moveIndex, why, playedMove) => ({
  id: `m${moveIndex}`, moveIndex, ply: moveIndex + 1, jumpTarget: moveIndex + 1, side: moveIndex % 2 ? 'black' : 'red', quality: 'blunder',
  swing: -500, evalBefore: 50, evalAfter: -450, bestMove: 'b0c2', playedMove, note: 'A stronger move was there.', why: { id: why, params: { best: 'b0c2', ...(why === 'loses-piece' ? { piece: 'r' } : { points: 40 }) } },
});
const game = (id, metadata) => ({
  id, savedAt: Date.UTC(2026, 11, 1), gameMode: 'PvP', label: id, opening: 'Central Cannon', result: 'red', moves: MOVES, metadata,
  review: {
    summary: { totalMoves: 6, accuracy: 80, bestCount: 3, goodCount: 0, inaccuracyCount: 0, mistakeCount: 0, blunderCount: 3, reviewedAt: Date.UTC(2026, 11, 1), lineSignature: MOVES.join(' '),
      keyMoments: [moment(1, 'loses-piece', 'h9g7'), moment(2, 'loses-piece', 'h0g2'), moment(4, 'gives-up-chances', 'i0h0')] },
    annotations: MOVES.map((_, moveIndex) => ({ moveIndex, evalScore: 0, quality: moveIndex % 2 ? 'blunder' : 'best', winPercentLoss: moveIndex % 2 ? 60 : 0 })),
  },
});

(async () => {
  const browser = await browserType.launch();
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 900;
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(([games, cards]) => {
        localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true');
        if (localStorage.getItem('xiangqi:library:v1')) return;
        localStorage.setItem('xiangqi:library:v1', JSON.stringify(games));
        localStorage.setItem('xiangqi:mistake-queue:v1', JSON.stringify(cards));
      }, [[game('mine', { yourSide: 'red' }), game('unknown', undefined)], [{
        id: `${BEFORE_MOVE_3}|b0c2`, fen: `${BEFORE_MOVE_3} - - 0 1`, side: 'red', bestMove: 'b0c2', playedMove: 'h0g2', quality: 'blunder', evalBefore: 50,
        source: 'mine, move 2', addedAt: Date.now(), box: 3, dueAt: Date.now() + 5 * 86_400_000, reps: 1, lapses: 0,
      }]]);
      await page.goto(base);
      const openTrain = async () => {
        if (phone) await page.getByTestId('mobile-view-train').click();
        else await page.getByTestId('left-panel-tab-train').click();
        await openTrainPage(page, 'patterns');
        await page.getByTestId('train-patterns').waitFor();
      };
      await openTrain();
      const text = (id) => page.getByTestId(id).innerText();
      // Black's three blunders in the same game are not the reader's.
      assert.match(await text('train-pattern-summary'), /1 game reviewed · 100% accuracy/);
      assert.match(await text('train-pattern-red'), /Red 1 game\s*100%/);
      assert.equal(await page.getByTestId('train-pattern-black').count(), 0);
      assert.match(await text('train-pattern-opening'), /Opening\s*100%/);
      assert.match(await text('train-pattern-Central Cannon'), /1 game: 1 won, 0 drawn, 0 lost\s*100%/);
      assert.match(await text('train-pattern-loses-piece'), /Losing a piece\s*1\s*Practise/);
      assert.match(await text('train-pattern-gives-up-chances'), /Giving up chances\s*1\s*Puzzle/);
      assert.match(await text('train-pattern-unknown'), /1 reviewed game is left out/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);

      // The saved mistake, though it is not due for five days.
      await page.getByTestId('train-pattern-loses-piece').getByRole('button').click();
      await page.locator('.drill-banner').waitFor();
      assert.match(await page.locator('.drill-banner').innerText(), /Your mistakes · 1 \/ 1/i);
      await openTrain();
      await page.getByTestId('train-pattern-gives-up-chances').getByRole('button').click();
      await page.getByTestId('puzzle-runner').waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(`${browserType.name()}: patterns by side, phase, opening and mistake, with practice, passed`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
