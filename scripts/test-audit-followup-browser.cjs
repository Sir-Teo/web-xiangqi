const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function fullLibrary(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => localStorage.setItem('xiangqi:library:v1', JSON.stringify(
      Array.from({ length: 500 }, (_, i) => ({ id: `game-${i}`, savedAt: i + 1, gameMode: 'PvP', moves: ['h2e2'] }))
    )));
    await page.goto(base + '?moves=h2e2');
    const before = await page.evaluate(() => localStorage.getItem('xiangqi:library:v1'));
    // On a phone Save lives in the board's overflow menu.
    if (width < 900) await page.getByTestId('mobile-more-actions-btn').click();
    await page.getByTestId(width < 900 ? 'mobile-save-game-btn' : 'save-game-btn').click();
    const notice = page.getByTestId('save-game-error');
    await notice.waitFor();
    assert.match(await notice.innerText(), /full \(500 games\)/);
    assert.equal(await page.evaluate(() => localStorage.getItem('xiangqi:library:v1')), before);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: `/tmp/xiangqi-library-full-${width}.png` });
    await notice.getByRole('button', { name: 'Open library' }).click();
    await page.getByTestId('saved-game-list').waitFor();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function fenValidation(browser) {
  const page = await browser.newPage();
  try {
    const invalid = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/PPP1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
    await page.goto(base + '?fen=' + encodeURIComponent(invalid));
    await page.waitForFunction(() => document.querySelector('[data-testid="notice-announcement"]')?.textContent.trim());
    assert.equal(await page.locator('.piece').count(), 32);
    assert.match(await page.getByTestId('notice-announcement').innerText(), /position|FEN/i);
    const valid = '3k5/9/9/9/9/9/9/9/9/3RK4 b - - 47 32';
    await page.goto(base + '?fen=' + encodeURIComponent(valid));
    await page.waitForFunction(() => document.querySelectorAll('.piece').length === 3);
    assert.equal(await page.getByTestId('notice-announcement').innerText(), '');
    for (const [fen, reason] of [
      ['4k4/9/4P4/9/9/9/9/9/9/3RKR3 b - - 0 1', 'No legal moves - Xiangqi counts this as a loss'],
      ['R3k4/R8/9/9/9/9/9/9/9/3K5 b - - 0 1', 'Checkmate'],
    ]) {
      await page.goto(base + '?fen=' + encodeURIComponent(fen));
      await page.getByRole('heading', { name: 'Red Wins' }).waitFor();
      assert.equal((await page.locator('.game-over-subtitle').textContent()).trim(), reason);
    }
  } finally { await page.close(); }
}

async function cloudRuleFreshness(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pending = [];
  try {
    await page.route('**/chessdb.php*', route => {
      if (new URL(route.request().url()).searchParams.get('action') === 'queryrule') pending.push(route);
      else return route.fulfill({ body: 'unknown', contentType: 'text/plain' });
    });
    const moves = 'a0a1 a9a8 a1a0 a8a9 a0a1 a9a8 a1a0 a8a9';
    await page.goto(base + '?moves=' + encodeURIComponent(moves));
    await page.getByTestId('cloud-book-enable').click();
    const ruling = page.getByTestId('repetition-cloud-rule');
    await page.waitForFunction(() => document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent.includes('checking'));
    const waitForRoute = async () => {
      for (let i = 0; i < 100 && pending.length === 0; i++) await new Promise(resolve => setTimeout(resolve, 25));
      assert.ok(pending.length, 'Expected a cloud rule request');
      return pending.shift();
    };
    await (await waitForRoute()).fulfill({ body: 'move:a0a1,rule:ban', contentType: 'text/plain' });
    await page.waitForFunction(() => document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent.includes('forbidden'));
    await page.locator('.hitbox[data-file="0"][data-rank="0"]').click();
    await page.locator('.hitbox[data-file="0"][data-rank="1"]').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent.includes('checking'));
    assert.doesNotMatch(await ruling.innerText(), /forbidden/);
    await (await waitForRoute()).fulfill({ body: 'invalid movelist', contentType: 'text/plain' });
    await page.waitForFunction(() => document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent.includes('unavailable'));
    await page.screenshot({ path: '/tmp/xiangqi-cloud-rule-unavailable.png' });
    await page.getByTestId('cloud-book-disable').click();
    await ruling.waitFor({ state: 'detached' });
  } finally { await page.close(); }
}

// Eval graph y-axis labels must fit the gutter (SVG clips overflow). Measures drawn boxes,
// so font changes are caught too.
async function evalGraphAxisLabels(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } });
  try {
    await page.goto(base + '?moves=h2e2');
    // Below 1,200px the graph waits behind its tab in the one side column.
    if (width < 1200) await page.getByTestId('mobile-analysis-tab-graph').click();
    await page.waitForSelector('text.graph-grid-text');
    const labels = await page.evaluate(() => {
      const svg = document.querySelector('text.graph-grid-text').ownerSVGElement;
      const [, , viewWidth] = svg.getAttribute('viewBox').split(' ').map(Number);
      return Array.from(svg.querySelectorAll('text.graph-grid-text')).map(text => {
        const box = text.getBBox();
        return { label: text.textContent, left: box.x, right: box.x + box.width, viewWidth };
      });
    });
    assert.ok(labels.length >= 5, `Expected the eval graph axis labels, saw ${labels.length}`);
    for (const { label, left, right, viewWidth } of labels) {
      assert.ok(left >= 0, `Axis label ${label} is clipped by ${(-left).toFixed(1)}px at the left edge`);
      assert.ok(right <= viewWidth, `Axis label ${label} runs past the right edge`);
    }
  } finally { await page.close(); }
}

