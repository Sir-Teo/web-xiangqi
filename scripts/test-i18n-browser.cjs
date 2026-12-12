/**
 * Languages: the browser's language picks the first one, Settings changes it,
 * the choice survives a reload, and English readers see no change at all.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-i18n-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';

async function openIn(browser, locale, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ locale, viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  return { context, page, errors };
}

const modePills = (page) => page.locator('.top-mode-pills').innerText();

(async () => {
  const browser = await browserType.launch();
  try {
    {
      const { context, page, errors } = await openIn(browser, 'en-US');
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
      assert.match(await modePills(page), /Play\s*Analysis/);
      assert.equal(await page.getByTestId('left-panel-tab-train').innerText(), 'Train');
      assert.deepEqual(errors, []);
      await context.close();
    }

    {
      const { context, page, errors } = await openIn(browser, 'zh-TW');
      await page.waitForFunction(() => document.documentElement.lang === 'zh-Hant');
      await page.getByText('對弈', { exact: true }).waitFor();
      assert.equal(await page.getByTestId('left-panel-tab-train').innerText(), '訓練');
      // Chinese readers start with Chinese notation.
      // Square labels are translated too, with a Chinese comma.
      await page.locator('button[aria-label^="h2，"]').first().click();
      await page.locator('button[aria-label^="e2，"]').first().click();
      await page.getByText('炮二平五').first().waitFor();

      // Settings: the picker is labelled in English too, and the choice sticks.
      await page.getByRole('button', { name: '開啟設定' }).click();
      const picker = page.getByTestId('settings-language');
      assert.match(await page.locator('label[for="settings-language"]').innerText(), /語言 · Language/i);
      // The translations are machine-drafted, and the picker and its hint say so.
      assert.deepEqual(await picker.locator('option').allInnerTexts(), ['English', '简体中文（草稿）', '繁體中文（草稿）', 'Tiếng Việt (bản nháp)']);
      const hint = page.getByTestId('settings-language-hint');
      assert.match(await hint.innerText(), /機器起草/);
      assert.equal(await hint.getByRole('link').getAttribute('href'), 'https://github.com/Sir-Teo/web-xiangqi/issues');
      await picker.selectOption('vi');
      await page.waitForFunction(() => document.documentElement.lang === 'vi');
      assert.equal(await page.locator('#settings-dialog h2').innerText(), 'Cài đặt');
      await page.reload();
      await page.waitForFunction(() => document.documentElement.lang === 'vi');
      assert.match(await modePills(page), /Chơi\s*Phân tích/);
      assert.deepEqual(errors, []);
      await context.close();
    }

    {
      const { context, page, errors } = await openIn(browser, 'zh-CN', { width: 390, height: 844 });
      await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans');
      await page.getByTestId('mobile-view-analysis').click();
      const tabs = page.locator('.mobile-analysis-tabs .mobile-tab-btn');
      const tops = await tabs.evaluateAll((nodes) => [...new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top)))]);
      assert.equal(tops.length, 1, 'The analysis tabs stay on one row in Chinese');
      assert.equal(await page.getByTestId('mobile-analysis-tab-train').innerText(), '训练');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS: the browser language picks the UI language, Settings changes it, and it survives a reload');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
