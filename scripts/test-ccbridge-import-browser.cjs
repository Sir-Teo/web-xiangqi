const { openLibraryTools } = require('./saved-menu.cjs');
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:8196/web-xiangqi/';

// Test-only CCBridge writer (layout in src/utils/cbr.ts); real CBR/CBL files cannot ship here.
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';
const CODES = { R: 0x11, N: 0x12, B: 0x13, A: 0x14, K: 0x15, C: 0x16, P: 0x17, r: 0x21, n: 0x22, b: 0x23, a: 0x24, k: 0x25, c: 0x26, p: 0x27 };
const square = s => (9 - Number(s[1])) * 9 + s.charCodeAt(0) - 97;
const utf16 = text => Buffer.from(text, 'utf16le');
function record(flags, from, to, comment) {
  const head = Buffer.from([flags | (comment ? 4 : 0), 0, from, to]);
  if (!comment) return head;
  const note = utf16(comment); const length = Buffer.alloc(4); length.writeUInt32LE(note.length);
  return Buffer.concat([head, length, note]);
}
function cbr({ title, event, date, site, red, black, result = 0, side = 1, board = START, rootComment, tree = [] }) {
  const h = Buffer.alloc(2214);
  h.write('CCBridge Record\0', 'latin1'); h[19] = 2;
  for (const [at, text] of [[180, title], [692, event], [884, date], [948, site], [1076, red], [1300, black]]) if (text) utf16(text).copy(h, at);
  h[2076] = result; h.writeUInt32LE(side, 2112); h.writeUInt32LE(1, 2116);
  board.split('/').forEach((rank, row) => { let file = 0; for (const c of rank) { if (/\d/.test(c)) file += Number(c); else h[2120 + row * 9 + file++] = CODES[c]; } });
  const parts = [h, record(tree.length ? 0 : 1, 0, 0, rootComment)];
  const write = steps => steps.forEach((step, i) => {
    parts.push(record((step.children?.length ? 0 : 1) | (i < steps.length - 1 ? 2 : 0), square(step.uci.slice(0, 2)), square(step.uci.slice(2)), step.comment));
    if (step.children?.length) write(step.children);
  });
  write(tree);
  return Buffer.concat(parts);
}
function cbl(name, records) {
  const capacity = 128; const directoryEnd = 66624 + capacity * 276;
  const blocks = records.map(r => Math.ceil(r.length / 4096));
  const out = Buffer.alloc(directoryEnd + blocks.reduce((a, b) => a + b, 0) * 4096);
  out.write('CCBridgeLibrary\0', 'latin1'); out.writeUInt32LE(3, 16); out.writeUInt32LE(capacity, 60); utf16(name).copy(out, 64);
  let offset = directoryEnd;
  records.forEach((r, i) => {
    const entry = 66624 + i * 276;
    out.writeUInt32LE(7, entry); out.writeUInt32LE(i, entry + 4); out.writeUInt32LE(blocks[i], entry + 8); out.writeUInt32LE(r.length, entry + 12);
    r.copy(out, offset); offset += blocks[i] * 4096;
  });
  return out;
}

const game = cbr({
  title: '第一轮 红方 先和 黑方', event: '龙化杯', date: '1989年6月3日', site: '柳州市', red: '红方甲', black: '黑方乙', result: 3,
  rootComment: '开局前的说明。',
  tree: [{ uci: 'h2e2', comment: '中炮。', children: [{ uci: 'h9g7', children: [{ uci: 'h0g2' }] }, { uci: 'h7e7', comment: '顺炮。' }] }],
});
const blackToMove = cbr({ title: '例2', board: '4k4/9/9/9/9/9/9/9/4r4/3K5', side: 2, result: 2, tree: [{ uci: 'e1e0', children: [{ uci: 'd0d1' }] }] });
const titlePage = cbr({ title: '目录', board: '9/9/9/9/9/9/9/9/9/9', rootComment: '第一章' });

async function command(page, label) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Search commands' }).fill(label);
  await page.keyboard.press('Enter');
}
async function copyPgn(page) { await command(page, 'Copy PGN'); return page.evaluate(() => window.__copied); }
async function openNewGame(page, width) {
  if (width < 900) await page.getByTestId('mobile-view-board').click();
  await page.getByRole('button', { name: width < 900 ? 'Open new game menu' : 'Start new game', exact: true }).click();
}

