/**
 * Resign during a game against the computer, on a phone and on a desktop:
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-resign-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

(async () => {
  const browser = await browserType.launch();
  try {
    for (const [width, height, touch] of [[390, 844, true], [844, 390, true], [1440, 900, false]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        // Always answers 1...H8+7, so the position after the first move is known.
        await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: `
          window.Pikafish = function() {};
          window.Pikafish.createWorkerEngine = async options => {
            const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
            return { variant: options.variant, addMessageListener: listener => listeners.push(listener), terminate() {},
              postMessage(command) {
                if (command === 'uci') queueMicrotask(() => emit('uciok'));
                if (command === 'isready') queueMicrotask(() => emit('readyok'));
                if (command.startsWith('go ')) queueMicrotask(() => { emit('info depth 12 score cp 10 pv h9g7'); emit('bestmove h9g7'); });
                if (command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
              } };
          };` }));
        await page.goto(base);
        const guide = page.getByTestId('beginner-guide'); await guide.waitFor();
        if (await guide.locator('summary').count()) await guide.locator('summary').click();
        await guide.getByRole('button', { name: 'Play Beginner', exact: true }).click();
        const resign = page.locator('[data-testid="resign-btn"]:visible'); await resign.waitFor();
        assert.equal(await resign.isDisabled(), true, 'Nothing to resign before the first move');

        await page.locator('.hitbox[data-file="7"][data-rank="2"]').click(); await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
        await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="resign-btn"]')].find(node => node.offsetParent)?.disabled === false);
        const box = await resign.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, 'Resign is on the first screen');

        await resign.click();
        assert.match(await resign.innerText(), /Press again to resign/);
        assert.equal(await page.locator('.game-over-modal').count(), 0, 'One press must not end the game');
        await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="resign-btn"]')].find(node => node.offsetParent).textContent.trim() === 'Resign', null, { timeout: 8000 });

        await resign.click(); await resign.click();
        const over = page.locator('.game-over-modal'); await over.waitFor();
        assert.match(await over.innerText(), /Black wins[\s\S]*Won by resignation/i);
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}x${height}: Resign asks once more, lapses on its own, then records the loss`);
      } catch (error) {
        await page.screenshot({ path: `/tmp/xiangqi-resign-${width}-failure.png` });
        throw error;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
