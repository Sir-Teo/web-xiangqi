// Board and piece themes and the move animation speed: the default board fetches no theme
// art; every board and piece set loads, keeps the squares' names, piece positions, selection,
// targets, arrows and flipping; choices persist; forced colours fall back to the plain grid;
// animation follows the setting and reduced motion.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.fill(label); await page.keyboard.press('Enter'); await search.waitFor({ state: 'hidden' });
}
const square = (page, file, rank) => page.locator(`.hitbox[data-file="${file}"][data-rank="${rank}"]`);
const squareNames = page => page.locator('.hitbox').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
// Each piece's centre against its square's centre, in square widths; pieces may still be
// sliding after a move or flip, so this waits for them to settle under the limit.
function worstDrift() {
  let worst = 0;
  for (const piece of document.querySelectorAll('.piece')) {
    const hit = document.querySelector(`.hitbox[data-file="${piece.dataset.file}"][data-rank="${piece.dataset.rank}"]`).getBoundingClientRect();
    const box = piece.getBoundingClientRect();
    worst = Math.max(worst, Math.abs(box.x + box.width / 2 - (hit.x + hit.width / 2)) / hit.width,
      Math.abs(box.y + box.height / 2 - (hit.y + hit.height / 2)) / hit.height);
  }
  return worst;
}
const piecesOnSquares = page => page.waitForFunction(`(${worstDrift})() < 0.05`, undefined, { timeout: 3000 })
  .catch(async () => { throw new Error(`Pieces are off their squares by ${await page.evaluate(worstDrift)} of a square`); });
const artLoaded = page => page.evaluate(() => [...document.querySelectorAll('.board-art img, .piece-art')]
  .every(image => image.complete && image.naturalWidth > 0));

