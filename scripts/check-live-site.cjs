#!/usr/bin/env node
"use strict";

/**
 * Is the live site serving a whole build? Run daily and after each deploy (.github/workflows/live-site.yml).
 * Fails when the page, a file it references, an engine file listed in engine-assets.json (or its
 * size), coi-sw.js, a file in build-files.json or a language page (zh/, zh-hant/, vi/) is missing
 * or wrong, or when the page does not boot in Chromium, become cross-origin isolated, or stay free
 * of console errors.
 *
 *   node scripts/check-live-site.cjs [https://teozeng.dev/web-xiangqi/] [--attempts 3] [--interval 30]
 *
 * Every request carries a query string of its own so the CDN's ten-minute cache cannot answer for
 * the origin; a failing check is tried again, since a deploy takes a minute to reach every edge.
 * Locally behind a proxy, run Node with NODE_USE_ENV_PROXY=1; Chromium is given HTTPS_PROXY.
 */
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { parseArgs } = require("node:util");

const DEFAULT_SITE = "https://teozeng.dev/web-xiangqi/";
/** Engine files at most this large are hashed as well as sized; the weights are only sized. */
const HASH_LIMIT = 5 * 1024 * 1024;
const TYPES = { ".js": /javascript/, ".css": /^text\/css/, ".wasm": /^application\/wasm/, ".json": /json/, ".html": /^text\/html/ };

const describe = (error) => (error instanceof Error ? error.message : String(error));
const extension = (path) => (/\.[a-z0-9]+$/i.exec(path) || [""])[0].toLowerCase();

async function checkFiles(base, nonce) {
  const problems = [];
  const warnings = [];
  const at = (path) => {
    const url = new URL(path, base);
    url.searchParams.set("live-check", nonce);
    return url.href;
  };
  const request = async (path, init = {}) => {
    try {
      return await fetch(at(path), { cache: "no-store", redirect: "follow", ...init });
    } catch (error) {
      problems.push(`${path || "the page"} could not be fetched: ${describe(error)}`);
      return null;
    }
  };
  const expectOk = (path, response, type = TYPES[extension(path)]) => {
    if (!response) return false;
    if (response.status !== 200) {
      problems.push(`${path || "the page"} answers ${response.status}`);
      return false;
    }
    const contentType = response.headers.get("content-type") || "";
    if (type && !type.test(contentType)) {
      problems.push(`${path || "the page"} is served as "${contentType || "no type"}"`);
      return false;
    }
    return true;
  };
  /** The size of a file without downloading it: HEAD without compression, else a one-byte range. */
  const sizeOf = async (path) => {
    const head = await request(path, { method: "HEAD", headers: { "Accept-Encoding": "identity" } });
    if (!expectOk(path, head)) return null;
    const length = head.headers.get("content-length");
    if (length !== null && !head.headers.get("content-encoding")) return Number(length);
    const range = await request(path, { headers: { Range: "bytes=0-0", "Accept-Encoding": "identity" } });
    const total = range && /\/(\d+)$/.exec(range.headers.get("content-range") || "");
    if (range) await range.body?.cancel();
    return total ? Number(total[1]) : null;
  };

  const page = await request("");
  if (!expectOk("", page, TYPES[".html"])) return { problems, warnings, assets: [] };
  const html = await page.text();
  if (!html.includes('<div id="root">')) problems.push('the page is not the app: it has no <div id="root">');
  // Every local file the page names: scripts, styles, preloads, the manifest and icons.
  const referenced = [...new Set([...html.matchAll(/\s(?:src|href)="([^"#]+)"/g)]
    .map((match) => new URL(match[1], base))
    .filter((url) => url.origin === new URL(base).origin && url.pathname.startsWith(new URL(base).pathname) && url.href !== base)
    .map((url) => url.pathname.slice(new URL(base).pathname.length)))];
  if (!referenced.some((path) => /^assets\/.+\.js$/.test(path))) problems.push("the page loads no script from assets/");
  for (const [path, response] of await Promise.all(referenced.map(async (path) => [path, await request(path, { method: "HEAD" })]))) {
    expectOk(path, response);
  }

  const worker = await request("coi-sw.js");
  const workerSource = expectOk("coi-sw.js", worker) ? await worker.text() : "";
  if (workerSource && !workerSource.includes("Cross-Origin-Embedder-Policy")) problems.push("coi-sw.js does not add the isolation headers");

  const manifestResponse = await request("engine-assets.json");
  if (expectOk("engine-assets.json", manifestResponse)) {
    let manifest = null;
    try {
      manifest = await manifestResponse.json();
    } catch (error) {
      problems.push(`engine-assets.json is not JSON: ${describe(error)}`);
    }
    const entries = Object.entries((manifest && manifest.assets) || {});
    if (manifest && !entries.some(([name]) => name === "pikafish.nnue")) problems.push("engine-assets.json lists no weights");
    await Promise.all(entries.map(async ([name, entry]) => {
      if (entry.size <= HASH_LIMIT) {
        const response = await request(name, { headers: { "Accept-Encoding": "identity" } });
        if (!expectOk(name, response)) return;
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length !== entry.size) problems.push(`${name} is ${bytes.length} bytes; engine-assets.json says ${entry.size}`);
        else if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) problems.push(`${name} does not match its SHA-256 in engine-assets.json`);
        return;
      }
      const size = await sizeOf(name);
      if (size !== null && size !== entry.size) problems.push(`${name} is ${size} bytes; engine-assets.json says ${entry.size}`);
      else if (size === null && !problems.some((problem) => problem.startsWith(name))) problems.push(`${name}: the server did not say its size`);
    }));
  }

  // Written by builds since the service worker began storing the whole build.
  const listResponse = await request("build-files.json");
  if (listResponse && listResponse.status === 404) {
    warnings.push("build-files.json is missing: the deployed build predates it, so its files were not checked");
  } else if (expectOk("build-files.json", listResponse)) {
    const list = await listResponse.json().catch(() => null);
    if (!list || !Array.isArray(list.files) || !list.files.length) {
      problems.push("build-files.json lists no files");
    } else {
      for (const path of referenced.filter((item) => item.startsWith("assets/"))) {
        if (!list.files.includes(path)) problems.push(`the page loads ${path}, which build-files.json does not list`);
      }
      const unlisted = list.files.filter((file) => file !== "index.html");
      for (const [path, response] of await Promise.all(unlisted.map(async (path) => [path, await request(path, { method: "HEAD" })]))) {
        expectOk(path, response);
      }
      if (workerSource && !workerSource.includes(`"build":"${list.build}"`)) problems.push(`coi-sw.js does not carry build ${list.build} from build-files.json`);
      // The language pages (public/zh/, zh-hant/, vi/), at the folder address they are linked by.
      for (const folder of list.files.filter((file) => /^[^/]+\/index\.html$/.test(file)).map((file) => file.slice(0, -"index.html".length))) {
        const response = await request(folder);
        if (!expectOk(folder, response, TYPES[".html"])) continue;
        const text = await response.text();
        if (!/<link rel="canonical" href="[^"]+" \/>/.test(text) || !text.includes('hreflang="x-default"')) problems.push(`${folder} names no canonical address or language alternates`);
        if (!/href="\.\.\/\?lang=[^"]+"/.test(text)) problems.push(`${folder} has no link that opens the app in its language`);
      }
    }
  }
  return { problems, warnings, assets: referenced };
}

