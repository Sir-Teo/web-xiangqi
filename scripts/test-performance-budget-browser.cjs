const assert = require('node:assert/strict');
const os = require('node:os');
const { chromium } = require('playwright');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)];
// Timing budgets on a 4x-throttled CPU. A busy machine (parallel builds, other browsers) stretches
// every frame, and this check must not fail for that, nor pass a real regression. So:
// - Each interaction sample is paired with a zero-work one measured the same way in the same page
//   just before it: a click that toggles a class on a bare element. Its p95 is the floor the
//   machine allows right now. The interaction's p95 must stay under 100ms, or under that floor
//   plus 50ms when the floor is above 50ms. On a quiet machine the floor is under 50ms and the
//   budget is the plain 100ms; under load the app still gets no more than 50ms above the floor.
// - Each timing gets up to MAX_ATTEMPTS fresh pages and must pass in at least one. A regression
//   is slow every time and still fails; heap growth, page errors and the board's responses are
//   checked on every attempt.
const MAX_ATTEMPTS = Number(process.env.XIANGQI_QA_PERF_ATTEMPTS || 3);
const INTERACTION_BUDGET_MS = 100;
const ABOVE_FLOOR_BUDGET_MS = 50;
const interactionBudget = floor => Math.max(INTERACTION_BUDGET_MS, floor + ABOVE_FLOOR_BUDGET_MS);
// The same measurement as the board's, for a click that does no work: mutation, then two frames.
const floorSample = page => page.evaluate(() => new Promise((resolve, reject) => {
  const probe = document.getElementById('qa-latency-floor');
  const timer = setTimeout(() => { observer.disconnect(); reject(new Error('No floor response')); }, 5000);
  const observer = new MutationObserver(() => {
    observer.disconnect(); clearTimeout(timer);
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
  });
  observer.observe(probe, { attributes: true });
  const start = performance.now();
  probe.click();
}));