// On phones the opening name takes its own header row, so the action buttons don't move
// when the first move is played.
async function mobileHeaderRows(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  try {
    await page.goto(base + '?moves=h2e2%20h9g7%20b0c2%20b9c7');
    await page.waitForSelector('.mobile-opening-pill');
    const box = await page.evaluate(() => {
      const rect = selector => {
        const found = document.querySelector(selector);
        const b = found.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, right: b.right, width: b.width };
      };
      return {
        header: rect('.mobile-board-header'),
        info: rect('.mobile-board-turn-info'),
        actions: rect('.mobile-board-actions'),
        pill: rect('.mobile-opening-pill'),
        pillTruncated: (() => { const p = document.querySelector('.mobile-opening-pill'); return p.scrollWidth > p.clientWidth + 1; })(),
        hscroll: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.ok(box.actions.top < box.info.bottom, 'The action buttons dropped below the turn info');
    assert.ok(box.pill.top >= box.actions.bottom - 1, 'The opening name is sharing the row with the buttons');
    assert.ok(box.header.right - box.actions.right < 20, 'The action row is no longer right-aligned');
    assert.equal(box.pillTruncated, false, 'The opening name is truncated on its own row');
    assert.equal(box.hscroll, false, 'The header pushed the page into horizontal scroll');
  } finally { await page.close(); }
}

// The board action menu starts below the header however many rows it wraps to.
async function actionMenuClearsHeader(browser, width, height) {
  for (const [state, query, settled] of [
    ['one row', '', '.mobile-board-turn-info'],
    ['an opening name', '?moves=h2e2%20h9g7%20b0c2%20b9c7', '.mobile-opening-pill'],
    ['a request notice', '?moves=h2e2%20zzzz', '.mobile-request-notice'],
  ]) {
    // A page per state: each state's autosave would raise a recovery modal in the next.
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    try {
      await page.goto(base + query);
      // Wait for the row that wraps the header, which arrives after first paint.
      await page.locator(settled).waitFor();
      await page.getByTestId('mobile-more-actions-btn').click();
      await page.locator('.mobile-board-action-menu').waitFor();
      const box = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const header = rect('.mobile-board-header');
        const menu = rect('.mobile-board-action-menu');
        return {
          gap: menu.top - header.bottom,
          backdropGap: rect('.mobile-board-action-backdrop').top - header.bottom,
          offRight: menu.right - innerWidth,
          offLeft: -menu.left,
        };
      });
      assert.ok(box.gap >= 0, `The action menu covers the header by ${(-box.gap).toFixed(1)}px with ${state} at ${width}px`);
      assert.ok(box.backdropGap >= 0, `The backdrop covers the header by ${(-box.backdropGap).toFixed(1)}px with ${state} at ${width}px`);
      assert.ok(box.offRight <= 0 && box.offLeft <= 0, `The action menu runs off screen with ${state} at ${width}px`);
    } finally { await page.close(); }
  }
}

// The opening name is a flex item, so check the drawn name stays inside its card. On desktop it is
// in the status line under the board; the bottom bar's badge is hidden there (App.css).
async function openingBadgeTruncation(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  try {
    await page.goto(base + '?moves=h2e2%20h9g7%20b0c2%20b9c7%20b2b6%20a9b9');
    const card = page.locator('.position-dock > .position-stat-opening');
    await card.waitFor();
    const box = await card.evaluate(card => {
      const name = card.querySelector('strong');
      const chinese = name.querySelector('[lang="zh-Hant"]');
      const b = card.getBoundingClientRect();
      const n = name.getBoundingClientRect();
      const c = chinese.getBoundingClientRect();
      return {
        overhang: n.right - b.right,
        chineseOverhang: c.right - b.right,
        // The Chinese name leads, so the ellipsis must take the translation, not it.
        chineseWhole: c.left >= n.left - 0.5 && c.right <= n.right + 0.5,
        ellipsis: getComputedStyle(name).textOverflow,
        title: card.getAttribute('title'),
      };
    });
    assert.ok(box.overhang <= 0, `The opening name is cut ${box.overhang.toFixed(1)}px past its card`);
    assert.ok(box.chineseOverhang <= 0, `The Chinese opening name is cut past its card`);
    assert.equal(box.chineseWhole, true, 'The Chinese opening name gave way instead of holding its width');
    assert.equal(box.ellipsis, 'ellipsis', 'The opening name truncates without an ellipsis');
    assert.match(box.title || '', /Screen Horse/, 'The card does not carry the full name for a reader');
  } finally { await page.close(); }
}

