#!/usr/bin/env node
"use strict";

/**
 * Files opened with the installed app and items shared to it (the manifest's file_handlers and
 * share_target), as far as Chromium lets a test reach them. The build is served like GitHub Pages
 * (no COOP/COEP, a POST answered 405), so coi-sw.js installs and must answer the share itself.
 *
 * - Shares are posted as a multipart form navigation to ./?share-target, which only the worker can
 *   answer: it stores them and opens the app, which takes them once.
 * - Launches call the page's launchQueue consumer directly, as Chromium does for a file opened
 *   from the system.
 *
 *   npm run build:react && node scripts/test-share-target-browser.cjs
 */
const { openLibraryTools } = require('./saved-menu.cjs');
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { browserType } = require("./qa-browser.cjs");

const DIST = path.resolve(__dirname, "../dist");
const BASE = "/web-xiangqi/";
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
};
const START_FEN = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";
const ENDING_FEN = "3k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1";
const ONE_GAME = '[Event "Club"]\n[Red "Red player"]\n[Black "Black player"]\n\n1. h2e2 h9g7 2. h0g2 i9h9 *\n';
const TWO_GAMES = `${ONE_GAME}\n[Event "Club"]\n[Red "Third"]\n[Black "Fourth"]\n\n1. b2e2 b9c7 *\n`;

// Test-only CCBridge writer, as in test-ccbridge-import-browser.cjs (layout in src/utils/cbr.ts).
const START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR";
const CODES = { R: 0x11, N: 0x12, B: 0x13, A: 0x14, K: 0x15, C: 0x16, P: 0x17, r: 0x21, n: 0x22, b: 0x23, a: 0x24, k: 0x25, c: 0x26, p: 0x27 };
const square = (s) => (9 - Number(s[1])) * 9 + s.charCodeAt(0) - 97;
const utf16 = (text) => Buffer.from(text, "utf16le");
function record(flags, from, to) { return Buffer.from([flags, 0, from, to]); }
function cbr({ title, moves }) {
  const header = Buffer.alloc(2214);
  header.write("CCBridge Record\0", "latin1"); header[19] = 2;
  utf16(title).copy(header, 180);
  header.writeUInt32LE(1, 2112); header.writeUInt32LE(1, 2116);
  START.split("/").forEach((rank, row) => { let file = 0; for (const c of rank) { if (/\d/.test(c)) file += Number(c); else header[2120 + row * 9 + file++] = CODES[c]; } });
  const parts = [header, record(moves.length ? 0 : 1, 0, 0)];
  moves.forEach((uci, index) => parts.push(record(index === moves.length - 1 ? 1 : 0, square(uci.slice(0, 2)), square(uci.slice(2)))));
  return Buffer.concat(parts);
}
function cbl(name, records) {
  const capacity = 128; const directoryEnd = 66624 + capacity * 276;
  const blocks = records.map((r) => Math.ceil(r.length / 4096));
  const out = Buffer.alloc(directoryEnd + blocks.reduce((a, b) => a + b, 0) * 4096);
  out.write("CCBridgeLibrary\0", "latin1"); out.writeUInt32LE(3, 16); out.writeUInt32LE(capacity, 60); utf16(name).copy(out, 64);
  let offset = directoryEnd;
  records.forEach((r, i) => {
    const entry = 66624 + i * 276;
    out.writeUInt32LE(7, entry); out.writeUInt32LE(i, entry + 4); out.writeUInt32LE(blocks[i], entry + 8); out.writeUInt32LE(r.length, entry + 12);
    r.copy(out, offset); offset += blocks[i] * 4096;
  });
  return out;
}

