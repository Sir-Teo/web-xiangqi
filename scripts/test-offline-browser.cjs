#!/usr/bin/env node
"use strict";

/**
 * The built app works offline, served like GitHub Pages (no COOP/COEP, so coi-sw.js installs and
 * the page reloads once into it):
 *
 * - After one visit online, the worker holds every file in build-files.json. Offline, the board
 *   paints, the engine reaches "Engine ready", every listed file is served, and every lazy panel,
 *   dialog and language opens, though most were never opened online.
 * - A new build is stored before its worker takes over, and the build before it is kept.
 * - When storing the build fails, the page is still isolated and the engine still starts.
 *
 *   npm run build:react && node scripts/test-offline-browser.cjs
 */
const { openTrainPage } = require("./train-page.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { browserType } = require("./qa-browser.cjs");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.OFFLINE_TEST_PORT || 8195);
const URL = `http://127.0.0.1:${PORT}/web-xiangqi/`;
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json",
};

/** What the server does differently in a scenario. */
const host = {
  /** Appended to the build id in coi-sw.js: a stand-in for a new deploy. */
  buildSuffix: "",
  /**
   * Answer 503 to the worker's own requests for assets/, so storing the build fails. Requests
   * the worker passes on for the page (a lazy chunk, the engine's code) name the page or a chunk
   * as their referrer and still load, as they would when only storing fails.
   */
  failWorkerAssetFetches: false,
};

