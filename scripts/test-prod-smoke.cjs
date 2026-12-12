#!/usr/bin/env node
"use strict";

/**
 * Smoke test of the production build (needs `build:react`). Other browser suites use the dev
 * server. Checks the shell paints, the engine reaches `readyok` from `base`-relative URLs, and
 * nothing logs an error, under two configurations: `vite preview` (COOP/COEP) and a plain static
 * server like GitHub Pages, where coi-sw.js must supply isolation and the dashboard must report
 * the real variant/thread count. Not part of `verify` (needs a browser); run by `verify:local`.
 */

const path = require("node:path");
const { spawn } = require("node:child_process");
const fs = require("node:fs");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PROD_SMOKE_PORT || 8193);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const URL = `${ORIGIN}/web-xiangqi/`;
const PLAIN_PORT = Number(process.env.PROD_SMOKE_PLAIN_PORT || PORT + 1);
const PLAIN_URL = `http://127.0.0.1:${PLAIN_PORT}/web-xiangqi/`;
const READY_TIMEOUT_MS = Number(process.env.PROD_SMOKE_READY_TIMEOUT_MS || 120000);

/** Throws instead of process.exit() so `main`'s teardown runs and frees the port. */
function fail(message) {
  throw new Error(message);
}

/** CI makes vite colour its banner, which breaks matching `Local: http...`. */
function stripAnsi(text) {
  return String(text).replace(/\u001B\[[0-9;]*m/g, "");
}

async function waitForServer(stdoutRef, stderrRef, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (/Local:\s+http/.test(stripAnsi(stdoutRef.value))) return;
    if (/Port \d+ is already in use/.test(stderrRef.value)) {
      throw new Error(
        `port ${PORT} is already in use — a previous preview server is still running. ` +
        `Set PROD_SMOKE_PORT to use another.`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`preview server did not start in ${timeoutMs}ms:\n${stdoutRef.value}`);
}

/** Take the whole process group down, and wait for it to actually be gone. */
async function stopServer(server) {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); }
  const timer = setTimeout(() => {
    try { process.kill(-server.pid, "SIGKILL"); } catch { server.kill("SIGKILL"); }
  }, 4000);
  await exited;
  clearTimeout(timer);
}

/**
 * `dist` over HTTP with no COOP/COEP — GitHub Pages, as far as the browser is
 * concerned. In-process on purpose: a child would be another thing to leak.
 */
function startPlainServer(port) {
  const http = require("node:http");
  const TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml",
  };
  const root = path.join(ROOT, "dist");
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(String(req.url).split("?")[0]).replace(/^\/web-xiangqi\/?/, "") || "index.html";

    if (rel.endsWith("/")) rel += "index.html";
    let file = path.join(root, rel);
    // SPA fallback, and a guard against escaping dist.
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(root, "index.html");
    }

    // Validators, so the weights cache can revalidate as it does on Pages.
    const stat = fs.statSync(file);
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const name = path.basename(file);
    if (req.headers["if-none-match"] === etag) {
      server.transferred.push({ name, status: 304, bytes: 0 });
      res.writeHead(304, { ETag: etag, "Cache-Control": "max-age=600" });
      res.end();
      return;
    }
    server.transferred.push({ name, status: 200, bytes: stat.size });
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "max-age=600",
      ETag: etag,
      "Last-Modified": stat.mtime.toUTCString(),
      "Content-Length": stat.size,
    });
    fs.createReadStream(file).pipe(res);
  });
  // Bytes actually sent, to tell a working cache from a broken one.
  server.transferred = [];
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

/**
 * The 50MB weights are fetched once, not every visit. The small manifest is refreshed each
 * visit; unchanged hash-verified assets need no body request.
 */
