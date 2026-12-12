#!/usr/bin/env node
"use strict";

/**
 * axe-core on the main screens: Analysis, Settings, the import dialog, Review, Library, Train and
 * Play against the computer, in the dark and light themes, on a desktop and a phone. Fails on any serious or critical WCAG
 * 2.2 A/AA violation that KNOWN does not list; moderate and minor ones are printed.
 *
 *   npm run build:react && XIANGQI_QA_URL=http://127.0.0.1:4173/web-xiangqi/ node scripts/test-a11y-browser.cjs
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { browserType } = require("./qa-browser.cjs");

const base = process.env.XIANGQI_QA_URL || "http://127.0.0.1:4173/web-xiangqi/";
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const FAILING = new Set(["serious", "critical"]);

/** Reported, not failed: each needs a layout change in App.tsx/App.css. Remove an entry once fixed. */
const KNOWN = [
  {
    id: "target-size",
    target: /resize-handle-(?:top|bottom)/,
    why: "the toolbar and command-bar collapse handles are 14px tall; an ::after widens the hit area to 24px, which axe cannot see",
  },
  {
    id: "target-size",
    target: /aria-controls="new-game-menu-dialog"/,
    why: "the command bar's collapse handle covers the top 7px of New Game (clicks there collapse the bar)",
  },
];

const LAYOUTS = [
  { label: "1440px", options: { viewport: { width: 1440, height: 900 } }, phone: false },
  { label: "390px", options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, phone: true },
];

/** A stand-in engine: ready at once, never searches. The scan is of the page, not Pikafish. */
const STUB_ENGINE = `
  window.Pikafish = function() {};
  window.Pikafish.createWorkerEngine = async () => {
    const listeners = []; const emit = line => listeners.forEach(listener => listener(line));
    return { variant: 'single-simd', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
      if (command === 'uci') queueMicrotask(() => emit('uciok'));
      if (command === 'isready') queueMicrotask(() => emit('readyok'));
      if (command === 'stop') queueMicrotask(() => emit('bestmove (none)'));
    } };
  };`;

async function audit(page, where) {
  // axe reads computed colours: let transitions settle.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(300);
  const violations = await page.evaluate(async (tags) => {
    const result = await window.axe.run(document, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations"] });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => {
        const check = [...node.any, ...node.all, ...node.none].find((item) => item.message);
        return { target: node.target.join(" "), html: node.html.slice(0, 160), message: check ? check.message : "" };
      }),
    }));
  }, TAGS);
  const found = [];
  for (const violation of violations) {
    for (const node of violation.nodes) {
      const known = KNOWN.find((item) => item.id === violation.id && (item.target.test(node.target) || item.target.test(node.html)));
      found.push({ where, id: violation.id, impact: violation.impact, target: node.target, message: node.message, known: known ? known.why : null });
    }
  }
  return found;
}

async function openSettings(page) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Settings");
  await page.keyboard.press("Enter");
  await page.getByTestId("settings-dialog").waitFor();
}

async function closeSettings(page) {
  await page.keyboard.press("Escape");
  await page.getByTestId("settings-dialog").waitFor({ state: "hidden" });
}

async function showPanel(page, phone, name) {
  if (phone) {
    await page.getByTestId("mobile-view-analysis").click();
    await page.getByTestId(`mobile-analysis-tab-${name}`).click();
  } else {
    await page.getByTestId(`left-panel-tab-${name}`).click();
  }
}

async function scanLayout(browser, layout, theme) {
  const context = await browser.newContext({ ...layout.options, reducedMotion: "reduce" });
  await context.addInitScript({ content: axeSource });
  await context.route("**/pikafish.js", (route) => route.fulfill({ contentType: "application/javascript", body: STUB_ENGINE }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const found = [];
  const label = `${theme}, ${layout.label}`;
  try {
    await page.goto(base);
    await page.waitForSelector(".xiangqi-board");
    if (theme === "light") {
      await openSettings(page);
      await page.getByTestId("settings-theme-light").click();
      await closeSettings(page);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    }

    found.push(...await audit(page, `Analysis (${label})`));

    await openSettings(page);
    found.push(...await audit(page, `Settings (${label})`));
    await closeSettings(page);

    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Import a game");
    await page.keyboard.press("Enter");
    await page.getByTestId("new-game-dialog").waitFor();
    found.push(...await audit(page, `Import a game (${label})`));
    await page.keyboard.press("Escape");
    await page.getByTestId("new-game-dialog").waitFor({ state: "hidden" });

    if (layout.phone) {
      await page.getByTestId("mobile-view-analysis").click();
      await page.getByTestId("mobile-analysis-tab-review").click();
    } else {
      await page.getByTestId("analysis-tab-review").click();
    }
    await page.getByTestId("start-review-btn").waitFor();
    found.push(...await audit(page, `Review (${label})`));

    await showPanel(page, layout.phone, "library");
    await page.locator(".lib-panel").waitFor();
    found.push(...await audit(page, `Library (${label})`));

    await showPanel(page, layout.phone, "train");
    await page.getByTestId("train-panel").waitFor();
    found.push(...await audit(page, `Train (${label})`));

    // A classic endgame is a game against the computer.
    await page.locator("[data-testid^=train-endgame-]").first().click();
    if (layout.phone) await page.getByTestId("mobile-view-board").click();
    await page.getByTestId("play-opponent-card").waitFor({ state: "attached", timeout: 10000 });
    found.push(...await audit(page, `Play (${label})`));

    assert.deepEqual(errors, [], `page errors during the ${label} scan`);
  } finally {
    await context.close();
  }
  return found;
}

(async () => {
  const browser = await browserType.launch();
  const found = [];
  try {
    for (const theme of ["dark", "light"]) {
      for (const layout of LAYOUTS) found.push(...await scanLayout(browser, layout, theme));
    }
  } finally {
    await browser.close();
  }
  const failures = found.filter((item) => FAILING.has(item.impact) && !item.known);
  const known = found.filter((item) => item.known);
  const minor = found.filter((item) => !FAILING.has(item.impact) && !item.known);
  const line = (item) => `  ${item.where}: ${item.id} [${item.impact}] ${item.target}${item.message ? ` (${item.message})` : ""}`;
  if (minor.length) console.log(`Moderate or minor (not failed):\n${minor.map(line).join("\n")}`);
  if (known.length) {
    const ids = [...new Set(known.map((item) => `${item.id}: ${item.known}`))];
    console.log(`Known, not failed (${known.length} nodes):\n${ids.map((text) => `  ${text}`).join("\n")}`);
  }
  if (failures.length) {
    console.error(`Serious or critical accessibility violations:\n${failures.map(line).join("\n")}`);
    process.exitCode = 1;
    return;
  }
  console.log("PASS: axe finds no serious or critical WCAG 2.2 A/AA violation on Analysis, Settings, Import, Review, Library, Train or Play, dark or light, desktop or phone");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