async function measure(browser, width, plies) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 900, reducedMotion: 'reduce' });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.__interactionTasks = [];
      new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__interactionTasks.push({ start: entry.startTime, duration: entry.duration }); }).observe({ type: 'longtask', buffered: true });
      const observer = new MutationObserver(() => {
        if (document.querySelectorAll('.xiangqi-board .hitbox').length !== 90) return;
        observer.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => { window.__boardUsableMs = performance.now(); }));
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    const cycle = ['a0a1', 'a9a8', 'a1a0', 'a8a9'];
    await page.goto(base + (plies ? '?moves=' + Array.from({ length: plies }, (_, i) => cycle[i % 4]).join('+') : ''));
    await page.waitForFunction(() => Number.isFinite(window.__boardUsableMs));
    const usable = await page.evaluate(() => window.__boardUsableMs);
    await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.id = 'qa-latency-floor';
      probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
      probe.addEventListener('click', event => { event.stopPropagation(); probe.classList.toggle('on'); });
      document.body.append(probe);
    });
    const samples = [], floor = [];
    let heapBefore, started;
    for (let index = 0; index < 50; index++) {
      if (index >= 10) floor.push(await floorSample(page));
      if (index === 10) {
        await cdp.send('HeapProfiler.collectGarbage');
        heapBefore = (await cdp.send('Runtime.getHeapUsage')).usedSize;
        started = await page.evaluate(() => performance.now());
      }
      const elapsed = await page.evaluate(() => new Promise((resolve, reject) => {
        const board = document.querySelector('.xiangqi-board'), previous = Boolean(board.querySelector('.piece.selected'));
        const timer = setTimeout(() => { observer.disconnect(); reject(new Error('No visible input response')); }, 5000);
        const observer = new MutationObserver(() => {
          if (Boolean(board.querySelector('.piece.selected')) === previous) return;
          observer.disconnect(); clearTimeout(timer);
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
        });
        observer.observe(board, { attributes: true, subtree: true, childList: true });
        const start = performance.now();
        board.querySelector('.hitbox[data-file="0"][data-rank="0"]').click();
      }));
      assert.equal(await page.locator('.piece.selected').count(), index % 2 === 0 ? 1 : 0);
      if (index >= 10) samples.push(elapsed);
    }
    const navigation = [], navigationFloor = [];
    if (plies) for (let index = 0; index < 30; index++) {
      if (index >= 10) navigationFloor.push(await floorSample(page));
      const elapsed = await page.evaluate(() => new Promise((resolve, reject) => {
        const fen = document.querySelector('.bottombar-fen');
        const before = fen.getAttribute('title');
        const button = [...document.querySelectorAll('button[aria-label="Go to previous move"]')].find(button => button.offsetParent !== null);
        const timer = setTimeout(() => { observer.disconnect(); reject(new Error('No navigation response')); }, 5000);
        const observer = new MutationObserver(() => {
          const after = fen.getAttribute('title');
          if (!after || after === before) return;
          clearTimeout(timer); observer.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
        });
        observer.observe(document.body, { attributes: true, subtree: true, childList: true });
        const start = performance.now(); button.click();
      }));
      assert.match(await page.locator('.wc-meta').innerText(), new RegExp(`${plies - index - 1}\\s*/\\s*${plies}`));
      if (index >= 10) navigation.push(elapsed);
    }
    const finished = await page.evaluate(() => performance.now());
    await cdp.send('HeapProfiler.collectGarbage');
    const heapGrowth = (await cdp.send('Runtime.getHeapUsage')).usedSize - heapBefore;
    const tasks = await page.evaluate(({ started, finished }) => window.__interactionTasks.filter(entry => entry.start >= started && entry.start <= finished).map(entry => entry.duration), { started, finished });
    assert.ok(heapGrowth < 8 * 1024 * 1024, `Repeated input retained ${(heapGrowth / 1024 / 1024).toFixed(1)}MB`);
    assert.deepEqual(errors, []);
    return {
      boardUsableMs: usable,
      medianInputToPaintMs: percentile(samples, .5),
      p95InputToPaintMs: percentile(samples, .95),
      p95InputFloorMs: percentile(floor, .95),
      ...(navigation.length ? { p95NavigationToPaintMs: percentile(navigation, .95), p95NavigationFloorMs: percentile(navigationFloor, .95) } : {}),
      longestInteractionTaskMs: Math.max(0, ...tasks),
      retainedHeapGrowthBytes: heapGrowth,
      samples: samples.length,
    };
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 390]) for (const plies of [0, 1024]) {
      // Each: label, and the limit for one attempt's reading.
      const budgets = {
        boardUsableMs: ['Board usable', () => plies ? 3000 : 1500],
        p95InputToPaintMs: ['Input-to-paint p95', reading => interactionBudget(reading.p95InputFloorMs)],
        ...(plies ? { p95NavigationToPaintMs: ['Navigation-to-paint p95', reading => interactionBudget(reading.p95NavigationFloorMs)] } : {}),
        longestInteractionTaskMs: ['Interaction main-thread task', () => 100],
      };
      const passed = {};
      const attempts = [];
      while (attempts.length < MAX_ATTEMPTS && Object.keys(budgets).some(key => !passed[key])) {
        const reading = await measure(browser, width, plies);
        attempts.push(reading);
        const over = [];
        for (const [key, [label, limit]] of Object.entries(budgets)) {
          if (reading[key] < limit(reading)) passed[key] = reading;
          else over.push(`${label} ${reading[key].toFixed(1)}ms (limit ${limit(reading).toFixed(1)}ms)`);
        }
        if (over.length) console.log(`${width}px/${plies} plies attempt ${attempts.length}/${MAX_ATTEMPTS} over budget, load ${os.loadavg()[0].toFixed(1)} on ${os.cpus().length} CPUs: ${over.join(', ')}`);
      }
      for (const [key, [label, limit]] of Object.entries(budgets)) {
        assert.ok(passed[key], `${width}px/${plies} plies: ${label} over budget in all ${attempts.length} attempts: ${JSON.stringify(attempts.map(reading => ({ ms: +reading[key].toFixed(1), limit: +limit(reading).toFixed(1) })))}`);
      }
      const round = value => +value.toFixed(1);
      console.log(JSON.stringify({ width, plies, cpuThrottle: 4, attempts: attempts.length,
        boardUsableMs: Math.round(passed.boardUsableMs.boardUsableMs), samples: passed.p95InputToPaintMs.samples,
        medianInputToPaintMs: round(passed.p95InputToPaintMs.medianInputToPaintMs), p95InputToPaintMs: round(passed.p95InputToPaintMs.p95InputToPaintMs),
        p95InputFloorMs: round(passed.p95InputToPaintMs.p95InputFloorMs),
        ...(plies ? { p95NavigationToPaintMs: round(passed.p95NavigationToPaintMs.p95NavigationToPaintMs), p95NavigationFloorMs: round(passed.p95NavigationToPaintMs.p95NavigationFloorMs) } : {}),
        longestInteractionTaskMs: passed.longestInteractionTaskMs.longestInteractionTaskMs,
        retainedHeapGrowthBytes: Math.max(...attempts.map(reading => reading.retainedHeapGrowthBytes)) }));
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
