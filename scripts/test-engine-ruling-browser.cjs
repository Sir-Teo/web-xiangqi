// The engine's repetition ruling ("Asian rules (approximate)", hooks/useEngineRuling.ts): the
// repetition notice in Analysis, and a perpetual chase ending a game against the computer in
// Play, the computer waiting for the ruling instead of moving. The stub engine rules on the
// last `position` it was sent, as Pikafish does, and counts rulings asked during a search,
// which the real engine answers wrongly.
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5200/web-xiangqi/';

const START = '4k4/9/R8/9/1c7/9/9/9/9/3K5 w';
const CYCLE = ['a7a5', 'b5b7', 'a5a7', 'b7b5'];
const CHASE_LINE = [...CYCLE, ...CYCLE].join(' ');
const RULING = 'Asian rules (approximate): Red loses for perpetual chase.';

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
      window.__sent = []; window.__go = 0; window.__searching = false; window.__rulingDuringSearch = 0;
      let lastPosition = ''; let timer = null;
      const finish = () => {
        if (!window.__searching) return;
        window.__searching = false; clearTimeout(timer); emit('bestmove (none)');
      };
      return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
        window.__sent.push(command);
        if (command === 'uci') queueMicrotask(() => emit('uciok'));
        if (command === 'isready') queueMicrotask(() => emit('readyok'));
        if (command.startsWith('position ')) lastPosition = command;
        if (command.startsWith('go ')) {
          window.__go++; window.__searching = true;
          if (!/\\binfinite\\b/.test(command)) timer = setTimeout(finish, 30);
        }
        if (command === 'stop') queueMicrotask(finish);
        if (command === 'rulejudge') {
          if (window.__searching) window.__rulingDuringSearch++;
          const moves = (lastPosition.split(' moves ')[1] || '').trim().split(/\\s+/);
          const chase = moves.slice(-8).join(' ') === ${JSON.stringify(CHASE_LINE)};
          queueMicrotask(() => emit(chase ? 'rulejudge claim outcome loss value -32000 reason perpetual-chase' : 'rulejudge none'));
        }
      } };
    };` }));
}
async function move(page, uci) {
  const square = (file, rank) => page.locator(`.hitbox[data-file="${file}"][data-rank="${rank}"]`);
  await square(uci.charCodeAt(0) - 97, Number(uci[1])).click();
  await square(uci.charCodeAt(2) - 97, Number(uci[3])).click();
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
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, reducedMotion: 'reduce', acceptDownloads: true });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await stubEngine(page);
        await page.addInitScript(({ start, cycle }) => {
          localStorage.setItem('xiangqi:library:v1', JSON.stringify([
            { id: 'chase', label: 'Perpetual chase', savedAt: 1, gameMode: 'PvP', startFen: start, moves: [...cycle, ...cycle] },
            // Black to move into the third occurrence; the computer plays Red.
            { id: 'chase-play', label: 'Chase to play', savedAt: 2, gameMode: 'PvAI-Red', startFen: start, moves: [...cycle, ...cycle].slice(0, 7) },
          ]));
        }, { start: START, cycle: CYCLE });
        await page.goto(base);
        await page.locator('.xiangqi-board').waitFor();
        const load = async id => {
          await command(page, 'Library'); await page.getByTestId('load-saved-' + id).click();
          if (mobile) await page.getByTestId('mobile-view-board').click();
        };

        // Analysis: the ruling is added to the repetition notice; the game goes on.
        await load('chase');
        const notice = page.getByTestId('repetition-notice');
        await notice.waitFor();
        assert.equal(await page.getByTestId('repetition-engine-rule').count(), 0, 'Nothing boots the engine for a ruling');
        await page.locator('[data-testid="start-engine-analysis"]:visible').first().click();
        const rule = page.getByTestId('repetition-engine-rule');
        await page.waitForFunction(text => document.querySelector('[data-testid="repetition-engine-rule"]')?.textContent.trim() === text, RULING);
        assert.match(await rule.getAttribute('title'), /Pikafish's own rules code .* approximately/);
        const sent = await page.evaluate(() => window.__sent);
        const asked = sent.indexOf('rulejudge');
        assert.ok(sent[asked - 1].startsWith('position fen ') && sent[asked - 1].endsWith(' moves ' + CHASE_LINE), 'The ruling is on the played line: ' + sent[asked - 1]);
        // A search after a ruling never runs on the ruling's position.
        await page.waitForFunction(() => window.__go > 0);
        const after = (await page.evaluate(() => window.__sent)).slice(asked + 1);
        assert.ok(after.findIndex(line => line.startsWith('position ')) < after.findIndex(line => line.startsWith('go ')), 'A search after a ruling sets its own position: ' + after.slice(0, 4).join(' | '));
        assert.equal(await page.evaluate(() => window.__rulingDuringSearch), 0, 'A ruling is asked only while the engine is idle');
        assert.equal(sent.filter(line => line === 'rulejudge').length, 1);
        assert.equal(await page.getByRole('dialog', { name: 'Black Wins', exact: true }).count(), 0, 'Analysis reports the ruling without ending the game');
        await notice.scrollIntoViewIfNeeded();
        assert.equal(await rule.evaluate(node => { const r = node.getBoundingClientRect(); return r.width > 0 && node.closest('[data-testid="repetition-notice"]').contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, 'The ruling is visible in the notice');
        await page.screenshot({ path: `/tmp/xiangqi-engine-ruling-analysis-${browserType.name()}-${width}.png` });
        // Back one move and forward again: the ruling is remembered, not asked again.
        await page.locator('button[aria-label="Go to previous move"]:visible').first().click();
        await rule.waitFor({ state: 'detached' });
        await page.locator('button[aria-label="Go to next move"]:visible').first().click();
        await page.waitForFunction(text => document.querySelector('[data-testid="repetition-engine-rule"]')?.textContent.trim() === text, RULING);
        assert.equal((await page.evaluate(() => window.__sent)).filter(line => line === 'rulejudge').length, 1, 'A line ruled on once is not asked again');

        // Play: Black repeats the position a third time and the ruling ends the game before the
        // computer (Red) can move.
        await load('chase-play');
        await command(page, 'Settings');
        await page.locator('#settings-workspace-mode').selectOption('play');
        await page.getByRole('button', { name: 'Close settings', exact: true }).click();
        if (mobile) await page.getByTestId('mobile-view-board').click();
        await page.waitForFunction(() => !window.__searching);
        const searches = await page.evaluate(() => window.__go);
        await move(page, 'b7b5');
        const over = page.getByRole('dialog', { name: 'Black Wins', exact: true });
        await over.waitFor();
        assert.equal((await over.locator('.game-over-subtitle').textContent()).trim(), 'Perpetual chase loses · Asian rules (approximate)');
        assert.equal(await page.evaluate(() => window.__go), searches, 'The computer waits for the ruling instead of moving');
        assert.equal(await page.evaluate(() => window.__rulingDuringSearch), 0);
        await page.screenshot({ path: `/tmp/xiangqi-engine-ruling-play-${browserType.name()}-${width}.png` });
        await page.keyboard.press('Escape');
        await over.waitFor({ state: 'detached' });
        const pgn = await pgnText(page);
        assert.match(pgn, /\[Result "0-1"\]/);
        assert.match(pgn, /\[Termination "rules infraction"\]/);
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}px: engine ruling in the notice, idle-only asking, and a perpetual chase lost in Play passed`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
