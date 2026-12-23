// Clocks for timed games: the New Game dialog's choice, the clock faces beside the board,
// when a clock runs, a flag losing the game, rematch, the PGN tags, and the engine fitting
// its think time to its clock. Time is Playwright's fake clock, so a minute takes no time.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.fill(label); await page.keyboard.press('Enter'); await search.waitFor({ state: 'hidden' });
}
async function stubEngine(page) {
  await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: `
    window.Pikafish = function() {};
    window.Pikafish.createWorkerEngine = async () => {
      const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
      window.__go = []; window.__ready = false;
      window.__finishMove = move => emit('bestmove ' + move);
      return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
        if (command === 'uci') queueMicrotask(() => emit('uciok'));
        if (command === 'isready') queueMicrotask(() => { window.__ready = true; emit('readyok'); });
        // Engine moves are answered by the test; anything else (review) gets no move.
        if (command.startsWith('go ')) { window.__go.push(command); if (!window.__holdGo) queueMicrotask(() => emit('bestmove (none)')); }
        if (command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
      } };
    };` }));
}
// Polls from Node: the page's own timers and animation frames are on the fake clock.
async function until(page, predicate, arg, label = String(predicate)) {
  const deadline = Date.now() + 15_000;
  for (;;) {
    if (await page.evaluate(predicate, arg)) return;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
async function move(page, uci) {
  const square = (file, rank) => page.locator(`.hitbox[data-file="${file}"][data-rank="${rank}"]`);
  await square(uci.charCodeAt(0) - 97, Number(uci[1])).click();
  await square(uci.charCodeAt(2) - 97, Number(uci[3])).click();
}
const clock = (page, side) => page.getByTestId(`board-clock-${side}`);
const running = async (page, side) => (await clock(page, side).getAttribute('data-running')) === 'true';
const time = async (page, side) => (await clock(page, side).locator('[role="timer"]').innerText()).trim();
const seconds = text => { const [minutes, rest] = text.split(':'); return Number(minutes) * 60 + Number(rest); };
async function startGame(page, modeLabel, pick) {
  await page.locator('[aria-controls="new-game-menu-dialog"]:visible').first().click();
  const dialog = page.getByTestId('new-game-dialog');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: new RegExp(`^${modeLabel}`) }).click();
  await dialog.getByTestId('new-game-clock').waitFor();
  await pick(dialog);
  await dialog.getByTestId('new-game-start-btn').click();
  await dialog.waitFor({ state: 'detached' });
}
async function customClock(dialog, minutes, seconds) {
  await dialog.getByTestId('new-game-clock-custom').click();
  await dialog.getByTestId('new-game-clock-minutes').fill(String(minutes));
  await dialog.getByTestId('new-game-clock-increment').fill(String(seconds));
}
async function pgnText(page) {
  const download = page.waitForEvent('download');
  await command(page, 'Export PGN');
  const chunks = []; for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

(async () => {
  const browser = await browserType.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const mobile = width < 900;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce', acceptDownloads: true });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.clock.install();
        await stubEngine(page);
        await page.addInitScript(() => localStorage.setItem('xiangqi:preferences:v1', JSON.stringify({ aiStrength: 5 })));
        await page.goto(base);
        await page.locator('.xiangqi-board').waitFor();
        assert.equal(await page.locator('[data-testid^="board-clock-"]').count(), 0, 'An untimed board has no clocks');

        // The dialog: no clock by default, custom values are checked before Start.
        await startGame(page, 'Local board', async dialog => {
          assert.equal(await dialog.getByTestId('new-game-clock-none').getAttribute('aria-pressed'), 'true');
          await customClock(dialog, 0, 0);
          await dialog.getByRole('alert').filter({ hasText: 'Use 1 to 180 minutes' }).waitFor();
          assert.equal(await dialog.getByTestId('new-game-start-btn').isDisabled(), true, 'An invalid clock must not start');
          await customClock(dialog, 1, 0);
          assert.equal(await dialog.getByTestId('new-game-start-btn').isEnabled(), true);
        });
        await clock(page, 'w').waitFor();
        assert.equal(await time(page, 'w'), '1:00');
        assert.equal(await time(page, 'b'), '1:00');
        assert.equal(await running(page, 'w'), false, "Red's first move is free");

        // Beside the board: Black above, Red below, readable and clear of the board.
        const layout = await page.evaluate(() => {
          const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
          return { board: box('.xiangqi-board-container'), top: box('[data-testid="board-clock-b"]'), bottom: box('[data-testid="board-clock-w"]'),
            font: parseFloat(getComputedStyle(document.querySelector('[data-testid="board-clock-w"] [role="timer"]')).fontSize) };
        });
        assert.ok(layout.top.bottom <= layout.board.top + 1 && layout.bottom.top >= layout.board.bottom - 1, `Clocks must sit above and below the board: ${JSON.stringify(layout)}`);
        assert.ok(layout.top.top >= 0 && layout.bottom.bottom <= height, 'Both clocks must be on screen');
        assert.ok(layout.font >= 18, `Clock digits must be large enough to read: ${layout.font}px`);
        await page.screenshot({ path: `/tmp/xiangqi-game-clock-${browserType.name()}-${width}.png` });

        await move(page, 'h2e2');
        await until(page, () => document.querySelector('[data-testid="board-clock-b"]')?.dataset.running === 'true');
        assert.equal(await running(page, 'w'), false);
        await page.clock.fastForward(10_000);
        await until(page, () => /^0:(49|50)$/.test(document.querySelector('[data-testid="board-clock-b"] [role="timer"]').textContent.trim()));
        await move(page, 'h9g7');
        await until(page, () => document.querySelector('[data-testid="board-clock-w"]')?.dataset.running === 'true');
        assert.equal(await running(page, 'b'), false, 'Moving stops the mover’s clock');
        const blackLeft = await time(page, 'b');

        // Looking back stops the clock; the latest move starts it again.
        await page.getByRole('button', { name: 'Go to previous move', exact: true }).filter({ visible: true }).first().click();
        await until(page, () => { const face = document.querySelector('[data-testid="board-clock-w"]'); return face && face.dataset.running !== 'true'; });
        const redLeft = await time(page, 'w');
        await page.clock.fastForward(5_000);
        assert.equal(await time(page, 'w'), redLeft, 'A clock must not run while the moves are being looked back at');
        await page.getByRole('button', { name: 'Go to latest move', exact: true }).filter({ visible: true }).first().click();
        await until(page, () => document.querySelector('[data-testid="board-clock-w"]')?.dataset.running === 'true');

        if (!mobile) {
          await page.getByRole('button', { name: 'Flip board orientation', exact: true }).click();
          await until(page, () => document.querySelector('[data-testid="board-clock-w"]').getBoundingClientRect().bottom
            <= document.querySelector('.xiangqi-board-container').getBoundingClientRect().top + 1);
          await page.getByRole('button', { name: 'Flip board orientation', exact: true }).click();
          assert.match(await pgnText(page), /\[TimeControl "60\+0"\]/, 'The PGN must carry the time control');
        }

        // Red's flag falls: Black wins on time; notes and game details come back.
        await page.clock.fastForward(61_000);
        const over = page.getByRole('dialog', { name: 'Black Wins', exact: true });
        await over.waitFor();
        assert.equal((await over.locator('.game-over-subtitle').textContent()).trim(), 'Won on time');
        await clock(page, 'w').filter({ hasText: 'Out of time' }).waitFor();
        assert.equal(await clock(page, 'b').locator('[role="timer"]').innerText(), blackLeft, 'The other clock stops when a flag falls');
        if (!mobile) await page.getByTestId('game-metadata').waitFor({ state: 'attached' });
        assert.equal(await page.getByTestId('note-editors-hidden').count(), 0, 'A finished game opens the notes again');
        await page.screenshot({ path: `/tmp/xiangqi-game-clock-flag-${browserType.name()}-${width}.png` });

        // Rematch keeps the time control.
        await over.getByRole('button', { name: 'New Game', exact: true }).click();
        await over.waitFor({ state: 'detached' });
        await until(page, () => document.querySelector('[data-testid="board-clock-w"] [role="timer"]')?.textContent.trim() === '1:00');
        assert.equal(await time(page, 'b'), '1:00');
        assert.equal(await clock(page, 'w').filter({ hasText: 'Out of time' }).count(), 0);
        await move(page, 'h2e2');
        await move(page, 'h9g7');
        await page.clock.fastForward(61_000);
        await over.waitFor();
        await over.getByRole('button', { name: 'Review', exact: true }).click();
        await over.waitFor({ state: 'detached' });
        await until(page, () => !document.querySelector('[data-testid^="board-clock-"]'));
        const pgn = await pgnText(page);
        for (const tag of ['[TimeControl "60+0"]', '[Termination "time forfeit"]', '[Result "0-1"]'])
          assert.ok(pgn.includes(tag), `PGN must include ${tag}:\n${pgn.slice(0, 600)}`);

        // Against the engine: its search fits its clock, and its own clock runs while it thinks.
        if (mobile) await page.getByTestId('mobile-view-board').click();
        await startGame(page, 'You play Red', dialog => customClock(dialog, 1, 0));
        await clock(page, 'b').waitFor();
        await until(page, () => window.__ready === true);
        await page.evaluate(() => { window.__holdGo = true; window.__go.length = 0; });
        await move(page, 'h2e2');
        await until(page, () => window.__go.some(command => command.startsWith('go depth 12')));
        const goCommand = await page.evaluate(() => window.__go.find(command => command.startsWith('go depth 12')));
        const movetime = Number(/movetime (\d+)/.exec(goCommand)?.[1]);
        assert.ok(movetime > 1500 && movetime <= 2000, `On a one-minute clock the engine must think about 2 s, not 2.5 s: ${goCommand}`);
        assert.equal(await running(page, 'b'), true, "The engine's clock runs while it thinks");
        await page.evaluate(() => window.__finishMove('h9g7'));
        await until(page, () => document.querySelector('[data-testid="board-clock-w"]')?.dataset.running === 'true');
        assert.match(await clock(page, 'w').innerText(), /You/);
        await page.screenshot({ path: `/tmp/xiangqi-game-clock-ai-${browserType.name()}-${width}.png` });

        // The recovery copy keeps the clock: after a reload the game comes back with the time
        // each side had, stopped until play resumes.
        await page.clock.fastForward(6_000);
        const before = { w: seconds(await time(page, 'w')), b: seconds(await time(page, 'b')) };
        assert.ok(before.w <= 55 && before.b < 60, `Both sides must have used time: ${JSON.stringify(before)}`);
        await page.reload();
        await page.getByRole('button', { name: 'Restore', exact: true }).click();
        await command(page, 'Settings');
        await page.locator('#settings-workspace-mode').selectOption('play');
        await page.getByRole('button', { name: 'Close settings', exact: true }).click();
        // A restored game opens on its moves; on a phone the clocks are on the board view.
        if (mobile) await page.getByTestId('mobile-view-board').click();
        await clock(page, 'w').waitFor();
        const after = { w: seconds(await time(page, 'w')), b: seconds(await time(page, 'b')) };
        // Time flows during the reload, but the clock is stopped then.
        assert.ok(Math.abs(after.w - before.w) <= 2 && after.b === before.b, `The restored clock must keep each side's time: ${JSON.stringify({ before, after })}`);
        await until(page, () => document.querySelector('[data-testid="board-clock-w"]')?.dataset.running === 'true');
        assert.equal(await running(page, 'b'), false);
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}x${height}: custom clock checked, clocks beside the board, first move free, look-back pauses, flag loses on time, rematch keeps the clock, PGN tags written, engine search fits its clock, reload restores the clock`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