(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 900, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      try {
        await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copied = text; } } }));
        await page.goto(base);

        // A .cbr game opens on the board with its details, variation and notes.
        await openNewGame(page, width);
        await page.getByTestId('new-game-tab-import').click(); await page.getByTestId('uci-line-file-input').setInputFiles({ name: 'Round one.cbr', mimeType: 'application/octet-stream', buffer: game });
        await page.getByTestId('uci-line-input').waitFor({ state: 'hidden' });
        const pgn = await copyPgn(page);
        for (const text of ['[White "红方甲"]', '[Black "黑方乙"]', '[Event "龙化杯"]', '[Site "柳州市"]', '[Date "1989年6月3日"]', '[Result "1/2-1/2"]', '{ 开局前的说明。 }']) {
          assert.ok(pgn.includes(text), `${text} missing from ${pgn}`);
        }
        assert.match(pgn, /1\. h2e2 \{ 中炮。 \} h9g7 \(1\.\.\. h7e7 \{ 顺炮。 \}\) 2\. h0g2 .*1\/2-1\/2\s*$/);

        // Black to move survives, and a damaged file explains itself instead of loading.
        await openNewGame(page, width);
        await page.getByTestId('new-game-tab-import').click(); await page.getByTestId('uci-line-file-input').setInputFiles({ name: 'Endgame.cbr', mimeType: 'application/octet-stream', buffer: blackToMove });
        await page.getByTestId('uci-line-input').waitFor({ state: 'hidden' });
        assert.match(await copyPgn(page), /\[FEN "4k4\/9\/9\/9\/9\/9\/9\/9\/4r4\/3K5 b - - 0 1"\][\s\S]*1\.\.\. e1e0 2\. d0d1/);
        await openNewGame(page, width);
        await page.getByTestId('new-game-tab-import').click(); await page.getByTestId('uci-line-file-input').setInputFiles({ name: 'Broken.cbr', mimeType: 'application/octet-stream', buffer: game.subarray(0, game.length - 3) });
        await page.locator('#new-game-line-error').filter({ hasText: 'A note in the CCBridge move list runs past the end of the record' }).waitFor();
        await page.keyboard.press('Escape');

        // A .cbl library lists its games with titles, leaves out pages, and imports into the library.
        await command(page, 'Library');
        await openLibraryTools(page);
        const panel = page.getByTestId('pgn-collection-import');
        await panel.locator('summary').click();
        const before = await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi:library:v1') || '[]').length);
        await panel.getByLabel('Choose PGN collection').setInputFiles({ name: '龙化杯.CBL', mimeType: 'application/octet-stream', buffer: cbl('龙化杯', [titlePage, game, blackToMove]) });
        await panel.getByRole('button', { name: 'Import 2 games', exact: true }).waitFor();
        assert.match(await panel.innerText(), /1 page holds only a title or note and was left out\./);
        const rows = panel.locator('.lib-pgn-game');
        assert.equal(await rows.count(), 2);
        assert.match(await rows.nth(0).innerText(), /红方甲 · 黑方乙[\s\S]*第一轮 红方 先和 黑方/);
        assert.match(await rows.nth(1).innerText(), /例2/);
        await panel.getByRole('searchbox', { name: 'Find games in this collection' }).fill('例2');
        assert.equal(await rows.count(), 1, 'Titles are searchable');
        await panel.getByRole('searchbox', { name: 'Find games in this collection' }).fill('');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await panel.getByRole('button', { name: 'Import 2 games', exact: true }).click();
        await panel.getByText('Imported 2 games.').waitFor();
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi:library:v1')));
        assert.equal(saved.length, before + 2);
        assert.deepEqual(saved.slice(-2).map(g => g.label), ['第一轮 红方 先和 黑方', '例2']);
        assert.equal(saved.at(-1).startFen, '4k4/9/9/9/9/9/9/9/4r4/3K5 b - - 0 1');

        // A damaged library names the game and saves nothing.
        await panel.getByLabel('Choose PGN collection').setInputFiles({ name: 'Broken.cbl', mimeType: 'application/octet-stream', buffer: cbl('Broken', [game, game.subarray(0, game.length - 3)]) });
        await panel.getByRole('alert').filter({ hasText: 'Game 2 “第一轮 红方 先和 黑方”: A note in the CCBridge move list runs past the end' }).waitFor();
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi:library:v1')).length), before + 2);
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}px: CBR opens with details and notes, CBL imports with titles, damaged files are refused`);
      } finally { await page.close(); }
    }

    // In Chinese the same refusals and the left-out page are explained in Chinese.
    const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(base);
      await page.getByRole('button', { name: '开始新对局', exact: true }).click();
      await page.getByTestId('new-game-tab-import').click(); await page.getByTestId('uci-line-file-input').setInputFiles({ name: 'Broken.cbr', mimeType: 'application/octet-stream', buffer: game.subarray(0, game.length - 3) });
      await page.locator('#new-game-line-error').filter({ hasText: '象棋桥着法列表中有一条注释超出了棋谱末尾' }).waitFor();
      await page.keyboard.press('Escape');
      await page.keyboard.press('ControlOrMeta+k');
      await page.getByRole('combobox', { name: '搜索命令' }).fill('棋谱库');
      await page.keyboard.press('Enter');
      await openLibraryTools(page);
      const panel = page.getByTestId('pgn-collection-import');
      await panel.locator('summary').click();
      await panel.getByLabel('选择 PGN 棋谱集').setInputFiles({ name: '龙化杯.CBL', mimeType: 'application/octet-stream', buffer: cbl('龙化杯', [titlePage, game, blackToMove]) });
      await panel.getByText('有 1 页只有标题或注释，已略去。').waitFor();
      await panel.getByLabel('选择 PGN 棋谱集').setInputFiles({ name: 'Broken.cbl', mimeType: 'application/octet-stream', buffer: cbl('Broken', [game, game.subarray(0, game.length - 3)]) });
      await panel.getByRole('alert').filter({ hasText: '第 2 局“第一轮 红方 先和 黑方”：象棋桥着法列表中有一条注释超出了棋谱末尾' }).waitFor();
      assert.deepEqual(errors, []);
      console.log(`${browserType.name()} zh-CN: damaged CCBridge files and left-out pages are explained in Chinese`);
    } finally { await context.close(); }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