// Analysis buttons are 44px for touch, and stay dense for `pointer: fine`.
async function analysisTouchTargets(browser) {
  const selectors = ['.engine-cache-btn', '.engine-pv-btn', '.pv-action-btn'];
  const moves = '?moves=h2e2%20h9g7%20b0c2%20b9c7%20b2b6%20a9b9';
  const heights = async (page, open) => {
    await page.goto(base + moves);
    await open(page);
    // `.pv-action-btn` appears only once the engine returns a line.
    for (const selector of selectors) await page.locator(selector).first().waitFor();
    return page.evaluate(list => {
      const found = {};
      for (const selector of list) {
        for (const el of document.querySelectorAll(selector)) {
          const box = el.getBoundingClientRect();
          if (box.height > 0) found[selector] = Math.min(found[selector] ?? Infinity, box.height);
        }
      }
      return found;
    }, selectors);
  };

  const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const box = await heights(touch, async page => {
      await page.getByTestId('mobile-view-analysis').click();
      await page.getByTestId('mobile-analysis-tab-engine').click();
    });
    assert.equal(await touch.evaluate(() => matchMedia('(pointer: coarse)').matches), true);
    for (const selector of selectors) {
      assert.ok(box[selector] >= 44, `${selector} is ${box[selector]}px to a finger, under the 44px minimum`);
    }
  } finally { await touch.close(); }

  const mouse = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const box = await heights(mouse, page => page.getByTestId('analysis-tab-engine').click());
    assert.equal(await mouse.evaluate(() => matchMedia('(pointer: fine)').matches), true);
    for (const selector of selectors) {
      assert.ok(box[selector] < 40, `${selector} grew to ${box[selector]}px on a mouse; the touch rule is leaking`);
    }
  } finally { await mouse.close(); }
}

// Imported players/event (up to 256 chars each) are clamped to two rows; the label (max 120)
// is not. Compared against an ordinary card rather than a pixel count.
async function libraryCardHeight(browser, width, height, mobile) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
  try {
    await page.addInitScript(([long, nospace]) => {
      localStorage.setItem('xiangqi:library:v1', JSON.stringify([
        { id: 'long', savedAt: 2, gameMode: 'PvP', moves: ['h2e2'], label: nospace,
          metadata: { redPlayer: long, blackPlayer: nospace, event: long, site: nospace, date: '2026.??.??', round: '1' } },
        { id: 'plain', savedAt: 1, gameMode: 'PvP', moves: ['h2e2'], label: 'Ordinary game',
          metadata: { redPlayer: 'Hu Ronghua', blackPlayer: 'Yang Guanlin', event: 'National Championship', site: 'Beijing', date: '2026.03.01', round: '4' } },
      ]));
      // A realistic label within the 120-character bound.
    }, ['Wang '.repeat(52).slice(0, 256), 'Long saved game label '.repeat(5).slice(0, 120)]);
    await page.goto(base + '?moves=h2e2');
    if (mobile) {
      await page.getByTestId('mobile-view-analysis').click();
      await page.getByTestId('mobile-analysis-tab-library').click();
    } else {
      await page.getByTestId('left-panel-tab-library').click();
    }
    await page.getByTestId('metadata-saved-plain').waitFor();
    const box = await page.evaluate(() => {
      const card = id => document.querySelector(`[data-testid="metadata-saved-${id}"]`).closest('.lib-card').getBoundingClientRect().height;
      const label = document.querySelector('.lib-game-name-button');
      const line = document.querySelector('.lib-detail-line');
      return {
        long: card('long'), plain: card('plain'),
        labelWhole: label.scrollHeight <= label.clientHeight + 1,
        lineClamped: line.scrollHeight > line.clientHeight + 1,
        lineTitled: !!line.getAttribute('title'),
        hscroll: document.documentElement.scrollWidth > innerWidth,
      };
    });
    const ratio = box.long / box.plain;
    assert.ok(ratio < 1.6, `A long-metadata card is ${ratio.toFixed(1)}x an ordinary one at ${width}px; it is not clamped`);
    assert.equal(box.labelWhole, true, 'The saved-game label is being clipped; it is bounded at 120 characters and meant to be read whole');
    assert.equal(box.lineClamped, true, 'The players line is not clamped');
    assert.equal(box.lineTitled, true, 'The clamped players line does not carry the full text on a title');
    assert.equal(box.hscroll, false, 'A long label pushed the page into horizontal scroll');
  } finally { await page.close(); }
}

// Palette command names keep their width; the description takes what is left.
async function commandPaletteRows(browser, width, height, mobile) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
  try {
    await page.goto(base + '?moves=h2e2%20h9g7%20b0c2%20b9c7');
    await page.locator('.xiangqi-board').waitFor();
    await page.keyboard.press('Control+k');
    await page.locator('.command-palette-button').first().waitFor();
    const rows = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.command-palette-button')];
      const truncated = [...document.querySelectorAll('.command-palette-label')]
        .filter(label => label.scrollWidth > label.clientWidth + 1)
        .map(label => label.textContent.trim());
      return {
        count: buttons.length,
        heights: [...new Set(buttons.map(b => Math.round(b.getBoundingClientRect().height)))],
        truncated,
      };
    });
    assert.ok(rows.count > 20, `Expected the palette's commands, saw ${rows.count}`);
    assert.deepEqual(rows.heights.length, 1,
      `Palette rows are ${rows.heights.sort((a, b) => a - b).join('/')}px at ${width}px; a command name is wrapping beside a one-line description`);
    assert.deepEqual(rows.truncated, [], `Palette command names are truncated at ${width}px`);
  } finally { await page.close(); }
}