/** Loads the page as a first-time visitor: it must render, become isolated after its one reload, and log no errors. */
async function checkBoot(base) {
  const problems = [];
  const { chromium } = require("playwright");
  const proxy = base.startsWith("https:") && (process.env.HTTPS_PROXY || process.env.https_proxy);
  const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: process.env.NO_PROXY || process.env.no_proxy } } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
    page.on("response", (response) => {
      if (response.status() >= 400 && response.url().startsWith(base)) errors.push(`${response.status()} for ${response.url()}`);
    });
    page.on("requestfailed", (request) => {
      // A navigation the isolation reload interrupts is aborted on purpose.
      if (request.url().startsWith(base) && request.failure()?.errorText !== "net::ERR_ABORTED") errors.push(`request failed: ${request.url()} (${request.failure()?.errorText})`);
    });
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
    try {
      await page.waitForFunction(() => window.crossOriginIsolated === true, null, { timeout: 30000 });
    } catch (_) {
      problems.push("the page did not become cross-origin isolated: coi-sw.js did not take control, so the engine runs on one thread");
    }
    try {
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
    } catch (_) {
      problems.push("the board did not render");
    }
    for (const error of errors) problems.push(error);
  } finally {
    await browser.close();
  }
  return problems;
}

async function checkLiveSite(address) {
  const base = new URL(address);
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  const nonce = Date.now().toString(36);
  const files = await checkFiles(base.href, nonce);
  const boot = files.problems.length ? [] : await checkBoot(base.href);
  return { base: base.href, problems: [...files.problems, ...boot], warnings: files.warnings, assets: files.assets };
}

const escapeData = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { attempts: { type: "string", default: "3" }, interval: { type: "string", default: "30" } },
  });
  const address = positionals[0] || DEFAULT_SITE;
  const attempts = Number(values.attempts);
  const interval = Number(values.interval);
  if (!(attempts >= 1) || !(interval >= 0)) throw new Error("Usage: check-live-site.cjs [site] [--attempts 3] [--interval 30]");

  let result = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    result = await checkLiveSite(address);
    if (!result.problems.length || attempt === attempts) break;
    console.log(`Attempt ${attempt} of ${attempts}: ${result.problems.length} problem(s); trying again in ${interval}s.`);
    for (const problem of result.problems) console.log(`  - ${problem}`);
    await new Promise((resolve) => setTimeout(resolve, interval * 1000));
  }
  const { base, problems, warnings, assets } = result;
  const github = process.env.GITHUB_ACTIONS === "true";
  for (const warning of warnings) console.log(github ? `::warning title=Live site::${escapeData(warning)}` : `warning: ${warning}`);
  if (problems.length) {
    console.error(`${base} is not serving a whole, working build:`);
    for (const problem of problems) console.error(github ? `::error title=Live site::${escapeData(problem)}` : `  - ${problem}`);
  } else {
    console.log(`${base} serves a whole build: the page and its ${assets.length} files, the engine and coi-sw.js; it boots isolated with no console errors.`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = problems.length
      ? [`### Live site: ${problems.length} problem(s)`, "", ...problems.map((problem) => `- ${problem}`)]
      : [`### Live site: ${base} is whole and boots`];
    if (warnings.length) lines.push("", ...warnings.map((warning) => `- Warning: ${warning}`));
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  }
  process.exitCode = problems.length ? 1 : 0;
}

module.exports = { checkLiveSite };
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });
