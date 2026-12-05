#!/usr/bin/env node
"use strict";

/**
 * The built app, opened again with no network.
 *
 * Serves `dist` the way GitHub Pages does -- static files, validators, no
 * COOP/COEP -- so `coi-sw.js` installs, as it does for real visitors. One
 * visit with the network starts the engine, which leaves the engine files in
 * the wrapper's cache and the app shell in the worker's offline cache. Then
 * the browser goes offline and reloads: the board has to paint, and the
 * engine has to reach "Engine ready" from what was kept.
 *
 *   npm run build:react && node scripts/test-offline-browser.cjs
 */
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

function serve() {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(String(req.url).split("?")[0]).replace(/^\/web-xiangqi\/?/, "") || "index.html";
    if (rel.endsWith("/")) rel += "index.html";
    let file = path.join(DIST, rel);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
    const stat = fs.statSync(file);
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag });
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "max-age=600",
      ETag: etag,
      "Content-Length": stat.size,
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(PORT, "127.0.0.1", () => resolve(server)));
}

(async () => {
  if (!fs.existsSync(path.join(DIST, "index.html"))) throw new Error("dist/ is missing: run npm run build:react first.");
  const server = await serve();
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(URL, { waitUntil: "domcontentloaded" });
    // The worker installs, takes control and reloads the page once.
    await page.waitForFunction(() => window.crossOriginIsolated === true, null, { timeout: 30000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("start-engine-analysis").click();
    await page.waitForFunction(() => /Engine ready/.test(document.body.innerText), null, { timeout: 120000 });
    // Let the worker finish writing what it is keeping.
    await page.waitForTimeout(1500);

    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    assert.equal(await page.evaluate(() => navigator.onLine), false, "The page believes it is offline");
    await page.getByTestId("start-engine-analysis").click();
    await page.waitForFunction(() => /Engine ready/.test(document.body.innerText), null, { timeout: 60000 });

    // A share link is the same page with a query: it opens offline too.
    await page.goto(`${URL}?fen=${encodeURIComponent("4k4/9/9/9/9/9/9/9/9/R2K5 w - - 0 1")}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    assert.deepEqual(errors, []);
    console.log("PASS: after one visit, the app and its engine open with no network");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
