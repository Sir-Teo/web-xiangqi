/**
 * Puzzles in the Train tab: the set loads only when the tab opens; the daily
 * puzzle follows the local date; the runner takes back a wrong move, plays the
 * defender's replies and records the solve; the streak counts days in a row
 * and resets after a missed one; hints and the shown solution count against a
 * clean solve; and the same flow works on a phone.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-puzzles-browser.cjs
 */
const assert = require('node:assert/strict');
const { openTrainPage } = require('./train-page.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { browserType } = require('./qa-browser.cjs');
const tools = require('./puzzle-tools.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const KEY = 'xiangqi:puzzles:v1';
const set = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'puzzles.json'), 'utf8'));
const byId = new Map(set.puzzles.map((puzzle) => [puzzle.id, puzzle]));
// utils/puzzles.ts has a chunk of the same name, so the set is told by what it holds.
const DATA_CHUNK = /\/assets\/puzzles-[\w-]+\.js$/;

async function open(browser, { now, timezoneId = 'UTC', viewport = { width: 1440, height: 900 }, progress = null }) {
  const context = await browser.newContext({ timezoneId, viewport });
  const page = await context.newPage();
  const chunks = [];
  const loadedSet = async () => (await Promise.all(chunks)).some((text) => text.includes(set.puzzles[0].id));
  const errors = [];
  page.on('response', (response) => { if (DATA_CHUNK.test(response.url())) chunks.push(response.text().catch(() => '')); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date(now));
  if (progress) {
    await page.addInitScript(({ key, value }) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem(key, value);
        sessionStorage.setItem('seeded', '1');
      }
    }, { key: KEY, value: JSON.stringify(progress) });
  }
  await page.goto(base);
  await page.locator('.xiangqi-board').first().waitFor();
  return { context, page, loadedSet, errors };
}

async function openTrain(page, mobile = false) {
  if (mobile) {
    await page.getByTestId('mobile-view-train').click();
  } else {
    await page.getByTestId('left-panel-tab-train').click();
  }
  await openTrainPage(page, 'puzzles');
  await page.getByTestId('train-daily-puzzle').waitFor();
}

const square = (page, name) => page.locator(`button[aria-label^="${name},"]`).first();
const isEmpty = async (page, name) => /, empty/.test(await square(page, name).getAttribute('aria-label'));

async function play(page, move) {
  await square(page, move.slice(0, 2)).click();
  await square(page, move.slice(2, 4)).click();
}

async function waitEmpty(page, name, empty = true) {
  await page.waitForFunction(({ name, empty }) => {
    const label = document.querySelector(`button[aria-label^="${name},"]`)?.getAttribute('aria-label') ?? '';
    return /, empty/.test(label) === empty;
  }, { name, empty });
}

/** Plays the solver's moves from the start, waiting for each reply. */
async function solve(page, puzzle) {
  for (let i = 0; i < puzzle.moves.length; i += 2) {
    await play(page, puzzle.moves[i]);
    const reply = puzzle.moves[i + 1];
    if (reply) await waitEmpty(page, reply.slice(0, 2));
  }
  await page.locator('[data-testid="puzzle-runner"][data-state="best"]').waitFor();
}

/** A legal move for the solver that is neither the answer nor a mate. */
function wrongMove(puzzle) {
  const position = tools.parseFen(puzzle.fen);
  return tools.legalMoves(position).find((move) => move !== puzzle.moves[0] && !tools.isMated(tools.play(position, move)));
}

/** The app's daily choice (utils/puzzles dailyPuzzle), restated so the test can pick a date. */
function fnv(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}
function dailyFor(dateKey) {
  const day = Math.round(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
  const longer = set.puzzles.filter((puzzle) => puzzle.moves.length > 1);
  const cycle = Math.floor(day / longer.length);
  const order = longer.sort((a, b) => fnv(`${cycle}:${a.id}`) - fnv(`${cycle}:${b.id}`) || (a.id < b.id ? -1 : 1));
  return order[day - cycle * longer.length];
}

const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), KEY);

