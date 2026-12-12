const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';
// Black mates in five plies; the review searches each position, the mated one last.
const START_FEN = '3k5/r8/9/9/9/9/9/9/1r7/4K4 b - - 0 1';
const MOVES = ['b1b2', 'e0e1', 'b2b1', 'e1e0', 'a8a0'];
async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Search commands' }).fill(label);
  await page.keyboard.press('Enter');
}
// Holds every search until released; then answers each with an exact score, like Pikafish:
// the played move from an ordinary position, the first allowed move for a `searchmoves` search,
// and mate 0 with no move from the mated position. A `stop` ends a held search at once.
const engine = moves => `
  window.Pikafish = function() {}; window.__commands = [];
  window.Pikafish.createWorkerEngine = async () => {
    const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
    const gameMoves = ${JSON.stringify(moves)};
    let position = '', held = null;
    const answer = go => {
      const played = (position.split(' moves ')[1] || '').trim().split(/\\s+/).filter(Boolean).length;
      const allowed = go.split(' searchmoves ')[1]?.trim().split(/\\s+/);
      const move = allowed ? allowed[0] : gameMoves[played];
      if (!move) { emit('info depth 0 score mate 0'); emit('bestmove (none)'); return; }
      emit('info depth 14 seldepth 18 multipv 1 score cp ' + (allowed ? -60 : 20) + ' nodes 5000 pv ' + move);
      emit('bestmove ' + move);
    };
    window.__releaseSearches = () => { window.__auto = true; if (held) { const go = held; held = null; answer(go); } };
    return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {},
      postMessage(command) {
        window.__commands.push(command);
        if (command === 'uci') queueMicrotask(() => emit('uciok'));
        if (command === 'isready') queueMicrotask(() => emit('readyok'));
        if (command.startsWith('position ')) position = command;
        if (command.startsWith('go ')) {
          if (window.__auto) queueMicrotask(() => answer(command));
          else held = command;
        }
        if (command === 'stop' && held) { held = null; queueMicrotask(() => emit('bestmove (none)')); }
      } };
  };`;

(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: width < 900 ? 844 : 900 }, hasTouch: width < 900, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.addInitScript(game => localStorage.setItem('xiangqi:library:v1', JSON.stringify([game])),
          { id: 'mate-in-five', gameMode: 'PvP', savedAt: 1, startFen: START_FEN, moves: MOVES });
        await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: engine(MOVES) }));
        await page.goto(base); await page.locator('.xiangqi-board').waitFor();
        await command(page, 'Library'); await page.getByTestId('load-saved-mate-in-five').click();
        const fen = () => page.locator('.bottombar-fen').getAttribute('title');
        const finalFen = await fen();
        const modal = page.getByRole('dialog', { name: 'Black Wins', exact: true });
        await modal.waitFor();
        await modal.getByRole('button', { name: 'Review', exact: true }).click();
        await page.waitForFunction(() => window.__commands.some(command => command.startsWith('go ')));

        // Look back at the start and return to the mated position while the review's first search runs.
        if (width < 900) await page.getByTestId('mobile-view-board').click();
        await page.locator('button[aria-label="Go to first position"]:visible').first().click();
        await page.waitForFunction(start => document.querySelector('.bottombar-fen')?.getAttribute('title') === start, START_FEN);
        await page.locator('button[aria-label="Go to latest move"]:visible').first().click();
        await page.waitForFunction(end => document.querySelector('.bottombar-fen')?.getAttribute('title') === end, finalFen);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.deepEqual(await page.evaluate(() => window.__commands.filter(command => command === 'stop')), [],
          'Showing the finished position again must not stop the review search');

        await page.evaluate(() => window.__releaseSearches());
        await page.waitForFunction(count => {
          const review = JSON.parse(localStorage.getItem('xiangqi:auto-saved-game:v1') || 'null')?.game?.review;
          return review?.annotations?.length === count;
        }, MOVES.length, { timeout: 15000 });
        const review = await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi:auto-saved-game:v1')).game.review);
        assert.ok(review.annotations.every(annotation => Number.isFinite(annotation.evalScore)), `Every position needs a review score: ${JSON.stringify(review.annotations)}`);
        assert.equal(await page.getByTestId('review-error').count(), 0, 'The review must finish without an engine error');
        assert.equal(await fen(), finalFen);
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}px: returning to the final position keeps the review searching, and every position is scored`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
