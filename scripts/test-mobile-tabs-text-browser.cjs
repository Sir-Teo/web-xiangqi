const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:8196/web-xiangqi/';
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
// Twelve saved mistakes due now, so the Train tab carries its widest usual count.
const DUE = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({
  fen: START, side: 'red', bestMove: `${'abcdefghi'[i % 9]}0${'abcdefghi'[i % 9]}${1 + Math.floor(i / 9)}`, playedMove: 'h2e2',
  quality: 'mistake', evalBefore: 20, source: '', addedAt: Date.now() - 86400000, box: 1, dueAt: Date.now() - 1000, reps: 0, lapses: 0,
})));
(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [320, 390, 844]) {
      const page = await browser.newPage({ viewport: { width, height: width === 844 ? 390 : 640 }, hasTouch: true, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.route('**/pikafish.js', route => route.fulfill({ contentType: 'application/javascript', body: `
          window.Pikafish = function() {};
          window.Pikafish.createWorkerEngine = async () => {
            const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
            return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
              if (command === 'uci') queueMicrotask(() => emit('uciok'));
              if (command === 'isready') queueMicrotask(() => emit('readyok'));
              if (command.startsWith('go ') || command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
            } };
          };` }));
        await page.addInitScript(value => localStorage.setItem('xiangqi:mistake-queue:v1', value), DUE);
        await page.goto(base); await page.getByTestId('mobile-view-analysis').click();
        for (const fontSize of [16, 20, 32]) {
          await page.evaluate(fontSize => document.documentElement.style.fontSize = `${fontSize}px`, fontSize);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const geometry = await page.locator('.mobile-analysis-tabs').evaluate(strip => {
            const box = node => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height }; };
            return { strip: box(strip), tabs: [...strip.querySelectorAll('[role="tab"]')].map(button => {
              const text = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
              const range = document.createRange(); range.selectNodeContents(text);
              const icon = button.querySelector('svg'); const count = button.querySelector('.tab-count');
              return { label: button.textContent.trim(), button: box(button), text: box(range),
                // Under 360px the icons go so six labels fit (App.css); a hidden icon has no box.
                icon: icon.getClientRects().length ? box(icon) : null, count: count ? box(count) : null };
            }) };
          });
          assert.equal(geometry.tabs.at(-1).label, 'Graph');
          // The main bar holds four, Train with its count.
          const bar = await page.locator('.mobile-tab-bar').evaluate(nav => [...nav.querySelectorAll('button')].map(button => {
            const outer = button.getBoundingClientRect();
            const parts = [...button.childNodes].filter(node => !node.classList?.contains('sr-only')).map(node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); }).filter(box => box.width);
            const inner = { left: Math.min(...parts.map(box => box.left)), right: Math.max(...parts.map(box => box.right)), top: Math.min(...parts.map(box => box.top)), bottom: Math.max(...parts.map(box => box.bottom)) };
            return { label: button.textContent.trim(), height: outer.height, contained: inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 };
          }));
          assert.equal(bar.length, 4);
          assert.equal(bar.at(-1).label, 'Library');
          assert.equal(bar.at(-2).label, 'Train12', 'The Train tab counts the due mistakes');
          for (const { label, height, contained } of bar) assert.ok(height >= 44 && contained, `${width}px ${fontSize}px text: ${label} does not fit the main bar: ${JSON.stringify(bar)}`);
          for (const { label, button, text, icon, count } of geometry.tabs) {
            assert.ok(button.height >= 44, `${label} target too short`);
            assert.equal(icon === null, width < 360, `${label}'s icon should show from 360px and hide below it`);
            for (const contents of [text, icon, count].filter(Boolean)) assert.ok(contents.left >= button.left - 1 && contents.right <= button.right + 1 && contents.top >= button.top - 1 && contents.bottom <= button.bottom + 1,
              `${width}px ${fontSize}px text: ${label} spills outside its button: ${JSON.stringify(geometry)}`);
            assert.ok(button.top >= geometry.strip.top && button.bottom <= geometry.strip.bottom + 1);
          }
          if (fontSize === 16) assert.equal(new Set(geometry.tabs.map(tab => Math.round(tab.button.top))).size, 1, 'Normal text should retain the compact single row');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          for (const id of ['moves', 'review', 'engine', 'graph']) {
            const tab = page.getByTestId(`mobile-analysis-tab-${id}`);
            await tab.tap();
            assert.equal(await tab.getAttribute('aria-selected'), 'true');
            assert.equal(await page.locator('#' + await tab.getAttribute('aria-controls')).isVisible(), true);
          }
          await page.getByTestId('mobile-analysis-tab-graph').focus();
          await page.keyboard.press('ArrowLeft');
          assert.equal(await page.getByTestId('mobile-analysis-tab-engine').getAttribute('aria-selected'), 'true');
          await page.keyboard.press('Home');
          assert.equal(await page.getByTestId('mobile-analysis-tab-moves').getAttribute('aria-selected'), 'true');
          await page.keyboard.press('End');
          assert.equal(await page.getByTestId('mobile-analysis-tab-graph').getAttribute('aria-selected'), 'true');
          // Train is a page of its own; Analysis goes back to the tab last open there.
          await page.getByTestId('mobile-view-train').tap();
          assert.equal(await page.locator('.mobile-analysis-tabs').count(), 0);
          await page.getByTestId('train-panel').waitFor();
          assert.equal(await page.locator('.mobile-tab-bar [aria-current="page"]').getAttribute('data-testid'), 'mobile-view-train');
          await page.getByTestId('mobile-view-analysis').tap();
          assert.equal(await page.getByTestId('mobile-analysis-tab-graph').getAttribute('aria-selected'), 'true');
          await page.getByTestId('mobile-analysis-tab-moves').tap();
          if (fontSize === 32) await page.screenshot({ path: `/tmp/xiangqi-mobile-tabs-text-${browserType.name()}-${width}.png` });
        }
        assert.deepEqual(errors, []);
        console.log(`${browserType.name()} ${width}px: 100/125/200% text, contained labels/icons/due count, 44px targets, touch activation, controlled panels and keyboard navigation passed`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
