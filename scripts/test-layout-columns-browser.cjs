/**
 * The layout modes (utils/layoutMode): two columns below 1,200px, three above, the phone below
 * 900px; the engine lines above the move list; and the phone's strips under the board.
 *
 *   npm run build:react && XIANGQI_QA_URL=http://127.0.0.1:4173/web-xiangqi/ node scripts/test-layout-columns-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:4173/web-xiangqi/';
const OPENING = '?moves=h2e2+h9g7+h0g2+i9h9';

/** Answers three lines at the start position only, so a played line does not get a stale answer. */
const FAKE_ENGINE = `
  window.Pikafish = function() {};
  window.Pikafish.createWorkerEngine = async () => {
    const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
    let position = '';
    return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
      if (command.startsWith('position ')) position = command;
      if (command === 'uci') queueMicrotask(() => emit('uciok'));
      if (command === 'isready') queueMicrotask(() => emit('readyok'));
      if (command.startsWith('go ') && position === 'position startpos') queueMicrotask(() => {
        emit('info depth 14 multipv 1 score cp 32 pv h2e2 h9g7 h0g2 i9h9');
        emit('info depth 14 multipv 2 score cp 20 pv b2e2 b9c7 b0c2 a9b9');
        emit('info depth 14 multipv 3 score cp -40 pv c3c4 h9g7 h0g2');
        emit('bestmove h2e2');
      });
      if (command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
    } };
  };
`;

async function open(browser, options, query = '', prefs = null) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: FAKE_ENGINE }));
  if (prefs) await page.addInitScript(value => localStorage.setItem('xiangqi:preferences:v1', value), JSON.stringify(prefs));
  await page.goto(base + query);
  await page.locator('.xiangqi-board').waitFor();
  return { context, page, errors };
}

const rect = (page, selector) => page.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el || !el.getClientRects().length) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, selector);

const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function startEngine(page) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox').fill('Start engine analysis');
  await page.keyboard.press('Enter');
}