// Under forced colours, review grade discs carry the PGN glyphs. Markup is built here because
// only the stylesheet can regress (classes are covered by MoveListTreeQuality.test.tsx).
async function reviewGradesUnderForcedColors(browser) {
  const build = () => {
    const host = document.createElement('div');
    host.id = 'qa-quality-probe';
    for (const grade of ['best', 'good', 'inaccuracy', 'mistake', 'blunder']) {
      const row = document.createElement('span');
      row.className = `quality-${grade}`;
      const dot = document.createElement('span');
      dot.className = 'mtree-quality-dot';
      row.appendChild(dot);
      host.appendChild(row);
    }
    document.querySelector('.app-shell').appendChild(host);
    const read = {};
    for (const row of host.children) {
      const grade = row.className.replace('quality-', '');
      read[grade] = getComputedStyle(row.firstChild, '::after').content;
    }
    host.remove();
    return read;
  };

  const forced = await browser.newPage({ viewport: { width: 1440, height: 900 }, forcedColors: 'active' });
  try {
    await forced.goto(base + '?moves=h2e2');
    await forced.locator('.app-shell').waitFor();
    assert.equal(await forced.evaluate(() => matchMedia('(forced-colors: active)').matches), true);
    const marks = await forced.evaluate(build);
    assert.match(marks.inaccuracy, /\?!/, `An inaccuracy is marked ${marks.inaccuracy} under forced colours`);
    assert.match(marks.mistake, /"\?"/, `A mistake is marked ${marks.mistake} under forced colours`);
    assert.match(marks.blunder, /\?\?/, `A blunder is marked ${marks.blunder} under forced colours`);
    const distinct = new Set([marks.inaccuracy, marks.mistake, marks.blunder, marks.best]);
    assert.equal(distinct.size, 4, `Review grades are not told apart under forced colours: ${JSON.stringify(marks)}`);
  } finally { await forced.close(); }

  // Without forced colours there are no glyphs.
  const plain = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await plain.goto(base + '?moves=h2e2');
    await plain.locator('.app-shell').waitFor();
    const marks = await plain.evaluate(build);
    for (const [grade, content] of Object.entries(marks)) {
      assert.equal(content, 'none', `A ${grade} move grew a ${content} glyph outside forced colours`);
    }
  } finally { await plain.close(); }
}

// AI strength rungs size from their labels and the row wraps, so no label is cut.
async function strengthRungLabels(browser, width, height, mobile) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
  try {
    await page.goto(base);
    await page.getByRole('button', { name: mobile ? /Open new game menu/i : /Start new game/i }).first().click();
    await page.getByRole('button', { name: /You play Red/i }).click();
    await page.locator('.new-game-strength-pills .new-game-strength-btn').first().waitFor();
    const row = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('.new-game-strength-pills .new-game-strength-btn')];
      const list = document.querySelector('.new-game-strength-pills');
      return {
        count: chips.length,
        cut: chips.filter(c => c.scrollWidth > c.clientWidth + 1)
          .map(c => `${c.textContent.trim()} (needs ${c.scrollWidth}px, has ${c.clientWidth}px)`),
        overflow: list.scrollWidth - list.clientWidth,
      };
    });
    assert.equal(row.count, 6, `Expected six strength rungs, saw ${row.count}`);
    assert.deepEqual(row.cut, [], `Strength labels are cut off at ${width}px`);
    assert.ok(row.overflow <= 1, `The strength row overflows by ${row.overflow}px at ${width}px`);
  } finally { await page.close(); }
}

// The undo toast sits inside the workspace, clear of the bottom bar and phone tab bar.
async function undoToastClearsChrome(browser, width, height, mobile) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
  try {
    await page.goto(base + '?moves=h2e2%20h9g7%20b0c2');
    // On phones the move tree is behind the Analysis tab; the board is always visible.
    await page.locator('.xiangqi-board').waitFor();
    await page.keyboard.press('Control+k');
    await page.locator('.command-palette-button').first().waitFor();
    await page.keyboard.type('Delete this move');
    await page.keyboard.press('Enter');
    const toast = page.getByTestId('delete-undo-toast');
    await toast.waitFor();
    const box = await page.evaluate(() => {
      const t = document.querySelector('.undo-toast').getBoundingClientRect();
      // whichever bottom chrome this layout has
      const bar = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect()
        ?? document.querySelector('.panel.bottom')?.getBoundingClientRect();
      const undo = document.querySelector('[data-testid="delete-undo-btn"]').getBoundingClientRect();
      const onTop = document.elementFromPoint(undo.left + undo.width / 2, undo.top + undo.height / 2);
      return {
        gap: bar ? bar.top - t.bottom : null,
        offScreen: t.bottom - innerHeight,
        undoReachable: !!onTop?.closest('[data-testid="delete-undo-btn"]'),
      };
    });
    assert.ok(box.gap !== null, 'Found no bottom chrome to measure the toast against');
    assert.ok(box.gap >= 0, `The undo toast covers the bottom chrome by ${(-box.gap).toFixed(0)}px at ${width}x${height}`);
    assert.ok(box.offScreen <= 0, `The undo toast runs off the bottom at ${width}x${height}`);
    assert.equal(box.undoReachable, true, `Nothing is on top of the Undo button at ${width}x${height}`);
  } finally { await page.close(); }
}