(async () => {
  const browser = await browserType.launch();
  try {
    // The daily puzzle: lazy data, the local date, a wrong move, a solve, the streak.
    {
      const { context, page, loadedSet, errors } = await open(browser, { now: '2026-12-11T10:00:00Z' });
      assert.equal(await loadedSet(), false, 'The puzzle set is not part of startup');
      await openTrain(page);
      assert.equal(await loadedSet(), true, 'Opening the Train tab loads the puzzle set');
      const daily = page.getByTestId('train-daily-puzzle');
      const id = await daily.getAttribute('data-puzzle-id');
      const puzzle = byId.get(id);
      assert.ok(puzzle, `The daily puzzle ${id} is in the shipped set`);
      assert.match(await daily.innerText(), /Daily puzzle · Dec 11/);
      assert.match(await page.getByTestId('train-puzzle-stats').innerText(), new RegExp(`No streak yet · Solved 0 of ${set.puzzles.length}`));

      await page.getByTestId('train-daily-btn').click();
      const runner = page.getByTestId('puzzle-runner');
      await runner.waitFor();
      assert.equal(await runner.getAttribute('data-puzzle-id'), id);
      assert.match(await runner.innerText(), /Daily puzzle · Dec 11/i);
      assert.match(await runner.innerText(), new RegExp(`${puzzle.side === 'red' ? 'Red' : 'Black'} to move`));

      const wrong = wrongMove(puzzle);
      await play(page, wrong);
      await page.locator('[data-testid="puzzle-runner"][data-state="wrong"]').waitFor();
      assert.match(await runner.innerText(), /is not it\. Try again\./);
      const mateTheme = puzzle.themes.find((theme) => /^mateIn\d$/.test(theme));
      if (mateTheme) assert.ok((await runner.innerText()).includes(`not by mate in ${mateTheme.slice(6)}`), 'A slower win is told what the puzzle asks');
      await waitEmpty(page, wrong.slice(0, 2), false);
      assert.equal(await isEmpty(page, puzzle.moves[0].slice(0, 2)), false, 'The wrong move was taken back');
      const afterSlip = await stored(page);
      assert.deepEqual(afterSlip.results.map((result) => [result.id, result.solved, result.clean]), [[id, false, false]]);

      await solve(page, puzzle);
      assert.match(await runner.innerText(), /Solved!/);
      assert.match(await runner.innerText(), /1 wrong move\. Daily streak: 1 day\./);
      assert.equal(await page.getByTestId('game-over-modal').count(), 0, 'A finished puzzle does not open the game-over dialog');
      const progress = await stored(page);
      assert.deepEqual(progress.daily, [{ date: '2026-12-11', id, solved: true, clean: false, revealed: false }]);
      assert.equal(progress.bestStreak, 1);
      await page.getByText('Solved today', { exact: true }).waitFor();
      assert.match(await page.getByTestId('train-puzzle-stats').innerText(), /Streak: 1 day \(best 1\) · Solved 1 of \d+ · 0 on the first try/);
      assert.equal(await page.getByTestId('train-daily-btn').innerText(), 'Play again');

      // Closing puts the board back as it was, without a game-over dialog.
      await page.getByTestId('puzzle-close-btn').click();
      await runner.waitFor({ state: 'detached' });
      assert.equal(await page.getByTestId('game-over-modal').count(), 0);
      await waitEmpty(page, 'h2', false);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // A longer daily: the defender's replies play themselves, and a wrong move later in the line is taken back.
    {
      let date = null;
      for (let day = 0; day < 400 && !date; day++) {
        const key = new Date(Date.UTC(2026, 11, 11 + day)).toISOString().slice(0, 10);
        if (dailyFor(key).moves.length >= 3) date = key;
      }
      assert.ok(date, 'Some daily puzzle has a reply');
      const puzzle = dailyFor(date);
      const { context, page, errors } = await open(browser, { now: `${date}T12:00:00Z` });
      await openTrain(page);
      assert.equal(await page.getByTestId('train-daily-puzzle').getAttribute('data-puzzle-id'), puzzle.id, 'The daily choice matches the documented rule');
      await page.getByTestId('train-daily-btn').click();
      const runner = page.getByTestId('puzzle-runner');
      await runner.waitFor();
      await play(page, puzzle.moves[0]);
      await waitEmpty(page, puzzle.moves[1].slice(0, 2));
      await page.getByText('Correct. Keep going.', { exact: true }).waitFor();
      assert.match(await runner.innerText(), /The reply was .+\. Your move\./);
      const position = [puzzle.moves[0], puzzle.moves[1]].reduce((value, move) => tools.play(value, move), tools.parseFen(puzzle.fen));
      const wrong = tools.legalMoves(position).find((move) => move !== puzzle.moves[2] && !tools.isMated(tools.play(position, move)));
      await play(page, wrong);
      await page.locator('[data-testid="puzzle-runner"][data-state="wrong"]').waitFor();
      await waitEmpty(page, wrong.slice(0, 2), false);
      for (let i = 2; i < puzzle.moves.length; i += 2) {
        await play(page, puzzle.moves[i]);
        if (puzzle.moves[i + 1]) await waitEmpty(page, puzzle.moves[i + 1].slice(0, 2));
      }
      await page.locator('[data-testid="puzzle-runner"][data-state="best"]').waitFor();
      assert.match(await runner.innerText(), /1 wrong move\. Daily streak: 1 day\./);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // The same local date gives the same puzzle in any time zone; the next date another.
    {
      const ids = [];
      for (const [now, timezoneId] of [['2026-12-11T10:00:00Z', 'UTC'], ['2026-12-12T03:00:00Z', 'America/Los_Angeles'], ['2026-12-11T20:00:00Z', 'Asia/Tokyo']]) {
        const { context, page } = await open(browser, { now, timezoneId });
        await openTrain(page);
        ids.push(await page.getByTestId('train-daily-puzzle').getAttribute('data-puzzle-id'));
        await context.close();
      }
      assert.equal(ids[1], ids[0], 'Los Angeles on the evening of Dec 11 has the Dec 11 puzzle');
      assert.notEqual(ids[2], ids[0], 'Tokyo, already on Dec 12, has the next puzzle');
    }

    // A streak carries on from yesterday, and a missed day ends it.
    {
      const record = (date, id = 'p0000000') => ({ date, id, solved: true, clean: true, revealed: false });
      const yesterday = { daily: [record('2026-12-09'), record('2026-12-10')], results: [], bestStreak: 2 };
      let { context, page } = await open(browser, { now: '2026-12-11T10:00:00Z', progress: yesterday });
      await openTrain(page);
      assert.match(await page.getByTestId('train-puzzle-stats').innerText(), /Streak: 2 days \(best 2\)/);
      const id = await page.getByTestId('train-daily-puzzle').getAttribute('data-puzzle-id');
      await page.getByTestId('train-daily-btn').click();
      await solve(page, byId.get(id));
      assert.match(await page.getByTestId('puzzle-runner').innerText(), /Solved on the first try\. Daily streak: 3 days\./);
      assert.match(await page.getByTestId('train-puzzle-stats').innerText(), /Streak: 3 days \(best 3\) · Solved 1 of \d+ · 1 on the first try/);
      await context.close();

      ({ context, page } = await open(browser, { now: '2026-12-11T10:00:00Z', progress: { daily: [record('2026-12-08'), record('2026-12-09')], results: [], bestStreak: 2 } }));
      await openTrain(page);
      assert.match(await page.getByTestId('train-puzzle-stats').innerText(), /No streak yet \(best 2\)/);
      await context.close();
    }

    // Practice: a hint and the shown solution; a phone plays on the board view.
    {
      const { context, page, errors } = await open(browser, { now: '2026-12-11T10:00:00Z', viewport: { width: 390, height: 844 } });
      await openTrain(page, true);
      await page.getByTestId('train-puzzle-filter').selectOption('winMaterial');
      await page.getByTestId('train-next-puzzle-btn').click();
      const runner = page.getByTestId('puzzle-runner');
      await runner.waitFor();
      assert.equal(await runner.isVisible(), true, 'The puzzle opens on the board view');
      const puzzle = byId.get(await runner.getAttribute('data-puzzle-id'));
      assert.ok(puzzle.themes.includes('winMaterial'));
      assert.match(await runner.innerText(), /win material/);
      await page.getByTestId('puzzle-hint-btn').click();
      assert.match(await runner.innerText(), /Hint: move the \w+ \(/);
      await page.getByTestId('puzzle-solution-btn').click();
      await page.locator('[data-testid="puzzle-runner"][data-state="shown"]').waitFor();
      const last = puzzle.moves[puzzle.moves.length - 1];
      await waitEmpty(page, last.slice(0, 2));
      const progress = await stored(page);
      assert.deepEqual(progress.results.map((result) => [result.id, result.solved, result.clean]), [[puzzle.id, false, false]]);
      assert.deepEqual(progress.daily, [], 'Practice puzzles do not touch the daily record');

      // Next puzzle starts another one in the same theme.
      await page.getByTestId('puzzle-next-btn').click();
      await page.waitForFunction((id) => {
        const element = document.querySelector('[data-testid="puzzle-runner"]');
        return element && element.getAttribute('data-puzzle-id') !== id && element.getAttribute('data-state') === 'asking';
      }, puzzle.id);
      const next = byId.get(await runner.getAttribute('data-puzzle-id'));
      assert.ok(next.themes.includes('winMaterial'));
      await play(page, next.moves[0]);
      if (next.moves[1]) await waitEmpty(page, next.moves[1].slice(0, 2));
      assert.notEqual(await runner.getAttribute('data-state'), 'wrong');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS: puzzles load lazily; the daily puzzle follows the local date; wrong moves, replies, solves, streaks, hints and solutions work on desktop and phone');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