(async () => {
  const browser = await browserType.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const mobile = width < 900;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, reducedMotion: 'no-preference' });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      const themeResponses = [];
      page.on('response', response => { if (response.url().includes('/themes/')) themeResponses.push([response.url(), response.status()]); });
      try {
        await page.goto(base);
        await page.locator('.xiangqi-board').waitFor();
        const container = page.locator('.xiangqi-board-container');
        assert.equal(await container.getAttribute('data-board-theme'), 'wood');
        assert.equal(await container.getAttribute('data-piece-set'), 'classic');
        const names = await squareNames(page);
        const glyphs = await page.locator('.piece').allTextContents();
        assert.equal(await page.locator('.board-art').count(), 0);
        assert.deepEqual(themeResponses, [], 'The default look must not fetch theme art');

        // Settings: a board and a piece set, pressed and applied.
        await command(page, 'Settings');
        await page.getByTestId('board-theme-playok').click();
        await page.getByTestId('piece-set-retro').click();
        assert.equal(await page.getByTestId('board-theme-playok').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.getByTestId('piece-set-retro').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.getByTestId('board-theme-wood').getAttribute('aria-pressed'), 'false');
        await page.getByRole('button', { name: 'Close settings', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('.xiangqi-board-container')?.dataset.boardTheme === 'playok');
        await page.waitForFunction(() => [...document.querySelectorAll('.board-art img, .piece-art')].every(image => image.complete && image.naturalWidth > 0)
          && document.querySelectorAll('.piece-art').length === 32);
        assert.deepEqual(await squareNames(page), names, 'Square names must not change with the look');
        assert.deepEqual(await page.locator('.piece-glyph').allTextContents(), glyphs, 'Each drawn piece keeps its character for assistive tech and forced colours');
        await piecesOnSquares(page);

        // Selection, targets and the last-move arrow on the themed board.
        await square(page, 7, 2).click();
        await page.locator('.piece.selected').waitFor();
        assert.ok(await page.locator('.target-dot, .target-ring').count() > 0, 'A selected piece shows its targets');
        assert.notEqual(await page.locator('.piece.selected').evaluate(node => getComputedStyle(node).boxShadow), 'none', 'Selection must show on a drawn piece');
        await page.screenshot({ path: `/tmp/xiangqi-board-looks-selected-${browserType.name()}-${width}.png` });
        await square(page, 4, 2).click();
        await page.locator('.board-arrow-last').first().waitFor({ state: 'attached' });

        // Flipped, the art stays and the pieces stay on their squares.
        await command(page, 'Flip board');
        await page.waitForFunction(() => document.querySelector('.xiangqi-board-container')?.dataset.orientation === 'black');
        await piecesOnSquares(page);
        const kingTop = await page.evaluate(() => {
          const king = document.querySelector('.piece[data-file="4"][data-rank="0"]').getBoundingClientRect();
          const board = document.querySelector('.xiangqi-board').getBoundingClientRect();
          return king.y < board.y + board.height / 2;
        });
        assert.equal(kingTop, true, "Flipped, Red's general is at the top");
        assert.equal(await artLoaded(page), true);
        await command(page, 'Flip board');

        // Forced colours: no art, the grid and the characters instead.
        await page.emulateMedia({ forcedColors: 'active' });
        assert.equal(await page.locator('.board-art').evaluate(node => getComputedStyle(node).display), 'none');
        assert.equal(await page.locator('.piece-art').first().evaluate(node => getComputedStyle(node).display), 'none');
        assert.notEqual(await page.locator('.board-svg-grid').evaluate(node => getComputedStyle(node).display), 'none');
        assert.ok(await page.locator('.piece-glyph').first().evaluate(node => node.getBoundingClientRect().width > 4), 'Characters must show in forced colours');
        await page.emulateMedia({ forcedColors: 'none' });

        // Every other board and set loads, and the choice survives a reload.
        for (const [board, set] of [['ccbridge', 'ccbridge'], ['paper', 'playok']]) {
          await command(page, 'Settings');
          await page.getByTestId(`board-theme-${board}`).click();
          await page.getByTestId(`piece-set-${set}`).click();
          await page.getByRole('button', { name: 'Close settings', exact: true }).click();
          await page.reload();
          await page.locator('.xiangqi-board').waitFor();
          // The first reload offers the game with the move above back; this test does not need it.
          if (board === 'ccbridge') await page.getByRole('button', { name: 'Start fresh', exact: true }).click();
          await page.waitForFunction(([board, set]) => {
            const container = document.querySelector('.xiangqi-board-container');
            return container?.dataset.boardTheme === board && container.dataset.pieceSet === set
              && document.querySelectorAll('.piece-art').length === 32
              && [...document.querySelectorAll('.board-art img, .piece-art')].every(image => image.complete && image.naturalWidth > 0);
          }, [board, set]);
          await piecesOnSquares(page);
          assert.deepEqual(await squareNames(page), names);
          await page.screenshot({ path: `/tmp/xiangqi-board-looks-${board}-${set}-${browserType.name()}-${width}.png` });
        }
        const failed = themeResponses.filter(([, status]) => status >= 400);
        assert.deepEqual(failed, [], 'Every theme file must load');

        // Back to wood with the classic pieces: no art, as before.
        await command(page, 'Settings');
        await page.getByTestId('board-theme-wood').click();
        await page.getByTestId('piece-set-classic').click();
        await page.getByRole('button', { name: 'Close settings', exact: true }).click();
        await page.waitForFunction(() => !document.querySelector('.board-art') && !document.querySelector('.piece-art'));

        // Move animation: off, slow, and reduced motion.
        const duration = () => page.locator('.piece').first().evaluate(node => getComputedStyle(node).transitionDuration);
        assert.equal(await duration(), '0.1s', 'Normal keeps the old 100 ms slide');
        for (const [speed, expected] of [['slow', '0.3s'], ['off', '0s'], ['fast', '0.06s']]) {
          await command(page, 'Settings');
          await page.getByTestId(`move-animation-${speed}`).click();
          assert.equal(await page.getByTestId(`move-animation-${speed}`).getAttribute('aria-pressed'), 'true');
          await page.getByRole('button', { name: 'Close settings', exact: true }).click();
          assert.equal(await duration(), expected, `${speed} animation`);
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.locator('.piece').first().evaluate(node => getComputedStyle(node).transitionProperty), 'none', 'Reduced motion turns the slide off');
        await command(page, 'Settings');
        await page.getByText('Your system asks for reduced motion', { exact: false }).waitFor();
        await page.getByRole('button', { name: 'Close settings', exact: true }).click();
        assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('xiangqi:preferences:v1'))).moveAnimation, 'fast');
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}x${height}: default fetches no art; every board and piece set loads, keeps names, positions, selection, arrows and flip, persists, and falls back in forced colours; animation speed and reduced motion apply`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