// Below 700px tall (and wide enough) the dock moves beside the board. Both sides of each
// threshold are checked.
async function shortDesktopDock(browser, width, height, expected) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.position-dock').waitFor();
    const box = await page.evaluate(() => {
      const rectOf = s => document.querySelector(s).getBoundingClientRect();
      const board = rectOf('.xiangqi-board');
      const dock = rectOf('.position-dock');
      const stage = document.querySelector('.board-stage');
      // The stage may scroll, but the board must not cover the dock and every rank must be reachable.
      stage.scrollTop = 0;
      const top = rectOf('.xiangqi-board').top >= -1;
      stage.scrollTop = stage.scrollHeight;
      const bottom = rectOf('.xiangqi-board').bottom <= innerHeight + 1;
      stage.scrollTop = 0;
      return {
        beside: dock.left >= board.right - 1,
        below: dock.top >= board.bottom - 1,
        boardWidth: board.width,
        ratio: board.width / board.height,
        overlapsDock: Math.min(board.bottom, dock.bottom) - Math.max(board.top, dock.top) > 1
          && Math.min(board.right, dock.right) - Math.max(board.left, dock.left) > 1,
        reachable: top && bottom,
        hscroll: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.equal(box[expected], true,
      `At ${width}x${height} the dock is not ${expected} the board (beside=${box.beside} below=${box.below})`);
    assert.equal(box.overlapsDock, false, `The board paints over the dock at ${width}x${height}`);
    assert.equal(box.reachable, true, `A rank of the board is unreachable at ${width}x${height}`);
    assert.ok(Math.abs(box.ratio - 0.9) < 0.02, `The board is not 9:10 at ${width}x${height}: ${box.ratio.toFixed(3)}`);
    assert.equal(box.hscroll, false, `The stage pushed the page into horizontal scroll at ${width}x${height}`);
    if (expected === 'beside') {
      assert.ok(box.boardWidth > 340, `The side dock did not buy the board room: ${box.boardWidth.toFixed(0)}px at ${width}x${height}`);
    }
  } finally { await page.close(); }
}

// Hit-test all 90 intersections at the initial scroll position; chrome is drawn over the stage,
// so fitting the window isn't enough.
async function everyIntersectionReachable(browser, width, height, note) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.hitboxes-layer').waitFor();
    const covered = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('.hitboxes-layer .hitbox')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const x = Math.round(r.x + r.width / 2);
        const y = Math.round(r.y + r.height / 2);
        const hit = (x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight)
          ? document.elementFromPoint(x, y)
          : null;
        if (hit && hit.closest('.xiangqi-board')) continue;
        const on = hit ? (hit.className.baseVal ?? hit.className).toString().trim() : 'off screen';
        out.push(`${el.getAttribute('aria-label') || `${x},${y}`} -> ${on || hit.tagName}`);
      }
      return out;
    });
    assert.deepEqual(covered, [],
      `${covered.length} board intersections are covered at ${width}x${height} (${note}): ${covered.slice(0, 4).join('; ')}`);
    assert.equal(await page.locator('.hitboxes-layer .hitbox').count(), 90,
      'The sweep did not see all 9x10 intersections');
  } finally { await page.close(); }
}

// The eval bar must fit inside the stage (not just beside the board), uncovered by panel handles.
async function evalBarFitsBesideTheBoard(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.eval-bar').waitFor();
    const box = await page.evaluate(() => {
      const bar = document.querySelector('.eval-bar').getBoundingClientRect();
      const stage = document.querySelector('.board-stage').getBoundingClientRect();
      const board = document.querySelector('.xiangqi-board').getBoundingClientRect();
      const centre = document.elementFromPoint(
        Math.round(bar.x + bar.width / 2),
        Math.round(bar.y + bar.height / 2),
      );
      return {
        insideStage: bar.left >= stage.left - 0.5 && bar.right <= stage.right + 0.5,
        outside: Math.round(stage.left - bar.left),
        besideBoard: bar.right <= board.left + 0.5,
        matchesBoardHeight: Math.abs(bar.height - board.height) < 2,
        // Nothing outside the stage may cover it.
        coveredBy: centre && !centre.closest('.board-stage')
          ? (centre.className.baseVal ?? centre.className).toString().trim()
          : null,
      };
    });
    assert.equal(box.insideStage, true,
      `The eval bar is drawn ${box.outside}px outside the board stage at ${width}x${height}`);
    assert.equal(box.besideBoard, true, `The eval bar overlaps the board at ${width}x${height}`);
    assert.equal(box.matchesBoardHeight, true,
      `The eval bar is not the board's height at ${width}x${height}`);
    assert.equal(box.coveredBy, null,
      `The eval bar is covered by ${box.coveredBy} at ${width}x${height}`);
  } finally { await page.close(); }
}

