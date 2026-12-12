"use strict";

// A picture of the position: "Download PNG" from the command palette and the phone's board
// menu saves a 728 x 800 PNG of the board as shown (orientation, last move, theme), and
// "Copy image" puts the same picture on the clipboard where the browser can copy pictures.

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { browserType } = require("./qa-browser.cjs");

const base = process.env.XIANGQI_QA_URL || "http://127.0.0.1:5173/web-xiangqi/";
const WIDTH = 728;
const HEIGHT = 800;
/** utils/boardImageLayout.ts: grid from (76, 76), 72 pixels a cell; piece radius 35. */
const point = (column, row) => ({ x: 76 + column * 72, y: 76 + row * 72 });

function readPngSize(bytes) {
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "not a PNG signature");
  assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** RGBA of a few pixels, decoded by the page's own image decoder. */
async function pixels(page, bytes, points) {
  return page.evaluate(async ({ data, points }) => {
    const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/png" });
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    return points.map(({ x, y }) => [...context.getImageData(x, y, 1, 1).data]);
  }, { data: bytes.toString("base64"), points });
}

async function savedPng(page, trigger) {
  const event = page.waitForEvent("download", { timeout: 10000 });
  await trigger();
  const download = await event;
  return { name: download.suggestedFilename(), bytes: await fs.readFile(await download.path()) };
}

async function openWithMove(browser, viewport, options = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(`${base}?moves=h2e2`);
  await page.waitForFunction(() => / b - - 1 1$/.test(document.querySelector(".bottombar-fen")?.title || ""));
  return { context, page };
}

/** The ring around the piece that just moved is the slate of an unrated last move, not wood. */
function isSlate([r, , b]) { return b > r + 10; }
function isWood([r, , b]) { return r > b + 40; }

(async () => {
  const browser = await browserType.launch();
  const passed = [];
  try {
    {
      const { context, page } = await openWithMove(browser, { width: 1280, height: 900 });
      await page.getByTestId("command-palette-btn").click();
      await page.locator(".command-palette-input").fill("Download PNG");
      const { name, bytes } = await savedPng(page, () => page.locator(".command-palette-input").press("Enter"));
      assert.equal(name, "xiangqi-move-1-black-to-move.png");
      assert.deepEqual(readPngSize(bytes), { width: WIDTH, height: HEIGHT });
      // Red at the bottom: the cannon now on e2 is ringed at row 7, and the dark page shows round the frame.
      const e2 = point(4, 7);
      const [corner, ring, mirrored] = await pixels(page, bytes, [{ x: 2, y: 2 }, { x: e2.x, y: e2.y - 39 }, { x: e2.x, y: point(4, 2).y - 39 }]);
      assert.deepEqual(corner.slice(0, 3), [5, 5, 5], `the page colour of the dark theme, not ${corner}`);
      assert.ok(isSlate(ring), `the last move is ringed: ${ring}`);
      assert.ok(isWood(mirrored), `nothing is ringed where Black's side would put it: ${mirrored}`);

      // The light theme's page colour, read when the picture is drawn.
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
      await page.getByTestId("command-palette-btn").click();
      await page.locator(".command-palette-input").fill("Download PNG");
      const light = await savedPng(page, () => page.locator(".command-palette-input").press("Enter"));
      const [lightCorner] = await pixels(page, light.bytes, [{ x: 2, y: 2 }]);
      assert.deepEqual(lightCorner.slice(0, 3), [244, 243, 239], `the page colour of the light theme, not ${lightCorner}`);
      await context.close();
      passed.push("the palette saves a 728 x 800 PNG with the last move and the theme's page colour");
    }
    {
      const { context, page } = await openWithMove(browser, { width: 390, height: 844 }, { permissions: ["clipboard-read", "clipboard-write"] });
      const menu = async () => {
        await page.getByTestId("mobile-more-actions-btn").click();
        await page.getByTestId("mobile-download-image-btn").waitFor();
      };
      await menu();
      await page.getByRole("menuitem", { name: "Flip board" }).click();
      const { name, bytes } = await savedPng(page, () => page.getByTestId("mobile-download-image-btn").click());
      assert.equal(name, "xiangqi-move-1-black-to-move.png");
      assert.deepEqual(readPngSize(bytes), { width: WIDTH, height: HEIGHT });
      // Black at the bottom: the cannon on e2 is now in row 2.
      const [ring, unflipped] = await pixels(page, bytes, [{ x: point(4, 2).x, y: point(4, 2).y - 39 }, { x: point(4, 7).x, y: point(4, 7).y - 39 }]);
      assert.ok(isSlate(ring), `the last move is ringed on the flipped board: ${ring}`);
      assert.ok(isWood(unflipped), `nothing is ringed where Red's side would put it: ${unflipped}`);

      const copy = page.getByTestId("mobile-copy-image-btn");
      assert.equal(await copy.count(), 1, "Chromium can copy pictures, so the menu offers it");
      await copy.click();
      await page.getByTestId("mobile-request-notice").filter({ hasText: "Image copied" }).waitFor();
      const copied = await page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        const blob = await item.getType("image/png");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return { types: item.types, header: [...bytes.subarray(0, 24)] };
      });
      assert.ok(copied.types.includes("image/png"));
      assert.deepEqual(readPngSize(Buffer.from(copied.header)), { width: WIDTH, height: HEIGHT });
      await context.close();
      passed.push("the phone menu saves the flipped board and copies the picture");
    }
    {
      // Without ClipboardItem the menu leaves Copy out and the palette shows it disabled, with why.
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await context.addInitScript(() => { delete window.ClipboardItem; });
      const page = await context.newPage();
      await page.goto(base);
      await page.getByTestId("command-palette-btn").click();
      await page.locator(".command-palette-input").fill("Copy image");
      const option = page.getByRole("option", { name: /Copy image/ });
      await option.waitFor();
      assert.equal(await option.getAttribute("aria-disabled"), "true");
      assert.match(await option.innerText(), /cannot copy pictures/);
      await context.close();
      passed.push("where pictures cannot be copied, Copy image says so");
    }
  } finally {
    await browser.close();
  }
  for (const line of passed) console.log(`PASS: ${line}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
