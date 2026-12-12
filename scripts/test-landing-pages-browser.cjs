"use strict";

/**
 * The language pages (public/zh/, zh-hant/, vi/): each renders as itself with no errors, links
 * to the others, and its button opens the app in its language for a first visit; a reader who
 * chose a language in Settings keeps it.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-landing-pages-browser.cjs
 */
const assert = require("node:assert/strict");
const { browserType } = require("./qa-browser.cjs");

const base = process.env.XIANGQI_QA_URL || "http://127.0.0.1:5173/web-xiangqi/";
const PAGES = [
  { folder: "zh/", lang: "zh-Hans", open: "打开棋盘", train: "训练" },
  { folder: "zh-hant/", lang: "zh-Hant", open: "開啟棋盤", train: "訓練" },
  { folder: "vi/", lang: "vi", open: "Mở bàn cờ", train: "Luyện" },
];

async function fresh(browser, viewport = { width: 1280, height: 900 }) {
  // An English browser, so only the page's link can choose the language.
  const context = await browser.newContext({ locale: "en-US", viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  return { context, page, errors };
}

(async () => {
  const browser = await browserType.launch();
  const passed = [];
  try {
    for (const { folder, lang, open, train } of PAGES) {
      const { context, page, errors } = await fresh(browser, { width: 390, height: 844 });
      await page.goto(`${base}${folder}`);
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      assert.equal(await page.locator("h1").count(), 1);
      // Fits a phone: nothing wider than the screen.
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${folder} is wider than a phone`);
      for (const other of PAGES) {
        const link = page.locator(`nav.languages a[href="../${other.folder}"]`);
        assert.equal(await link.count(), 1, `${folder} does not link to ${other.folder}`);
        assert.equal(await link.getAttribute("aria-current"), other.folder === folder ? "page" : null);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("link", { name: open, exact: true }).click();
      await page.waitForURL((url) => url.href === base, { timeout: 15000 });
      await page.waitForFunction((lang) => document.documentElement.lang === lang, lang, { timeout: 15000 });
      assert.equal(await page.getByTestId("left-panel-tab-train").innerText(), train);
      // Chosen now: a reload keeps it without the parameter.
      await page.reload();
      await page.waitForFunction((lang) => document.documentElement.lang === lang, lang, { timeout: 15000 });
      assert.deepEqual(errors, [], `${folder}: ${errors.join("; ")}`);
      await context.close();
      passed.push(`${folder} renders as ${lang} and opens the app in ${lang}`);
    }

    {
      // A reader who chose English in Settings keeps English after following a link.
      const { context, page, errors } = await fresh(browser);
      await page.addInitScript(() => {
        if (!localStorage.getItem("xiangqi:preferences:v1")) localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({ locale: "en" }));
      });
      await page.goto(`${base}?lang=zh-Hans&moves=h2e2`);
      await page.waitForFunction(() => / b - - 1 1$/.test(document.querySelector(".bottombar-fen")?.title || ""));
      assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
      assert.equal(new URL(page.url()).searchParams.get("lang"), null);
      assert.equal(new URL(page.url()).searchParams.get("moves"), "h2e2");
      assert.equal(await page.getByTestId("left-panel-tab-train").innerText(), "Train");
      assert.deepEqual(errors, []);
      await context.close();
      passed.push("a language chosen in Settings is kept, and the rest of the link still opens");
    }
  } finally {
    await browser.close();
  }
  for (const line of passed) console.log(`PASS: ${line}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