// Panels don't animate their width on load, but a deliberate collapse still does. Below 1,200px
// both panels share one column, sized by the right panel's grip (the left grip is hidden); the
// column snaps shut, as there is no panel width to animate, and its grip must still be findable.
async function panelsDoNotAnimateOnLoad(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.addInitScript(() => {
      window.__panelTransitions = [];
      document.addEventListener('transitionstart', event => {
        const target = event.target;
        if (target instanceof Element && target.classList.contains('panel')) {
          window.__panelTransitions.push(`${target.className} ${event.propertyName}`);
        }
      }, true);
    });
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.xiangqi-board').waitFor();
    // Tolerant: report the animation rather than time out on a missing attribute.
    await page.waitForFunction(
      () => document.documentElement.hasAttribute('data-panels-ready'),
      null,
      { timeout: 4000 },
    ).catch(() => {});
    await page.waitForTimeout(900);
    const onLoad = await page.evaluate(() => window.__panelTransitions.slice());
    assert.deepEqual(onLoad, [],
      `A panel animated on load at ${width}x${height}: ${onLoad.join(', ')}`);

    const layout = await page.locator('.app-shell').getAttribute('data-layout');
    assert.equal(layout, width < 1200 ? 'two-column' : 'three-column', `Unexpected layout at ${width}x${height}`);
    const side = layout === 'two-column' ? 'right' : 'left';
    const handleId = `${side}-panel-resize-handle`;
    await page.evaluate(() => { window.__panelTransitions.length = 0; });
    await page.getByTestId(handleId).focus();
    await page.keyboard.press('Home');
    if (layout === 'two-column') {
      await page.waitForFunction(() => document.querySelector('.panel.right').getBoundingClientRect().width === 0
        && document.querySelector('.panel.left').getBoundingClientRect().width === 0, null, { timeout: 5000 });
    } else {
      // Wait for the event, not a delay; the React update is not instant.
      await page.waitForFunction(
        () => window.__panelTransitions.some(entry => entry.endsWith('width')),
        null,
        { timeout: 5000 },
      ).catch(() => {
        throw new assert.AssertionError({
          message: `Collapsing a panel by hand no longer animates at ${width}x${height}`,
          actual: 'no width transition within 5s', expected: 'a width transition', operator: '===',
        });
      });
    }

    // The collapsed panel's grip is large and visible; wait for its 200ms transition.
    await page.waitForFunction(id => {
      const pill = document.querySelector(`[data-testid="${id}"] .resize-pill`);
      return pill && pill.getBoundingClientRect().height >= 46;
    }, handleId);
    const grip = await page.evaluate(id => {
      const handle = document.querySelector(`[data-testid="${id}"]`);
      const pill = handle.querySelector('.resize-pill').getBoundingClientRect();
      const box = handle.getBoundingClientRect();
      // A collapsed grip straddles the window's edge; aim at the part on screen.
      const at = document.elementFromPoint(
        Math.round((Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2), Math.round(box.y + box.height / 2));
      return {
        collapsed: handle.getAttribute('data-collapsed'),
        area: Math.round(pill.width * pill.height),
        reachable: at === handle || handle.contains(at),
        name: handle.getAttribute('aria-label'),
      };
    }, handleId);
    assert.equal(grip.collapsed, 'true', `The grip does not report its state at ${width}x${height}`);
    assert.ok(grip.area >= 180, `The collapsed grip is too faint to find: ${grip.area}px2`);
    assert.equal(grip.reachable, true, `Something covers the collapsed grip at ${width}x${height}`);
    assert.match(grip.name, /expand/i, 'The collapsed grip does not say what it does');
  } finally { await page.close(); }
}

// Panels dragged to maximum width must not squeeze the stage under the board's floor. Driven
// by keyboard.
async function panelsCannotEraseTheBoard(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.xiangqi-board').waitFor();
    for (const [handle, key] of [
      ['left-panel-resize-handle', 'ArrowRight'],
      ['right-panel-resize-handle', 'ArrowLeft'],
    ]) {
      await page.getByTestId(handle).focus();
      // Comfortably more presses than PANEL_MAX_WIDTH / PANEL_KEYBOARD_STEP.
      for (let i = 0; i < 40; i += 1) await page.keyboard.press(key);
    }
    await page.waitForTimeout(400);
    const box = await page.evaluate(() => {
      const board = document.querySelector('.xiangqi-board').getBoundingClientRect();
      const stage = document.querySelector('.board-stage').getBoundingClientRect();
      const covered = [];
      for (const el of document.querySelectorAll('.hitboxes-layer .hitbox')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const x = Math.round(r.x + r.width / 2);
        const y = Math.round(r.y + r.height / 2);
        const hit = (x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight)
          ? document.elementFromPoint(x, y)
          : null;
        if (!hit || !hit.closest('.xiangqi-board')) covered.push(el.getAttribute('aria-label'));
      }
      return {
        covered: covered.length,
        inside: board.left >= stage.left - 1 && board.right <= stage.right + 1,
        boardWidth: Math.round(board.width),
        ratio: board.width / board.height,
      };
    });
    assert.equal(box.covered, 0,
      `${box.covered} intersections are behind the panels at ${width}x${height} with both dragged out`);
    assert.equal(box.inside, true,
      `The board overhangs its stage at ${width}x${height} with both panels dragged out`);
    assert.ok(Math.abs(box.ratio - 0.9) < 0.02,
      `The board is not 9:10 at ${width}x${height} with both panels dragged out`);
    // The floor is what it is allowed to shrink to, not a size it may go under.
    assert.ok(box.boardWidth >= 270,
      `The board fell under its floor at ${width}x${height}: ${box.boardWidth}px`);
  } finally { await page.close(); }
}

