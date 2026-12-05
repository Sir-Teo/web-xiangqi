/**
 * Themes: dark until the reader chooses otherwise, whatever the OS says; Light
 * sticks across a reload and is on the page before the first render; System
 * follows the OS while the page is open; and the light page keeps every
 * visible line of text at WCAG AA against what is behind it.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-theme-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);

async function openSettings(page) {
  await page.locator('button:has-text("Settings")').first().click();
  await page.getByTestId('settings-dialog').waitFor();
}

/** Text below 4.5:1 (3:1 when large) against its composited background. */
function lowContrastText() {
  const parse = (c) => { const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const backdrop = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
    }
    let acc = [255, 255, 255, 1];
    for (const c of layers.reverse()) acc = over(c, acc);
    return acc;
  };
  const failures = new Set();
  let checked = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el || el.closest('svg, .board-container, [aria-hidden="true"], :disabled')) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || +style.opacity < 0.5) continue;
    const bg = backdrop(el);
    const fg = over(parse(style.color), bg);
    const [a, b] = [lum(fg), lum(bg)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && +style.fontWeight >= 700);
    checked += 1;
    if (ratio < (large ? 3 : 4.5)) failures.add(`${el.className || el.tagName} "${node.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}:1`);
  }
  return { checked, failures: [...failures] };
}

(async () => {
  const browser = await browserType.launch();
  try {
    // A light OS does not switch the app: dark is the default look.
    {
      const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.goto(base);
      await page.getByTestId('left-panel-tab-train').waitFor();
      assert.equal(await theme(page), 'dark');
      await context.close();
    }

    const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    await openSettings(page);
    await page.getByTestId('settings-theme-light').click();
    assert.equal(await theme(page), 'light');
    assert.equal(await page.getByTestId('settings-theme-light').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('meta[name="color-scheme"]').getAttribute('content'), 'light');

    // Set before React renders, so no dark frame: checked at DOMContentLoaded.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => { window.__themeAtLoad = document.documentElement.dataset.theme; });
    });
    await page.reload();
    await page.getByTestId('left-panel-tab-train').waitFor();
    assert.equal(await page.evaluate(() => window.__themeAtLoad), 'light');

    const { checked, failures } = await page.evaluate(lowContrastText);
    assert.ok(checked > 60, `only ${checked} text nodes were checked`);
    assert.deepEqual(failures, [], 'light theme text below WCAG AA');

    await page.getByTestId('left-panel-tab-train').click();
    await page.getByTestId('train-panel').waitFor();
    assert.deepEqual((await page.evaluate(lowContrastText)).failures, [], 'Train tab text below WCAG AA');

    // System follows the OS, live.
    await openSettings(page);
    await page.getByTestId('settings-theme-system').click();
    assert.equal(await theme(page), 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');

    await page.getByTestId('settings-theme-dark').click();
    assert.equal(await theme(page), 'dark');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS theme browser checks');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