async function checkWeightsAreCachedAcrossVisits(browser, server) {
  // One context: Cache Storage is per context, so the second load is a returning visitor.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    });

    const visit = async () => {
      const before = server.transferred.length;
      await page.goto(PLAIN_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.getByTestId("start-engine-analysis").click();
      await page.waitForFunction(
        () => /Engine ready/.test(document.body.innerText),
        null,
        { timeout: READY_TIMEOUT_MS }
      );
      await page.waitForTimeout(800);
      const transferred = server.transferred.slice(before);
      if (!transferred.some(entry => entry.name === 'engine-assets.json')) throw new Error('Engine startup did not refresh its asset manifest');
      return transferred.filter((entry) => entry.name === "pikafish.nnue");
    };

    const first = await visit();
    const second = await visit();

    const bytes = (entries) => entries.reduce((total, entry) => total + entry.bytes, 0);
    if (!first.length || bytes(first) === 0) {
      throw new Error(`weights: the first visit never fetched them (${JSON.stringify(first)})`);
    }
    // Hash-verified reuse via the manifest; unversioned weights revalidate via 304.
    if (bytes(second) !== 0 || second.some((entry) => entry.status !== 304)) {
      throw new Error(
        `weights: the second visit transferred ${bytes(second)} bytes (${JSON.stringify(second)}). ` +
        "Over 50MB is being re-sent on every visit -- see the hash-verified asset cache in templates/pikafish.js."
      );
    }
  } finally {
    await context.close().catch(() => {});
  }
}