// On narrow, tall windows the board stays inside its stage and keeps 9:10 (clamping width
// alone would distort it).
async function boardFitsItsColumn(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.xiangqi-board').waitFor();
    const box = await page.evaluate(() => {
      const board = document.querySelector('.xiangqi-board').getBoundingClientRect();
      const stage = document.querySelector('.board-stage').getBoundingClientRect();
      const covered = [];
      for (const el of document.querySelectorAll('.hitboxes-layer .hitbox')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const x = Math.round(r.x + r.width / 2);
        const y = Math.round(r.y + r.height / 2);
        const hit = (x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight)
          ? document.elementFromPoint(x, y)
          : null;
        if (!hit || !hit.closest('.xiangqi-board')) covered.push(el.getAttribute('aria-label'));
      }
      return {
        inside: board.left >= stage.left - 1 && board.right <= stage.right + 1,
        ratio: board.width / board.height,
        overhang: Math.round(Math.max(stage.left - board.left, board.right - stage.right)),
        covered: covered.length,
      };
    });
    assert.equal(box.inside, true,
      `The board overhangs its stage by ${box.overhang}px at ${width}x${height}`);
    assert.ok(Math.abs(box.ratio - 0.9) < 0.02,
      `The board is not 9:10 at ${width}x${height}: ${box.ratio.toFixed(3)}`);
    assert.equal(box.covered, 0,
      `${box.covered} board intersections are covered at ${width}x${height}`);
  } finally { await page.close(); }
}

// Emulation.setSafeAreaInsetsOverride emulates a cutout; on phones the board stage must clear
// it. Insets are asymmetric so a rule reading only one side fails.
async function cutoutClearance(browser, width, height, view) {
  const insets = { left: 59, right: 34, top: 0, bottom: 21 };
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
  try {
    const cdp = await page.context().newCDPSession(page);
    await page.goto(base + '?moves=h2e2%20b9c7');
    await page.locator('.mobile-tab-bar').waitFor();
    if (view === 'analysis') {
      await page.getByTestId('mobile-view-analysis').click();
      await page.locator('.mobile-analysis-tabs').waitFor();
    }
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    // The override is async; waiting for it also proves the emulation works.
    await page.waitForFunction(
      left => getComputedStyle(document.querySelector('.mobile-tab-bar')).paddingLeft === `${left}px`,
      insets.left,
    );
    const covered = await page.evaluate(inset => {
      const out = [];
      const selector = 'button, input, select, a, [role="tab"], .mobile-turn-label, .mobile-eval-chip, .position-stat';
      for (const el of document.querySelectorAll(selector)) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (getComputedStyle(el).visibility === 'hidden') continue;
        if (r.left >= inset.left - 0.5 && r.right <= innerWidth - inset.right + 0.5) continue;
        const name = el.getAttribute('data-testid') || el.getAttribute('aria-label')
          || (el.textContent || '').trim() || el.className.toString();
        out.push(`${name.slice(0, 30)} [${Math.round(r.left)},${Math.round(r.right)}]`);
      }
      return out;
    }, insets);
    assert.deepEqual(covered, [],
      `${covered.length} controls sit under the display cutout at ${width}x${height} (${view}): ${covered.slice(0, 4).join('; ')}`);
  } finally { await page.close(); }
}