async function twoColumns(browser) {
  for (const viewport of [{ width: 1024, height: 768 }, { width: 1180, height: 820 }]) {
    const { context, page, errors } = await open(browser, { viewport }, OPENING);
    const where = `${viewport.width}x${viewport.height}`;
    assert.equal(await page.locator('.app-shell').getAttribute('data-layout'), 'two-column', where);
    const tabs = page.getByTestId('side-column-tabs');
    await tabs.waitFor();
    assert.equal(await tabs.getAttribute('role'), 'tablist');
    assert.equal(await tabs.locator('[role="tab"]').count(), 6, `${where}: Moves, Review, Engine, Graph, Library and Train share one strip`);
    assert.equal(await page.getByTestId('mobile-analysis-tab-moves').getAttribute('aria-selected'), 'true');

    const board = await rect(page, '.xiangqi-board');
    const column = await rect(page, '.panel.right');
    assert.ok(board.width >= 480, `${where}: the board keeps the room the left column gave up (${board.width}px)`);
    assert.ok(!overlaps(board, column), `${where}: board and side column must not overlap`);
    assert.equal(await rect(page, '.panel.left .panel-inner'), null, `${where}: the left panel waits behind its tab`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${where}: no sideways scroll`);

    // The left panel's tabs open it in the same column.
    await page.getByTestId('mobile-analysis-tab-graph').click();
    await page.waitForFunction(() => document.querySelector('.main-container')?.dataset.mobileTab === 'graph');
    const left = await rect(page, '.panel.left .panel-inner');
    assert.ok(left && Math.abs(left.left - column.left) < 24 && left.width > 200, `${where}: Graph opens in the side column ${JSON.stringify(left)}`);
    assert.equal(await page.locator('.mtree-row').first().isVisible().catch(() => false), false, `${where}: the move list steps aside for Graph`);

    // The column stays resizable with a left-hand tab open.
    const handle = page.getByTestId('right-panel-resize-handle');
    await handle.focus();
    const before = Number(await handle.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(value => Number(document.querySelector('[data-testid="right-panel-resize-handle"]')?.getAttribute('aria-valuenow')) !== value, before);
    const widened = await rect(page, '.panel.left .panel-inner');
    assert.ok(widened.width > left.width, `${where}: resizing the column resizes the panel in it`);

    await page.getByTestId('mobile-analysis-tab-moves').click();
    await page.waitForFunction(() => document.querySelector('.main-container')?.dataset.mobileTab === 'moves');
    assert.ok(await page.locator('.mtree-row').first().isVisible(), `${where}: Moves brings the move list back`);

    // A collapsed column hides its tabs; opening a panel by command brings the column back.
    await handle.focus();
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.querySelector('[data-testid="right-panel-resize-handle"]')?.getAttribute('aria-valuenow') === '0');
    assert.equal(await tabs.isVisible(), false, `${where}: a collapsed column hides its tabs`);
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox').fill('Evaluation graph');
    await page.keyboard.press('Enter');
    await page.getByRole('slider', { name: 'Evaluation graph move navigator' }).waitFor();
    assert.equal(await tabs.isVisible(), true, `${where}: the graph command reopens the column`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Crossing the breakpoint keeps three columns at 1,200px and up.
  const { context, page } = await open(browser, { viewport: { width: 1280, height: 720 } }, OPENING);
  assert.equal(await page.locator('.app-shell').getAttribute('data-layout'), 'three-column');
  assert.equal(await page.getByTestId('side-column-tabs').count(), 0);
  assert.ok(await rect(page, '.panel.left .panel-inner') && await rect(page, '.panel.right .panel-inner'));
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.waitForFunction(() => document.querySelector('.app-shell')?.dataset.layout === 'two-column');
  await page.getByTestId('side-column-tabs').waitFor();
  await page.setViewportSize({ width: 1200, height: 720 });
  await page.waitForFunction(() => document.querySelector('.app-shell')?.dataset.layout === 'three-column');
  await context.close();
}

async function engineLinesAboveTheMoves(browser) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
    const where = `${viewport.width}x${viewport.height}`;
    const { context, page, errors } = await open(browser, { viewport });
    assert.equal(await page.getByTestId('engine-lines-strip').count(), 0, `${where}: no engine, no strip`);
    await startEngine(page);
    const strip = page.getByTestId('engine-lines-strip');
    await page.getByTestId('engine-strip-line-2').waitFor();
    assert.equal(await strip.getAttribute('aria-label'), 'Engine lines');
    assert.equal(await page.getByTestId('engine-strip-score-0').textContent(), '+0.3');
    assert.equal(await page.getByTestId('engine-strip-score-2').textContent(), '-0.4');
    assert.equal(await page.getByTestId('engine-strip-0-move-0').textContent(), 'C2=5');
    // It sits in the Moves panel above the list, both in view.
    const stripBox = await rect(page, '[data-testid="engine-lines-strip"]');
    const panel = await rect(page, '#right-analysis-content');
    assert.ok(stripBox.top >= panel.top - 1 && stripBox.bottom <= panel.bottom + 1, `${where}: the strip is inside the Moves panel`);
    const empty = await rect(page, '.move-tree-empty');
    if (empty) assert.ok(empty.top >= stripBox.bottom - 1, `${where}: the move list starts below the strip`);
    // A move plays the line up to it.
    await page.getByTestId('engine-strip-0-move-1').click();
    await page.waitForFunction(() => (document.querySelector('.bottombar-fen')?.getAttribute('title') || '').startsWith('rnbakab1r/9/1c4nc1/'));
    await page.locator('.mtree-row').first().waitFor();
    const first = await rect(page, '.mtree-row');
    const after = await rect(page, '[data-testid="engine-lines-strip"]');
    assert.ok(first && after && first.top >= after.bottom - 1, `${where}: played moves list below the strip ${JSON.stringify({ first, after })}`);
    // The Engine tab still has the full panel.
    if (viewport.width >= 1200) await page.getByTestId('analysis-tab-engine').click();
    else await page.getByTestId('mobile-analysis-tab-engine').click();
    await page.getByTestId('deep-dive-btn').waitFor();
    assert.equal(await page.getByTestId('engine-lines-strip').count(), 0, `${where}: the Engine tab does not repeat the strip`);
    assert.deepEqual(errors, []);
    await context.close();
  }
}

async function coachFolds(browser) {
  const { context, page } = await open(browser, { viewport: { width: 1440, height: 900 } }, OPENING);
  const disclosure = page.getByTestId('graph-summary-disclosure');
  await disclosure.waitFor();
  assert.equal(await page.getByTestId('graph-plain-position').isVisible(), false, 'Coach folds the Position card');
  await disclosure.locator('summary').click();
  assert.equal(await page.getByTestId('graph-plain-position').isVisible(), true);
  assert.equal(await page.getByTestId('cloud-book-about').isVisible(), true);
  const described = await page.getByTestId('cloud-book-enable').evaluate(button => document.getElementById(button.getAttribute('aria-describedby'))?.textContent || '');
  assert.match(described, /Sends this position/, 'Turn on keeps the explanation as its description');
  await context.close();

  const pro = await open(browser, { viewport: { width: 1440, height: 900 } }, OPENING, { assistMode: 'pro' });
  assert.equal(await pro.page.getByTestId('graph-summary-disclosure').count(), 0, 'Pro shows the cards outright');
  assert.equal(await pro.page.getByTestId('cloud-book-about').count(), 0);
  await pro.context.close();
}

const PHONE = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

async function phone(browser) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }, { width: 412, height: 915 }]) {
    const where = `${viewport.width}x${viewport.height}`;
    const { context, page, errors } = await open(browser, { viewport, ...PHONE }, OPENING);
    assert.equal(await page.locator('.app-shell').getAttribute('data-layout'), 'phone');
    const strip = page.getByTestId('phone-move-strip');
    await strip.waitFor();
    assert.equal(await strip.getAttribute('role'), 'toolbar');
    assert.equal(await page.getByTestId('phone-move-3').getAttribute('aria-current'), 'step', `${where}: the viewed move is marked`);
    assert.equal(await strip.locator('button[tabindex="0"]').count(), 1, `${where}: one tab stop`);
    const board = await rect(page, '.xiangqi-board');
    const stripBox = await rect(page, '[data-testid="phone-move-strip"]');
    const nav = await rect(page, '.mobile-board-nav');
    assert.ok(stripBox.top >= board.bottom && stripBox.bottom <= nav.top + 1, `${where}: the strip sits between the board and the nav`);
    // Coach mode drops the Turn, Selection and Material tiles.
    assert.equal(await rect(page, '.position-dock'), null, `${where}: Coach has nothing to say in the dock`);
    // A tap goes to that move.
    await page.getByTestId('phone-move-0').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="phone-move-0"]')?.getAttribute('aria-current') === 'step');
    assert.equal((await page.locator('.mobile-nav-label').textContent()).trim(), '1 / 4');
    // Arrow keys walk the strip.
    await page.getByTestId('phone-move-0').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByTestId('phone-move-1').evaluate(node => node === document.activeElement), true);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Pro keeps the tiles; "Lines" opens the engine's lines, not the move tree.
  const { context, page } = await open(browser, { viewport: { width: 390, height: 844 }, ...PHONE }, '', { assistMode: 'pro' });
  await page.getByTestId('start-engine-analysis').click();
  await page.getByTestId('phone-pv-move-0').waitFor();
  assert.ok(await rect(page, '.position-stat-turn') && await rect(page, '.position-stat-material'), 'Pro keeps the dock tiles');
  await page.getByTestId('phone-open-lines').click();
  await page.waitForFunction(() => document.querySelector('.app-shell')?.dataset.mobileView === 'analysis');
  assert.equal(await page.getByTestId('mobile-analysis-tab-engine').getAttribute('aria-selected'), 'true');
  await page.getByTestId('engine-pv-score-0').waitFor();
  assert.equal(await page.locator('.mtree-row, .move-tree-empty').first().isVisible().catch(() => false), false, 'Lines must not open the move tree');
  await context.close();

  // Landscape: both strips beside the board, not under it.
  const landscape = await open(browser, { viewport: { width: 844, height: 390 }, ...PHONE }, OPENING);
  await landscape.page.getByTestId('start-engine-analysis').click();
  await landscape.page.getByTestId('phone-engine-strip').waitFor();
  await landscape.page.getByTestId('phone-move-strip').waitFor();
  const lBoard = await rect(landscape.page, '.xiangqi-board');
  for (const selector of ['[data-testid="phone-engine-strip"]', '[data-testid="phone-move-strip"]', '.mobile-board-nav', '.mobile-board-header']) {
    const box = await rect(landscape.page, selector);
    assert.ok(box && !overlaps(box, lBoard), `landscape: ${selector} must not overlap the board ${JSON.stringify(box)}`);
    assert.ok(box.bottom <= 390, `landscape: ${selector} must fit the height`);
  }
  await landscape.context.close();
}

(async () => {
  const browser = await browserType.launch();
  try {
    await twoColumns(browser);
    await engineLinesAboveTheMoves(browser);
    await coachFolds(browser);
    await phone(browser);
    console.log('PASS: two columns below 1,200px, engine lines above the moves, Coach disclosures, phone strips');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