/** GitHub Pages: no isolation headers, a directory serves its index.html, and a POST gets 405. */
function serve() {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (!pathname.startsWith(BASE)) { response.writeHead(404); response.end(); return; }
    if (request.method !== "GET" && request.method !== "HEAD") { response.writeHead(405); response.end("Method Not Allowed"); return; }
    let relative = pathname.slice(BASE.length) || "index.html";
    if (relative.endsWith("/")) relative += "index.html";
    const file = path.resolve(DIST, relative);
    if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const asFile = (name, content, type = "") => ({ name, type, bytes: [...Buffer.from(content)] });

/** A fresh visitor whose page is controlled by coi-sw.js. */
async function freshPage(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    // Chromium's own launchQueue is empty in a test; this one lets the test call the consumer.
    Object.defineProperty(window, "launchQueue", { configurable: true, value: { setConsumer(consumer) { window.__launchConsumer = consumer; } } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const requested = [];
  page.on("request", (request) => requested.push(request.url()));
  await page.goto(url);
  await page.waitForFunction(() => window.crossOriginIsolated && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.locator(".xiangqi-board").waitFor();
  return { context, page, errors, requested };
}

/** What a share sheet does: a multipart POST navigation to the manifest's action. */
async function share(page, { fields = {}, files = [] }) {
  const manifest = await page.evaluate(() => fetch("./manifest.webmanifest").then((response) => response.json()));
  await page.evaluate(({ action, fields, files }) => {
    const form = document.createElement("form");
    form.method = "post";
    form.enctype = "multipart/form-data";
    form.action = action;
    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement("textarea");
      input.name = name;
      input.value = value;
      form.append(input);
    }
    if (files.length) {
      const input = document.createElement("input");
      input.type = "file";
      input.name = "files";
      input.multiple = true;
      const transfer = new DataTransfer();
      for (const file of files) transfer.items.add(new File([Uint8Array.from(file.bytes)], file.name, { type: file.type }));
      input.files = transfer.files;
      form.append(input);
    }
    form.hidden = true;
    document.body.append(form);
    form.submit();
  }, { action: manifest.share_target.action, fields, files });
}

async function launch(page, files) {
  await page.waitForFunction(() => typeof window.__launchConsumer === "function");
  await page.evaluate((files) => window.__launchConsumer({
    files: files.map((file) => ({ kind: "file", name: file.name, getFile: async () => new File([Uint8Array.from(file.bytes)], file.name, { type: file.type }) })),
  }), files);
}

const boardFen = (page) => page.locator(".bottombar-fen").getAttribute("title");
const shareStored = (page) => page.evaluate(() => caches.has("web-xiangqi-share-target"));

async function expectImportBox(page, text, fileName) {
  await page.getByTestId("new-game-dialog").waitFor({ timeout: 10000 });
  await page.waitForFunction((text) => document.getElementById("new-game-line-input")?.value === text, text, { timeout: 10000 })
    .catch(async () => assert.fail(`the import box did not receive the record: ${JSON.stringify(await page.locator("#new-game-line-input").inputValue())} ${await page.locator(".new-game-line-error").allTextContents()}`));
  if (fileName) assert.equal(await page.locator(".new-game-file-name").textContent(), fileName);
}

async function expectCollection(page, fileName, games) {
  await openLibraryTools(page);
  const importer = page.getByTestId("pgn-collection-import");
  await importer.locator(".lib-pgn-filename").filter({ hasText: fileName }).waitFor({ timeout: 15000 })
    .catch(() => assert.fail(`the library's collection import did not read ${fileName}`));
  assert.equal(await importer.evaluate((details) => details.open), true, "the collection import is open");
  await importer.getByText(`${games} games checked`).waitFor();
  assert.equal(await page.getByTestId("new-game-dialog").count(), 0, "a collection does not open the New Game dialog");
}

(async () => {
  assert.ok(fs.existsSync(path.join(DIST, "index.html")), "run npm run build:react first");
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}${BASE}`;
  const browser = await browserType.launch();
  const passed = [];
  try {
    {
      const { context, page, errors } = await freshPage(browser, url);
      await share(page, { fields: { title: "Club game" }, files: [asFile("club.pgn", ONE_GAME, "application/x-chess-pgn")] });
      await expectImportBox(page, ONE_GAME, "club.pgn");
      assert.ok(!page.url().includes("share-target"), "the share marker leaves the address");
      assert.equal(await shareStored(page), false, "the stored share is cleared once read");
      await page.reload();
      await page.locator(".xiangqi-board").waitFor();
      await page.waitForTimeout(500);
      assert.equal(await page.getByTestId("new-game-dialog").count(), 0, "a reload does not open the share again");
      assert.deepEqual(errors, []);
      await context.close();
      passed.push("a shared PGN file fills the import box once");
    }
    {
      const { context, page } = await freshPage(browser, url);
      await share(page, { fields: { text: ENDING_FEN } });
      await page.waitForFunction((fen) => document.querySelector(".bottombar-fen")?.getAttribute("title") === fen, ENDING_FEN, { timeout: 10000 })
        .catch(async () => assert.fail(`a shared FEN did not load; the board shows ${await boardFen(page)}`));
      assert.equal(await page.getByTestId("new-game-dialog").count(), 0);
      await context.close();
      passed.push("shared FEN text loads the position");
    }
    {
      const { context, page } = await freshPage(browser, url);
      await share(page, { fields: { text: "Look at this", url: "https://teozeng.dev/web-xiangqi/?moves=h2e2%20h9g7" } });
      await page.waitForURL((address) => address.searchParams.get("moves") === "h2e2 h9g7" && address.href.startsWith(url), { timeout: 10000 });
      await page.waitForFunction((start) => {
        const fen = document.querySelector(".bottombar-fen")?.getAttribute("title");
        return fen && fen !== start && fen.startsWith("rnbakab1r/9/1c4nc1/");
      }, START_FEN, { timeout: 10000 }).catch(async () => assert.fail(`the shared link did not open its moves; the board shows ${await boardFen(page)}`));
      await context.close();
      passed.push("a shared link to the board opens as the link");
    }
    {
      const { context, page } = await freshPage(browser, url);
      await share(page, { fields: { text: TWO_GAMES } });
      await expectCollection(page, "shared.pgn", 2);
      await context.close();
      passed.push("shared text with two games goes to the library's collection import");
    }
    {
      const { context, page } = await freshPage(browser, url);
      const library = cbl("Club", [cbr({ title: "One", moves: ["h2e2", "h9g7"] }), cbr({ title: "Two", moves: ["b2e2"] })]);
      await share(page, { files: [{ name: "club.cbl", type: "application/octet-stream", bytes: [...library] }] });
      await expectCollection(page, "club.cbl", 2);
      await context.close();
      passed.push("a shared CBL library goes to the library's collection import");
    }
    {
      const { context, page } = await freshPage(browser, url);
      await share(page, { files: [asFile("photo.png", "\x89PNG\r\n\x1a\n\0\0\0", "image/png")] });
      await page.getByTestId("new-game-dialog").waitFor();
      await page.getByRole("alert").filter({ hasText: "photo.png is not a file Web Xiangqi can open" }).waitFor();
      await page.keyboard.press("Escape");
      await share(page, { fields: { text: "   " } });
      await page.getByTestId("import-notice").filter({ hasText: "Nothing to open" }).waitFor({ timeout: 10000 });
      await page.goto(`${url}?share-target=gone-1`);
      await page.getByTestId("import-notice").filter({ hasText: "Shared item not found" }).waitFor({ timeout: 10000 });
      await context.close();
      passed.push("an unsupported file, an empty share and a share already taken are explained");
    }
    {
      const { context, page, errors, requested } = await freshPage(browser, url);
      // Chromium has launchQueue in every tab: the delivery code waits for a launch that brings files.
      await page.waitForFunction(() => typeof window.__launchConsumer === "function");
      await page.evaluate(() => window.__launchConsumer({ files: [] }));
      await page.waitForTimeout(300);
      assert.deepEqual(requested.filter((address) => address.includes("incomingDelivery")), [], "an ordinary visit does not load the delivery code");
      await launch(page, [{ name: "game.cbr", type: "", bytes: [...cbr({ title: "Opened", moves: ["h2e2", "h9g7", "h0g2"] })] }]);
      await page.waitForFunction(() => document.querySelector(".bottombar-fen")?.getAttribute("title")?.includes(" b "), null, { timeout: 10000 })
        .catch(async () => assert.fail(`a launched CBR did not open on the board; it shows ${await boardFen(page)}`));
      assert.equal(await page.getByTestId("new-game-dialog").count(), 0, "a CBR opens straight on the board");
      assert.ok(requested.some((address) => address.includes("incomingDelivery")), "a launch with files loads the delivery code");
      await launch(page, [asFile("game.pgn", ONE_GAME), asFile("start.fen", ENDING_FEN)]);
      await expectImportBox(page, ONE_GAME, "game.pgn");
      await page.getByTestId("import-notice").filter({ hasText: "Opened 1 of 2 files" }).waitFor();
      await page.keyboard.press("Escape");
      await launch(page, [asFile("start.fen", `${ENDING_FEN}\n`)]);
      await page.waitForFunction((fen) => document.querySelector(".bottombar-fen")?.getAttribute("title") === fen, ENDING_FEN, { timeout: 10000 })
        .catch(async () => assert.fail(`a launched FEN file did not load; the board shows ${await boardFen(page)}`));
      await launch(page, [{ name: "club.cbl", type: "", bytes: [...cbl("Club", [cbr({ title: "One", moves: ["h2e2"] }), cbr({ title: "Two", moves: ["b2e2"] })])] }]);
      await expectCollection(page, "club.cbl", 2);
      assert.deepEqual(errors, []);
      await context.close();
      passed.push("files from launchQueue open: CBR on the board, PGN in the import box, FEN on the board, CBL in the library");
    }
    for (const line of passed) console.log(`PASS: ${line}`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