// On landscape phones the nav sits in the side column so the board gets the full height
// (compared to portrait at the same area), and the action menu follows it.
async function landscapeNavRidesHeader(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
  try {
    await page.goto(base + '?moves=h2e2%20b9c7%20e2e6%20c7e6');
    await page.getByTestId('start-engine-analysis').click();
    await page.locator('.mobile-board-nav').waitFor();
    await page.getByTestId('mobile-more-actions-btn').click();
    await page.locator('.mobile-board-action-menu').waitFor();
    const box = await page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const header = r('.mobile-board-header');
      const nav = r('.mobile-board-nav');
      const board = r('.xiangqi-board');
      const menu = r('.mobile-board-action-menu');
      return {
        headerTop: header.top,
        navInHeaderColumn: Math.abs(nav.left - header.left) < 4 && nav.top >= header.bottom - 1,
        boardBeside: board.right <= Math.min(header.left, nav.left) + 1,
        boardHeight: board.height,
        menuFollowsButtons: Math.abs(menu.right - header.right) < 2,
        menuBelowHeader: menu.top >= header.bottom - 1,
        menuOnScreen: menu.left >= 0 && menu.right <= innerWidth && menu.bottom <= innerHeight,
        hscroll: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.equal(box.navInHeaderColumn, true, `The move nav is not in the header's column at ${width}x${height}`);
    assert.equal(box.boardBeside, true, `The board runs under the header column at ${width}x${height}`);
    assert.equal(box.menuFollowsButtons, true,
      `The action menu did not follow the header's right edge at ${width}x${height}`);
    assert.equal(box.menuBelowHeader, true, `The action menu covers the header at ${width}x${height}`);
    assert.equal(box.menuOnScreen, true, `The action menu runs off screen at ${width}x${height}`);
    // The menu may scroll; reveal each action before checking it.
    for (const item of await page.locator('.mobile-action-menu-btn').all()) {
      await item.scrollIntoViewIfNeeded();
      assert.equal(await item.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), true, `An action menu item is covered at ${width}x${height}: ${await item.textContent()}`);
    }
    const headerTop = await page.locator('.mobile-board-header').evaluate(node => node.getBoundingClientRect().top);
    assert.ok(Math.abs(headerTop - box.headerTop) < 1, `Scrolling actions displaced the header at ${width}x${height}`);
    assert.equal(box.hscroll, false, `The landscape stage scrolls sideways at ${width}x${height}`);
    // The board must regain most of the old nav bar's height.
    const floor = height >= 390 ? 270 : 200;
    assert.ok(box.boardHeight >= floor,
      `The board did not take the row the nav left at ${width}x${height}: ${box.boardHeight.toFixed(0)}px < ${floor}px`);
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // Two columns on a narrow-and-tall desktop, the narrowest three columns, and a wider window.
    await panelsDoNotAnimateOnLoad(browser, 1024, 768);
    await panelsDoNotAnimateOnLoad(browser, 1200, 800);
    await panelsDoNotAnimateOnLoad(browser, 1440, 900);
    await panelsCannotEraseTheBoard(browser, 1440, 900);
    await panelsCannotEraseTheBoard(browser, 1280, 800);
    await panelsCannotEraseTheBoard(browser, 1024, 768);
    await panelsCannotEraseTheBoard(browser, 901, 900);
    await evalBarFitsBesideTheBoard(browser, 901, 900);
    await evalBarFitsBesideTheBoard(browser, 1024, 768);
    await evalBarFitsBesideTheBoard(browser, 1200, 900);
    await evalBarFitsBesideTheBoard(browser, 1440, 900);
    await boardFitsItsColumn(browser, 901, 900);
    await boardFitsItsColumn(browser, 1000, 900);
    await boardFitsItsColumn(browser, 1100, 900);
    await boardFitsItsColumn(browser, 1200, 900);
    // Landscape phones too (480x400, 600x500).
    await boardFitsItsColumn(browser, 480, 400);
    await boardFitsItsColumn(browser, 600, 500);
    await boardFitsItsColumn(browser, 540, 450);
    await cutoutClearance(browser, 844, 390, 'board');
    await cutoutClearance(browser, 844, 390, 'analysis');
    await cutoutClearance(browser, 390, 844, 'board');
    await landscapeNavRidesHeader(browser, 844, 390);
    await landscapeNavRidesHeader(browser, 667, 375);
    // Both sides of each threshold, plus phone layouts.
    await everyIntersectionReachable(browser, 1440, 650, 'dock beside, shortest');
    await everyIntersectionReachable(browser, 1440, 700, 'dock beside, at the threshold');
    await everyIntersectionReachable(browser, 1280, 660, 'dock beside, narrowest');
    await everyIntersectionReachable(browser, 1920, 650, 'dock beside, wide');
    await everyIntersectionReachable(browser, 1440, 900, 'dock below');
    await everyIntersectionReachable(browser, 390, 844, 'phone, portrait');
    await everyIntersectionReachable(browser, 844, 390, 'phone, landscape');
    await shortDesktopDock(browser, 1440, 650, 'beside');
    await shortDesktopDock(browser, 1440, 800, 'below');   // too tall to need it
    await shortDesktopDock(browser, 1100, 650, 'below');   // too narrow to pay for it
    await undoToastClearsChrome(browser, 1440, 900, false);
    await undoToastClearsChrome(browser, 390, 844, true);
    await strengthRungLabels(browser, 1440, 900, false);
    await strengthRungLabels(browser, 390, 844, true);
    await strengthRungLabels(browser, 320, 568, true);
    await reviewGradesUnderForcedColors(browser);
    await commandPaletteRows(browser, 1440, 900, false);
    await commandPaletteRows(browser, 390, 844, true);
    await libraryCardHeight(browser, 1440, 900, false);
    await libraryCardHeight(browser, 390, 844, true);
    await analysisTouchTargets(browser);
    await openingBadgeTruncation(browser, 1440);
    await openingBadgeTruncation(browser, 1280);
    await fullLibrary(browser, 1440);
    await fullLibrary(browser, 390);
    await fenValidation(browser);
    await evalGraphAxisLabels(browser, 1440);
    await evalGraphAxisLabels(browser, 1100);
    await mobileHeaderRows(browser, 390, 844);
    await mobileHeaderRows(browser, 320, 568);
    await actionMenuClearsHeader(browser, 390, 844);
    await actionMenuClearsHeader(browser, 320, 568);
    await cloudRuleFreshness(browser);
    console.log('PASS: the panels do not animate to their opening width on load and a collapsed grip is findable, dragging both panels out cannot erase the board, the eval bar stays inside the stage beside the board, the board fits its column on a narrow tall desktop and a tall landscape phone, nothing sits under a display cutout on a phone, a landscape phone puts the move nav on the header row and the board takes the height, every board intersection is reachable at seven viewports, current cloud verdicts and failures, FEN validity, full-library save preserves all games, eval-graph axis labels are drawn whole, the phone header keeps its buttons on the turn row and its action menu clears it, the opening name truncates inside its card, analysis buttons are 44px to a finger and dense to a mouse, a long-metadata library card stays comparable to an ordinary one, palette rows are one height, review grades survive forced colours, every AI strength rung is legible, the undo toast clears the bottom chrome, a short desktop window docks beside the board; desktop/mobile feedback and library action');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