function serve() {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(String(req.url).split("?")[0]).replace(/^\/web-xiangqi\/?/, "") || "index.html";
    if (rel.endsWith("/")) rel += "index.html";
    let file = path.join(DIST, rel);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
    // The worker's own fetches have no destination; the page's scripts and styles do.
    if (host.failWorkerAssetFetches && rel.startsWith("assets/") && req.headers["sec-fetch-dest"] === "empty"
      && /\/coi-sw\.js$/.test(String(req.headers.referer || ""))) {
      res.writeHead(503);
      res.end();
      return;
    }
    let body = fs.readFileSync(file);
    if (rel === "coi-sw.js" && host.buildSuffix) {
      body = Buffer.from(body.toString("utf8").replace(/"build":"([0-9a-f]+)"/, `"build":"$1${host.buildSuffix}"`));
    }
    const stat = fs.statSync(file);
    const etag = `"${body.length.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}${host.buildSuffix}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag });
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "max-age=600",
      ETag: etag,
      "Content-Length": body.length,
    });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(PORT, "127.0.0.1", () => resolve(server)));
}

function readBuildList() {
  const list = JSON.parse(fs.readFileSync(path.join(DIST, "build-files.json"), "utf8"));
  assert.ok(/^[0-9a-f]{16}$/.test(list.build), "build-files.json has no build id");
  assert.ok(list.files.includes("index.html") && list.files.some((file) => file.startsWith("assets/")), "build-files.json lists no page or assets");
  for (const file of list.files) {
    // The engine downloads only when analysis is asked for, never on install.
    assert.ok(!/^pikafish|^engine-assets\.json$|^coi-sw\.js$/.test(file), `${file} must not be precached`);
    assert.ok(fs.existsSync(path.join(DIST, file)), `build-files.json lists ${file}, which the build lacks`);
  }
  for (const file of fs.readdirSync(path.join(DIST, "assets"))) {
    assert.ok(list.files.includes(`assets/${file}`), `build-files.json leaves out assets/${file}`);
  }
  assert.ok(fs.readFileSync(path.join(DIST, "coi-sw.js"), "utf8").includes(`"build":"${list.build}"`), "dist/coi-sw.js does not carry the build list");
  return list;
}

/** The listed files missing from a build's cache, or null when the cache does not exist. */
function missingFromCache(page, cacheName, files) {
  return page.evaluate(async ({ cacheName, files }) => {
    if (!(await caches.has(cacheName))) return null;
    const cache = await caches.open(cacheName);
    const scope = new URL("./", location.href).href;
    const missing = [];
    for (const file of files) {
      if (!(await cache.match(file === "index.html" ? scope : new URL(file, scope).href, { ignoreVary: true }))) missing.push(file);
    }
    return missing;
  }, { cacheName, files });
}

async function waitForStoredBuild(page, cacheName, files) {
  const deadline = Date.now() + 30000;
  let missing = null;
  while (Date.now() < deadline) {
    missing = await missingFromCache(page, cacheName, files);
    if (missing && missing.length === 0) return;
    await page.waitForTimeout(250);
  }
  assert.fail(`the worker did not store the whole build in ${cacheName}; missing: ${JSON.stringify(missing)}`);
}

const buildCaches = (page) => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("web-xiangqi-build-")));

async function expectNoLoadFailure(page, what) {
  const failed = await page.getByText(/could not be loaded/i).count();
  assert.equal(failed, 0, `offline, ${what} could not be loaded`);
}

async function openFromCommands(page, title, testId) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search commands" }).fill(title);
  await page.keyboard.press("Enter");
  await page.getByTestId(testId).waitFor({ timeout: 10000 }).catch(() => assert.fail(`offline, "${title}" did not open`));
  await expectNoLoadFailure(page, title);
}

async function closeDialog(page, testId) {
  await page.keyboard.press("Escape");
  await page.getByTestId(testId).waitFor({ state: "hidden", timeout: 10000 });
}

/** Opens each part of the app that loads on demand; with the network down they come from the worker. */
async function openEveryLazyPart(page) {
  const opened = [];
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByTestId("command-palette-help").waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  opened.push("command palette");

  for (const [title, testId] of [
    ["Settings", "settings-dialog"],
    ["Import a game", "new-game-dialog"],
    ["Set up a position", "board-editor"],
    ["Learn the rules", "rule-lessons"],
  ]) {
    await openFromCommands(page, title, testId);
    await closeDialog(page, testId);
    opened.push(title);
  }

  // Each language's catalogue is its own chunk.
  await openFromCommands(page, "Settings", "settings-dialog");
  for (const language of ["zh-Hans", "zh-Hant", "vi", "en"]) {
    await page.getByTestId("settings-language").selectOption(language);
    await page.waitForFunction((lang) => document.documentElement.lang === lang, language, { timeout: 10000 })
      .catch(() => assert.fail(`offline, the ${language} catalogue did not load`));
    opened.push(language);
  }
  await closeDialog(page, "settings-dialog");

  for (const [tab, ready, label] of [
    ["left-panel-tab-library", ".lib-panel", "Library panel"],
    ["left-panel-tab-train", "[data-testid=train-panel]", "Train panel"],
    ["analysis-tab-engine", "[data-testid=deep-dive-btn]", "Engine panel"],
    ["analysis-tab-review", null, "Review panel"],
    ["left-panel-tab-graph", "[data-testid=graph-current-point]", "Graph"],
  ]) {
    await page.getByTestId(tab).click();
    if (ready) await page.locator(ready).first().waitFor({ timeout: 10000 }).catch(() => assert.fail(`offline, the ${label} did not open`));
    else await page.waitForFunction(() => !/Loading review/.test(document.body.innerText), null, { timeout: 10000 });
    await expectNoLoadFailure(page, label);
    opened.push(label);
  }

  // A classic endgame is a game against the engine, which shows the Play card.
  await page.getByTestId("left-panel-tab-train").click();
  await openTrainPage(page, "endgames");
  await page.locator("[data-testid^=train-endgame-]").first().click();
  await page.getByTestId("play-opponent-card").waitFor({ timeout: 10000 }).catch(() => assert.fail("offline, the Play card did not open"));
  await expectNoLoadFailure(page, "the Play card");
  opened.push("Play card");
  return opened;
}

async function visitThenGoOffline(browser, list) {
  const cacheName = `web-xiangqi-build-${list.build}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let offline = false;
  const loaded = { online: new Set(), offline: new Set() };
  page.on("requestfinished", (request) => {
    const match = /\/web-xiangqi\/(assets\/[^?#]+)/.exec(request.url());
    if (match) loaded[offline ? "offline" : "online"].add(match[1]);
  });
  let loads = 0;
  page.on("load", () => { loads += 1; });

  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    // The worker installs, takes control and reloads the page once.
    await page.waitForFunction(() => window.crossOriginIsolated === true, null, { timeout: 30000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("start-engine-analysis").click();
    await page.waitForFunction(() => /Engine ready/.test(document.body.innerText), null, { timeout: 120000 });
    await waitForStoredBuild(page, cacheName, list.files);
    console.log(`  online: isolated, engine ready, ${list.files.length} build files stored`);

    await context.setOffline(true);
    offline = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    assert.equal(await page.evaluate(() => navigator.onLine), false, "The page believes it is offline");
    assert.equal(await page.evaluate(() => window.crossOriginIsolated), true, "Offline, the cached page lost cross-origin isolation");
    await page.getByTestId("start-engine-analysis").click();
    await page.waitForFunction(() => /Engine ready/.test(document.body.innerText), null, { timeout: 60000 });

    const opened = await openEveryLazyPart(page);
    const neverOnline = [...loaded.offline].filter((file) => !loaded.online.has(file)).sort();
    assert.ok(neverOnline.length >= 4, `expected lazy chunks that were never loaded online to load offline; got ${JSON.stringify(neverOnline)}`);
    console.log(`  offline: engine ready; opened ${opened.join(", ")}`);
    console.log(`  offline: ${neverOnline.length} files never loaded online came from the worker: ${neverOnline.map((file) => file.replace(/^assets\//, "")).join(", ")}`);

    const unserved = await page.evaluate(async (files) => {
      const scope = new URL("./", location.href).href;
      const failed = [];
      for (const file of files) {
        try {
          const response = await fetch(file === "index.html" ? scope : new URL(file, scope).href);
          if (response.status !== 200) failed.push(`${file} ${response.status}`);
        } catch (error) { failed.push(`${file} ${error.message}`); }
      }
      return failed;
    }, list.files);
    assert.deepEqual(unserved, [], "offline, the worker did not serve every file of the build");
    console.log(`  offline: all ${list.files.length} files of the build served`);

    // A share link is the same page with a query: it opens offline too.
    await page.goto(`${URL}?fen=${encodeURIComponent("4k4/9/9/9/9/9/9/9/9/R2K5 w - - 0 1")}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    // The language pages are pages of their own, not the app under another address.
    const landing = [];
    for (const [folder, lang] of [["zh/", "zh-Hans"], ["zh-hant/", "zh-Hant"], ["vi/", "vi"]]) {
      if (!list.files.includes(`${folder}index.html`)) continue;
      await page.goto(`${URL}${folder}`, { waitUntil: "domcontentloaded" });
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang, `offline, ${folder} did not open its own page`);
      assert.equal(await page.locator(".xiangqi-board").count(), 0);
      landing.push(folder);
    }
    if (landing.length) console.log(`  offline: the language pages ${landing.join(", ")} open as themselves`);
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await context.setOffline(false);
    offline = false;

    // A new deploy: the worker script changes, the new build is stored before it takes over,
    // and the build before it is kept for tabs still running it.
    loads = 0;
    for (const suffix of ["0", "1"]) {
      host.buildSuffix = suffix;
      await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
      await waitForStoredBuild(page, `${cacheName}${suffix}`, list.files);
      await page.waitForFunction(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return !registration.installing && !registration.waiting;
      }, null, { timeout: 30000 });
    }
    const kept = await buildCaches(page);
    assert.deepEqual(kept.sort(), [`${cacheName}0`, `${cacheName}1`], `after two deploys the worker should keep the last two builds, not ${JSON.stringify(kept)}`);
    assert.equal(loads, 0, "an update of the worker reloaded an isolated page");
    assert.equal(await page.evaluate(() => window.crossOriginIsolated), true);
    console.log("  update: each new build stored before taking over; the build before it kept, older ones dropped; no reload");

    assert.deepEqual(errors, []);
  } finally {
    host.buildSuffix = "";
    await context.close();
  }
}

/** A failure to store the build must not cost the page its isolation or its engine. */
async function failToStoreTheBuild(browser, list) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  host.failWorkerAssetFetches = true;
  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.crossOriginIsolated === true, null, { timeout: 30000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("start-engine-analysis").click();
    await page.waitForFunction(() => /Engine ready/.test(document.body.innerText), null, { timeout: 120000 });
    const missing = await missingFromCache(page, `web-xiangqi-build-${list.build}`, list.files);
    assert.ok(missing === null || missing.length > 0, "the worker stored assets the host refused to send it");
    assert.deepEqual(errors, []);
    console.log(`  failed precache: still isolated and the engine is ready (${missing === null ? "no cache" : `${missing.length} files missing`})`);
  } finally {
    host.failWorkerAssetFetches = false;
    await context.close();
  }
}

(async () => {
  if (!fs.existsSync(path.join(DIST, "index.html"))) throw new Error("dist/ is missing: run npm run build:react first.");
  const list = readBuildList();
  const server = await serve();
  const browser = await browserType.launch();
  try {
    await visitThenGoOffline(browser, list);
    await failToStoreTheBuild(browser, list);
    console.log("PASS: after one visit, the app, its engine and every lazy part open with no network");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
