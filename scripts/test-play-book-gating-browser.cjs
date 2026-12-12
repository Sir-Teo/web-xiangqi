// While a person plays in Play, book help stays out of the game: no book arrows, no book,
// cloud book or library explorer cards, and no position sent to the cloud book. Analysis
// keeps all of it.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.fill(label); await page.keyboard.press('Enter'); await search.waitFor({ state: 'hidden' });
}
async function move(page, uci) {
  const square = (file, rank) => page.locator(`.hitbox[data-file="${file}"][data-rank="${rank}"]`);
  await square(uci.charCodeAt(0) - 97, Number(uci[1])).click();
  await square(uci.charCodeAt(2) - 97, Number(uci[3])).click();
}
async function setWorkspace(page, mode) {
  await command(page, 'Settings');
  await page.locator('#settings-workspace-mode').selectOption(mode);
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
}
const cloudRequests = page => page.evaluate(() => window.cloudRequests.length);
const settle = page => page.evaluate(() => new Promise(resolve => setTimeout(resolve, 700)));

(async () => {
  const browser = await browserType.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const mobile = width < 900;
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      const boardView = async () => { if (mobile) await page.getByTestId('mobile-view-board').click(); };
      const graphView = async () => {
        if (!mobile) return;
        await page.getByTestId('mobile-view-analysis').click();
        await page.getByTestId('mobile-analysis-tab-graph').click();
      };
      try {
        await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: `
          window.Pikafish = function() {};
          window.Pikafish.createWorkerEngine = async () => {
            const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
            return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
              if (command === 'uci') queueMicrotask(() => emit('uciok'));
              if (command === 'isready') queueMicrotask(() => emit('readyok'));
              if (command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
            } };
          };` }));
        await page.addInitScript(() => {
          localStorage.setItem('xiangqi:preferences:v1', JSON.stringify({ cloudBookEnabled: true }));
          localStorage.setItem('xiangqi:library:v1', JSON.stringify([{ id: 'book-game', savedAt: 1, gameMode: 'PvP', moves: ['h2e2', 'h9g7'] }]));
          window.cloudRequests = [];
          const fetch = window.fetch;
          window.fetch = (url, options) => {
            if (!String(url).includes('chessdb.php')) return fetch(url, options);
            window.cloudRequests.push(String(url));
            return Promise.resolve(new Response('unknown'));
          };
        });
        await page.goto(base);
        await page.locator('.xiangqi-board').waitFor();

        // Analysis: book arrows on the board and every book card beside it.
        await page.locator('.board-arrow-book').first().waitFor({ state: 'attached' });
        await graphView();
        await page.getByTestId('cloud-book-card').waitFor();
        await page.locator('.opening-candidates-card', { hasText: 'Book continuations' }).waitFor();
        await page.locator('.library-explorer-card').waitFor();
        await page.waitForFunction(() => window.cloudRequests.length > 0);
        assert.equal(await page.getByTestId('book-help-hidden').count(), 0);

        // Two people at one board in Play: none of it, and nothing sent.
        await boardView();
        await page.locator('[aria-controls="new-game-menu-dialog"]:visible').first().click();
        const dialog = page.getByTestId('new-game-dialog');
        await dialog.getByRole('button', { name: /^Local board/ }).click();
        await dialog.getByTestId('new-game-start-btn').click();
        await dialog.waitFor({ state: 'detached' });
        await setWorkspace(page, 'play');
        const sent = await cloudRequests(page);
        await graphView();
        await page.getByTestId('book-help-hidden').waitFor();
        assert.match(await page.getByTestId('book-help-hidden').innerText(), /Switch to Analysis/);
        assert.equal(await page.getByTestId('cloud-book-card').count(), 0, 'No cloud book card in a two-player game');
        assert.equal(await page.locator('.opening-candidates-card').count(), 0, 'No book or library cards in a two-player game');
        await page.screenshot({ path: `/tmp/xiangqi-play-book-gating-${browserType.name()}-${width}.png` });
        await boardView();
        assert.equal(await page.locator('.board-arrow-book').count(), 0, 'No book arrows in a two-player game');
        await move(page, 'h2e2');
        await move(page, 'h9g7');
        await settle(page);
        assert.equal(await page.locator('.board-arrow-book').count(), 0);
        assert.equal(await cloudRequests(page), sent, 'A two-player game must not ask the cloud book');

        // Analysis brings it all back for the same game.
        await setWorkspace(page, 'analysis');
        await graphView();
        await page.getByTestId('cloud-book-card').waitFor();
        await page.waitForFunction(before => window.cloudRequests.length > before, sent);
        assert.equal(await page.getByTestId('book-help-hidden').count(), 0);

        // Against the engine the game card replaces the panel, and nothing is sent either.
        await boardView();
        await page.locator('[aria-controls="new-game-menu-dialog"]:visible').first().click();
        await dialog.getByRole('button', { name: /^You play Red/ }).click();
        await dialog.getByTestId('new-game-start-btn').click();
        await dialog.waitFor({ state: 'detached' });
        const beforeEngineGame = await cloudRequests(page);
        await move(page, 'h2e2');
        await settle(page);
        assert.equal(await page.locator('.board-arrow-book').count(), 0, 'No book arrows against the engine');
        assert.equal(await cloudRequests(page), beforeEngineGame, 'A game against the engine must not ask the cloud book');
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}x${height}: Play hides book arrows, book, cloud and library cards and sends nothing; Analysis shows them and queries again`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
