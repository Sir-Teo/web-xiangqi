/**
 * The first screen holds still and its text stays apart: a new phone visitor's board does not
 * move while the first-move guide loads, and the cards under the desktop board never print over
 * one another or change the dock's height when the opening is named.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-first-screen-layout-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const MAX_SHIFT = 0.05;
const OPENING = 'h2e2+h9g7+h0g2+i9h9+i0h0+b9c7+h0h6+c6c5+b0c2+c9e7';

/** Runs of text in the dock that share a line and overlap. */
const overlaps = () => {
  const runs = [...document.querySelectorAll('.position-dock > *')].flatMap((card) => [...card.children].map((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    // What a clipping box hides is not printed.
    const right = [node, card].reduce((edge, box) => getComputedStyle(box).overflowX === 'visible' ? edge : Math.min(edge, box.getBoundingClientRect().right), text.right);
    return { text: node.textContent, left: text.left, right, top: text.top, bottom: text.bottom };
  })).filter((run) => run.right > run.left);
  return runs.flatMap((a) => runs.filter((b) => a !== b && a.left <= b.left && a.right > b.left + 0.5 && a.top < b.bottom - 2 && b.top < a.bottom - 2)
    .map((b) => `${a.text} | ${b.text}`));
};

(async () => {
  const browser = await browserType.launch();
  try {
    if (browserType.name() === 'chromium') for (const [width, height] of [[390, 844], [360, 640]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.__shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shift += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(base);
      await page.getByTestId('beginner-guide').waitFor();
      await page.waitForTimeout(1500);
      const shift = await page.evaluate(() => window.__shift);
      assert.ok(shift < MAX_SHIFT, `${width}x${height}: the first screen moved by ${shift.toFixed(3)}`);
      await context.close();
    }
    for (const width of [1024, 1280, 1440, 1920]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript(() => localStorage.setItem('xiangqi:beginner-guide-dismissed:v1', 'true'));
      await page.goto(base);
      const dock = page.locator('.position-dock');
      await dock.waitFor();
      const before = (await dock.boundingBox()).height;
      await page.goto(`${base}?moves=${OPENING}`);
      await page.locator('.position-stat-opening').waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.deepEqual(await page.evaluate(overlaps), [], `${width}: the dock's text overlaps`);
      assert.equal((await dock.boundingBox()).height, before, `${width}: naming the opening changed the dock's height`);
      await page.close();
    }
    console.log(`${browserType.name()}: the first screen holds still and the dock's text stays apart`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