/** The shell, the engine, and a clean console. Returns what the page reported. */
async function checkApp(target, url, label) {
  const page = await target.newPage({ viewport: { width: 1280, height: 900 } });
  const problems = [];
  const failedAssets = [];
  const requestNavigation = new WeakMap();
  let navigation = 0;
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigation += 1; });
  page.on("request", request => requestNavigation.set(request, navigation));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text().slice(0, 200)}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${String(error.message).slice(0, 200)}`));
  page.on("requestfailed", (request) => {
    // Only engine and bundle assets matter.
    if (/\.(js|css|wasm|nnue)(\?|$)/.test(request.url())) {
      failedAssets.push({ url: request.url(), error: request.failure()?.errorText, navigation: requestNavigation.get(request) });
    }
  });

  // Report a visible page: analysis pauses while hidden.
  await page.addInitScript(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });

  const startedAt = Date.now();
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || !response.ok()) fail(`${label}: GET ${url} returned ${response ? response.status() : "no response"}`);

  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const boardMs = Date.now() - startedAt;

  // Without isolation headers, coi-sw.js installs and reloads once; let that settle.
  await page.waitForTimeout(1500);
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const fresh = page.getByRole("button", { name: /start fresh/i });
  if (await fresh.count()) await fresh.first().click().catch(() => {});

  await page.getByTestId("start-engine-analysis").click();
  await page.waitForFunction(
    () => /Engine ready/.test(document.body.innerText),
    null,
    { timeout: READY_TIMEOUT_MS }
  );
  const readyMs = Date.now() - startedAt;

  // The board is only useful if it drew all ninety points.
  const squares = await page.evaluate(() => document.querySelectorAll("[data-file][data-rank]").length);
  if (squares < 90) fail(`${label}: board rendered ${squares} squares, expected at least 90`);

  // The thread count is on the Engine tab.
  await page.locator("button:visible", { hasText: /^Engine$/ }).first().click().catch(() => {});
  await page.waitForSelector(".engine-dashboard", { timeout: 15000 }).catch(() => {});

  const reported = await page.evaluate(() => {
    const dashboard = document.querySelector(".engine-dashboard");
    const text = dashboard ? dashboard.textContent : "";
    const core = text.match(/threaded-simd|single-simd|threaded|single/);
    const threads = text.match(/(\d+)T/);
    return {
      isolated: crossOriginIsolated,
      sawDashboard: Boolean(dashboard),
      variant: core ? core[0] : null,
      threads: threads ? Number(threads[1]) : null,
    };
  });
  if (!reported.sawDashboard) fail(`${label}: the engine dashboard never rendered, so nothing about the engine was checked`);

  for (const asset of failedAssets) {
    // The worker's reload aborts the previous document's requests; only the final document counts.
    if (asset.error === "net::ERR_ABORTED" && asset.navigation < navigation) continue;
    problems.push(`request failed: ${asset.url} (${asset.error})`);
  }
  if (problems.length) fail(`${label}: the built app reported:\n  - ${problems.join("\n  - ")}`);
  await page.close();
  return { boardMs, readyMs, squares, ...reported };
}

async function main() {
  const stdout = { value: "" };
  const stderr = { value: "" };
  let server;
  let browser;
  let plain;
  try {
    for (const required of ["dist/index.html", "dist/pikafish.js", "dist/pikafish.nnue"]) {
      if (!fs.existsSync(path.join(ROOT, required))) {
        fail(`${required} is missing. Run \`npm run build:react\` (and \`npm run build\`) first.`);
      }
    }

    const playwright = require("playwright");
    const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
    // Own process group so teardown kills the whole tree and frees the port.
    server = spawn(
      process.execPath,
      [viteBin, "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
      { cwd: ROOT, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"], detached: true }
    );
    server.stdout.on("data", (chunk) => { stdout.value += String(chunk); });
    server.stderr.on("data", (chunk) => { stderr.value += String(chunk); });

    await waitForServer(stdout, stderr, 30000);

    browser = await playwright.chromium.launch({ headless: true, args: ["--no-sandbox"] });

    // 1. Isolated, as `vite preview` serves it: the threaded core.
    const isolated = await checkApp(browser, URL, "isolated");
    if (!isolated.isolated) {
      fail("the preview server did not send COOP/COEP, so the isolated pass tested nothing");
    }

    // 2. Served like GitHub Pages: no isolation headers, so coi-sw.js must add them.
    plain = await startPlainServer(PLAIN_PORT);
    const pages = await checkApp(browser, PLAIN_URL, "pages");

    if (!pages.isolated) {
      fail(
        "pages: the page never became cross-origin isolated, so coi-sw.js did not take effect. " +
        "Without it the deployed app runs the single-threaded core at about an eighth of the " +
        "nodes per second — see public/coi-sw.js and the registration in index.html."
      );
    }
    // Compare with the isolated host rather than a named core: core choice depends on the machine.
    if (pages.variant !== isolated.variant || pages.threads !== isolated.threads) {
      fail(
        `pages: with coi-sw.js the app got "${pages.variant}" / ${pages.threads}T, but an ` +
        `isolated host gives "${isolated.variant}" / ${isolated.threads}T. The worker is ` +
        `supposed to make those identical.`
      );
    }

    // The dashboard must agree with what the page actually got.
    for (const [label, result] of [["isolated", isolated], ["pages", pages]]) {
      if (/^threaded/.test(String(result.variant)) !== result.threads > 1) {
        fail(
          `${label}: the dashboard reports "${result.variant}" and ${result.threads} threads, ` +
          `which cannot both be true — see detectThreadSupport in analysisProfile.ts`
        );
      }
    }

    await checkWeightsAreCachedAcrossVisits(browser, plain);

    console.log(
      `Production smoke passed:\n` +
      `  isolated: ${isolated.variant}, ${isolated.threads}T, board ${isolated.boardMs}ms, ready ${isolated.readyMs}ms\n` +
      `  pages (no COOP/COEP, isolated by coi-sw.js): ${pages.variant}, ${pages.threads}T, board ${pages.boardMs}ms, ready ${pages.readyMs}ms`
    );
  } catch (error) {
    console.error(`Production smoke failed: ${error && error.message ? error.message : error}`);
    if (error && error.stack && !/^Production smoke/.test(String(error.message))) console.error(error.stack);
    if (stdout.value.trim()) console.error(`Server stdout:\n${stdout.value}`);
    if (stderr.value.trim()) console.error(`Server stderr:\n${stderr.value}`);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (plain) await new Promise((resolve) => plain.close(resolve));
    if (server) await stopServer(server);
  }
}

main();
