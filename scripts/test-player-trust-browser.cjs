/**
 * What the app must not get wrong for a player, one check each: exercises keep their answers,
 * failures say what failed and how to go on, a phone says who is playing, the finished board can
 * be seen, one button gets a review, and names and notation follow the reader's language.
 * Uses the real engine for the drill, the review and the failed download.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-player-trust-browser.cjs [check...]
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
// Red gives a chariot away; Black ends with a chariot for a horse.
const BLUNDERS = 'h2h9+i9h9+b2b9+a9b9+a3a4+h7e7+g3g4+h9h0+i3i4+h0h1';
const MATE = { id: 'mate', gameMode: 'PvP', savedAt: 2, moves: ['a8a0'], startFen: '3k5/r8/9/9/9/9/9/9/1r7/4K4 b - - 0 1' };
const CENTRAL = '?moves=h2e2+h9g7+h0g2';

async function open(browser, options, query = '', { library, preferences, route } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.addInitScript(({ library, preferences }) => {
    localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true');
    if (library) localStorage.setItem('xiangqi:library:v1', JSON.stringify(library));
    if (preferences && !localStorage.getItem('xiangqi:preferences:v1')) localStorage.setItem('xiangqi:preferences:v1', JSON.stringify(preferences));
  }, { library, preferences });
  if (route) await route(page);
  await page.goto(base + query);
  await page.locator('.xiangqi-board').first().waitFor();
  return page;
}
const phone = (page) => page.viewportSize().width < 900;
async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox').fill(label);
  await page.keyboard.press('Enter');
}
const openDaily = async (page) => {
  await page.getByTestId(phone(page) ? 'mobile-view-train' : 'left-panel-tab-train').click();
  await page.getByTestId('train-daily-btn').click();
  await page.getByTestId('puzzle-runner').waitFor();
};

const checks = {
  async 'a puzzle keeps its answer'(browser) {
    for (const device of [PHONE, DESKTOP]) {
      const page = await open(browser, device);
      await openDaily(page);
      assert.equal(await page.getByTestId('start-engine-analysis').count(), 0, 'Analyze is offered during a puzzle');
      if (!phone(page)) await page.keyboard.press('e');
      await page.waitForTimeout(1500);
      assert.equal(await page.locator('[data-testid="phone-engine-strip"], [data-testid^="engine-pv-"], .board-arrow-engine').count(), 0, 'The engine answered a puzzle');
      if (!phone(page)) assert.equal(await page.getByTestId('analysis-tab-engine').isDisabled(), true);
      await page.getByTestId('puzzle-solution-btn').click();
      await page.locator('[data-testid="puzzle-runner"][data-state="shown"]').waitFor();
      await page.getByTestId('start-engine-analysis').first().waitFor();
      await done(page);
    }
  },

  async 'a mistake drill keeps its answer'(browser) {
    const page = await open(browser, DESKTOP, `?moves=${BLUNDERS}`);
    await page.getByTestId('analysis-tab-review').click();
    await page.getByTestId('start-review-btn').click();
    await page.getByTestId('learn-from-mistakes-btn').waitFor({ timeout: 90_000 });
    assert.match(await page.locator('.review-panel').innerText(), /Best: /);
    await page.getByTestId('learn-from-mistakes-btn').click();
    const drill = page.getByTestId('mistake-drill');
    await drill.waitFor();
    await page.getByTestId('answer-hidden').waitFor();
    const right = page.locator('#right-analysis-content');
    assert.doesNotMatch(await right.innerText(), /Best/);
    await page.getByTestId('analysis-tab-engine').click();
    await page.getByTestId('answer-hidden').waitFor();
    assert.equal(await page.locator('[data-testid^="engine-pv-"]').count(), 0, 'The engine tab answered the drill');
    await page.getByTestId('analysis-tab-tree').click();
    assert.equal(await page.locator('.engine-lines-strip').count(), 0, 'The lines above the moves answered the drill');
    await page.getByTestId('analysis-tab-review').click();
    await page.getByTestId('drill-show-btn').click();
    await page.locator('.review-panel').waitFor();
    assert.match(await page.locator('.review-panel').innerText(), /Best: /);
    await done(page);
  },

  async 'a failed download says so and can be retried'(browser) {
    for (const device of [PHONE, DESKTOP]) {
      let blocked = true;
      const page = await open(browser, device, '?moves=h2e2', {
        route: (page) => page.context().route(/\.nnue/, (route) => blocked ? route.abort() : route.continue()),
      });
      await page.getByTestId('start-engine-analysis').first().click();
      const failure = page.getByTestId('engine-failure');
      await failure.waitFor({ timeout: 40_000 });
      assert.match(await failure.innerText(), /Could not download the engine/);
      assert.equal(await page.getByText(/crashes|Waiting for the engine/).filter({ visible: true }).count(), 0, 'Another message contradicts the failure');
      const box = await failure.boundingBox();
      assert.ok(box.y + box.height <= device.viewport.height && box.x >= 0 && box.x + box.width <= device.viewport.width, JSON.stringify(box));
      blocked = false;
      await page.getByTestId('engine-retry-btn').click();
      await failure.waitFor({ state: 'detached' });
      await page.locator(phone(page) ? '[data-testid="phone-pv-move-0"]' : '[data-testid^="engine-line"], .engine-lines-strip button').first().waitFor({ timeout: 60_000 });
      await done(page);
    }
  },

  async 'a phone shows why a link failed'(browser) {
    const page = await open(browser, PHONE, '?moves=zzz');
    const notice = page.getByTestId('mobile-request-notice');
    await notice.waitFor();
    const short = await notice.innerText();
    await notice.click();
    assert.equal(await notice.getAttribute('aria-expanded'), 'true');
    assert.ok((await notice.innerText()).length > short.length + 20, 'Tapping the notice did not give the reason');
    assert.equal(await notice.evaluate((el) => [...el.children].some((child) => child.scrollWidth > child.clientWidth + 1 && child.tagName === 'SPAN')), false, 'The reason is cut off');
    await notice.click();
    assert.equal(await notice.innerText(), short);
    await done(page);
  },

  async 'a phone says who is playing'(browser) {
    for (const viewport of [PHONE.viewport, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      const page = await open(browser, { ...PHONE, viewport }, '', { preferences: { aiStrength: 2 } });
      assert.equal(await page.locator('.player-bar').count(), 0, 'Two players need no names');
      await page.getByRole('button', { name: 'Open New Game menu' }).click();
      const dialog = page.getByTestId('new-game-dialog');
      await dialog.getByRole('button', { name: /play (as )?red/i }).first().click();
      await dialog.getByTestId('new-game-start-btn').click();
      if (viewport.width > viewport.height) {
        await page.getByTestId('player-bar-header').waitFor();
        assert.match(await page.getByTestId('player-bar-header').innerText(), /Black · Pikafish \(Easy\)/);
        assert.equal(await page.getByTestId('player-bar-b').isVisible(), false);
        const board = await page.locator('.xiangqi-board').first().boundingBox();
        assert.ok(board.height >= viewport.height * 0.6, JSON.stringify(board));
        await done(page);
        continue;
      }
      const engine = page.getByTestId('player-bar-b');
      await engine.waitFor();
      assert.match(await engine.innerText(), /Black · Pikafish \(Easy\)/);
      assert.match(await page.getByTestId('player-bar-w').innerText(), /Red · You/);
      const box = (selector) => page.locator(selector).first().boundingBox();
      const [top, board, bottom, stage] = [await box('[data-testid="player-bar-b"]'), await box('.xiangqi-board'), await box('[data-testid="player-bar-w"]'), await box('.board-stage')];
      assert.ok(top.y + top.height <= board.y + 1 && bottom.y >= board.y + board.height - 1, JSON.stringify({ top, board, bottom }));
      assert.ok(bottom.y + bottom.height <= stage.y + stage.height && board.width >= viewport.width * 0.7, JSON.stringify({ board, bottom, stage }));
      await done(page);
    }
  },

  async 'the finished board can be seen'(browser) {
    for (const device of [PHONE, DESKTOP]) {
      for (const way of ['button', 'escape']) {
        const page = await open(browser, device, '', { library: [MATE] });
        await command(page, 'Library');
        await page.getByTestId('load-saved-mate').click();
        const dialog = page.getByRole('dialog', { name: 'Black Wins', exact: true });
        await dialog.waitFor();
        if (way === 'button') await page.getByTestId('game-over-view-board').click();
        else await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('.xiangqi-board').first().isVisible(), true, 'The board is not on screen');
        assert.equal(await page.getByTestId('start-review-btn').count(), 0, 'It opened Review instead');
        await done(page);
      }
    }
  },

  async 'one button gets a review'(browser) {
    for (const device of [PHONE, DESKTOP]) {
      const page = await open(browser, device, '?moves=h2e2+h9g7');
      if (phone(page)) {
        await page.getByTestId('mobile-view-analysis').click();
        await page.getByRole('tab', { name: /review/i }).click();
      } else await page.getByTestId('analysis-tab-review').click();
      const start = page.getByTestId('start-review-btn');
      assert.match(await start.innerText(), /Run Review/);
      await start.click();
      await page.getByTestId('rerun-review-btn').waitFor({ timeout: 90_000 });
      await done(page);
    }
  },

  async 'new game always opens the dialog'(browser) {
    const page = await open(browser, DESKTOP, CENTRAL);
    const fen = () => page.locator('.bottombar-fen').getAttribute('title');
    const position = await fen();
    const dialog = page.getByTestId('new-game-dialog');
    await command(page, 'New game');
    await dialog.waitFor();
    assert.equal(await fen(), position, 'The command replaced the board');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('[aria-controls="settings-dialog"]').first().click();
    await page.getByTestId('settings-new-game-btn').click();
    await dialog.waitFor();
    assert.equal(await fen(), position, 'Settings replaced the board');
    assert.equal(await page.getByTestId('settings-new-game-btn').count(), 0, 'Settings stayed open behind the dialog');
    await page.keyboard.press('Escape');
    await command(page, 'Reset board');
    await page.waitForFunction((was) => document.querySelector('.bottombar-fen')?.getAttribute('title') !== was, position);
    assert.match(await fen(), /^rnbakabnr\/9\/1c5c1\//);
    await done(page);
  },

  async 'openings are named in the reader\'s language, and rightly'(browser) {
    for (const [locale, name] of [['zh-Hans', '中炮右马'], ['zh-Hant', '中炮右馬'], ['vi', 'Pháo đầu hữu mã'], ['en', 'Central Cannon — Right Horse']]) {
      const page = await open(browser, PHONE, CENTRAL, { preferences: { locale } });
      await page.locator('.mobile-opening-pill').getByText(name, { exact: true }).waitFor();
      await done(page);
    }
  },

  async 'notation follows the language until one is picked'(browser) {
    // `wxf` is what earlier versions stored for a reader who had picked nothing.
    const page = await open(browser, DESKTOP, CENTRAL, { preferences: { notationStyle: 'wxf' } });
    const tree = page.locator('#right-analysis-content');
    await tree.getByText('C2=5').first().waitFor();
    const settings = () => page.locator('[aria-controls="settings-dialog"]').first().click();
    const setLocale = async (value) => {
      await settings();
      await page.getByTestId('settings-language').selectOption(value);
      await page.keyboard.press('Escape');
    };
    await setLocale('zh-Hans');
    await tree.getByText('炮二平五').first().waitFor();
    await page.reload();
    await tree.getByText('炮二平五').first().waitFor();
    await page.locator('.auto-save-backdrop').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.auto-save-backdrop').waitFor({ state: 'hidden' });
    await setLocale('en');
    await tree.getByText('C2=5').first().waitFor();
    await done(page);
    const picked = await open(browser, DESKTOP, CENTRAL, { preferences: { locale: 'zh-Hans', notationStyle: 'wxf' } });
    await picked.locator('#right-analysis-content').getByText('C2=5').first().waitFor();
    await done(picked);
  },

  async 'a shown solution is not a solved puzzle'(browser) {
    const page = await open(browser, DESKTOP);
    await openDaily(page);
    await page.getByTestId('puzzle-solution-btn').click();
    await page.locator('[data-testid="puzzle-runner"][data-state="shown"]').waitFor();
    await page.getByTestId('puzzle-close-btn').click();
    await page.getByTestId('left-panel-tab-train').click();
    const row = page.getByTestId('train-today-puzzle');
    await row.getByText('solution shown').waitFor();
    assert.equal(await row.getAttribute('data-done'), null);
    await done(page);
  },
};

async function done(page) {
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

(async () => {
  const only = process.argv.slice(2);
  const queue = Object.entries(checks).filter(([name]) => only.length === 0 || only.some((part) => name.includes(part)));
  assert.ok(queue.length > 0, 'No check has that name');
  const browser = await browserType.launch();
  let failed = 0;
  try {
    // Two at a time: some of them run the engine.
    await Promise.all([0, 1].map(async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [name, check] = next;
        try {
          await check(browser);
          console.log(`${browserType.name()}: ${name}`);
        } catch (error) {
          failed += 1;
          console.error(`FAILED ${name}\n`, error);
        }
      }
    }));
  } finally {
    await browser.close();
  }
  if (failed) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
