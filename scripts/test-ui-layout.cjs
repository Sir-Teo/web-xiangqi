/**
 * localStorage keys below mirror `src/utils/storageKeys.ts` as literals, because
 * page.evaluate closures cannot capture Node values. Rename them together.
 */
const { savedMenu } = require('./saved-menu.cjs');
const { openShare } = require("./share-menu.cjs");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

function encodeShareTreeParam(tree) {
  return Buffer.from(JSON.stringify(tree), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function waitForHttp(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const status = await new Promise((resolve, reject) => {
        const req = http.get(url, (res) => {
          res.resume();
          resolve(res.statusCode || 0);
        });
        req.on("error", reject);
      });
      if (status >= 200 && status < 500) return;
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for " + url);
}

function buildFakePikafishScript({ variant, setupSource = "", goSource = "" }) {
  const tracksInstances = variant === "fake-restart-buffer" || variant === "fake-restart-options";
  return `
(() => {
  try {
    window.localStorage?.removeItem("xiangqi:preferences:v1");
  } catch (_) {}
  try {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  } catch (_) {}
  window.__engineCommands = [];
  ${tracksInstances ? "window.__engineInstanceCount = 0; window.__engineCommandsByInstance = [];" : ""}
  ${setupSource}
  window.Pikafish = function Pikafish() {};
  window.Pikafish.createWorkerEngine = async () => {
    const instanceId = ${tracksInstances ? "++window.__engineInstanceCount" : "0"};
    const listeners = [];
    const emit = (line) => listeners.forEach((listener) => listener(line));
    return {
      variant: ${JSON.stringify(variant)},
      addMessageListener(listener) {
        listeners.push(listener);
      },
      removeMessageListener(listener) {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      },
      postMessage(command) {
        window.__engineCommands.push(command);
        if (Array.isArray(window.__engineCommandsByInstance)) {
          window.__engineCommandsByInstance.push({ instanceId, command });
        }
        if (/^position\b/.test(command)) {
          window.__lastPositionCommand = command;
        }
        if (command === "uci") {
          setTimeout(() => {
            emit("id name Fake Pikafish");
            emit("option name MultiPV type spin default 1 min 1 max 128");
            emit("option name UCI_ShowWDL type check default false");
            emit("uciok");
          }, 0);
        } else if (command === "isready") {
          setTimeout(() => emit("readyok"), 0);
        } else if (/^go\\b/.test(command)) {
          ${goSource || (variant === "fake-mate-telemetry" ? `
          setTimeout(() => {
            emit("info depth 8 seldepth 10 multipv 1 score mate 3 wdl 1000 0 0 nodes 2345 nps 67890 hashfull 12 time 45 pv b2e2 h9g7");
            emit("bestmove b2e2");
          }, 20);
          ` : variant === "fake-restart-options" ? `
          setTimeout(() => {
            emit("info depth 4 multipv 1 score cp 42 wdl 410 220 370 pv b2e2 h9g7");
            emit("bestmove b2e2");
          }, 20);
          ` : "")}
        }
      },
      terminate() {
        return Promise.resolve();
      },
    };
  };
})();
`;
}

/**
 * The graph loads on demand and can follow the board a render later. Wait up to 5s for its current
 * point to show `expected`, then return what it shows, so a miss still fails on the caller's check.
 */
async function graphCurrentPoint(page, expected) {
  await page.waitForFunction(
    (text) => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes(text),
    expected,
    { timeout: 5000 }
  ).catch(() => {});
  return String((await page.getByTestId("graph-current-point").textContent()) || "");
}

async function installFakePikafish(page, fakeConfig) {
  const source = buildFakePikafishScript(fakeConfig);
  await page.addInitScript((config) => {
    try {
      window.localStorage?.removeItem("xiangqi:preferences:v1");
    } catch (_) {}
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    } catch (_) {}
    window.__engineCommands = [];
    if (config.variant === "fake-pv") {
      Math.random = () => 0.99;
    }
    if (config.variant === "fake-pv-play") {
      window.__goCount = 0;
    }
    if (config.variant === "fake-telemetry") {
      window.__goCount = 0;
    }
    if (config.variant === "fake-review-revisit" || config.variant === "fake-review-good-swing") {
      window.__reviewPositionCounts = {};
      try {
        Object.defineProperty(navigator, "hardwareConcurrency", { configurable: true, get: () => 8 });
        Object.defineProperty(navigator, "deviceMemory", { configurable: true, get: () => 8 });
      } catch (_) {}
    }
    if (config.variant === "fake-stall-ready" || config.variant === "fake-create-hangs") {
      window.__WEB_XIANGQI_ENGINE_READY_TIMEOUT_MS = 120;
    }
    if (config.variant === "fake-restart-buffer" || config.variant === "fake-restart-options") {
      window.__engineInstanceCount = 0;
      window.__goCount = 0;
      window.__engineCommandsByInstance = [];
    }
    window.Pikafish = function Pikafish() {};
    window.Pikafish.createWorkerEngine = async (engineOptions = {}) => {
      window.__createWorkerEngineOptions = [
        ...(window.__createWorkerEngineOptions || []),
        engineOptions,
      ];
      if (config.variant === "fake-slow-weights" && typeof engineOptions.onAssetProgress === "function") {
        // Stands in for the worker's weights-download progress; held until a test releases it.
        const total = 53 * 1024 * 1024;
        window.__reportWeights = (loadedMb, done) => {
          engineOptions.onAssetProgress({ loaded: loadedMb * 1024 * 1024, total, done: Boolean(done) });
        };
        window.__reportWeights(0, false);
      }
      if (config.variant === "fake-create-hangs") {
        return new Promise(() => {});
      }
      const instanceId = config.variant === "fake-restart-buffer" || config.variant === "fake-restart-options"
        ? ++window.__engineInstanceCount
        : 0;
      const listeners = [];
      const emit = (line) => listeners.forEach((listener) => listener(line));
      return {
        variant: config.variant,
        addMessageListener(listener) {
          listeners.push(listener);
        },
        removeMessageListener(listener) {
          const index = listeners.indexOf(listener);
          if (index >= 0) listeners.splice(index, 1);
        },
        postMessage(command) {
          window.__engineCommands.push(command);
          if (Array.isArray(window.__engineCommandsByInstance)) {
            window.__engineCommandsByInstance.push({ instanceId, command });
          }
          if (/^position\b/.test(command)) {
            window.__lastPositionCommand = command;
          }
          if (command === "uci") {
            setTimeout(() => {
              emit("id name Fake Pikafish");
              emit("option name MultiPV type spin default 1 min 1 max 128");
              emit("option name UCI_ShowWDL type check default false");
              emit("uciok");
            }, 0);
          } else if (command === "isready") {
            if (config.variant === "fake-stall-ready") return;
            if (config.variant === "fake-slow-weights") {
              window.__finishEngineBoot = () => emit("readyok");
              return;
            }
            setTimeout(() => emit("readyok"), 0);
          } else if (command === "stop" && config.variant === "fake-review-hangs") {
            setTimeout(() => emit("bestmove b0c2"), 0);
          } else if (/^go\b/.test(command)) {
            if (config.variant === "fake-pv") {
              setTimeout(() => {
                emit("info depth 2 multipv 1 score cp 50 pv h0g2");
                emit("info depth 2 multipv 2 score cp 10 pv b0c2");
                emit("bestmove h0g2");
              }, 20);
            } else if (config.variant === "fake-analysis-ai-guard") {
              setTimeout(() => {
                emit("info depth 2 multipv 1 score cp 42 pv h0g2");
                emit("bestmove h0g2");
              }, 20);
            } else if (config.variant === "fake-pv-play") {
              window.__goCount += 1;
              const isAfterPlayedPv = /\bmoves\b.*\bb0c2\b/.test(window.__lastPositionCommand || "");
              setTimeout(() => {
                if (!isAfterPlayedPv) {
                  emit("info depth 4 multipv 1 score cp 300 pv b0c2");
                  emit("bestmove b0c2");
                  return;
                }
                emit("bestmove h9g7");
              }, 20);
            } else if (config.variant === "fake-restart-buffer") {
              window.__goCount += 1;
              setTimeout(() => {
                if (instanceId === 1) {
                  emit("info depth 6 multipv 1 score cp 900 pv b2e2 h9g7");
                  return;
                }
                emit("bestmove h9g7");
              }, 20);
            } else if (config.variant === "fake-restart-options") {
              window.__goCount += 1;
              setTimeout(() => {
                emit("info depth 4 multipv 1 score cp 42 wdl 410 220 370 pv b2e2 h9g7");
                emit("bestmove b2e2");
              }, 20);
            } else if (config.variant === "fake-telemetry") {
              window.__goCount += 1;
              const finishTelemetrySearch = () => {
                emit("info depth 8 seldepth 12 multipv 1 score cp 42 wdl 410 230 360 nodes 123456 nps 789000 hashfull 23 time 156 pv b2e2 h9g7");
                emit("bestmove b2e2");
              };
              if (window.__goCount === 1) {
                setTimeout(finishTelemetrySearch, 20);
              } else {
                let completed = false;
                let timer = null;
                const finishSecondSearch = () => {
                  if (completed) return;
                  completed = true;
                  if (timer !== null) clearTimeout(timer);
                  finishTelemetrySearch();
                };
                window.__finishFakeTelemetrySearch = finishSecondSearch;
                timer = setTimeout(finishSecondSearch, 8000);
              }
            } else if (config.variant === "fake-mate-telemetry") {
              setTimeout(() => {
                emit("info depth 8 seldepth 10 multipv 1 score mate 3 wdl 1000 0 0 nodes 2345 nps 67890 hashfull 12 time 45 pv b2e2 h9g7");
                emit("bestmove b2e2");
              }, 20);
            } else if (config.variant === "fake-review-revisit" || config.variant === "fake-review-good-swing") {
              const position = window.__lastPositionCommand || "";
              const count = (window.__reviewPositionCounts[position] || 0) + 1;
              window.__reviewPositionCounts[position] = count;
              // Identify positions by move list: the engine needs history to detect repetition.
              const movesPart = position.includes(" moves ")
                ? position.slice(position.indexOf(" moves ") + 7).trim()
                : "";
              const isRoot = movesPart === "";
              const isAfterRedCannon = movesPart === "b2e2";
              const isAfterBlackHorse = movesPart === "b2e2 h9g7";
              setTimeout(() => {
                if (isRoot && count >= 2) {
                  // Multi-move PV on purpose: the review keeps the whole line.
                  emit("info depth 11 multipv 1 score cp 0 pv b0c2 b9c7 h0g2");
                  emit("bestmove b0c2");
                  return;
                }
                if (isRoot) {
                  // Multi-move PV on purpose: the review keeps the whole line.
                  emit("info depth 9 multipv 1 score cp 0 pv h2e2 h9g7 h0g2");
                  emit("bestmove h2e2");
                  return;
                }
                if (isAfterRedCannon) {
                  const score = config.variant === "fake-review-good-swing" ? -500 : 500;
                  emit(`info depth 9 multipv 1 score cp ${score} pv h9g7`);
                  emit("bestmove h9g7");
                  return;
                }
                if (isAfterBlackHorse) {
                  emit("info depth 9 multipv 1 score cp -480 pv b0c2");
                  emit("bestmove b0c2");
                  return;
                }
                emit("info depth 9 multipv 1 score cp 0 pv b2e2");
                emit("bestmove b2e2");
              }, 20);
            } else if (config.variant === "fake-review-hangs") {
              setTimeout(() => {
                emit("info depth 4 multipv 1 score cp 0 pv b0c2");
              }, 20);
            }
          }
        },
        terminate() {
          return Promise.resolve();
        },
      };
    };
  }, { variant: fakeConfig.variant });
  await page.route("**/pikafish.js", (route) => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: source,
  }));
}

async function newIsolatedPage(browser, viewport = { width: 1280, height: 820 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  return { context, page };
}

function rectWithinLayout(rects) {
  const { boardSurface, mobileHeader, mobileNav, bottomTab } = rects;
  if (!boardSurface || !mobileHeader || !mobileNav || !bottomTab) {
    throw new Error("Missing mobile board layout elements.");
  }

  if (boardSurface.top < mobileHeader.bottom - 1) {
    throw new Error(
      `Board overlaps mobile header: board top ${boardSurface.top}, header bottom ${mobileHeader.bottom}`
    );
  }
  if (boardSurface.bottom > mobileNav.top + 1) {
    throw new Error(
      `Board overlaps mobile nav: board bottom ${boardSurface.bottom}, nav top ${mobileNav.top}`
    );
  }
  if (mobileNav.bottom > bottomTab.top + 1) {
    throw new Error(
      `Move nav overlaps bottom tab: nav bottom ${mobileNav.bottom}, tab top ${bottomTab.top}`
    );
  }
}

function rectWithinDesktopLayout(rects) {
  const { boardSurface, positionDock, topPanel, bottomPanel } = rects;
  if (!boardSurface || !positionDock || !topPanel || !bottomPanel) {
    throw new Error("Missing desktop board layout elements.");
  }

  if (boardSurface.top < topPanel.bottom - 1) {
    throw new Error(
      `Board overlaps desktop top bar: board top ${boardSurface.top}, top bar bottom ${topPanel.bottom}`
    );
  }
  if (positionDock.top < boardSurface.bottom - 1) {
    throw new Error(
      `Position dock overlaps desktop board: dock top ${positionDock.top}, board bottom ${boardSurface.bottom}`
    );
  }
  if (positionDock.bottom > bottomPanel.top + 1) {
    throw new Error(
      `Position dock overlaps desktop bottom bar: dock bottom ${positionDock.bottom}, bottom bar top ${bottomPanel.top}`
    );
  }
}

async function assertNoDanglingAriaControls(page) {
  // Every aria-controls must resolve, except a collapsed disclosure (aria-expanded="false").
// Checked with menus open too, since conditionally rendered targets only exist then.
  const sweep = () => page.evaluate(() => Array.from(document.querySelectorAll("[aria-controls]"))
    .filter((el) => el.getAttribute("aria-expanded") !== "false")
    .filter((el) => !document.getElementById(el.getAttribute("aria-controls")))
    .map((el) => (el.getAttribute("aria-label") || el.tagName) + "->#" + el.getAttribute("aria-controls")));

  const atRest = await sweep();
  if (atRest.length > 0) {
    throw new Error(`aria-controls pointing at nothing (at rest): ${atRest.join(", ")}`);
  }

  for (const label of ["Open settings", "Start new game"]) {
    const trigger = page.locator(`[aria-controls][aria-expanded][aria-label="${label}"]:visible`).first();
    if ((await trigger.count()) === 0) continue;
    await trigger.click();
    await page.waitForTimeout(400);
    const expanded = await trigger.getAttribute("aria-expanded");
    if (expanded !== "true") {
      throw new Error(`"${label}" did not report aria-expanded=true after opening`);
    }
    const whileOpen = await sweep();
    if (whileOpen.length > 0) {
      throw new Error(`aria-controls pointing at nothing (${label} open): ${whileOpen.join(", ")}`);
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
}

async function startLayoutAnalysis(page) {
  const start = page.getByTestId("start-engine-analysis");
  if (await start.isVisible()) await start.click();
}

/** On tall displays the board grows to its ceiling and the eval bar stays exactly board-height. */
async function assertLargeDisplayBoardAndEvalBar(page) {
  for (const viewport of [{ width: 1920, height: 1200 }, { width: 2560, height: 1440 }]) {
    await page.setViewportSize(viewport);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.waitForTimeout(600);

    const measured = await page.evaluate(() => {
      const board = document.querySelector(".xiangqi-board").getBoundingClientRect();
      const barEl = document.querySelector(".eval-bar");
      const bar = barEl ? barEl.getBoundingClientRect() : null;
      const stage = document.querySelector(".board-stage").getBoundingClientRect();
      return {
        boardWidth: Math.round(board.width),
        boardHeight: Math.round(board.height),
        ratio: board.width / board.height,
        insideStage: board.left >= stage.left - 1 && board.right <= stage.right + 1,
        fitsViewport: board.bottom <= window.innerHeight + 1,
        hasBar: Boolean(bar),
        barTopDelta: bar ? Math.round(bar.top - board.top) : null,
        barBottomDelta: bar ? Math.round(bar.bottom - board.bottom) : null,
      };
    });

    const where = `${viewport.width}x${viewport.height}`;

    // At or under 580px means the board is capped rather than sized by its room.
    if (measured.boardWidth <= 580) {
      throw new Error(
        `Board is ${measured.boardWidth}px wide at ${where}, which is the old 580px ceiling or ` +
        `below it. See --board-max-width in App.css.`
      );
    }
    if (Math.abs(measured.ratio - 0.9) > 0.01) {
      throw new Error(`Board is ${measured.ratio.toFixed(3)} rather than 9:10 at ${where}`);
    }
    if (!measured.insideStage || !measured.fitsViewport) {
      throw new Error(
        `Board escaped its row at ${where}: ${JSON.stringify(measured)}. An aspect-ratio box that ` +
        `outgrows its row slides up behind the top toolbar.`
      );
    }
    if (!measured.hasBar) {
      throw new Error(`No eval bar at ${where}, so its alignment went unchecked`);
    }
    if (measured.barTopDelta !== 0 || measured.barBottomDelta !== 0) {
      throw new Error(
        `Eval bar does not match the board at ${where}: top off by ${measured.barTopDelta}px, ` +
        `bottom off by ${measured.barBottomDelta}px. The bar is positioned against .board-wrap, ` +
        `which has to stay bounded by the same box as the board.`
      );
    }
  }
}

/**
 * Forced colours strip background images, so gradient-only fills vanish. Checks the eval bar
 * shares differ, the grid uses the system foreground, and sides differ by ring shape.
 */
async function assertForcedColoursRemainReadable(browser) {
  for (const colorScheme of ["light", "dark"]) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 820 },
      forcedColors: "active",
      colorScheme,
    });
    try {
      const page = await context.newPage();
      await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await startLayoutAnalysis(page);
      await page.waitForTimeout(700);

      const seen = await page.evaluate(() => {
        const style = (selector, prop) => {
          const el = document.querySelector(selector);
          return el ? getComputedStyle(el)[prop] : null;
        };
        return {
          active: matchMedia("(forced-colors: active)").matches,
          trackBg: style(".eval-bar-track", "backgroundColor"),
          fillBg: style(".eval-bar-red", "backgroundColor"),
          gridStroke: style(".grid-line", "stroke"),
          redOutline: style(".piece.red", "outlineStyle"),
          blackOutline: style(".piece.black", "outlineStyle"),
          pieceCount: document.querySelectorAll(".piece").length,
        };
      });

      const where = `forced colours, ${colorScheme}`;
      if (!seen.active) throw new Error(`${where}: the page did not report forced colours, so nothing was tested`);
      if (seen.pieceCount < 32) throw new Error(`${where}: only ${seen.pieceCount} pieces rendered`);

      // Transparent is the specific failure: a stripped gradient with nothing
      // behind it. Equal-to-the-track is the same defect seen from outside.
      if (!seen.fillBg || /rgba\(0, 0, 0, 0\)|transparent/.test(seen.fillBg) || seen.fillBg === seen.trackBg) {
        throw new Error(
          `${where}: the eval bar's fill is "${seen.fillBg}" against a track of "${seen.trackBg}", so the ` +
          `bar shows no proportion at all. A gradient has no colour left once background images are ` +
          `stripped -- give it a background-color in the forced-colors block in App.css.`
        );
      }
      if (!seen.gridStroke || /rgba\(0, 0, 0, 0\)/.test(seen.gridStroke)) {
        throw new Error(`${where}: board grid stroke is "${seen.gridStroke}"`);
      }
      if (seen.redOutline === seen.blackOutline) {
        throw new Error(
          `${where}: red and black pieces both use outline-style "${seen.redOutline}". Hue is not ` +
          `available here, so the ring shape is what tells the sides apart.`
        );
      }
    } finally {
      await context.close();
    }
  }
}

/** The skip link is the first tab stop, hidden until focused, and lands focus on a board square. */
async function assertSkipLinkReachesTheBoard(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(400);

  const offScreen = await page.evaluate(() => {
    const el = document.querySelector(".skip-link");
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return { bottom: rect.bottom, display: style.display, visibility: style.visibility };
  });
  if (!offScreen) throw new Error("No skip link on the page");
  if (offScreen.bottom > 0) {
    throw new Error(`Skip link is on screen before it is focused (bottom ${offScreen.bottom})`);
  }
  // display:none or visibility:hidden would take it out of the tab order, which
  // is the one place it has to be.
  if (offScreen.display === "none" || offScreen.visibility === "hidden") {
    throw new Error(`Skip link is hidden in a way that removes it from the tab order: ${JSON.stringify(offScreen)}`);
  }

  await page.keyboard.press("Tab");
  const focusedSkipLink = await page.evaluate(
    () => Boolean(document.activeElement && document.activeElement.classList.contains("skip-link"))
  );
  if (!focusedSkipLink) throw new Error("The first tab stop is not the skip link");

  // Wait for the slide-in transition before measuring.
  await page
    .waitForFunction(() => {
      const el = document.querySelector(".skip-link");
      return Boolean(el) && el.getBoundingClientRect().top >= 0;
    }, null, { timeout: 5000 })
    .catch(() => {
      throw new Error("The skip link stayed off screen while focused");
    });

  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  const landed = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      onBoard: Boolean(el && el.closest && el.closest(".xiangqi-board")),
      label: el ? el.getAttribute("aria-label") : null,
    };
  });
  if (!landed.onBoard) {
    throw new Error(`Skip link did not move focus to the board: ${JSON.stringify(landed)}`);
  }
}

/**
 * An open dialog makes everything outside it inert, not just tab-trapped. Two dialogs can be
 * open at once (recovery modal over the New Game menu) and both must stay live.
 */
async function assertAnOpenDialogHidesThePageBehindIt(browser) {
  // An isolated context: the shared page clears the auto-save key on every
  // navigation, and the last case here needs that key to survive one.
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 900 });
  try {
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const behind = () => page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
    if (!dialogs.length) return { dialogs: 0, reachable: [] };
    const reachable = [];
    const selector = 'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
    for (const el of document.querySelectorAll(selector)) {
      if (dialogs.some((dialog) => dialog.contains(el))) continue;
      if (el.closest('[aria-hidden="true"]') || el.closest("[inert]")) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      reachable.push(`${el.tagName.toLowerCase()}:${el.getAttribute("aria-label") || (el.textContent || "").trim().slice(0, 24)}`);
    }
    return { dialogs: dialogs.length, reachable: [...new Set(reachable)].slice(0, 6), count: reachable.length };
  });

  const openings = [
    ["New game", () => [...document.querySelectorAll("button")]
      .find((b) => /Start new game/.test(b.getAttribute("aria-label") || ""))?.click()],
    ["Settings", () => [...document.querySelectorAll("button")]
      .find((b) => /settings/i.test(b.getAttribute("aria-label") || ""))?.click()],
  ];
  for (const [name, open] of openings) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await page.evaluate(open);
    await page.waitForTimeout(400);
    const state = await behind();
    if (state.dialogs < 1) throw new Error(`${name} did not open a modal dialog to check.`);
    if (state.count > 0) {
      throw new Error(`With ${name} open, ${state.count} controls behind it are still in the accessibility tree: ${JSON.stringify(state.reachable)}`);
    }
  }

  // The board editor, which renders one level deeper than the others.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await page.evaluate(() => [...document.querySelectorAll("button")]
    .find((b) => /Start new game/.test(b.getAttribute("aria-label") || ""))?.click());
  await page.waitForTimeout(300);
  await page.getByTestId('new-game-tab-setup').click(); await page.getByTestId("open-board-editor-btn").click();
  await page.waitForSelector('[data-testid="board-editor"]', { timeout: 15000 });
  await page.waitForTimeout(400);
  const editor = await behind();
  if (editor.count > 0) {
    throw new Error(`With the board editor open, ${editor.count} controls behind it are still reachable: ${JSON.stringify(editor.reachable)}`);
  }

  // Recovery modal over the New Game menu: play a game, then load with nothing in the URL.
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".auto-save-modal", { timeout: 15000 });
  await page.evaluate(() => [...document.querySelectorAll("button")]
    .find((b) => /Start new game/.test(b.getAttribute("aria-label") || ""))?.click());
  await page.waitForTimeout(400);
  const stacked = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
    return {
      dialogs: dialogs.length,
      inerted: dialogs.filter((dialog) => dialog.closest("[inert]"))
        .map((dialog) => dialog.getAttribute("aria-label") || String(dialog.className)),
    };
  });
  if (stacked.dialogs < 2) {
    throw new Error(`Expected the recovery modal and the New Game menu open together; saw ${stacked.dialogs}.`);
  }
  if (stacked.inerted.length) {
    throw new Error(`One of two open dialogs was made inert by the other: ${JSON.stringify(stacked)}`);
  }
  } finally {
    await context.close();
  }
}

/**
 * Every tab stop paints a focus outline. Uses real Tab presses because :focus-visible ignores
 * programmatic focus; body.focus() doesn't reset the tab position.
 */
async function assertEveryTabStopShowsItsFocus(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const read = () => page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || "");
    const transparent = /^rgba\(.*,\s*0\)$/.test(style.outlineColor);
    return {
      key: `${el.tagName.toLowerCase()}.${cls.trim().split(/\s+/).slice(0, 2).join(".")}` +
        `|${el.getAttribute("data-testid") || ""}|${(el.getAttribute("aria-label") || (el.textContent || "").trim()).slice(0, 28)}`,
      focusVisible: el.matches(":focus-visible"),
      outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
      painted: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 1 && !transparent,
      shadowed: style.boxShadow !== "none",
      sized: box.width >= 2 && box.height >= 2,
    };
  });

  const bare = [];
  const unsized = [];
  let stops = 0;
  for (const [panel, open] of [
    ["board", null],
    ["library", () => document.querySelector('button[aria-label="Open game library"]')?.click()],
    ["settings", () => [...document.querySelectorAll("button")].find((b) => /settings/i.test(b.getAttribute("aria-label") || ""))?.click()],
  ]) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    if (open) await page.evaluate(open);
    await page.waitForTimeout(400);
    // Body takes a tabindex so focusing it actually lands, which is what puts
    // the next Tab at the start of the order rather than wherever focus was.
    await page.evaluate(() => {
      document.activeElement?.blur?.();
      document.body.setAttribute("tabindex", "-1");
      document.body.focus();
    });
    const seen = new Set();
    for (let i = 0; i < 90; i += 1) {
      await page.keyboard.press("Tab");
      const stop = await read();
      if (!stop) continue;
      if (seen.has(stop.key)) { if (seen.size > 4) break; continue; }
      seen.add(stop.key);
      stops += 1;
      if (!stop.sized) { unsized.push(`${panel} ${stop.key}`); continue; }
      if (!stop.focusVisible) continue;
      if (!stop.painted && !stop.shadowed) bare.push(`${panel} ${stop.key} outline=${stop.outline}`);
    }
  }

  if (stops < 40) {
    throw new Error(`Only ${stops} tab stops were walked; the order should be far longer, so the walk did not start at the top.`);
  }
  if (bare.length) {
    throw new Error(
      `A control takes keyboard focus and paints nothing to say so. Add it to the ` +
      `\`:focus-visible\` selector list in App.css:\n  ${bare.slice(0, 8).join("\n  ")}`
    );
  }
  if (unsized.length) {
    throw new Error(`A tab stop has no box to show a ring on:\n  ${unsized.slice(0, 6).join("\n  ")}`);
  }
}

/** Closing a dialog (including the command palette, by Escape or by running a command) restores focus to its opener. */
async function assertDialogsReturnFocusOnClose(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(400);

  for (const name of [/Start new game/i, /Open settings/i, /Open commands/i]) {
    const trigger = page.getByRole("button", { name });
    if (!(await trigger.count())) throw new Error(`No trigger matching ${name}`);

    await trigger.first().focus();
    const before = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? null);
    await page.keyboard.press("Enter");
    const tookFocus = await page
      .waitForFunction((trigger) => {
        const el = document.activeElement;
        return Boolean(el) && el !== document.body && el.getAttribute("aria-label") !== trigger;
      }, before, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!tookFocus) throw new Error(`${before}: opening left focus on the body`);

    await page.keyboard.press("Escape");
    await page
      .waitForFunction((trigger) => document.activeElement?.getAttribute("aria-label") === trigger,
        before, { timeout: 5000 })
      .catch(() => {});

    const after = await page.evaluate(() => ({
      label: document.activeElement?.getAttribute("aria-label") ?? null,
      isBody: document.activeElement === document.body,
    }));
    if (after.isBody || after.label !== before) {
      throw new Error(
        `Closing the dialog opened from "${before}" left focus on ` +
        `${after.isBody ? "document.body" : `"${after.label}"`} rather than returning it. ` +
        `A reader who opened it from the keyboard has lost their place.`
      );
    }
  }

  // Flip twice to leave the stored orientation unchanged for later assertions.
  const runFlip = async () => {
    const paletteTrigger = page.getByRole("button", { name: /Open commands/i });
    await paletteTrigger.first().focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(350);
    await page.keyboard.type("flip");
    await page.waitForTimeout(250);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    return page.evaluate(() => ({
      label: document.activeElement?.getAttribute("aria-label") ?? null,
      isBody: document.activeElement === document.body,
    }));
  };

  const afterRun = await runFlip();
  if (afterRun.isBody) {
    throw new Error("Running a command from the palette left focus on document.body");
  }
  await runFlip();
}

/** Independent reference: the expected board is computed here, not by the app's own rules. */
function boardAfterPlies(moves, plies) {
  const START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR";
  const rows = START.split("/").map((row) => {
    const out = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i += 1) out.push("");
      else out.push(ch);
    }
    return out;
  });
  const file = (ch) => ch.charCodeAt(0) - 97;
  const at = (f, r) => rows[9 - r][f];
  const set = (f, r, v) => { rows[9 - r][f] = v; };
  for (let i = 0; i < plies; i += 1) {
    const mv = moves[i];
    set(file(mv[2]), Number(mv[3]), at(file(mv[0]), Number(mv[1])));
    set(file(mv[0]), Number(mv[1]), "");
  }
  const placement = rows.map((row) => {
    let out = "";
    let run = 0;
    for (const cell of row) {
      if (!cell) { run += 1; continue; }
      if (run) { out += run; run = 0; }
      out += cell;
    }
    if (run) out += run;
    return out;
  }).join("/");
  return { placement, side: plies % 2 === 0 ? "w" : "b" };
}

async function assertBoardMatchesThePlyItIsOn(page) {
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9", "g3g4", "g6g5",
                 "b2b6", "h7h3", "c3c4", "c6c5", "b6c6", "h3h9", "i0i1", "i9i8"];

  await page.setViewportSize({ width: 1280, height: 820 });

  // Load each prefix directly; the move controls depend on the current ply.
  for (const plies of [0, 1, 5, 12, MOVES.length]) {
    const query = plies === 0 ? "" : `?moves=${MOVES.slice(0, plies).join("+")}`;
    await page.goto(`http://127.0.0.1:8192/web-xiangqi/${query}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(1200);
    for (const name of [/start fresh|keep the link/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    await page.waitForTimeout(600);

    const shown = await page.evaluate(() => {
      const el = document.querySelector(".bottombar-fen");
      const fen = el?.getAttribute("title") || el?.textContent?.replace(/^FEN:\s*/, "") || "";
      // Notes have their own character counter. Read the move control's
      // accessible value rather than an unrelated fraction elsewhere on the page.
      const counter = (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") || null;
      return { placement: fen.split(" ")[0], side: fen.split(" ")[1], counter };
    });
    const want = boardAfterPlies(MOVES, plies);

    if (shown.counter !== `${plies} / ${plies}`) {
      throw new Error(`Loading ${plies} plies left the counter at ${shown.counter}`);
    }
    if (shown.placement !== want.placement || shown.side !== want.side) {
      throw new Error(
        `After ${plies} plies the board is not the position those moves reach.\n` +
        `  expected ${want.placement} ${want.side}\n` +
        `  shown    ${shown.placement} ${shown.side}`
      );
    }
  }
}

/**
 * The arrow-key shortcuts advertised in WatchControls tooltips work, and do not move the game
 * while the board (which uses the same keys) has focus.
 */
async function assertAdvertisedMoveShortcuts(page) {
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9"];
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${MOVES.join("+")}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(600);
  // Somewhere that is not a control, so the global listener is what responds.
  await page.evaluate(() => document.body.click());

  const ply = () => page.evaluate(
    () => Number(document.querySelector(".wc-scrubber")?.value ?? -1)
  );

  // Wait for the ply to change rather than a fixed delay.
  const press = async (key, expected, what) => {
    await page.keyboard.press(key);
    const landed = await page
      .waitForFunction(
        (want) => Number(document.querySelector(".wc-scrubber")?.value ?? -1) === want,
        expected,
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!landed) {
      throw new Error(`${key} should ${what}: expected ply ${expected}, got ${await ply()}`);
    }
  };

  await press("ArrowUp", 0, "jump to the first position");
  await press("ArrowRight", 1, "step to the next move");
  await press("ArrowRight", 2, "step to the next move");
  await press("ArrowLeft", 1, "step back a move");
  await press("ArrowDown", MOVES.length, "jump to the latest move");

  // With the board focused the arrows belong to the board's own cursor.
  await page.getByRole("button", { name: "Skip to board", exact: true }).focus();
  await page.keyboard.press("Enter");
  // The skip action reveals the mobile board before focusing it on the next
  // animation frame. Check the completed handoff rather than the key event.
  await page.waitForFunction(
    () => Boolean(document.activeElement && document.activeElement.closest(".xiangqi-board")),
    {},
    { timeout: 5000 },
  );
  const before = await ply();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(300);
  const after = await ply();
  if (after !== before) {
    throw new Error(
      `An arrow pressed with the board focused moved the game from ply ${before} to ${after}. ` +
      `The board and the move controls both listen for arrows; only one may act.`
    );
  }
}

/** Each notation setting (Chinese, WXF, UCI) changes the move list text. Engine-free. */
async function assertNotationStylesRenderDifferently(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2+h9g7", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(500);
  await page.locator("button:visible", { hasText: /Tree/ }).first().click().catch(() => {});
  await page.waitForTimeout(500);

  const firstRow = () => page.evaluate(() => {
    const row = document.querySelector(".mtree-row");
    return row ? row.innerText.replace(/\s+/g, " ").trim() : "";
  });

  const expected = [
    ["WXF", "C2=5"],
    ["中文", "炮二平五"],
    ["UCI", "H2"],
  ];

  // Wait for real conditions, not fixed delays.
  const openSettings = async () => {
    await page.getByRole("button", { name: /Open settings/i }).click();
    await page.waitForSelector('button[aria-label*="notation" i]', { timeout: 5000 });
  };

  const seen = [];
  for (const [style, marker] of expected) {
    await openSettings();
    const choice = page.locator(`button[aria-label*="${style} notation" i]`).first();
    if (!(await choice.count())) throw new Error(`No setting offering ${style} notation`);
    await choice.click();
    await page.keyboard.press("Escape");

    const arrived = await page
      .waitForFunction((want) => {
        const row = document.querySelector(".mtree-row");
        return Boolean(row) && row.innerText.includes(want);
      }, marker, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!arrived) {
      throw new Error(`With ${style} chosen the move list reads "${await firstRow()}", which does not contain ${marker}`);
    }
    seen.push(await firstRow());
  }

  if (new Set(seen).size !== seen.length) {
    throw new Error(`Two notation styles rendered the same move list: ${JSON.stringify(seen)}`);
  }

  // Restore the notation; later assertions on this page read the move list.
  await openSettings();
  await page.locator('button[aria-label*="WXF notation" i]').first().click();
  await page.keyboard.press("Escape");
  await page
    .waitForFunction(() => document.querySelector(".mtree-row")?.innerText.includes("C2=5") ?? false,
      null, { timeout: 5000 })
    .catch(() => {});
}

/**
 * Pre-versioning storage keys (preferences, auto-save, library) are migrated by the app itself.
 * Payloads are real ones the app wrote.
 */
const LEGACY_PREFERENCES = '{"assistMode":"coach","orientation":"black","showArrows":true,"soundEnabled":true,"searchDepth":22,"analysisEngineMode":"optimized","enginePvLineCount":3,"aiStrength":5,"aiSpeed":"normal","notationStyle":"wxf"}';
const LEGACY_AUTO_SAVE = '{"version":1,"savedAt":1788216790137,"game":{"gameMode":"PvP","moves":["h2e2","h9g7"],"opening":"Central Cannon vs Horse Defence","finalEval":22,"result":"ongoing","id":"auto-save","savedAt":1788216790137}}';
const LEGACY_LIBRARY = '[{"id":"f48fad07-521c-4bd6-aacf-1b0eac7a797d","savedAt":1788216787901,"gameMode":"PvP","moves":["h2e2","h9g7"],"result":"ongoing","opening":"Central Cannon vs Horse Defence"}]';

/** The letter piece set uses WXF letters, survives a reload, and is not the default. */
async function assertThePieceStyleSettingDrawsLetters(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const glyphs = () => page.evaluate(() => {
    const at = (file, rank) => {
      const target = document.querySelector(`.xiangqi-board .piece[data-file="${file}"][data-rank="${rank}"]`);
      return target?.textContent?.trim() ?? "";
    };
    return { redGeneral: at(4, 0), blackHorse: at(1, 9), redElephant: at(2, 0), letterClass: document.querySelectorAll(".piece.piece-letter").length };
  });
  const before = await glyphs();
  if (before.redGeneral !== "帥" || before.blackHorse !== "馬" || before.letterClass !== 0) {
    throw new Error(`The board did not start with the traditional set: ${JSON.stringify(before)}`);
  }

  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByTestId("piece-style-letters").click();
  await page.keyboard.press("Escape");
  const letters = await glyphs();
  if (letters.redGeneral !== "K" || letters.blackHorse !== "H" || letters.redElephant !== "E" || letters.letterClass !== 32) {
    throw new Error(`The letter set did not draw WXF letters: ${JSON.stringify(letters)}`);
  }

  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const kept = await glyphs();
  if (kept.redGeneral !== "K" || kept.letterClass !== 32) {
    throw new Error(`The piece style did not survive a reload: ${JSON.stringify(kept)}`);
  }
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
}

async function assertDataFromBeforeTheKeyRenameStillArrives(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  // Seed via evaluate + reload, not addInitScript (which would re-seed on every later navigation).
  await page.evaluate(([prefs, auto, lib]) => {
    localStorage.clear();
    localStorage.setItem("xiangqi-app-preferences", prefs);  // legacy-key-on-purpose
    localStorage.setItem("xiangqi-auto-saved-game", auto);  // legacy-key-on-purpose
    localStorage.setItem("xiangqi-game-library", lib);  // legacy-key-on-purpose
  }, [LEGACY_PREFERENCES, LEGACY_AUTO_SAVE, LEGACY_LIBRARY]);

  try {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(1200);

    const state = await page.evaluate(() => ({
      promoted: {
        preferences: localStorage.getItem("xiangqi:preferences:v1") !== null,
        autoSave: localStorage.getItem("xiangqi:auto-saved-game:v1") !== null,
        library: localStorage.getItem("xiangqi:library:v1") !== null,
      },
      leftBehind: {
        preferences: localStorage.getItem("xiangqi-app-preferences") !== null,  // legacy-key-on-purpose
        autoSave: localStorage.getItem("xiangqi-auto-saved-game") !== null,  // legacy-key-on-purpose
        library: localStorage.getItem("xiangqi-game-library") !== null,  // legacy-key-on-purpose
      },
      offersTheUnfinishedGame: /Unfinished game/i.test(document.body.innerText),
      // Read orientation off the board: bottom-left is i9 with Black at the bottom, a0 with Red.
      bottomLeftSquare: (() => {
        const squares = [...document.querySelectorAll("[data-file][data-rank]")];
        let best = null;
        let bestScore = -Infinity;
        for (const square of squares) {
          const rect = square.getBoundingClientRect();
          const score = rect.top - rect.left;
          if (score > bestScore) { bestScore = score; best = square; }
        }
        return best?.getAttribute("aria-label") || "";
      })(),
    }));

    for (const [name, ok] of Object.entries(state.promoted)) {
      if (!ok) throw new Error(`${name} was not promoted to its versioned key.`);
    }
    for (const [name, left] of Object.entries(state.leftBehind)) {
      if (left) throw new Error(`${name} was left under its old key after promotion.`);
    }
    if (!state.offersTheUnfinishedGame) {
      throw new Error("An auto-saved game from before the rename was not offered back.");
    }
    if (!/^i9,/.test(state.bottomLeftSquare)) {
      throw new Error(
        `A saved orientation of black was not applied: the bottom-left square is ` +
        `"${state.bottomLeftSquare}" rather than i9. Moving the key is only half of it.`
      );
    }

    // And the library, which is the part a reader would miss most.
    const dismiss = page.getByRole("button", { name: /start fresh|keep the link|restore/i });
    if (await dismiss.count()) await dismiss.first().click().catch(() => {});
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Open game library/i }).first().click();
    const found = await page
      .waitForFunction(() => document.querySelectorAll(".lib-card").length > 0, null, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    const text = await page.locator(".lib-card").allInnerTexts().then(cards => cards.join("\n"));
    if (!found || !/Central Cannon/.test(text)) {
      throw new Error("A library saved before the rename did not survive it.");
    }
    await page.keyboard.press("Escape");
  } finally {
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* private mode */ } });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  }
}

/** The library explorer counts the user's own saved games for this position (library seeded via storage). */
async function assertLibraryExplorerCountsOwnGames(page) {
  const GAMES = [
    ["h2e2", "h9g7", "c3c4", "c6c5", "b0c2"],
    ["h2e2", "h9g7", "c3c4", "i9i8", "b2b4"],
    ["h2e2", "h9g7", "g3g4", "g6g5", "h0g2"],
  ];

  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate((games) => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify(games.map((moves, index) => ({
      id: `explorer-fixture-${index}`,
      savedAt: 1700000000000 + index,
      gameMode: "PvP",
      moves,
      result: "ongoing",
    }))));
  }, GAMES);

  const readCard = async (moves) => {
    await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${moves.join("+")}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(1200);
    for (const name of [/start fresh|keep the link/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    await page.waitForTimeout(900);
    return page.evaluate(() => {
      const card = document.querySelector(".library-explorer-card");
      if (!card) return null;
      return {
        games: Number(card.querySelector(".opening-candidates-head strong")?.textContent?.trim() ?? "0"),
        rows: [...card.querySelectorAll('[data-testid^="library-continuation-"]')].map((b) => b.textContent.replace(/\s+/g, " ").trim()),
      };
    });
  };

  // All three games passed through here, two of them continuing the same way.
  const shared = await readCard(["h2e2", "h9g7"]);
  if (!shared) throw new Error("No library card at a position three saved games reached");
  if (shared.games !== 3) throw new Error(`Library card counted ${shared.games} games where three reached the position`);
  if (shared.rows.length !== 2) {
    throw new Error(`Expected two continuations from three games, got ${JSON.stringify(shared.rows)}`);
  }
  if (!shared.rows[0].includes("2 games") || !shared.rows[1].includes("1 game")) {
    throw new Error(`Continuations are not split two and one: ${JSON.stringify(shared.rows)}`);
  }

  // A position only one of them reached.
  const narrow = await readCard(["h2e2", "h9g7", "g3g4"]);
  if (!narrow || narrow.games !== 1) {
    throw new Error(`Expected one game at a position only one reached, got ${JSON.stringify(narrow)}`);
  }

  // And a position none of them reached says nothing at all.
  const absent = await readCard(["b2e2", "b9c7"]);
  if (absent) throw new Error(`Library card appeared for a position no saved game reached: ${JSON.stringify(absent)}`);

  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:library:v1"); } catch { /* ignore */ } });
}

/** Play From Here keeps the position and gives the user the side to move (Black after five plies). */
async function assertPlayFromHereKeepsThePosition(page) {
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0"];
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${MOVES.join("+")}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(700);

  const read = () => page.evaluate(() => ({
    workspace: document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() ?? null,
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") ?? null,
    plies: (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") ?? null,
    mode: (document.body.innerText.match(/Local board|You play (?:Red|Black)|AI exhibition/) || [])[0] ?? null,
    orientation: document.querySelector(".xiangqi-board-container")?.getAttribute("data-orientation") ?? null,
  }));

  const before = await read();
  if (!before.fen || !before.fen.includes(" b ")) {
    throw new Error(`Expected Black to move after five plies, got ${before.fen}`);
  }

  const button = page.locator("button:visible", { hasText: /Play From Here/i }).first();
  if (!(await button.count())) throw new Error("No Play From Here control");
  await button.click();
  await page
    .waitForFunction(
      () => document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() === "Play",
      null, { timeout: 5000 },
    )
    .catch(() => {});

  const after = await read();
  if (after.workspace !== "Play") throw new Error(`Play From Here left the workspace on ${after.workspace}`);
  // Check colour first; the wrong colour also breaks the position check below.
  if (after.mode !== "You play Black") {
    throw new Error(`Black is on move, so the reader should take Black; the mode reads "${after.mode}"`);
  }
  // And the board turns to face them, as it does for a new game as Black.
  if (after.orientation !== "black") {
    throw new Error(`Playing on as Black should put Black at the bottom; the board reads "${after.orientation}"`);
  }
  if (after.fen !== before.fen) {
    throw new Error(`Play From Here changed the position.\n  was ${before.fen}\n  now ${after.fen}`);
  }
  if (after.plies !== before.plies) {
    throw new Error(`Play From Here changed the move count: ${before.plies} -> ${after.plies}`);
  }

  // Back to Analysis: the workspace is shared with everything after this.
  await page.locator(".top-mode-pills button", { hasText: /^Analysis$/ }).first().click().catch(() => {});
  await page.waitForTimeout(600);
  // And the flipped board is a stored preference; the keyboard checks that
  // follow on this page walk a red-at-bottom board.
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
}

/** Single moves animate in both directions on the same nodes; jumps replace nodes without sliding. */
async function assertBoardAnimatesAMoveInBothDirections(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2+h9g7+b0c2+c6c5", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".piece", { timeout: 30000 });
  await page.waitForTimeout(1200);

  // Where every piece is now, keyed by the node, so a replaced node is
  // distinguishable from one that merely moved.
  const mark = () => page.evaluate(() => {
    window.__animRects = new Map();
    for (const node of document.querySelectorAll(".piece")) {
      window.__animRects.set(node, node.getBoundingClientRect().toJSON());
    }
  });

  // Sample frames: report max displacement, mid-flight sightings and replaced nodes separately.
  const sample = () => page.evaluate(async () => {
    let settled = { dx: 0, dy: 0 };
    let sawPartial = false;
    const seen = [];
    for (let frame = 0; frame < 14; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      for (const node of document.querySelectorAll(".piece")) {
        const was = window.__animRects.get(node);
        if (!was) continue;
        const now = node.getBoundingClientRect();
        const dx = Math.round(now.x - was.x);
        const dy = Math.round(now.y - was.y);
        if (!dx && !dy) continue;
        seen.push({ frame, dx, dy });
        if (Math.abs(dx) > Math.abs(settled.dx)) settled.dx = dx;
        if (Math.abs(dy) > Math.abs(settled.dy)) settled.dy = dy;
      }
    }
    for (const step of seen) {
      const shortOfX = Math.abs(step.dx) < Math.abs(settled.dx);
      const shortOfY = Math.abs(step.dy) < Math.abs(settled.dy);
      if (shortOfX || shortOfY) sawPartial = true;
    }
    const live = new Set(document.querySelectorAll(".piece"));
    let replaced = 0;
    for (const node of window.__animRects.keys()) if (!live.has(node)) replaced += 1;
    return { moved: Math.abs(settled.dx) + Math.abs(settled.dy), sawPartial, replaced };
  });

  const stepped = async (label, selector) => {
    await mark();
    await page.click(selector);
    const result = await sample();
    await page.waitForTimeout(450);
    return { label, ...result };
  };

  const back = await stepped("stepping back", '.wc-nav button[aria-label="Go to previous move"]');
  const forward = await stepped("stepping forward", '.wc-nav button[aria-label="Go to next move"]');

  for (const step of [back, forward]) {
    if (step.replaced > 0) {
      throw new Error(
        `${step.replaced} piece element(s) were destroyed and recreated while ` +
        `${step.label}, so there is nothing for the slide in Board.css to carry. ` +
        `A piece must keep its DOM node across a move: see the key on the piece ` +
        `list in Board.tsx and utils/pieceIdentity.ts.`
      );
    }
    if (step.moved === 0) {
      throw new Error(
        `No piece moved while ${step.label}, so this check proves nothing about ` +
        `the animation. The navigation control it clicks has probably moved.`
      );
    }
    if (!step.sawPartial) {
      throw new Error(
        `The board does not animate when ${step.label}: the piece was painted ` +
        `${step.moved}px from where it started on the very first frame, having ` +
        `never been caught part of the way. Board.css asks for a 100ms slide, so ` +
        `check whether the piece is being replaced, reordered or delayed -- ` +
        `see the pieces list in Board.tsx and utils/pieceIdentity.ts.`
      );
    }
  }

  // A jump is not a move, and nothing may slide across one.
  await mark();
  await page.click('.wc-nav button[aria-label="Go to first position"]');
  const jump = await sample();
  if (jump.replaced === 0) {
    throw new Error(
      "Jumping to the start of the game kept every piece element, which means " +
      "identity was carried across a position change that is not a move. The " +
      "no-animation result below would then be luck rather than the rebuild."
    );
  }
  if (jump.sawPartial) {
    throw new Error(
      "Jumping to the start of the game animated a piece across the board. " +
      "Identity is only carried when two positions differ by a single move; " +
      "carrying it across a jump slides pieces along paths no move ever took."
    );
  }
}

/** The move list is one tab stop; arrows, Home and End move between chips. */
async function assertTheMoveTreeIsOneTabStop(page) {
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9", "h0g2", "c6c5"];
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${MOVES.join("+")}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".mtree-chip", { timeout: 30000 });
  await page.waitForTimeout(500);

  const stops = await page.evaluate(() => {
    const chips = [...document.querySelectorAll(".mtree-chip")];
    const active = chips.filter((chip) => chip.tabIndex === 0);
    return { chips: chips.length, stops: active.length, stopIsCurrent: active[0]?.getAttribute("aria-current") === "step" };
  });
  if (stops.chips !== MOVES.length || stops.stops !== 1 || !stops.stopIsCurrent) {
    throw new Error(`The move list did not present a single tab stop on the current move: ${JSON.stringify(stops)}`);
  }

  const focusedUci = () => page.evaluate(() => {
    const el = document.activeElement;
    if (!el || !el.classList.contains("mtree-chip")) return null;
    return el.getAttribute("data-node-id");
  });
  const nodeOf = (index) => page.evaluate((i) => document.querySelectorAll(".mtree-chip")[i]?.getAttribute("data-node-id") ?? null, index);

  await page.locator('.mtree-chip[tabindex="0"]').focus();
  await page.keyboard.press("ArrowLeft");
  if (await focusedUci() !== await nodeOf(6)) throw new Error("ArrowLeft did not move to the previous move");
  await page.keyboard.press("ArrowUp");
  // Rows: [h2e2 h9g7] [b0c2 b9c7] [a0b0 a9b9] [h0g2 c6c5]; Up from h0g2 lands on a0b0.
  if (await focusedUci() !== await nodeOf(4)) throw new Error("ArrowUp did not move to the chip above");
  await page.keyboard.press("ArrowRight");
  if (await focusedUci() !== await nodeOf(5)) throw new Error("ArrowRight did not move to the next move");
  await page.keyboard.press("ArrowDown");
  if (await focusedUci() !== await nodeOf(7)) throw new Error("ArrowDown did not move to the chip below");
  await page.keyboard.press("Home");
  if (await focusedUci() !== await nodeOf(0)) throw new Error("Home did not move to the first move");
  await page.keyboard.press("End");
  if (await focusedUci() !== await nodeOf(7)) throw new Error("End did not move to the last move");

  // The stop follows focus: the last chip is now the one Tab lands on.
  const after = await page.evaluate(() => {
    const active = [...document.querySelectorAll(".mtree-chip")].filter((chip) => chip.tabIndex === 0);
    return { stops: active.length, stopNode: active[0]?.getAttribute("data-node-id") ?? null, focusNode: document.activeElement?.getAttribute("data-node-id") ?? null };
  });
  if (after.stops !== 1 || after.stopNode !== after.focusNode) {
    throw new Error(`The move list's tab stop did not follow focus: ${JSON.stringify(after)}`);
  }
  // And Enter on a chip still navigates, since the chips are buttons.
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".wc-meta strong")?.textContent?.trim() === "1 / 8", null, { timeout: 5000 });
}

/** The breadcrumb and the move list show the same move numbers (not ply indices). */
async function assertBreadcrumbAndMoveListAgreeOnMoveNumbers(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(
    "http://127.0.0.1:8192/web-xiangqi/?moves=h2c2+b7e7+c2c1+i9i8+b2f2+i8f8+e0e1+d9e8",
    { waitUntil: "domcontentloaded", timeout: 60000 },
  );
  await page.waitForSelector(".tree-breadcrumb-chip", { timeout: 30000 });
  await page.getByTestId("move-tree-row-label-3").waitFor({ timeout: 10000 });

  const read = await page.evaluate(() => ({
    chips: [...document.querySelectorAll(".tree-breadcrumb-chip")].map((chip) =>
      (chip.textContent || "").replace("/", "").trim()),
    rows: [...document.querySelectorAll(".mtree-num")].map((cell) =>
      (cell.textContent || "").trim()),
  }));

  const moveChips = read.chips.filter((text) => /^\d/.test(text));
  if (moveChips.length !== 8 || read.rows.length !== 4) {
    throw new Error(
      `Expected 8 move chips over 4 move-list rows, got ${moveChips.length} and ` +
      `${read.rows.length}. The fixture no longer loads eight plies, so nothing ` +
      `below is about numbering.`
    );
  }

  const highest = (labels) =>
    Math.max(...labels.map((label) => Number((label.match(/^(\d+)/) || [])[1] ?? 0)));
  const chipHigh = highest(moveChips);
  const rowHigh = highest(read.rows);
  if (chipHigh !== rowHigh) {
    throw new Error(
      `The breadcrumb's last move is numbered ${chipHigh} and the move list ` +
      `numbers the same move ${rowHigh}. Eight plies are four moves; a chip ` +
      `numbered ${chipHigh} is counting plies and punctuating them as moves. ` +
      `Both surfaces read utils/moveNumbering.ts -- one of them has stopped.`
    );
  }

  // Red gets "N." and Black "N...".
  const shapes = moveChips.map((text) => (/^\d+\.\.\./.test(text) ? "b" : "w"));
  if (shapes.join("") !== "wbwbwbwb") {
    throw new Error(
      `Breadcrumb chips alternate ${shapes.join("")} rather than wbwbwbwb. ` +
      `Black's move is written "20..." and Red's "20.", which is the ` +
      `convention every record uses and what tells the two chips apart.`
    );
  }
}

/**
 * Drag-to-move works beside click-to-move. Pieces are not selected on pointerdown, or the
 * following click would deselect. Mouse only: touch drag would need touch-action: none.
 */
async function assertPiecesCanBeDraggedWithoutBreakingClicks(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(400);

  const centre = async (file, rank) => {
    const box = await page.locator(`.hitbox[data-file="${file}"][data-rank="${rank}"]`).boundingBox();
    if (!box) throw new Error(`No square at file ${file} rank ${rank}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const ply = () => page.evaluate(() =>
    Number(document.querySelector(".wc-scrubber")?.value ?? -1));
  const dragSquare = async (fromFile, fromRank, toFile, toRank) => {
    const from = await centre(fromFile, fromRank);
    const to = await centre(toFile, toRank);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 4, { steps: 3 });
    const lifted = await page.locator(".piece.dragging").count();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    return lifted;
  };

  // A fast first movement can leave the entire board before another pointer
  // event hits a square. Releasing there must still end the gesture.
  const cannon = await centre(7, 2);
  await page.mouse.move(cannon.x, cannon.y);
  await page.mouse.down();
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await page.mouse.move(cannon.x, cannon.y - 12);
  if (await page.locator('.piece.dragging').count()) {
    throw new Error('A released piece follows the mouse after a fast drag outside the board.');
  }

  for (const cancellation of ['blur', 'capture-loss', 'pointercancel']) {
    await page.mouse.move(cannon.x, cannon.y);
    await page.evaluate(() => {
      document.querySelector('.hitbox[data-file="7"][data-rank="2"]').addEventListener('pointerdown', event => {
        window.__movementPointerId = event.pointerId;
      }, { once: true });
    });
    await page.mouse.down();
    await page.mouse.move(cannon.x - 12, cannon.y);
    await page.evaluate(kind => {
      const square = document.querySelector('.hitbox[data-file="7"][data-rank="2"]');
      if (kind === 'blur') window.dispatchEvent(new Event('blur'));
      else if (kind === 'capture-loss') square.releasePointerCapture(window.__movementPointerId);
      else square.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: window.__movementPointerId }));
    }, cancellation);
    // Native capture loss is delivered with the next pointer event.
    await page.mouse.move(cannon.x - 14, cannon.y);
    if (await page.locator('.piece.dragging').count()) {
      throw new Error(`A piece remains attached to the pointer after ${cancellation}.`);
    }
    await page.mouse.up();
  }

  // Red's centre cannon, dragged.
  const lifted = await dragSquare(7, 2, 4, 2);
  if (lifted !== 1) {
    throw new Error(
      `Dragging a piece lifted ${lifted} pieces rather than 1. The piece under ` +
      `the cursor should carry the .dragging class while the button is held.`
    );
  }
  if (await ply() !== 1) {
    throw new Error("Dragging Red's cannon from h2 to e2 did not play the move.");
  }
  if (await page.locator(".piece.dragging").count() !== 0) {
    throw new Error("A piece was left in the dragging state after the drop.");
  }

  // Black to move. Clicking a piece selects it and clicking it again lets go --
  // the behaviour that selecting on pointerdown would have broken.
  const black = await centre(1, 9);
  await page.mouse.click(black.x, black.y);
  await page.waitForTimeout(250);
  if (await page.locator(".piece.selected").count() !== 1) {
    throw new Error("A plain click no longer selects a piece.");
  }
  await page.mouse.click(black.x, black.y);
  await page.waitForTimeout(250);
  if (await page.locator(".piece.selected").count() !== 0) {
    throw new Error("Clicking the selected piece again no longer deselects it.");
  }

  // And two clicks still play a move.
  const target = await centre(2, 7);
  await page.mouse.click(black.x, black.y);
  await page.waitForTimeout(150);
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(400);
  if (await ply() !== 2) {
    throw new Error("Click-to-move no longer plays a move.");
  }

  // A drag that ends somewhere illegal plays nothing rather than something.
  const beforeIllegal = await ply();
  await dragSquare(0, 0, 4, 4);
  if (await ply() !== beforeIllegal) {
    throw new Error("Dropping a chariot on a square it cannot reach played a move.");
  }

  // An opponent's piece cannot be picked up, and says so before it is tried.
  const beforeOpponent = await ply();
  const liftedOpponent = await dragSquare(0, 9, 0, 8);
  if (liftedOpponent !== 0 || await ply() !== beforeOpponent) {
    throw new Error(
      `An opponent's piece was draggable (lifted ${liftedOpponent}). Only the ` +
      `side to move may be dragged, which is what draggableSide carries.`
    );
  }
  const affordance = await page.evaluate(() => ({
    own: document.querySelector('.hitbox[data-file="4"][data-rank="0"]')?.dataset.draggable ?? "none",
    opponent: document.querySelector('.hitbox[data-file="4"][data-rank="9"]')?.dataset.draggable ?? "none",
    empty: document.querySelector('.hitbox[data-file="4"][data-rank="5"]')?.dataset.draggable ?? "none",
  }));
  if (affordance.own !== "true" || affordance.opponent !== "none" || affordance.empty !== "none") {
    throw new Error(
      `The grab cursor is offered on the wrong squares: ${JSON.stringify(affordance)}. ` +
      `It should mark exactly the pieces a drag could move.`
    );
  }
}

/**
 * Show Threat searches a different position: its results replace (not mix with) the candidates
 * and eval bar, and turning it off restores live analysis. Uses the real engine.
 */
async function assertShowThreatIsSeparateFromTheAnalysis(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    "http://127.0.0.1:8192/web-xiangqi/?moves=h2c2+b7e7+c2c1+i9i8+b2f2+i8f8+e0e1+d9e8",
    { waitUntil: "domcontentloaded", timeout: 60000 },
  );
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.waitForSelector(".piece", { timeout: 30000 });
  for (const name of [/keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForFunction(() => document.body.innerText.includes("Engine ready"), null, { timeout: 90000 });
  // Use the test id; a role/name lookup for this tab is unreliable.
  await page.getByTestId("analysis-tab-engine").click();
  await page.waitForSelector('[data-testid="engine-pv-line-0"]', { timeout: 60000 });

  const count = (selector) => page.evaluate((s) => document.querySelectorAll(s).length, selector);

  const threatButton = page.getByTestId("show-threat-btn");
  if (!(await threatButton.isEnabled())) {
    throw new Error("Show Threat is disabled in a position where nobody is in check.");
  }

  await threatButton.click();
  await page.waitForSelector('[data-testid="threat-card"]', { timeout: 20000 });
  await page.waitForFunction(() => {
    const line = document.querySelector('[data-testid="threat-line"]');
    return line && !/Searching/.test(line.textContent || "");
  }, null, { timeout: 60000 });

  if (await count('[data-testid^="engine-pv-line-"]') !== 0) {
    throw new Error(
      "The candidate list is still on screen beside the threat. They are " +
      "evaluations of two different positions and a reader comparing them is " +
      "comparing nothing."
    );
  }
  if (await count('[data-testid^="board-arrow-threat"]') !== 1) {
    throw new Error("The threat move was not drawn on the board.");
  }
  const cardText = (await page.getByTestId("threat-card").innerText()).trim();
  if (!/IF (BLACK|RED) MOVED NOW/i.test(cardText)) {
    throw new Error(
      `The threat card does not say whose move it is showing: ${JSON.stringify(cardText)}. ` +
      `A move on the board with no owner reads as a suggestion.`
    );
  }

  // Turning it off must restore live analysis, not leave the panel empty.
  await page.getByTestId("show-threat-btn").click();
  await page.waitForSelector('[data-testid="threat-card"]', { state: "detached", timeout: 10000 });
  const restored = await page
    .waitForSelector('[data-testid="engine-pv-line-0"]', { timeout: 60000 })
    .then(() => true)
    .catch(() => false);
  if (!restored) {
    throw new Error(
      "Live analysis did not come back after the threat was dismissed. The " +
      "threat search clears the analysis PV lines and leaves the stage settled, " +
      "so stopThreat has to put the stage back to idle for the effect to re-fire."
    );
  }
  if (await count('[data-testid^="board-arrow-threat"]') !== 0) {
    throw new Error("The threat arrow outlived the threat.");
  }

  // In check the control is disabled. Compared against the same position with the chariot one
// file over, so the disabled state really means "in check" (soldier on e5 keeps generals apart).
  const loadFen = async (fen) => {
    await page.goto(
      "http://127.0.0.1:8192/web-xiangqi/?fen=" + encodeURIComponent(fen),
      { waitUntil: "domcontentloaded", timeout: 60000 },
    );
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".piece", { timeout: 30000 });
    for (const name of [/keep the link/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    await page.waitForFunction(() => document.body.innerText.includes("Engine ready"), null, { timeout: 90000 });
    await page.getByTestId("analysis-tab-engine").click();
    const button = page.getByTestId("show-threat-btn");
    await button.waitFor({ timeout: 20000 });
    const onScreen = await page.evaluate(() =>
      (document.querySelector(".bottombar-fen")?.title ?? "").split(" ")[0]);
    if (!onScreen.startsWith(fen.split(" ")[0])) {
      throw new Error(
        `The position did not load: asked for ${fen.split(" ")[0]}, board shows ` +
        `${onScreen}. Nothing after this is about the position it claims to be.`
      );
    }
    return button;
  };

  const controlButton = await loadFen("3ak4/9/9/9/4p4/9/9/9/3r5/3AKA3 w - - 4 12");
  if (!(await controlButton.isEnabled())) {
    throw new Error(
      "Show Threat is disabled in the control position, where nobody is in " +
      "check. The in-check assertion below would then pass for a reason that " +
      "has nothing to do with the check."
    );
  }

  const inCheckButton = await loadFen("3ak4/9/9/9/4p4/9/9/9/4r4/3AKA3 w - - 4 12");
  if (await page.locator(".check-badge").count() === 0) {
    throw new Error("The in-check fixture is not in check, so it tests nothing.");
  }
  if (await inCheckButton.isEnabled()) {
    throw new Error(
      "Show Threat is offered while Red is in check. The side that passes stops " +
      "being the side to move, and a side not to move may not be under attack -- " +
      "the engine would be handed a position with a capturable general."
    );
  }
  const why = String(await inCheckButton.getAttribute("title") || "");
  if (!/in check/i.test(why)) {
    throw new Error(
      `The disabled Show Threat button does not say why: ${JSON.stringify(why)}. ` +
      `Being in check is the common reason and it is not obvious that it is one.`
    );
  }
}

/**
 * Played moves get ply numbers starting from one (they drive numbering and game phase).
 * Other tests load games via ?moves=, which numbers plies separately.
 */
async function assertPlayedMovesAreNumberedFromOne(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(400);

  // `data-file` and `data-rank` are the UCI coordinates.
  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;
  const play = async (fromFile, fromRank, toFile, toRank, expectedPly) => {
    await page.click(square(fromFile, fromRank));
    // A click on a square the board does not think is a target only deselects,
    // which would leave the game at the previous ply for no visible reason.
    await page.waitForSelector(`${square(toFile, toRank)}[aria-label*="legal"]`, { timeout: 5000 });
    await page.click(square(toFile, toRank));
    const landed = await page
      .waitForFunction(
        (want) => Number(document.querySelector(".wc-scrubber")?.value ?? -1) === want,
        expectedPly,
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!landed) throw new Error(`move ${expectedPly} did not land`);
  };

  await play(7, 2, 4, 2, 1); // h2e2, the centre cannon
  await play(7, 9, 6, 7, 2); // h9g7, a horse in reply

  const plies = await page.evaluate(() =>
    [...document.querySelectorAll(".tree-breadcrumb-chip")]
      .map((chip) => /^\d+\.+/.exec(chip.textContent.trim())?.[0])
      .filter(Boolean)
  );

  if (plies.join(", ") !== "1., 1...") {
    throw new Error(
      `Two played moves were numbered "${plies.join(", ")}" rather than "1., 1...". ` +
      `Ply is what numbers the game and sorts its moves into opening, middlegame ` +
      `and endgame, so this shifts both by one.`
    );
  }
}

/** Red chariot e1 takes the pawn on e5 and checks the general on e9. */
const CAPTURE_CHECK_FEN = "4k4/9/9/9/4p4/9/9/9/4R4/3K5 w - - 0 1";

/** The record both entry points have to produce, however the move got there. */
async function assertCaptureAndCheckAreRecorded(page, how) {
  const state = await page.evaluate(() => ({
    announced: document.querySelector('.sr-only[role="status"]')?.textContent?.trim() || "",
    title: [...document.querySelectorAll(".tree-breadcrumb-chip")].slice(-1)[0]?.getAttribute("aria-label") || "",
    listTitle: [...document.querySelectorAll(".mtree-chip")].slice(-1)[0]?.getAttribute("title") || "",
    listLabel: [...document.querySelectorAll(".mtree-chip")].slice(-1)[0]?.getAttribute("aria-label") || "",
    badge: document.body.innerText.includes("Check"),
  }));

  if (!/captures/i.test(state.title)) {
    throw new Error(`A ${how} capture was described as "${state.title}" -- the piece taken was not recorded.`);
  }
  if (!/captures/i.test(state.announced)) {
    throw new Error(`A ${how} capture was announced as "${state.announced}".`);
  }
  if (!/\bCheck\./.test(state.announced)) {
    throw new Error(
      `A ${how} checking move was announced as "${state.announced}". The same flag enforces ` +
      `perpetual check, so this is not only a wording problem.`
    );
  }
  if (!state.badge) {
    throw new Error(`The board showed no Check badge after a ${how} move that gives check.`);
  }
  // A check is not written into the notation (in WXF `+` means advance), so only the description shows it.
  for (const [where, text] of [["breadcrumb", state.title], ["move list tooltip", state.listTitle], ["move list label", state.listLabel]]) {
    if (!/giving check/i.test(text)) {
      throw new Error(`A ${how} checking move read as "${text}" in the ${where}; nothing there says it was a check.`);
    }
  }
}

/** Loaded moves (share links, PGN, saved games) record captures the same as played ones. */
async function assertALoadedCaptureRecordsWhatItDid(page) {
  const fen = encodeURIComponent(CAPTURE_CHECK_FEN);
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${fen}&moves=e1e5`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForFunction(
    () => Number(document.querySelector(".wc-scrubber")?.value ?? -1) === 1,
    null,
    { timeout: 10000 },
  );
  await assertCaptureAndCheckAreRecorded(page, "loaded");
}

/**
 * A played move records `captured` and `inCheck` (used by notation, phase, the check overlay
 * and repetition rules). Red chariot e1xe5 checks the general on e9 without mate.
 */
async function assertAPlayedCaptureRecordsWhatItDid(page) {
  const fen = encodeURIComponent(CAPTURE_CHECK_FEN);
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${fen}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(400);

  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;
  await page.click(square(4, 1));
  // The board has to agree this is a capture before the click means anything.
  await page.waitForSelector(`${square(4, 5)}[aria-label*="legal capture"]`, { timeout: 5000 });
  await page.click(square(4, 5));
  await page.waitForFunction(
    () => Number(document.querySelector(".wc-scrubber")?.value ?? -1) === 1,
    null,
    { timeout: 5000 },
  );

  await assertCaptureAndCheckAreRecorded(page, "played");
}

/** Coach/Pro and Stable/Optimized show their description on screen (phones have no hover), following the selection. */
async function assertSettingsExplainTheirOwnOptions(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(800);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.getByRole("button", { name: /Open settings/i }).first().click();
  await page.waitForTimeout(600);
  await page.getByTestId("advanced-engine-settings").locator("summary").click();

  const hints = () => page.evaluate(() =>
    [...document.querySelectorAll(".settings-hint")]
      .filter((node) => node.offsetParent)
      .map((node) => (node.textContent || "").trim())
  );

  const before = await hints();
  if (before.length < 3) {
    throw new Error(`Expected a visible description under each group that needs one, saw ${before.length}: ${JSON.stringify(before)}`);
  }
  if (!before.some((text) => /Coach interface/i.test(text))) {
    throw new Error(`No visible description of the Interface setting: ${JSON.stringify(before)}`);
  }
  if (!before.some((text) => /profile/i.test(text))) {
    throw new Error(`No visible description of the Analysis Engine setting: ${JSON.stringify(before)}`);
  }

  // Match the aria-label; `/^Pro$/` matches the visible text and finds nothing.
  await page.getByRole("button", { name: /^Pro interface/i }).first().click();
  await page.waitForTimeout(300);
  const after = await hints();
  if (after.some((text) => /Coach interface/i.test(text))) {
    throw new Error(`The Interface description still described Coach after choosing Pro: ${JSON.stringify(after)}`);
  }

  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
}

/**
 * The FEN box rejects illegal positions. Each of the first five pins one guard. Facing generals
 * can't be pinned alone (the side-not-to-move-in-check guard also catches it) but is kept.
 */
const ILLEGAL_POSITIONS = [
  ["two red generals", "5k3/9/9/9/9/9/9/9/9/3KK4 w - - 0 1"],
  ["two black generals", "3kk4/9/9/9/9/9/9/9/9/5K3 w - - 0 1"],
  ["red general outside its palace", "4k4/9/9/9/9/9/9/9/9/K8 w - - 0 1"],
  ["black general outside its palace", "k8/9/9/9/9/9/9/9/9/4K4 w - - 0 1"],
  // Refused by the check guard as much as by `kingsFacing` -- see above.
  ["generals facing down an open file", "4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1"],
  // Black is already in check on Red's turn, which no legal game reaches.
  ["the side not to move already in check", "4k4/9/9/9/9/9/9/9/4R4/3K5 w - - 0 1"],
];

/** Legal, so a rejection above cannot be the box refusing everything. */
const LEGAL_CONTROL = "4k4/9/9/9/9/9/9/9/R8/3K5 w - - 0 1";

async function assertTheFenBoxRefusesImpossiblePositions(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(600);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.waitForTimeout(400);

  await page.getByTestId("new-game-tab-setup").click();
  const fenBox = page.getByLabel("FEN string");
  const submit = async () => {
    // The form's own submit, so this goes through the same path the reader's
    // Enter key does.
    await fenBox.press("Enter");
    await page.waitForTimeout(350);
  };
  const errorText = () => page.evaluate(
    () => (document.querySelector("#new-game-fen-error")?.textContent || "").trim()
  );

  // The control first: if this is refused, every rejection below means nothing.
  await fenBox.fill(LEGAL_CONTROL);
  await submit();
  if (await errorText()) {
    throw new Error(`The FEN box refused a legal position: ${await errorText()}`);
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId("new-game-tab-setup").click();

  for (const [name, fen] of ILLEGAL_POSITIONS) {
    await fenBox.fill(fen);
    await submit();
    const message = await errorText();
    if (!message) {
      throw new Error(
        `The FEN box accepted a position with ${name}: ${fen}. That position reaches ` +
        `the board and the engine, neither of which expects one.`
      );
    }
    await fenBox.fill("");
    await page.waitForTimeout(120);
  }
}

/**
 * A pasted FEN's halfmove clock is kept and counted: Pikafish uses it for the move-limit draw,
 * so dropping it changes the evaluation.
 */
async function assertAPastedHalfmoveClockIsKeptAndCounted(page) {
  const fen = "4k4/9/9/9/9/9/9/9/R7p/3K5 w - - 45 30";
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${encodeURIComponent(fen)}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1000);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(400);

  const shownFen = () => page.evaluate(() =>
    (document.querySelector(".bottombar-fen")?.getAttribute("title") || "").trim()
  );
  const clockOf = (text) => {
    const parts = String(text).trim().split(/\s+/);
    return parts.length >= 6 ? parts[4] : null;
  };

  const loaded = await shownFen();
  if (clockOf(loaded) !== "45") {
    throw new Error(`A pasted halfmove clock of 45 came back as ${clockOf(loaded)}: ${loaded}`);
  }

  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;
  const play = async (fromFile, fromRank, toFile, toRank) => {
    await page.click(square(fromFile, fromRank));
    await page.waitForSelector(`${square(toFile, toRank)}[aria-label*="legal"]`, { timeout: 5000 });
    await page.click(square(toFile, toRank));
    await page.waitForTimeout(400);
  };

  await play(0, 1, 0, 2); // a1a2, a quiet move
  const afterQuiet = await shownFen();
  if (clockOf(afterQuiet) !== "46") {
    throw new Error(`A quiet move left the clock at ${clockOf(afterQuiet)} rather than 46: ${afterQuiet}`);
  }

  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.waitForTimeout(400);
  await play(0, 1, 8, 1); // a1i1, taking the soldier
  const afterCapture = await shownFen();
  if (clockOf(afterCapture) !== "0") {
    throw new Error(`A capture left the clock at ${clockOf(afterCapture)} rather than 0: ${afterCapture}`);
  }
}

/** Checkmate by playing the move (not loading a finished position) shows the result modal and announcement. */
async function assertCheckmateByPlayingTheMove(page) {
  const fen = encodeURIComponent("4k4/1R7/9/9/9/9/9/9/R8/3K5 w - - 0 1");
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${fen}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForTimeout(400);

  // `data-file` and `data-rank` are the UCI coordinates, so a1 is 0,1.
  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;

  await page.click(square(0, 1));
  // Wait until the board marks the destination as legal, or the second click just deselects.
  await page.waitForSelector(`${square(0, 9)}[aria-label*="legal move"]`, { timeout: 5000 });
  await page.click(square(0, 9));

  await page.getByRole("heading", { name: "Red Wins" }).waitFor({ timeout: 10000 });

  const state = await page.evaluate(() => ({
    subtitle: document.querySelector(".game-over-subtitle")?.textContent?.trim() || "",
    plies: (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") || null,
    announced: document.querySelector('.sr-only[role="status"]')?.textContent?.trim() || "",
  }));

  if (state.plies !== "1 / 1") {
    throw new Error(`The mating move did not land: board shows ${state.plies}`);
  }
  if (state.subtitle !== "Checkmate") {
    throw new Error(`A mate delivered by a move was labelled "${state.subtitle}"`);
  }
  // What a player using a screen reader is told, which is their only account of
  // the finish -- the modal heading is not announced on its own.
  for (const fragment of ["a1", "a9", "Checkmate", "Red wins"]) {
    if (!new RegExp(fragment, "i").test(state.announced)) {
      throw new Error(`The finish was announced as "${state.announced}", missing ${fragment}`);
    }
  }
}

async function assertDesktopBoardLayout(page, viewport) {
  await page.setViewportSize(viewport);
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  // Below 1,200px the graph waits behind its tab in the one side column (utils/layoutMode).
  if (await page.locator('.app-shell[data-layout="two-column"]').count()) {
    await page.getByTestId("mobile-analysis-tab-graph").click();
    await page.locator(".winrate-graph").waitFor({ timeout: 10000 });
  }
  await page.waitForTimeout(500);

  const layout = await page.evaluate(() => {
    const toRect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };
    };

    return {
      body: {
        scrollWidth: document.body.scrollWidth,
        clientWidth: document.body.clientWidth,
      },
      boardSurface: toRect(".xiangqi-board"),
      positionDock: toRect(".position-dock"),
      topPanel: toRect(".panel.top"),
      bottomPanel: toRect(".panel.bottom"),
      appHeading: document.querySelector("h1.sr-only")?.textContent?.trim() || "",
      workspaceGroupRole: document.querySelector(".top-mode-pills")?.getAttribute("role") || "",
      workspaceGroupLabel: document.querySelector(".top-mode-pills")?.getAttribute("aria-label") || "",
      hitboxCount: document.querySelectorAll(".hitbox").length,
      tabbableHitboxCount: Array.from(document.querySelectorAll(".hitbox"))
        .filter((el) => el.tabIndex >= 0).length,
      emptyHitboxTabStops: Array.from(document.querySelectorAll(".hitbox"))
        .filter((el) => el.tabIndex >= 0 && (el.getAttribute("aria-label") || "").includes("empty"))
        .map((el) => el.getAttribute("aria-label") || ""),
      graphDescribedBy: document.querySelector(".winrate-graph")?.getAttribute("aria-describedby") || "",
      graphRole: document.querySelector(".winrate-graph")?.getAttribute("role") || "",
      graphLabel: document.querySelector(".winrate-graph")?.getAttribute("aria-label") || "",
      graphValueMin: document.querySelector(".winrate-graph")?.getAttribute("aria-valuemin") || "",
      graphValueMax: document.querySelector(".winrate-graph")?.getAttribute("aria-valuemax") || "",
      graphValueNow: document.querySelector(".winrate-graph")?.getAttribute("aria-valuenow") || "",
      graphValueText: document.querySelector(".winrate-graph")?.getAttribute("aria-valuetext") || "",
      graphOrientation: document.querySelector(".winrate-graph")?.getAttribute("aria-orientation") || "",
      graphKeyshortcuts: document.querySelector(".winrate-graph")?.getAttribute("aria-keyshortcuts") || "",
      graphVisualsHidden: document.querySelector(".winrate-graph > g")?.getAttribute("aria-hidden") || "",
      graphVisualsFocusable: document.querySelector(".winrate-graph > g")?.getAttribute("focusable") || "",
      graphDescriptionText: (() => {
        const id = document.querySelector(".winrate-graph")?.getAttribute("aria-describedby");
        return id ? document.getElementById(id)?.textContent?.replace(/\s+/g, " ").trim() || "" : "";
      })(),
      graphLegacyDescription: document.querySelector(".winrate-graph")?.getAttribute("aria-description") || "",
      compactWdlBarCount: document.querySelectorAll(".wdl-bar").length,
      decorativeBoardLayers: {
        gridHidden: document.querySelector(".board-svg-grid")?.getAttribute("aria-hidden") || "",
        gridFocusable: document.querySelector(".board-svg-grid")?.getAttribute("focusable") || "",
        riverHidden: document.querySelector(".river")?.getAttribute("aria-hidden") || "",
        arrowsHidden: document.querySelector(".board-arrows-layer")?.getAttribute("aria-hidden") || "",
        arrowsFocusable: document.querySelector(".board-arrows-layer")?.getAttribute("focusable") || "",
        piecesHidden: document.querySelector(".pieces-layer")?.getAttribute("aria-hidden") || "",
      },
      decorativeButtonIcons: {
        count: document.querySelectorAll("button svg").length,
        exposed: Array.from(document.querySelectorAll("button svg"))
          .filter((svg) => svg.getAttribute("aria-hidden") !== "true" || svg.getAttribute("focusable") !== "false")
          .map((svg) => svg.closest("button")?.getAttribute("aria-label") || svg.closest("button")?.textContent?.replace(/\s+/g, " ").trim() || ""),
      },
      visibleGraphShortcutPrompts: Array.from(document.querySelectorAll(".panel-copy.small"))
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
        .map((el) => el.textContent?.replace(/\s+/g, " ").trim() || "")
        .filter((text) => /keyboard navigation|left and right arrows|press enter/i.test(text)),
      graphJumpButtons: Array.from(document.querySelectorAll(".graph-jump-controls .graph-jump-btn"))
        .map((el) => ({
          label: el.getAttribute("aria-label") || "",
          title: el.getAttribute("title") || "",
          visibleText: el.textContent?.replace(/\s+/g, " ").trim() || "",
          width: el.getBoundingClientRect().width,
          height: el.getBoundingClientRect().height,
        })),
      centralCannonCandidateText: document.querySelector('[data-testid="book-candidate-h2e2"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      clippedBookCandidateLabels: Array.from(document.querySelectorAll(".opening-candidate-main > span, .opening-candidate-main small"))
        .filter((el) => el.scrollWidth - el.clientWidth > 1)
        .map((el) => el.textContent?.trim() || ""),
      clippedGraphSummaryLabels: Array.from(document.querySelectorAll(".graph-summary-card span"))
        .filter((el) => el.scrollWidth - el.clientWidth > 1)
        .map((el) => el.textContent?.trim() || ""),
    };
  });

  if (layout.body.scrollWidth > layout.body.clientWidth + 2) {
    throw new Error(
      `Horizontal overflow at ${viewport.width}x${viewport.height}: ${layout.body.scrollWidth} > ${layout.body.clientWidth}`
    );
  }
  if (layout.appHeading !== "Web Xiangqi") {
    throw new Error(`App heading was not exposed to assistive technology: ${JSON.stringify(layout)}`);
  }
  if (layout.workspaceGroupRole !== "group" || layout.workspaceGroupLabel !== "Workspace mode") {
    throw new Error(`Workspace mode controls were not exposed as a named group: ${JSON.stringify(layout)}`);
  }
  if (layout.hitboxCount !== 90) {
    throw new Error(`Expected 90 board hitboxes, found ${layout.hitboxCount}.`);
  }
  if (
    layout.decorativeBoardLayers.gridHidden !== "true" ||
    layout.decorativeBoardLayers.gridFocusable !== "false" ||
    layout.decorativeBoardLayers.riverHidden !== "true" ||
    layout.decorativeBoardLayers.arrowsHidden !== "true" ||
    layout.decorativeBoardLayers.arrowsFocusable !== "false" ||
    layout.decorativeBoardLayers.piecesHidden !== "true"
  ) {
    throw new Error(`Decorative board layers should stay out of the accessibility tree: ${JSON.stringify(layout.decorativeBoardLayers)}`);
  }
  if (layout.decorativeButtonIcons.count === 0 || layout.decorativeButtonIcons.exposed.length > 0) {
    throw new Error(`Button icons should be decorative because the buttons already carry text or labels: ${JSON.stringify(layout.decorativeButtonIcons)}`);
  }
  // The board is one roving tab stop (arrow keys inside), starting on a piece.
  if (layout.tabbableHitboxCount !== 1 || layout.emptyHitboxTabStops.length > 0) {
    throw new Error(`Board tab order should be a single roving stop on a piece: ${JSON.stringify(layout)}`);
  }
  if (layout.clippedGraphSummaryLabels.length > 0) {
    throw new Error(`Desktop graph summary labels are clipped: ${layout.clippedGraphSummaryLabels.join(", ")}`);
  }
  if (layout.compactWdlBarCount !== 0) {
    throw new Error(`Compact analysis should not show an unavailable WDL bar: ${JSON.stringify(layout)}`);
  }
  if (
    layout.graphDescribedBy !== "evaluation-graph-instructions" ||
    layout.graphRole !== "slider" ||
    layout.graphLabel !== "Evaluation graph move navigator" ||
    layout.graphValueMin !== "0" ||
    layout.graphValueMax !== "0" ||
    layout.graphValueNow !== "0" ||
    !layout.graphValueText.includes("Start position") ||
    !layout.graphValueText.includes("Start position, Not evaluated") ||
    layout.graphOrientation !== "horizontal" ||
    !layout.graphKeyshortcuts.includes("Home") ||
    !layout.graphKeyshortcuts.includes("ArrowUp") ||
    !layout.graphKeyshortcuts.includes("ArrowDown") ||
    layout.graphVisualsHidden !== "true" ||
    layout.graphVisualsFocusable !== "false" ||
    !layout.graphDescriptionText.includes("Use Right or Up to advance one move") ||
    !layout.graphDescriptionText.includes("Left or Down to go back") ||
    layout.graphLegacyDescription
  ) {
    throw new Error(`Evaluation graph instructions are not exposed accessibly: ${JSON.stringify(layout)}`);
  }
  if (layout.visibleGraphShortcutPrompts.length > 0) {
    throw new Error(`Evaluation graph shortcut copy should stay out of the visible UI: ${JSON.stringify(layout)}`);
  }
  const expectedGraphJumpLabels = [
    "Go to first position",
    "Go to previous move",
    "Go to next move",
    "Go to latest move",
  ];
  const graphJumpLabels = layout.graphJumpButtons.map((button) => button.label);
  const graphJumpTitles = layout.graphJumpButtons.map((button) => button.title);
  if (
    layout.graphJumpButtons.length !== 4 ||
    JSON.stringify(graphJumpLabels) !== JSON.stringify(expectedGraphJumpLabels) ||
    JSON.stringify(graphJumpTitles) !== JSON.stringify(expectedGraphJumpLabels) ||
    layout.graphJumpButtons.some((button) => button.visibleText || button.width < 28 || button.height < 28)
  ) {
    throw new Error(`Evaluation graph jump controls are not compact and accessible: ${JSON.stringify(layout.graphJumpButtons)}`);
  }
  if (
    !layout.centralCannonCandidateText.includes("Central Cannon") ||
    !layout.centralCannonCandidateText.includes("中炮") ||
    layout.clippedBookCandidateLabels.length > 0
  ) {
    throw new Error(`Opening book candidates are not beginner/pro readable: ${JSON.stringify(layout)}`);
  }
  rectWithinDesktopLayout(layout);
}

async function assertOpeningBookArrowsGuideBoard(page) {
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  // The book guides Analysis (the default, with the engine not yet started); Play hides it while a
  // person plays, which the end of this check covers.
  await page.waitForFunction(
    () => document.querySelector(".top-mode-pills button[aria-pressed='true']")?.textContent?.trim() === "Analysis",
    null,
    { timeout: 5000 }
  );
  // Below 1,200px the book candidates wait behind the Graph tab in the one side column.
  if (await page.locator('.app-shell[data-layout="two-column"]').count()) {
    await page.getByTestId("mobile-analysis-tab-graph").click();
  }

  const initial = await page.evaluate(() => {
    const bookArrows = Array.from(document.querySelectorAll(".board-arrow-book"));
    const firstBookPath = document.querySelector(".board-arrow-book path");
    return {
      bookArrowCount: bookArrows.length,
      engineArrowCount: document.querySelectorAll(".board-arrow-engine").length,
      centralCannonArrow: Boolean(document.querySelector('.board-arrow-book[data-from="7:2"][data-to="4:2"]')),
      firstBookDash: firstBookPath ? getComputedStyle(firstBookPath).strokeDasharray : "",
      centralCannonCandidate: document.querySelector('[data-testid="book-candidate-h2e2"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    initial.bookArrowCount < 2 ||
    initial.engineArrowCount !== 0 ||
    !initial.centralCannonArrow ||
    !initial.centralCannonCandidate.includes("Central Cannon") ||
    initial.firstBookDash === "none" ||
    initial.overflowX > 2
  ) {
    throw new Error(`Opening book arrows did not guide the start position: ${JSON.stringify(initial)}`);
  }

  await page.getByTestId("book-candidate-h2e2").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const reply = await page.evaluate(() => ({
    lastMoveArrow: Boolean(document.querySelector('.board-arrow-last[data-from="7:2"][data-to="4:2"]')),
    bookReplyCount: document.querySelectorAll(".board-arrow-book").length,
    screenHorseReply: Boolean(document.querySelector('.board-arrow-book[data-from="7:9"][data-to="6:7"]')),
    variationRows: Array.from(document.querySelectorAll(".mtree-row"))
      .map((el) => window.mtreeText(el).replace(/\s+/g, " ").trim())
      .join(" "),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!reply.lastMoveArrow || reply.bookReplyCount < 2 || !reply.screenHorseReply || !reply.variationRows.includes("h2e2") || reply.overflowX > 2) {
    throw new Error(`Opening book arrows did not update after playing a candidate: ${JSON.stringify(reply)}`);
  }

  await page.getByRole("button", { name: "Play", exact: true }).click();
  // Play may switch the one side column to another tab, so the note need only be in place.
  await page.getByTestId("book-help-hidden").waitFor({ state: "attached", timeout: 5000 });
  const inPlay = await page.evaluate(() => ({
    bookArrowCount: document.querySelectorAll(".board-arrow-book").length,
    candidates: document.querySelectorAll('[data-testid^="book-candidate-"]').length,
  }));
  if (inPlay.bookArrowCount !== 0 || inPlay.candidates !== 0) {
    throw new Error(`Play still shows the opening book while a person plays: ${JSON.stringify(inPlay)}`);
  }
}

async function assertBoardKeyboardNavigation(page) {
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  // The board is one composite widget, so it takes one tab stop.
  const tabOrder = await page.evaluate(() => {
    const focusable = [...document.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')]
      .filter((el) => el.offsetParent !== null && el.tabIndex >= 0 && !el.disabled);
    const boardStops = focusable.filter((el) => el.classList.contains("hitbox"));
    return {
      total: focusable.length,
      boardStops: boardStops.length,
      boardStopLabel: boardStops[0]?.getAttribute("aria-label") || "",
    };
  });
  if (tabOrder.boardStops !== 1 || !tabOrder.boardStopLabel) {
    throw new Error(`Board did not present a single roving tab stop: ${JSON.stringify(tabOrder)}`);
  }

  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");

  const focusState = await page.evaluate(() => ({
    file: document.activeElement?.getAttribute("data-file") || "",
    rank: document.activeElement?.getAttribute("data-rank") || "",
    label: document.activeElement?.getAttribute("aria-label") || "",
    shortcuts: document.activeElement?.getAttribute("aria-keyshortcuts") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));

  // The stop follows focus, so tabbing out of the board and back returns to the
  // square you were on rather than to the corner.
  const rovingStop = await page.evaluate(() => {
    const stops = [...document.querySelectorAll(".hitbox")].filter((el) => el.tabIndex === 0);
    return {
      count: stops.length,
      followsFocus: stops.length === 1 && stops[0] === document.activeElement,
    };
  });
  if (rovingStop.count !== 1 || !rovingStop.followsFocus) {
    throw new Error(`Board tab stop did not follow arrow-key focus: ${JSON.stringify(rovingStop)}`);
  }

  if (
    focusState.file !== "2" ||
    focusState.rank !== "2" ||
    !focusState.label.includes("legal move") ||
    !focusState.shortcuts.includes("Enter") ||
    !focusState.shortcuts.includes("Space") ||
    !focusState.shortcuts.includes("ArrowUp") ||
    focusState.overflowX > 2
  ) {
    throw new Error(`Board arrow-key navigation did not focus a legal target: ${JSON.stringify(focusState)}`);
  }

  await page.keyboard.press("Enter");
  await page.waitForFunction((fen) => {
    return document.querySelector(".bottombar-fen")?.getAttribute("title") !== fen;
  }, beforeFen, { timeout: 5000 });

  const moveState = await page.evaluate(() => ({
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    movedPiece: document.querySelector('.hitbox[data-file="2"][data-rank="2"]')?.getAttribute("aria-label") || "",
    timelineText: document.querySelector(".wc-meta strong")?.textContent?.trim() || "",
    scrubberValue: document.querySelector(".wc-scrubber")?.value || "",
    scrubberLabel: document.querySelector(".wc-scrubber")?.getAttribute("aria-label") || "",
    scrubberValueText: document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));

  if (
    moveState.fen === beforeFen ||
    !moveState.movedPiece.includes("red horse") ||
    moveState.timelineText !== "1 / 1" ||
    moveState.scrubberValue !== "1" ||
    moveState.scrubberValueText !== "Move 1 of 1 move" ||
    // The name is the control; `aria-valuetext` above is where it stands.
    moveState.scrubberLabel !== "Jump to move" ||
    moveState.overflowX > 2
  ) {
    throw new Error(`Board keyboard activation did not play the focused move: ${JSON.stringify(moveState)}`);
  }

  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  const startTimelineState = await page.evaluate(() => ({
    timelineText: document.querySelector(".wc-meta strong")?.textContent?.trim() || "",
    scrubberValue: document.querySelector(".wc-scrubber")?.value || "",
    scrubberLabel: document.querySelector(".wc-scrubber")?.getAttribute("aria-label") || "",
    scrubberValueText: document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    startTimelineState.timelineText !== "Start / 1" ||
    startTimelineState.scrubberValue !== "0" ||
    startTimelineState.scrubberValueText !== "Start position, 0 of 1 move" ||
    startTimelineState.scrubberLabel !== "Jump to move" ||
    startTimelineState.overflowX > 2
  ) {
    throw new Error(`Move timeline did not describe the start position: ${JSON.stringify(startTimelineState)}`);
  }

  const qualityLegendCount = await page.locator(".mtree-quality-legend").count();
  if (qualityLegendCount !== 0) {
    throw new Error("Move-loss legend appeared before the line had review or eval quality data.");
  }
}

async function assertBoardKeyboardNavigationFlipped(page) {
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Flip board orientation" }).click();

  // The board is one composite widget, so it takes one tab stop.
  const tabOrder = await page.evaluate(() => {
    const focusable = [...document.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')]
      .filter((el) => el.offsetParent !== null && el.tabIndex >= 0 && !el.disabled);
    const boardStops = focusable.filter((el) => el.classList.contains("hitbox"));
    return {
      total: focusable.length,
      boardStops: boardStops.length,
      boardStopLabel: boardStops[0]?.getAttribute("aria-label") || "",
    };
  });
  if (tabOrder.boardStops !== 1 || !tabOrder.boardStopLabel) {
    throw new Error(`Board did not present a single roving tab stop: ${JSON.stringify(tabOrder)}`);
  }

  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  const focusState = await page.evaluate(() => ({
    file: document.activeElement?.getAttribute("data-file") || "",
    rank: document.activeElement?.getAttribute("data-rank") || "",
    label: document.activeElement?.getAttribute("aria-label") || "",
    shortcuts: document.activeElement?.getAttribute("aria-keyshortcuts") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));

  // The stop follows focus, so tabbing out of the board and back returns to the
  // square you were on rather than to the corner.
  const rovingStop = await page.evaluate(() => {
    const stops = [...document.querySelectorAll(".hitbox")].filter((el) => el.tabIndex === 0);
    return {
      count: stops.length,
      followsFocus: stops.length === 1 && stops[0] === document.activeElement,
    };
  });
  if (rovingStop.count !== 1 || !rovingStop.followsFocus) {
    throw new Error(`Board tab stop did not follow arrow-key focus: ${JSON.stringify(rovingStop)}`);
  }

  if (
    focusState.file !== "2" ||
    focusState.rank !== "2" ||
    !focusState.label.includes("legal move") ||
    !focusState.shortcuts.includes("Enter") ||
    !focusState.shortcuts.includes("Space") ||
    !focusState.shortcuts.includes("ArrowDown") ||
    focusState.overflowX > 2
  ) {
    throw new Error(`Flipped board arrow-key navigation did not focus a legal target: ${JSON.stringify(focusState)}`);
  }

  await page.keyboard.press("Enter");
  await page.waitForFunction((fen) => {
    return document.querySelector(".bottombar-fen")?.getAttribute("title") !== fen;
  }, beforeFen, { timeout: 5000 });

  const moveState = await page.evaluate(() => ({
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    movedPiece: document.querySelector('.hitbox[data-file="2"][data-rank="2"]')?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));

  if (moveState.fen === beforeFen || !moveState.movedPiece.includes("red horse") || moveState.overflowX > 2) {
    throw new Error(`Flipped board keyboard activation did not play the focused move: ${JSON.stringify(moveState)}`);
  }
}

async function assertDesktopResizeFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const handle = page.getByTestId("left-panel-resize-handle");
  const controlMeta = await page.evaluate(() => {
    const left = document.querySelector('[data-testid="left-panel-resize-handle"]');
    const right = document.querySelector('[data-testid="right-panel-resize-handle"]');
    const top = document.querySelector('[data-testid="top-bar-toggle-handle"]');
    const bottom = document.querySelector('[data-testid="bottom-bar-toggle-handle"]');
    return {
      leftRole: left?.getAttribute("role") || "",
      leftTabIndex: left?.getAttribute("tabindex") || "",
      leftLabel: left?.getAttribute("aria-label") || "",
      leftOrientation: left?.getAttribute("aria-orientation") || "",
      leftControls: left?.getAttribute("aria-controls") || "",
      leftValueNow: left?.getAttribute("aria-valuenow") || "",
      leftValueMax: left?.getAttribute("aria-valuemax") || "",
      leftTitle: left?.getAttribute("title") || "",
      rightRole: right?.getAttribute("role") || "",
      rightControls: right?.getAttribute("aria-controls") || "",
      topTag: top?.tagName || "",
      topLabel: top?.getAttribute("aria-label") || "",
      topExpanded: top?.getAttribute("aria-expanded") || "",
      bottomTag: bottom?.tagName || "",
      bottomLabel: bottom?.getAttribute("aria-label") || "",
      bottomExpanded: bottom?.getAttribute("aria-expanded") || "",
    };
  });
  if (
    controlMeta.leftRole !== "separator" ||
    controlMeta.leftTabIndex !== "0" ||
    !controlMeta.leftLabel.includes("Resize left graph and library panel") ||
    controlMeta.leftOrientation !== "vertical" ||
    controlMeta.leftControls !== "left-panel-content" ||
    controlMeta.leftValueNow !== "320" ||
    controlMeta.leftValueMax !== "600" ||
    !controlMeta.leftTitle.includes("Press arrow keys") ||
    controlMeta.rightRole !== "separator" ||
    controlMeta.rightControls !== "right-analysis-content" ||
    controlMeta.topTag !== "BUTTON" ||
    controlMeta.topLabel !== "Collapse top toolbar" ||
    controlMeta.topExpanded !== "true" ||
    controlMeta.bottomTag !== "BUTTON" ||
    controlMeta.bottomLabel !== "Collapse bottom command bar" ||
    controlMeta.bottomExpanded !== "true"
  ) {
    throw new Error(`Panel resize handles are not exposed as accessible controls: ${JSON.stringify(controlMeta)}`);
  }

  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => {
    return Number(document.querySelector('[data-testid="left-panel-resize-handle"]')?.getAttribute("aria-valuenow") || 0) < 320;
  }, null, { timeout: 5000 });
  await page.keyboard.press("Home");
  await page.waitForFunction(() => {
    const handle = document.querySelector('[data-testid="left-panel-resize-handle"]');
    return handle?.getAttribute("aria-valuenow") === "0" && (handle.getAttribute("aria-label") || "").includes("Expand left graph and library panel");
  }, null, { timeout: 5000 });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => {
    const handle = document.querySelector('[data-testid="left-panel-resize-handle"]');
    return handle?.getAttribute("aria-valuenow") === "320" && (handle.getAttribute("aria-label") || "").includes("Resize left graph and library panel");
  }, null, { timeout: 5000 });
  // Wait for the panel's 220ms ease so the handle is where it will be pressed.
  await page.evaluate(() => Promise.all(
    document.getAnimations()
      .filter((animation) => animation instanceof CSSTransition)
      .map((animation) => animation.finished.catch(() => {}))
  ));

  const box = await handle.boundingBox();
  if (!box) {
    throw new Error("Desktop resize handle is not visible.");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  try {
    const feedback = await page.evaluate(() => ({
      bodyResizing: document.body.classList.contains("resizing"),
      bodyCursor: getComputedStyle(document.body).cursor,
      bodyUserSelect: getComputedStyle(document.body).userSelect,
    }));

    if (!feedback.bodyResizing) {
      throw new Error("Body did not enter resizing state after dragging a panel handle.");
    }
    if (feedback.bodyCursor !== "col-resize") {
      throw new Error(`Body resize cursor was not applied: ${feedback.bodyCursor}`);
    }
    if (feedback.bodyUserSelect !== "none") {
      throw new Error(`Body text selection was not disabled during resize: ${feedback.bodyUserSelect}`);
    }
  } finally {
    await page.mouse.up();
  }

  await page.waitForFunction(() => !document.body.classList.contains("resizing"), null, { timeout: 5000 });
}

async function assertPausedAiTurnBlocksManualMove(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /You play Red/i }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill("rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 1");
  await page.getByRole("button", { name: "Load" }).click();
  await page.getByRole("button", { name: "Pause AI game" }).click();

  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  if (!beforeFen || !beforeFen.includes(" b ")) {
    throw new Error(`AI-turn FEN was not loaded as black-to-move: ${beforeFen}`);
  }

  await page.locator('.hitbox[data-file="0"][data-rank="6"]').click();
  await page.locator('.hitbox[data-file="0"][data-rank="5"]').click();
  await page.waitForTimeout(300);

  const afterFen = await page.locator(".bottombar-fen").getAttribute("title");
  if (afterFen !== beforeFen) {
    throw new Error(`Paused AI turn accepted a manual move. Before: ${beforeFen}; after: ${afterFen}`);
  }
}

/** Selecting the other side's piece explains why; tapping an empty square stays silent. */
async function assertReachingForTheOtherSideSaysWhy(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const hint = () => page.evaluate(() =>
    document.querySelector(".position-stat-selection em")?.textContent?.trim() || "");
  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");

  // Red to move; b9 is a black horse. Nothing is selected.
  await page.locator('.hitbox[data-file="1"][data-rank="9"]').click();
  await page.waitForFunction(
    () => /Move the side whose turn it is/i.test(document.querySelector(".position-stat-selection em")?.textContent || ""),
    null,
    { timeout: 5000 },
  ).catch(async () => {
    throw new Error(`Tapping the other side's piece said ${JSON.stringify(await hint())} instead of whose turn it is.`);
  });

  const state = await page.evaluate(() => ({
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    selected: Boolean(document.querySelector(".piece.selected")),
    targets: document.querySelectorAll(".target-dot, .target-ring").length,
    hint: document.querySelector(".position-stat-selection em")?.textContent?.trim() || "",
  }));
  if (state.fen !== beforeFen) throw new Error("Tapping the other side's piece changed the position.");
  if (state.selected || state.targets > 0) {
    throw new Error(`Tapping the other side's piece selected something: ${JSON.stringify(state)}`);
  }
  // Coach mode also explains the piece.
  if (!/Horse:/i.test(state.hint)) {
    throw new Error(`Coach mode should also say what the piece does: ${JSON.stringify(state.hint)}`);
  }
  // Reason first: the hint is clamped to two lines, so the second half may be cut off.
  if (!/^Move the side whose turn it is/i.test(state.hint)) {
    throw new Error(
      `The reason has to survive the two-line clamp, so it comes first: ${JSON.stringify(state.hint)}`
    );
  }

  // An empty square is not a mistake and stays silent.
  await page.locator('.hitbox[data-file="4"][data-rank="5"]').click();
  await page.waitForFunction(
    () => !/Move the side whose turn it is/i.test(document.querySelector(".position-stat-selection em")?.textContent || ""),
    null,
    { timeout: 5000 },
  ).catch(async () => {
    throw new Error(`An empty square kept the hint up: ${JSON.stringify(await hint())}`);
  });

  // And picking up your own piece still just selects it.
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  const own = await page.evaluate(() => ({
    hint: document.querySelector(".position-stat-selection em")?.textContent?.trim() || "",
    targets: document.querySelectorAll(".target-dot, .target-ring").length,
  }));
  if (/Move the side whose turn it is/i.test(own.hint) || own.targets === 0) {
    throw new Error(`Selecting your own horse went wrong: ${JSON.stringify(own)}`);
  }

  // Pro mode did not ask to be taught, and still gets the reason.
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({ assistMode: "pro" }));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('.hitbox[data-file="1"][data-rank="9"]').click();
  const proHint = await page.evaluate(() =>
    document.querySelector(".position-stat-selection em")?.textContent?.trim() || "");
  if (!/Move the side whose turn it is/i.test(proHint) || /Horse:/i.test(proHint)) {
    throw new Error(`Pro mode should get the reason without the lesson: ${JSON.stringify(proHint)}`);
  }
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
}

async function assertIllegalMoveShowsRuleHint(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="3"]').click();
  await page.waitForFunction(() => {
    const hint = document.querySelector(".position-stat-selection em")?.textContent?.trim() || "";
    return /Horse moves one point straight, then one point diagonal/i.test(hint);
  }, null, { timeout: 5000 });

  const illegalState = await page.evaluate(() => ({
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    hint: document.querySelector(".position-stat-selection em")?.textContent?.trim() || "",
    warningClass: document.querySelector(".position-stat-selection em")?.classList.contains("position-warning") || false,
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (illegalState.fen !== beforeFen || !illegalState.warningClass || illegalState.overflowX > 2) {
    throw new Error(`Illegal move hint failed: ${JSON.stringify(illegalState)}`);
  }

  await page.locator('.hitbox[data-file="0"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="1"]').click();
  await page.waitForFunction(() => {
    const hint = document.querySelector(".position-stat-selection em")?.textContent?.trim() || "";
    return /Chariot moves in straight lines/i.test(hint);
  }, null, { timeout: 5000 });

  const chariotHintState = await page.evaluate(() => ({
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    hint: document.querySelector(".position-stat-selection em")?.textContent?.trim() || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (chariotHintState.fen !== beforeFen || /rook/i.test(chariotHintState.hint) || chariotHintState.overflowX > 2) {
    throw new Error(`Chariot rule hint leaked chess wording: ${JSON.stringify(chariotHintState)}`);
  }

  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.waitForFunction((fen) => {
    return document.querySelector(".bottombar-fen")?.getAttribute("title") !== fen;
  }, beforeFen, { timeout: 5000 });

  const clearedHint = await page.locator(".position-stat-selection em").textContent();
  if (/Horse moves one point straight, then one point diagonal|Chariot moves in straight lines/i.test(clearedHint || "")) {
    throw new Error("Illegal move hint did not clear after a legal move.");
  }

  await page.evaluate(() => {
    localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({ assistMode: "pro" }));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const proBeforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="3"]').click();
  await page.waitForFunction(() => {
    const hint = document.querySelector(".position-stat-selection em");
    const hintText = hint?.textContent?.trim() || "";
    return !!hint && /Horse moves one point straight, then one point diagonal/i.test(hintText) && getComputedStyle(hint).display !== "none";
  }, null, { timeout: 5000 });

  const proIllegalState = await page.evaluate(() => {
    const hint = document.querySelector(".position-stat-selection em");
    const hintRect = hint?.getBoundingClientRect();
    return {
      assistMode: document.querySelector(".app-shell")?.getAttribute("data-assist-mode") || "",
      fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
      hint: hint?.textContent?.trim() || "",
      display: hint ? getComputedStyle(hint).display : "",
      visibleHeight: hintRect?.height || 0,
      warningClass: hint?.classList.contains("position-warning") || false,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    proIllegalState.assistMode !== "pro" ||
    proIllegalState.fen !== proBeforeFen ||
    !/Horse moves one point straight, then one point diagonal/i.test(proIllegalState.hint) ||
    proIllegalState.display === "none" ||
    proIllegalState.visibleHeight <= 0 ||
    !proIllegalState.warningClass ||
    proIllegalState.overflowX > 2
  ) {
    throw new Error(`Pro illegal move hint failed: ${JSON.stringify(proIllegalState)}`);
  }

  await page.evaluate(() => localStorage.removeItem("xiangqi:preferences:v1"));
}

async function assertAiPlayModeShowsEngineStatus(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /You play Red/i }).click();
  await page.getByTestId("new-game-start-btn").click();
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
  await page.waitForFunction(() => {
    return /Engine ready/i.test(document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "");
  }, null, { timeout: 45000 });

  const state = await page.evaluate(() => ({
    workspace: document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() || "",
    engineText: document.querySelector(".top-engine-state")?.textContent?.trim() || "",
    engineRole: document.querySelector(".top-engine-state")?.getAttribute("role") || "",
    engineLabel: document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (state.workspace !== "Play") {
    throw new Error(`AI engine status setup did not switch to Play workspace: ${state.workspace}`);
  }
  if (!state.engineText) {
    throw new Error("AI Play mode hid the engine status.");
  }
  if (
    state.engineRole !== "status" ||
    !state.engineLabel ||
    !/Engine ready\s*·\s*\S+/i.test(state.engineText) ||
    /readysingle|enginesingle/i.test(`${state.engineText} ${state.engineLabel}`)
  ) {
    throw new Error(`AI engine status was not announced cleanly: ${JSON.stringify(state)}`);
  }
  if (state.overflowX > 2) {
    throw new Error(`AI Play mode introduced horizontal overflow: ${state.overflowX}`);
  }

  // Against a person the computer keeps its own pace; the speeds are for watching two engines.
  if (await page.locator(".wc-speed").count()) throw new Error("A game against the computer offered playback speeds.");
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /AI exhibition/i }).click();
  await page.getByTestId("new-game-start-btn").click();
  await page.locator(".wc-speed").waitFor({ timeout: 5000 });
  const fastSpeedButton = page.getByRole("button", { name: "Set speed to Fast", exact: true });
  const fastSpeedCount = await fastSpeedButton.count();
  if (fastSpeedCount !== 1) {
    throw new Error(`Expected one Fast speed button, found ${fastSpeedCount}`);
  }
  await fastSpeedButton.click();
  const speedA11y = await page.evaluate(() => {
    const speedGroup = document.querySelector(".wc-speed");
    const labelledBy = speedGroup?.getAttribute("aria-labelledby") || "";
    const labelText = labelledBy
      ? document.getElementById(labelledBy)?.textContent?.trim() || ""
      : "";
    const pressed = (name) => [...document.querySelectorAll(".wc-speed-pill")]
      .find((button) => button.textContent?.trim() === name)
      ?.getAttribute("aria-pressed") || "";
    return {
      groupRole: speedGroup?.getAttribute("role") || "",
      groupLabel: labelText,
      normalPressed: pressed("Normal"),
      fastPressed: pressed("Fast"),
      stepPressed: pressed("Step"),
      scrubberValueText: document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    speedA11y.groupRole !== "group" ||
    speedA11y.groupLabel !== "Speed" ||
    speedA11y.normalPressed !== "false" ||
    speedA11y.fastPressed !== "true" ||
    speedA11y.stepPressed !== "false" ||
    speedA11y.scrubberValueText !== "No moves" ||
    speedA11y.overflowX > 2
  ) {
    throw new Error(`AI playback controls are not fully accessible: ${JSON.stringify(speedA11y)}`);
  }

  const pauseAiButton = page.getByRole("button", { name: "Pause AI game", exact: true });
  const pauseAiButtonCount = await pauseAiButton.count();
  if (pauseAiButtonCount !== 1) {
    throw new Error(`Expected one AI pause button, found ${pauseAiButtonCount}`);
  }
  await pauseAiButton.click();
  const pausedA11y = await page.evaluate(() => {
    const status = document.querySelector(".board-ai-status");
    return {
      role: status?.getAttribute("role") || "",
      live: status?.getAttribute("aria-live") || "",
      label: status?.getAttribute("aria-label") || "",
      text: status?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    pausedA11y.role !== "status" ||
    pausedA11y.live !== "polite" ||
    pausedA11y.label !== "AI paused" ||
    !/AI Paused/.test(pausedA11y.text) ||
    pausedA11y.overflowX > 2
  ) {
    throw new Error(`Paused AI board status is not announced cleanly: ${JSON.stringify(pausedA11y)}`);
  }
}

/** Take back both a completed exchange and a move whose reply is still pending. */
async function assertTakeBackRemovesTheExchange(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    await page.route("**/pikafish.js", route => route.fulfill({
      contentType: "application/javascript",
      body: `
        window.Pikafish = function() {};
        window.__holdReply = false;
        window.__replyPending = false;
        window.Pikafish.createWorkerEngine = async () => {
          const listeners = [];
          const emit = line => listeners.forEach(listener => listener(line));
          let position = '';
          window.__finishReply = () => {
            window.__replyPending = false;
            emit('info depth 8 score cp 0 pv h9g7');
            emit('bestmove h9g7');
          };
          return { variant: 'single', addMessageListener: listener => listeners.push(listener), terminate() {}, postMessage(command) {
            if (command === 'uci') queueMicrotask(() => emit('uciok'));
            if (command === 'isready') queueMicrotask(() => emit('readyok'));
            if (command.startsWith('position ')) position = command;
            if (command.startsWith('go ')) {
              if (position.endsWith(' moves h2e2')) {
                window.__replyPending = true;
                if (!window.__holdReply) queueMicrotask(window.__finishReply);
              } else queueMicrotask(() => emit('bestmove (none)'));
            }
            // A real UCI engine can return a legal bestmove after being stopped.
            if (command === 'stop') queueMicrotask(() => window.__replyPending ? window.__finishReply() : emit('bestmove (none)'));
          } };
        };`,
    }));
    await page.goto("http://127.0.0.1:8192/web-xiangqi/");
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByRole("button", { name: /You play Red/i }).click();
    await page.getByTestId("new-game-start-btn").click();
    await page.locator(".new-game-menu").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.body.innerText.includes("Engine ready"));
    const takeBack = page.getByTestId("take-back-btn");
    if (!(await takeBack.isDisabled())) throw new Error("Take back was offered before any move was played");
    for (const pending of [false, true]) {
      await page.evaluate(hold => { window.__holdReply = hold; }, pending);
      await page.getByLabel("h2, red cannon").click();
      await page.getByLabel("e2, empty, legal move").click();
      await page.waitForFunction(pending => pending ? window.__replyPending
        : document.querySelector(".wc-meta strong")?.textContent?.trim() === "2 / 2", pending);
      await takeBack.click();
      await page.waitForFunction(() => document.querySelector(".wc-meta strong")?.textContent?.trim() === "No moves");
      if (pending) await page.waitForFunction(() => !window.__replyPending);
      const state = await page.evaluate(() => ({
        fen: document.querySelector(".bottombar-fen")?.getAttribute("title"),
        toast: document.querySelector('[data-testid="delete-undo-toast"]')?.textContent,
        disabled: document.querySelector('[data-testid="take-back-btn"]')?.disabled,
      }));
      if (!state.fen.startsWith("rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w")
        || !(pending ? /Removed 1 move(?!s)/ : /Removed 2 moves/).test(state.toast) || !state.disabled) {
        throw new Error(`Take back (${pending ? 'pending reply' : 'completed exchange'}): ${JSON.stringify(state)}`);
      }
    }
  } finally { await page.close(); }
}

async function assertAiNewGameSwitchesToPlayWorkspace(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /You play Black/i }).click();
  await page.getByTestId("new-game-start-btn").click();
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });

  const state = await page.evaluate(() => ({
    workspace: document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() || "",
    aiControls: Boolean(document.querySelector(".board-ai-status")),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
    orientation: document.querySelector(".xiangqi-board-container")?.getAttribute("data-orientation") || "",
  }));
  if (state.workspace !== "Play" || !state.aiControls || state.overflowX > 2) {
    throw new Error(`AI New Game did not enter Play workspace cleanly: ${JSON.stringify(state)}`);
  }
  // The board faces the human player.
  if (state.orientation !== "black") {
    throw new Error(`Playing Black should put Black at the bottom; the board reads "${state.orientation}"`);
  }
  // Clear the stored orientation; later board keyboard checks expect Red at the bottom.
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
}


/** A refused FEN names the specific problem, and the message stays until the user edits the field or closes the dialog. */
async function assertARefusedFenSaysWhichThingIsWrong(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const field = page.locator(".new-game-fen-input");
  const read = () => page.evaluate(() => {
    const input = document.querySelector(".new-game-fen-input");
    const error = document.querySelector("#new-game-fen-error");
    return {
      said: error?.textContent?.trim() || "",
      invalid: input?.getAttribute("aria-invalid") || "",
      describedBy: input?.getAttribute("aria-describedby") || "",
      // The board behind the dialog must not have moved.
      pieces: document.querySelectorAll(".board-stage .pieces-layer .piece").length,
      open: Boolean(document.querySelector(".new-game-menu")),
    };
  });

  // One case per branch: a layout that is not a layout, a side that is not a
  // side, and a position that reads perfectly and could not have happened.
  const cases = [
    ["not a position at all", /piece layout is unreadable/],
    ["3k5/9/9/9/9/9/9/9/9/4KR3 x - - 0 1", /side to move must be "w" or "b", not "x"/],
    ["3k5/9/9/9/9/9/1P7/9/9/4K4 w - - 0 1", /Red soldier that has not crossed the river must be on its starting file/],
    ["3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1", /generals face each other/],
  ];
  for (const [fen, expected] of cases) {
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-setup').click(); await page.waitForSelector(".new-game-fen-input", { timeout: 10000 });
    await field.fill(fen);
    await page.locator(".new-game-fen-form button[type=submit]").click();
    const refused = await read();
    if (!expected.test(refused.said)) {
      throw new Error(`Refusing ${JSON.stringify(fen)} should say what is wrong; it said ${JSON.stringify(refused.said)}.`);
    }
    if (refused.invalid !== "true" || refused.describedBy !== "new-game-fen-error") {
      throw new Error(`A refused FEN left the field unmarked for a screen reader: ${JSON.stringify(refused)}`);
    }
    if (refused.pieces !== 32 || !refused.open) {
      throw new Error(`A refused FEN should leave the board and the dialog alone: ${JSON.stringify(refused)}`);
    }
    await page.keyboard.press("Escape");
    await page.waitForSelector(".new-game-menu", { state: "detached", timeout: 5000 });
  }

  // And the message persists.
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.waitForSelector(".new-game-fen-input", { timeout: 10000 });
  await field.fill("3k5/9/9/9/9/9/1P7/9/9/4K4 w - - 0 1");
  await page.locator(".new-game-fen-form button[type=submit]").click();
  await page.waitForTimeout(2600);
  const later = await read();
  if (!/starting file/.test(later.said)) {
    throw new Error(`The reason was gone 2.6s after the refusal: ${JSON.stringify(later)}`);
  }

  // A keystroke is the reader answering it.
  await field.click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  const answered = await read();
  if (answered.said || answered.invalid || answered.describedBy) {
    throw new Error(`Editing the FEN should retire the refusal: ${JSON.stringify(answered)}`);
  }

  // A FEN with nothing wrong with it still loads, from this same field.
  await field.fill("3k5/9/9/9/9/9/9/9/9/4KR3 w - - 0 1");
  await page.locator(".new-game-fen-form button[type=submit]").click();
  await page.waitForSelector(".new-game-menu", { state: "detached", timeout: 5000 });
  const loaded = await page.evaluate(() => document.querySelectorAll(".board-stage .pieces-layer .piece").length);
  if (loaded !== 3) {
    throw new Error(`The three-piece endgame did not load from the New Game field; the board holds ${loaded} pieces.`);
  }
}
/**
 * Starting a local board after an AI game restores the workspace the AI game forced, but a
 * Play workspace the user chose survives New Game.
 */
async function assertLocalNewGameReturnsTheWorkspaceAiTook(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const readWorkspace = () => page.evaluate(() => ({
    workspace: document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() || "",
    engineTab: Boolean(document.querySelector('[data-testid="analysis-tab-engine"]')),
  }));
  const startNewGame = async (modeName) => {
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByRole("button", { name: modeName }).click();
    await page.getByTestId("new-game-start-btn").click();
    await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
  };

  // "You play Red" keeps Red at the bottom, so this leaves no stored
  // orientation behind for the assertions that share this page.
  await startNewGame(/You play Red/i);
  const afterAi = await readWorkspace();
  if (afterAi.workspace !== "Play") {
    throw new Error(`An AI new game should enter Play: ${JSON.stringify(afterAi)}`);
  }

  await startNewGame(/Local board/i);
  const afterLocal = await readWorkspace();
  if (afterLocal.workspace !== "Analysis" || !afterLocal.engineTab) {
    throw new Error(
      `A local new game after an AI one should return to Analysis with the engine panel available: ${JSON.stringify(afterLocal)}`
    );
  }

  // The reader's own choice of Play, with no AI game to hand it back from,
  // survives the next local game.
  await page.locator(".top-mode-pills button", { hasText: /^Play$/ }).click();
  const chosenPlay = await readWorkspace();
  if (chosenPlay.workspace !== "Play") {
    throw new Error(`The Play pill did not take: ${JSON.stringify(chosenPlay)}`);
  }
  await startNewGame(/Local board/i);
  const afterSecondLocal = await readWorkspace();
  if (afterSecondLocal.workspace !== "Play") {
    throw new Error(
      `A local new game must not overrule a Play workspace the reader chose: ${JSON.stringify(afterSecondLocal)}`
    );
  }

  await page.locator(".top-mode-pills button", { hasText: /^Analysis$/ }).click();
  await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
}

async function assertBeginnerAiUsesCandidatePv(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, {
      variant: "fake-pv",
      setupSource: "Math.random = () => 0.99;",
      goSource: `
        setTimeout(() => {
          emit("info depth 2 multipv 1 score cp 50 pv h0g2");
          emit("info depth 2 multipv 2 score cp 10 pv b0c2");
          emit("bestmove h0g2");
        }, 20);
      `,
    });

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByRole("button", { name: /You play Black/i }).click();
    await page.getByRole("button", { name: /Beginner:.*depth 2/i }).click();
    await page.getByTestId("new-game-start-btn").click();
    await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
    await page.waitForFunction(() => {
      const text = window.mtreeText(document.querySelector(".mtree-row")) || "";
      return text.includes("b0c2");
    }, null, { timeout: 10000 });

    const state = await page.evaluate(() => ({
      commands: window.__engineCommands || [],
      firstMove: window.mtreeText(document.querySelector(".mtree-row")).trim() || "",
      fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    const multiPvIndex = state.commands.findIndex((command) => command === "setoption name MultiPV value 5");
    const goIndex = state.commands.findIndex((command) => command === "go depth 2 movetime 250");
    if (multiPvIndex < 0 || goIndex < 0 || multiPvIndex > goIndex) {
      throw new Error(`Beginner AI did not configure candidate PVs before searching: ${JSON.stringify(state.commands)}`);
    }
    if (!state.firstMove.includes("b0c2") || !state.fen.includes(" b ") || state.overflowX > 2) {
      throw new Error(`Beginner AI did not pick the tested candidate move cleanly: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertAnalysisWorkspaceDoesNotAutoPlayAi(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, {
      variant: "fake-analysis-ai-guard",
      goSource: `
        setTimeout(() => {
          emit("info depth 2 multipv 1 score cp 42 pv h0g2");
          emit("bestmove h0g2");
        }, 20);
      `,
    });

    const startFen = encodeURIComponent(
      "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1"
    );
    await page.goto(`http://127.0.0.1:8192/web-xiangqi/?mode=PvAI-Red&fen=${startFen}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.waitForFunction(() => {
      const commands = window.__engineCommands || [];
      return commands.some((command) => /^go\b/.test(command));
    }, null, { timeout: 10000 });
    await page.waitForTimeout(400);

    const state = await page.evaluate(() => {
      const commands = window.__engineCommands || [];
      return {
        commands,
        plainAiGoCommands: commands.filter((command) => /^go depth \d+$/.test(command)),
        analysisGoCommands: commands.filter((command) => /^go depth \d+ movetime \d+$/.test(command)),
        workspace: document.querySelector(".top-mode-pills .gc-pill-active")?.textContent?.trim() || "",
        fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
        moveRows: document.querySelectorAll(".mtree-row").length,
        aiStatusVisible: Boolean(document.querySelector(".board-ai-status")),
        watchAiControlsVisible: Boolean(document.querySelector(".wc-play") || document.querySelector(".wc-speed")),
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      state.workspace !== "Analysis" ||
      !state.fen.includes(" w ") ||
      state.moveRows !== 0 ||
      state.plainAiGoCommands.length > 0 ||
      state.analysisGoCommands.length === 0 ||
      state.aiStatusVisible ||
      state.watchAiControlsVisible ||
      state.overflowX > 2
    ) {
      throw new Error(`Analysis workspace auto-played or exposed AI controls: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertEngineLoaderFailureShowsNotice(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await page.route("**/pikafish.js", (route) => route.abort("failed"));
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.waitForFunction(() => {
      const text = document.querySelector(".top-engine-state")?.textContent?.trim() || "";
      return text && !/Loading engine/i.test(text);
    }, null, { timeout: 10000 });

    const state = await page.evaluate(() => ({
      engineText: document.querySelector(".top-engine-state")?.textContent?.trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (!/Recovering engine|Engine paused after crashes/i.test(state.engineText)) {
      throw new Error(`Engine loader failure did not surface a recovery notice: ${JSON.stringify(state)}`);
    }
    if (state.overflowX > 2) {
      throw new Error(`Engine loader failure notice introduced horizontal overflow: ${state.overflowX}`);
    }
  } finally {
    await context.close();
  }
}

async function assertEngineReadyTimeoutShowsNotice(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-stall-ready" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.waitForFunction(() => {
      const text = document.querySelector(".top-engine-state")?.textContent?.trim() || "";
      return /Recovering engine|Engine paused after crashes/i.test(text);
    }, null, { timeout: 5000 });
    await page.getByTestId("analysis-tab-review").click();

    // Opening the tab can first show the deferred interface's loading state.
    await page.getByTestId("start-review-btn").waitFor({ timeout: 5000 });

    const state = await page.evaluate(() => ({
      engineText: document.querySelector(".top-engine-state")?.textContent?.trim() || "",
      bottomEngineText: document.querySelector(".bottom-engine-info")?.textContent?.trim() || "",
      reviewStartText: document.querySelector('[data-testid="start-review-btn"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      reviewStartTitle: document.querySelector('[data-testid="start-review-btn"]')?.getAttribute("title") || "",
      reviewStartLabel: document.querySelector('[data-testid="start-review-btn"]')?.getAttribute("aria-label") || "",
      commands: window.__engineCommands || [],
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (!/Recovering engine|Engine paused after crashes/i.test(state.engineText)) {
      throw new Error(`Stalled engine handshake did not surface a recovery notice: ${JSON.stringify(state)}`);
    }
    if (!/Recovering engine|Engine paused after crashes/i.test(state.bottomEngineText)) {
      throw new Error(`Stalled engine handshake left the bottom status stale: ${JSON.stringify(state)}`);
    }
    if (
      state.reviewStartText !== "No Moves Yet" ||
      state.reviewStartTitle !== "Play or import moves before running review" ||
      state.reviewStartLabel !== "No Moves Yet, game review unavailable: Play or import moves before running review"
    ) {
      throw new Error(`Empty review did not prioritize the actionable no-moves reason: ${JSON.stringify(state)}`);
    }
    if (!state.commands.includes("uci") || !state.commands.includes("isready")) {
      throw new Error(`Stalled engine handshake did not reach the UCI readiness phase: ${JSON.stringify(state.commands)}`);
    }
    if (state.overflowX > 2) {
      throw new Error(`Stalled engine recovery notice introduced horizontal overflow: ${state.overflowX}`);
    }

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2');
    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("start-review-bottom-btn").waitFor({ timeout: 5000 });

    const bottomState = await page.evaluate(() => ({
      text: document.querySelector('[data-testid="start-review-bottom-btn"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      title: document.querySelector('[data-testid="start-review-bottom-btn"]')?.getAttribute("title") || "",
      label: document.querySelector('[data-testid="start-review-bottom-btn"]')?.getAttribute("aria-label") || "",
      disabled: Boolean(document.querySelector('[data-testid="start-review-bottom-btn"]')?.disabled),
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (
      // The button waits for the engine, or restarts it, and then reviews.
      bottomState.disabled ||
      !/Review Game/.test(bottomState.text) ||
      !/Recovering engine|Engine paused after crashes/.test(bottomState.title) ||
      bottomState.overflowX > 2
    ) {
      throw new Error(`Bottom review action did not explain stalled engine state: ${JSON.stringify(bottomState)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertEngineCreateTimeoutShowsNotice(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-create-hangs" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForFunction(() => {
      const text = document.querySelector(".top-engine-state")?.textContent?.trim() || "";
      return /Recovering engine|Engine paused after crashes/i.test(text);
    }, null, { timeout: 5000 });

    const state = await page.evaluate(() => ({
      engineText: document.querySelector(".top-engine-state")?.textContent?.trim() || "",
      commands: window.__engineCommands || [],
      options: window.__createWorkerEngineOptions || [],
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (!/Recovering engine|Engine paused after crashes/i.test(state.engineText)) {
      throw new Error(`Hanging engine constructor did not surface a recovery notice: ${JSON.stringify(state)}`);
    }
    if (state.commands.length !== 0) {
      throw new Error(`Hanging engine constructor should not have reached UCI commands: ${JSON.stringify(state.commands)}`);
    }
    if (!state.options.some((option) => option.initTimeoutMs === 120)) {
      throw new Error(`Hanging engine constructor did not receive the app boot timeout: ${JSON.stringify(state.options)}`);
    }
    if (state.overflowX > 2) {
      throw new Error(`Hanging engine constructor notice introduced horizontal overflow: ${state.overflowX}`);
    }
  } finally {
    await context.close();
  }
}

async function assertAnalysisResumesAfterVisibilityReturn(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    await page.addInitScript(() => {
      let qaDocumentHidden = true;
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => qaDocumentHidden,
      });
      window.__webXiangqiSetHiddenForQa = (hidden) => {
        qaDocumentHidden = Boolean(hidden);
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.getByTestId("analysis-tab-engine").click();
    await page.waitForFunction(() => {
      const text = document.querySelector(".top-engine-state")?.textContent?.trim() || "";
      return /Engine ready/i.test(text);
    }, null, { timeout: 25000 });

    const hiddenState = await page.evaluate(() => ({
      pvLineCount: document.querySelectorAll('[data-testid^="play-engine-pv-"]').length,
      emptyText: document.querySelector(".pv-lines-container")?.textContent?.trim() || "",
    }));
    if (
      hiddenState.pvLineCount !== 0 ||
      !hiddenState.emptyText.includes("No engine line yet")
    ) {
      throw new Error(`Hidden analysis unexpectedly searched before visibility returned: ${JSON.stringify(hiddenState)}`);
    }

    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(false));
    await page.getByTestId("play-engine-pv-0").waitFor({ timeout: 25000 });

    const resumedState = await page.evaluate(() => ({
      pvLineCount: document.querySelectorAll('[data-testid^="play-engine-pv-"]').length,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (resumedState.pvLineCount < 1) {
      throw new Error(`Analysis did not resume after visibility returned: ${JSON.stringify(resumedState)}`);
    }
    if (resumedState.overflowX > 2) {
      throw new Error(`Visibility-return analysis introduced horizontal overflow: ${resumedState.overflowX}`);
    }
  } finally {
    await page.close();
  }
}

async function assertAiPlayPausesWhileHidden(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    await page.addInitScript(() => {
      let qaDocumentHidden = true;
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => qaDocumentHidden,
      });
      window.__webXiangqiSetHiddenForQa = (hidden) => {
        qaDocumentHidden = Boolean(hidden);
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByRole("button", { name: /You play Black/i }).click();
    await page.getByTestId("new-game-start-btn").click();
    await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
    await page.waitForFunction(() => {
      const text = document.querySelector(".top-engine-state")?.textContent?.trim() || "";
      return /Engine ready/i.test(text);
    }, null, { timeout: 25000 });
    await page.waitForTimeout(1800);

    const hiddenState = await page.evaluate(() => ({
      fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
      aiStatus: document.querySelector(".board-ai-status")?.textContent?.replace(/\s+/g, " ").trim() || "",
      moveText: document.querySelector(".wc-scrubber")?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (!hiddenState.fen.includes(" w ") || /Thinking/i.test(hiddenState.aiStatus) || hiddenState.overflowX > 2) {
      throw new Error(`Hidden AI play started a search or move: ${JSON.stringify(hiddenState)}`);
    }

    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(false));
    await page.waitForFunction(() => {
      const fen = document.querySelector(".bottombar-fen")?.getAttribute("title") || "";
      return Boolean(fen && !fen.includes(" w "));
    }, null, { timeout: 30000 });

    const visibleState = await page.evaluate(() => ({
      fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
      graphPoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (!visibleState.fen.includes(" b ") || visibleState.overflowX > 2) {
      throw new Error(`AI play did not resume cleanly after visibility returned: ${JSON.stringify(visibleState)}`);
    }
  } finally {
    await page.close();
  }
}

async function assertEnginePvLineControl(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await startLayoutAnalysis(page);

  await page.getByTestId("analysis-tab-engine").click();
  await page.getByTestId("engine-pv-lines-3").waitFor({ timeout: 5000 });

  const initial = await page.evaluate(() => ({
    detail: [...document.querySelectorAll(".engine-stat")]
      .map((el) => el.textContent || "")
      .find((text) => text.includes("Detail")) || "",
    active: document.querySelector('[data-testid="engine-pv-lines-3"]')?.getAttribute("aria-pressed") || "",
    buttonLabels: [1, 3, 5].map((count) => document.querySelector(`[data-testid="engine-pv-lines-${count}"]`)?.getAttribute("aria-label") || ""),
    buttonTitles: [1, 3, 5].map((count) => document.querySelector(`[data-testid="engine-pv-lines-${count}"]`)?.getAttribute("title") || ""),
  }));
  if (
    !initial.detail.includes("MultiPV 3") ||
    !initial.detail.includes("WDL on") ||
    initial.active !== "true" ||
    initial.buttonLabels.join("|") !== [
      "Set principal variation lines to 1, fastest best-move search",
      "Set principal variation lines to 3, compare main candidates",
      "Set principal variation lines to 5, broad option scan",
    ].join("|") ||
    initial.buttonTitles.join("|") !== [
      "Show 1 engine line for the fastest best-move search.",
      "Show 3 engine lines to compare main candidate moves.",
      "Show 5 engine lines for a broader option scan. This uses more engine time.",
    ].join("|")
  ) {
    throw new Error(`Engine PV selector did not start on 3 lines: ${JSON.stringify(initial)}`);
  }

  await page.getByTestId("engine-pv-lines-5").click();
  const updated = await page.evaluate(() => ({
    detail: [...document.querySelectorAll(".engine-stat")]
      .map((el) => el.textContent || "")
      .find((text) => text.includes("Detail")) || "",
    active: document.querySelector('[data-testid="engine-pv-lines-5"]')?.getAttribute("aria-pressed") || "",
    labels: [...document.querySelectorAll(".engine-pv-btn")].map((el) => el.textContent?.trim() || ""),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!updated.detail.includes("MultiPV 5") || !updated.detail.includes("WDL on") || updated.active !== "true") {
    throw new Error(`Engine PV selector did not switch to 5 lines: ${JSON.stringify(updated)}`);
  }
  if (updated.labels.join(",") !== "1,3,5") {
    throw new Error(`Engine PV selector labels changed unexpectedly: ${updated.labels.join(",")}`);
  }
  if (updated.overflowX > 2) {
    throw new Error(`Engine PV selector introduced horizontal overflow: ${updated.overflowX}`);
  }

  await page.getByTestId("advanced-engine-maintenance").locator("summary").click();
  await page.getByTestId("restart-engine-btn").waitFor({ timeout: 5000 });
  const runtimeState = await page.evaluate(() => {
    const restart = document.querySelector('[data-testid="restart-engine-btn"]');
    const clear = document.querySelector('[data-testid="clear-engine-hash-btn"]');
    return {
      restartText: restart?.textContent?.replace(/\s+/g, " ").trim() || "",
      restartLabel: restart?.getAttribute("aria-label") || "",
      restartTitle: restart?.getAttribute("title") || "",
      restartDisabled: restart?.disabled ?? null,
      clearLabel: clear?.getAttribute("aria-label") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    runtimeState.restartText !== "Restart" ||
    runtimeState.restartLabel !== "Restart engine" ||
    runtimeState.restartTitle !== "Restart the engine worker" ||
    runtimeState.restartDisabled ||
    runtimeState.clearLabel !== "Clear hash: empty the engine search table"
  ) {
    throw new Error(`Engine runtime controls are not accessible: ${JSON.stringify(runtimeState)}`);
  }
  if (runtimeState.overflowX > 2) {
    throw new Error(`Engine runtime controls introduced horizontal overflow: ${runtimeState.overflowX}`);
  }

  await page.getByTestId("restart-engine-btn").click();
  await page.waitForFunction(() => {
    return /Engine ready/i.test(document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "");
  }, null, { timeout: 30000 });

  await page.getByTestId("clear-engine-hash-btn").waitFor({ timeout: 5000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="clear-engine-hash-btn"]');
    return button && !button.disabled;
  }, null, { timeout: 15000 });
  await page.getByTestId("clear-engine-hash-btn").click();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="clear-engine-hash-btn"]');
    const text = button?.textContent?.trim() || "";
    const label = button?.getAttribute("aria-label") || "";
    return (
      (text === "Cleared" && label === "Engine hash cleared") ||
      (text === "Clear Hash" && label === "Clear hash: empty the engine search table")
    );
  }, null, { timeout: 15000 });
  const cacheState = await page.evaluate(() => {
    const button = document.querySelector('[data-testid="clear-engine-hash-btn"]');
    return {
      text: button?.textContent?.trim() || "",
      label: button?.getAttribute("aria-label") || "",
      disabled: button?.disabled ?? null,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    !(
      (cacheState.text === "Cleared" && cacheState.label === "Engine hash cleared") ||
      (cacheState.text === "Clear Hash" && cacheState.label === "Clear hash: empty the engine search table")
    ) ||
    cacheState.disabled
  ) {
    throw new Error(`Clear Hash control did not show successful feedback: ${JSON.stringify(cacheState)}`);
  }
  if (cacheState.overflowX > 2) {
    throw new Error(`Clear Hash control introduced horizontal overflow: ${cacheState.overflowX}`);
  }
}

/** An engine line is one tab stop; arrow keys move between its moves. */
async function assertAnEngineLineIsOneTabStop(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-restart-options" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("engine-pv-0-move-1").waitFor({ timeout: 10000 });

    const stops = await page.evaluate(() => {
      const lines = [...document.querySelectorAll('[data-testid^="engine-pv-line-"]')];
      return {
        lines: lines.length,
        stopsPerLine: lines.map((line) => [...line.querySelectorAll(".pv-move-btn")].filter((b) => b.tabIndex === 0).length),
        buttonsInFirstLine: lines[0]?.querySelectorAll(".pv-move-btn").length ?? 0,
      };
    });
    if (stops.lines === 0 || stops.buttonsInFirstLine < 2 || stops.stopsPerLine.some((count) => count !== 1)) {
      throw new Error(`An engine line did not present a single tab stop: ${JSON.stringify(stops)}`);
    }

    await page.getByTestId("engine-pv-0-move-0").focus();
    await page.keyboard.press("ArrowRight");
    const walked = await page.evaluate(() => ({
      focused: document.activeElement?.getAttribute("data-testid") || "",
      firstTab: document.querySelector('[data-testid="engine-pv-0-move-0"]')?.tabIndex,
      secondTab: document.querySelector('[data-testid="engine-pv-0-move-1"]')?.tabIndex,
    }));
    if (walked.focused !== "engine-pv-0-move-1" || walked.firstTab !== -1 || walked.secondTab !== 0) {
      throw new Error(`Right did not walk the engine line and move its tab stop: ${JSON.stringify(walked)}`);
    }
    await page.keyboard.press("Home");
    const home = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || "");
    if (home !== "engine-pv-0-move-0") {
      throw new Error(`Home did not return to the first move of the line: ${home}`);
    }
    console.log(`PASS: an engine line is one tab stop (${JSON.stringify(stops)})`);
  } finally {
    await context.close();
  }
}

/**
 * Clicking an engine line's second move plays both moves; Space plays the top line from the
 * current position without leaving the Engine panel. The fake engine answers b2e2 h9g7.
 */
async function assertClickingIntoAnEngineLinePlaysItUpToThere(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-restart-options" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("engine-pv-0-move-1").waitFor({ timeout: 10000 });
    await page.getByTestId("engine-pv-0-move-1").click();
    await page.waitForFunction(
      () => document.querySelector(".wc-meta strong")?.textContent?.trim() === "2 / 2",
      null, { timeout: 5000 },
    );
    const read = () => page.evaluate(() => ({
      meta: document.querySelector(".wc-meta strong")?.textContent?.trim() ?? "",
      fen: document.querySelector(".bottombar-fen")?.getAttribute("title") ?? "",
      engineTab: document.querySelector('[data-testid="analysis-tab-engine"]')?.getAttribute("aria-selected") ?? "",
      current: document.querySelector(".tree-breadcrumb-chip-active")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    const played = await read();
    if (
      !played.fen.startsWith("rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/4C2C1/9/RNBAKABNR w") ||
      played.engineTab !== "true" ||
      played.overflowX > 2
    ) {
      throw new Error(`Clicking the second move of an engine line did not play the line up to it: ${JSON.stringify(played)}`);
    }

    // Space from the start position plays the first move of the top line and
    // keeps the rest of the line it already had on the board.
    await page.evaluate(() => { (document.activeElement instanceof HTMLElement) && document.activeElement.blur(); });
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction(
      () => document.querySelector(".wc-meta strong")?.textContent?.trim() === "Start / 2",
      null, { timeout: 5000 },
    );
    // Lines clear when the position changes; wait for the start position's answer first.
    await page.waitForFunction(
      // b2e2 is the cannon on Red's file 8, so C8=5 -- not the C2=5 of h2e2.
      () => document.querySelector('[data-testid="engine-pv-0-move-0"]')?.textContent?.trim() === "C8=5",
      // 10s: waits for a restarted search after ArrowUp, which is slow on loaded CI runners.
      null, { timeout: 10000 },
    );
    // Shortcut bindings update before paint; the newly shown line must answer
    // Space without waiting for another frame or passive-effect flush.
    await page.keyboard.press("Space");
    await page.waitForFunction(
      () => document.querySelector(".wc-meta strong")?.textContent?.trim() === "1 / 2",
      null, { timeout: 5000 },
    );
    const spaced = await read();
    if (!spaced.fen.startsWith("rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/4C2C1/9/RNBAKABNR b") || spaced.engineTab !== "true") {
      throw new Error(`Space did not play the engine's move in place: ${JSON.stringify(spaced)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertTwoEngineLinesFitAtLaptopHeight(browser) {
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 720 });
  try {
    // Hold the line lengths and preferences fixed: real search depth and prior
    // tests' saved settings must not decide how many rows the cards occupy.
    await page.addInitScript({ content: buildFakePikafishScript({
      variant: "fake-line-layout",
      goSource: `queueMicrotask(() => {
        emit("info depth 8 multipv 1 score cp 42 wdl 400 300 300 pv h2e2 h9g7 h0g2 b9c7 c3c4 c6c5 a0a1 a9a8");
        emit("info depth 8 multipv 2 score cp 20 wdl 350 350 300 pv b2e2 b9c7 h0g2 h9g7 g3g4 g6g5 a0a1 a9a8");
        emit("bestmove h2e2");
      });`,
    }) });
    // At 1280x720 all three engine lines must be visible without scrolling.
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("engine-pv-lines-3").click();
    await page.getByTestId("engine-pv-line-1").waitFor({ timeout: 30000 });

    const layout = await page.evaluate(() => {
      const rect = (selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box ? { top: Math.round(box.top), bottom: Math.round(box.bottom) } : null;
      };
      const panel = document.querySelector('[data-testid="engine-pv-line-1"]')?.closest(".panel-content");
      const panelBox = panel?.getBoundingClientRect();
      return {
        panel: panelBox ? { top: Math.round(panelBox.top), bottom: Math.round(panelBox.bottom) } : null,
        line0: rect('[data-testid="engine-pv-line-0"]'),
        line1: rect('[data-testid="engine-pv-line-1"]'),
        dashboard: rect(".engine-dashboard"),
      };
    });
    if (!layout.panel || !layout.line0 || !layout.line1 || !layout.dashboard) {
      throw new Error(`Engine tab layout could not be measured: ${JSON.stringify(layout)}`);
    }
    if (layout.line1.bottom > layout.panel.bottom || layout.line0.top < layout.panel.top) {
      throw new Error(`Two engine lines do not fit at 1280x720: ${JSON.stringify(layout)}`);
    }
    if (layout.dashboard.top < layout.line1.bottom) {
      throw new Error(`Engine diagnostics sit above the lines: ${JSON.stringify(layout)}`);
    }
    console.log(`PASS: two engine lines fit at 1280x720 (${JSON.stringify(layout)})`);
  } finally { await context.close(); }
}

async function assertEngineTelemetryDashboard(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-telemetry" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.waitForFunction(() => {
      const searchCard = [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent?.replace(/\s+/g, " ").trim() || "")
        .find((text) => text.includes("Search")) || "";
      const searchDetail = [...document.querySelectorAll(".engine-stat")]
        .map((el) => `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""}`)
        .find((text) => text.includes("Search D8/S12")) || "";
      const pvText = document.querySelector(".pv-lines-container")?.textContent?.replace(/\s+/g, " ").trim() || "";
      return searchCard.includes("D8/S12") &&
        searchCard.includes("789k nps") &&
        searchCard.includes("hash 2%") &&
        searchDetail.includes("123k nodes") &&
        searchDetail.includes("156ms") &&
        /Line 1\s*Best/.test(pvText) &&
        pvText.includes("C8=5");
    }, null, { timeout: 15000 });

    const telemetry = await page.evaluate(() => {
      const searchCard = [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent?.replace(/\s+/g, " ").trim() || "")
        .find((text) => text.includes("Search")) || "";
      return {
        searchCard,
        searchDetail: [...document.querySelectorAll(".engine-stat")]
          .map((el) => `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""}`)
          .find((text) => text.includes("Search D8/S12")) || "",
        firstLineLabel: document.querySelector(".pv-line")?.getAttribute("aria-label") || "",
        firstScoreLabel: document.querySelector('[data-testid="engine-pv-score-0"]')?.getAttribute("aria-label") || "",
        firstScoreTitle: document.querySelector('[data-testid="engine-pv-score-0"]')?.getAttribute("title") || "",
        firstScoreText: document.querySelector('[data-testid="engine-pv-score-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
        // Read the eval bar's label: the header chip is hidden at every width.
        evalBarLabel: document.querySelector('[data-testid="eval-bar"]')?.getAttribute("aria-label") || "",
        evalBarPainted: (() => {
          const bar = document.querySelector('[data-testid="eval-bar"]');
          if (!bar) return false;
          const rect = bar.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })(),
        firstLineActionsLabel: document.querySelector(".pv-line-actions")?.getAttribute("aria-label") || "",
        playLineLabel: document.querySelector('[data-testid="play-engine-pv-0"]')?.getAttribute("aria-label") || "",
        playLineTitle: document.querySelector('[data-testid="play-engine-pv-0"]')?.getAttribute("title") || "",
        copyLineLabel: document.querySelector('[data-testid="copy-engine-pv-0"]')?.getAttribute("aria-label") || "",
        copyLineTitle: document.querySelector('[data-testid="copy-engine-pv-0"]')?.getAttribute("title") || "",
        pvText: document.querySelector(".pv-lines-container")?.textContent?.replace(/\s+/g, " ").trim() || "",
        wdlLabel: document.querySelector(".wdl-bar")?.getAttribute("aria-label") || "",
        wdlTitle: document.querySelector(".wdl-bar")?.getAttribute("title") || "",
        wdlText: document.querySelector(".wdl-labels")?.textContent?.replace(/\s+/g, " ").trim() || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      !telemetry.searchCard.includes("D8/S12") ||
      !telemetry.searchCard.includes("789k nps") ||
      !telemetry.searchCard.includes("hash 2%") ||
      !telemetry.searchDetail.includes("123k nodes") ||
      !telemetry.searchDetail.includes("156ms") ||
      !/Engine line 1, Best/.test(telemetry.firstLineLabel) ||
      !telemetry.firstLineLabel.includes("Red’s view score +0.4") ||
      telemetry.firstScoreLabel !== "Red’s view score +0.4" ||
      telemetry.firstScoreTitle !== "Red’s view score +0.4" ||
      // One decimal, so a half-pawn edge is distinguishable from level.
      telemetry.firstScoreText !== "+0.4Red’s view" ||
      !telemetry.evalBarPainted ||
      telemetry.evalBarLabel !== "Engine evaluation, Red’s view +0.4, red advantage indicator 54 out of 100" ||
      !telemetry.firstLineLabel.includes("depth 8") ||
      !telemetry.firstLineLabel.includes("moves C8=5 H8+7") ||
      telemetry.firstLineActionsLabel !== "Actions for engine line 1, depth 8, moves C8=5 H8+7" ||
      telemetry.playLineLabel !== "Play C8=5 from engine line 1" ||
      telemetry.playLineTitle !== "Play C8=5 from this engine line" ||
      telemetry.copyLineLabel !== "Copy engine line 1: C8=5 H8+7" ||
      telemetry.copyLineTitle !== "Copy this engine line as raw UCI moves: b2e2 h9g7" ||
      !/Line 1\s*Best/.test(telemetry.pvText) ||
      !telemetry.pvText.includes("C8=5") ||
      telemetry.wdlLabel !== "Win/draw/loss estimate: Red 41.0%, Draw 23.0%, Black 36.0%" ||
      telemetry.wdlTitle !== telemetry.wdlLabel ||
      telemetry.wdlText !== "Red 41.0%Draw 23.0%Black 36.0%" ||
      telemetry.overflowX > 2
    ) {
      throw new Error(`Engine telemetry dashboard did not render UCI search stats: ${JSON.stringify(telemetry)}`);
    }

    await page.getByTestId("engine-pv-line-0").focus();
    await page.waitForFunction(() => {
      return document.querySelector('[data-testid="engine-pv-line-0"]')?.getAttribute("data-spotlight") === "true" &&
        Boolean(document.querySelector('[data-testid^="board-arrow-engine-focus"]'));
    }, null, { timeout: 5000 });
    await page.getByTestId("copy-engine-pv-0").focus();
    const spotlight = await page.evaluate(() => {
      const line = document.querySelector('[data-testid="engine-pv-line-0"]');
      const arrow = document.querySelector('[data-testid^="board-arrow-engine-focus"]');
      return {
        role: line?.getAttribute("role") || "",
        tabIndex: line?.getAttribute("tabindex") || "",
        spotlight: line?.getAttribute("data-spotlight") || "",
        arrowFrom: arrow?.getAttribute("data-from") || "",
        arrowTo: arrow?.getAttribute("data-to") || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });
    if (
      spotlight.role !== "group" ||
      spotlight.tabIndex !== "0" ||
      spotlight.spotlight !== "true" ||
      spotlight.arrowFrom !== "1:2" ||
      spotlight.arrowTo !== "4:2" ||
      spotlight.overflowX > 2
    ) {
      throw new Error(`Engine PV spotlight did not keep candidate focus visible: ${JSON.stringify(spotlight)}`);
    }

    await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
    await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
    await page.waitForFunction(() => {
      const fen = document.querySelector(".bottombar-fen")?.getAttribute("title") || "";
      const pvText = document.querySelector(".pv-lines-container")?.textContent?.replace(/\s+/g, " ").trim() || "";
      const searchCard = [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent?.replace(/\s+/g, " ").trim() || "")
        .find((text) => text.includes("Search")) || "";
      const bottomStatus = document.querySelector(".bottom-engine-info")?.textContent?.replace(/\s+/g, " ").trim() || "";
      const clearTitle = document.querySelector('[data-testid="clear-engine-hash-btn"]')?.getAttribute("title") || "";
      return (window.__goCount || 0) >= 2 &&
        fen.includes(" b ") &&
        !fen.includes("1C5C1/9/RNBAKABNR w ") &&
        pvText.includes("No engine line yet") &&
        /Queued|Pending/.test(searchCard) &&
        /Queued|Analyzing/.test(bottomStatus) &&
        clearTitle.includes("current search") &&
        // No readings have arrived for this position. A configured live target
        // is neither measured depth nor necessarily this search's budget.
        /queued|waiting for data/.test(searchCard) &&
        !/target D\d+/.test(searchCard) &&
        !searchCard.includes("789k nps") &&
        !searchCard.includes("hash 2%");
    }, null, { timeout: 5000 });

    const clearHashCommandsBefore = await page.evaluate(() => {
      return (window.__engineCommands || []).filter((cmd) => cmd === "setoption name Clear Hash").length;
    });
    if (!await page.getByTestId("clear-engine-hash-btn").isVisible()) await page.getByTestId("advanced-engine-maintenance").locator("summary").click();
    await page.getByTestId("clear-engine-hash-btn").click();
    const queuedHashState = await page.evaluate((beforeCount) => {
      const button = document.querySelector('[data-testid="clear-engine-hash-btn"]');
      return {
        text: button?.textContent?.replace(/\s+/g, " ").trim() || "",
        label: button?.getAttribute("aria-label") || "",
        title: button?.getAttribute("title") || "",
        clearHashCommandCount: (window.__engineCommands || []).filter((cmd) => cmd === "setoption name Clear Hash").length,
        beforeCount,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    }, clearHashCommandsBefore);
    if (
      queuedHashState.text !== "Queued" ||
      queuedHashState.label !== "Engine hash clear queued" ||
      !queuedHashState.title.includes("queued after the current search") ||
      queuedHashState.clearHashCommandCount !== queuedHashState.beforeCount ||
      queuedHashState.overflowX > 2
    ) {
      throw new Error(`Clear Hash did not disclose queued search feedback: ${JSON.stringify(queuedHashState)}`);
    }

    const cleared = await page.evaluate(() => {
      const searchCard = [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent?.replace(/\s+/g, " ").trim() || "")
        .find((text) => text.includes("Search")) || "";
      return {
        fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
        searchCard,
        bottomStatus: document.querySelector(".bottom-engine-info")?.textContent?.replace(/\s+/g, " ").trim() || "",
        pvText: document.querySelector(".pv-lines-container")?.textContent?.replace(/\s+/g, " ").trim() || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      !cleared.fen.includes(" b ") ||
      cleared.fen.includes("1C5C1/9/RNBAKABNR w ") ||
      !cleared.pvText.includes("No engine line yet") ||
      !/Queued|Pending/.test(cleared.searchCard) ||
      !/Queued|Analyzing/.test(cleared.bottomStatus) ||
      !/queued|waiting for data/.test(cleared.searchCard) ||
      /target D\d+/.test(cleared.searchCard) ||
      /789k nps|hash 2%/.test(cleared.searchCard) ||
      cleared.overflowX > 2
    ) {
      throw new Error(`Engine telemetry leaked after the position changed: ${JSON.stringify(cleared)}`);
    }

    await page.waitForFunction(() => typeof window.__finishFakeTelemetrySearch === "function", null, { timeout: 10000 });
    await page.evaluate(() => window.__finishFakeTelemetrySearch());
    // 10s: a queued Clear Hash flushes only after the search it waits behind ends.
    await page.waitForFunction((beforeCount) => {
      const clearHashCommandCount = (window.__engineCommands || []).filter((cmd) => cmd === "setoption name Clear Hash").length;
      const buttonText = document.querySelector('[data-testid="clear-engine-hash-btn"]')?.textContent?.replace(/\s+/g, " ").trim() || "";
      return clearHashCommandCount > beforeCount && buttonText !== "Queued";
    }, clearHashCommandsBefore, { timeout: 10000 });
    const flushedHashState = await page.evaluate((beforeCount) => {
      const button = document.querySelector('[data-testid="clear-engine-hash-btn"]');
      const clearHashCommandCount = (window.__engineCommands || []).filter((cmd) => cmd === "setoption name Clear Hash").length;
      return {
        text: button?.textContent?.replace(/\s+/g, " ").trim() || "",
        label: button?.getAttribute("aria-label") || "",
        clearHashCommandCount,
        beforeCount,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    }, clearHashCommandsBefore);
    if (
      flushedHashState.clearHashCommandCount <= flushedHashState.beforeCount ||
      !["Cleared", "Clear Hash"].includes(flushedHashState.text) ||
      !["Engine hash cleared", "Clear hash: empty the engine search table"].includes(flushedHashState.label) ||
      flushedHashState.overflowX > 2
    ) {
      throw new Error(`Queued Clear Hash did not flush after the search completed: ${JSON.stringify(flushedHashState)}`);
    }
  } finally {
    await context.close();
  }
}

/**
 * The weights download reports progress (the worker's fetch is invisible to the page). On
 * mobile the chip shows the percentage instead of the word so the header doesn't wrap.
 */
async function assertEngineDownloadReportsItsProgress(browser) {
  for (const viewport of [{ width: 1280, height: 820 }, { width: 390, height: 844 }]) {
    const { context, page } = await newIsolatedPage(browser, viewport);
    const phone = viewport.width < 900;
    try {
      await installFakePikafish(page, { variant: "fake-slow-weights" });
      await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await startLayoutAnalysis(page);

      const read = () => page.evaluate((isPhone) => {
        const node = isPhone
          ? document.querySelector(".mobile-engine-notice")
          : [...document.querySelectorAll("*")].find(
              (el) => el.children.length === 0 && /Loading engine|Engine ready/.test(el.textContent || "")
            );
        const header = document.querySelector(".mobile-engine-notice")?.parentElement;
        return {
          text: node?.textContent?.replace(/\s+/g, " ").trim() || "",
          label: node?.getAttribute("aria-label") || "",
          headerHeight: header ? Math.round(header.getBoundingClientRect().height) : -1,
          overflowX: document.body.scrollWidth - document.body.clientWidth,
        };
      }, phone);

      const before = await read();
      const settled = phone ? before.headerHeight : -1;

      await page.waitForFunction(() => typeof window.__reportWeights === "function", null, { timeout: 15000 });
      await page.evaluate(() => window.__reportWeights(21, false));
      await page.waitForFunction(
        (isPhone) => {
          const node = isPhone
            ? document.querySelector(".mobile-engine-notice")
            : [...document.querySelectorAll("*")].find(
                (el) => el.children.length === 0 && /Loading engine/.test(el.textContent || "")
              );
          return /%|MB/.test(node?.textContent || "");
        },
        phone,
        { timeout: 15000 }
      );
      const during = await read();
      const where = `${viewport.width}x${viewport.height}`;

      if (phone) {
        if (during.text !== "40%" || !during.label.includes("Loading engine, 40%")) {
          throw new Error(`The phone chip did not carry the download at ${where}: ${JSON.stringify(during)}`);
        }
        // The whole reason the phone gets a percentage and not a sentence.
        if (during.headerHeight !== settled) {
          throw new Error(
            `The download readout grew the mobile header from ${settled}px to ${during.headerHeight}px at ${where}, ` +
            `which moves the board down for the whole download and back up when the engine arrives.`
          );
        }
      } else if (during.text !== "Loading engine · 21 of 53 MB") {
        throw new Error(`The top bar did not carry the download at ${where}: ${JSON.stringify(during)}`);
      }
      if (during.overflowX > 2) {
        throw new Error(`The download readout pushed the page sideways at ${where}: ${JSON.stringify(during)}`);
      }

      // Once the engine is up the wait is over and the readout has to go.
      await page.evaluate(() => {
        window.__reportWeights(53, true);
        window.__finishEngineBoot();
      });
      await page.waitForFunction(
        (isPhone) => (isPhone
          ? !document.querySelector(".mobile-engine-notice")
          : Boolean([...document.querySelectorAll("*")].find(
              (el) => el.children.length === 0 && /Engine ready/.test(el.textContent || "")
            ))),
        phone,
        { timeout: 15000 }
      );
      await context.close();
    } catch (error) {
      try { await context.close(); } catch (_) {}
      throw error;
    }
  }
}

/** On phones the analysis panel's h2 stays in the accessibility tree (visually hidden, not display:none). */
async function assertTheHeadingOutlineHasNoGaps(browser) {
  for (const viewport of [{ width: 1280, height: 820 }, { width: 390, height: 844 }]) {
    const { context, page } = await newIsolatedPage(browser, viewport);
    const phone = viewport.width < 900;
    try {
      await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2+h9g7+h0g2+i9h9", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      for (const name of [/keep the link/i, /start fresh/i, /restore/i]) {
        const button = page.getByRole("button", { name });
        if (await button.count()) { await button.first().click().catch(() => {}); break; }
      }
      await page.waitForTimeout(500);
      if (phone) {
        await page.getByRole("button", { name: /^analysis$/i }).first().click().catch(() => {});
        await page.waitForTimeout(400);
        await page.getByTestId("mobile-analysis-tab-review").click().catch(() => {});
      } else {
        await page.getByTestId("analysis-tab-review").click().catch(() => {});
      }
      await page.waitForTimeout(700);

      const outline = await page.evaluate(() => {
        const inTree = (el) => {
          for (let node = el; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (style.display === "none" || style.visibility === "hidden") return false;
            if (node.getAttribute && node.getAttribute("aria-hidden") === "true") return false;
          }
          return true;
        };
        const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(inTree);
        const levels = headings.map((h) => Number(h.tagName[1]));
        return {
          headings: headings.map((h) => `${h.tagName} ${h.textContent.trim().slice(0, 20)}`),
          jumps: levels.map((level, i) => (i && level - levels[i - 1] > 1 ? `h${levels[i - 1]} to h${level}` : null)).filter(Boolean),
          hasAnalysisHeading: headings.some((h) => h.id === "right-panel-heading"),
        };
      });

      const where = `${viewport.width}x${viewport.height}`;
      if (outline.jumps.length > 0) {
        throw new Error(`The heading outline skips a level at ${where}: ${JSON.stringify(outline)}`);
      }
      if (!outline.hasAnalysisHeading) {
        throw new Error(`The analysis panel lost its heading at ${where}: ${JSON.stringify(outline)}`);
      }
      await context.close();
    } catch (error) {
      try { await context.close(); } catch (_) {}
      throw error;
    }
  }
}

/** A deep search keeps running while the tab is hidden (live analysis stops); checked by search depth. */
async function assertADeepSearchSurvivesAHiddenTab(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    await page.addInitScript(() => {
      // The search's own depth reading (D20/S44) is a diagnostic: Pro shows it,
      // Coach folds it into a closed "Engine details" section.
      localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({ assistMode: "pro" }));
      let qaHidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => qaHidden });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (qaHidden ? "hidden" : "visible"),
      });
      window.__webXiangqiSetHiddenForQa = (hidden) => {
        qaHidden = Boolean(hidden);
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2+h9g7+h0g2+i9h9", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    for (const name of [/keep the link/i, /start fresh/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    await page.getByTestId("analysis-tab-engine").click();
    await page.waitForFunction(
      () => /Engine ready/i.test(document.querySelector(".top-engine-state")?.textContent || ""),
      null,
      { timeout: 40000 }
    );

    // `D22/1.5s` is the tier's fixed budget; `D20/S44` is the search's progress.
    const depth = () => page.evaluate(() => {
      const match = document.body.innerText.match(/\bD(\d+)\/S(\d+)/);
      return match ? Number(match[1]) : -1;
    });

    // Infinite search: a bounded one could finish while hidden, which looks like a stop.
    await page.getByTestId("deep-infinite-toggle").click();
    await page.evaluate(() => document.body.click());
    await page.keyboard.press("d");
    await page.waitForFunction(() => /Stop/i.test(document.body.innerText), null, { timeout: 20000 });
    await page.waitForFunction(() => /\bD\d+\/S\d+/.test(document.body.innerText), null, { timeout: 20000 });
    const beforeHiding = await depth();

    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(true));
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(false));
    await page.waitForTimeout(1500);

    const afterReturn = await depth();
    const stillRunning = await page.evaluate(() => /Stop/i.test(document.body.innerText));
    if (!stillRunning) {
      throw new Error(`The deep search was stopped by hiding the tab (depth ${beforeHiding} then ${afterReturn})`);
    }
    if (!(afterReturn > beforeHiding)) {
      throw new Error(
        `The deep search did not get deeper across a hidden tab: ${beforeHiding} then ${afterReturn}. ` +
        `Equal depth means it was restarted on return rather than left alone.`
      );
    }
    // Leave nothing searching behind: an infinite search outlives the page
    // otherwise, and this suite shares a browser.
    await page.getByTestId("deep-dive-btn").click();
    await page.waitForTimeout(300);
  } finally {
    await page.close();
  }
}

/**
 * Stepping back and reloading restores the whole game: the auto-save stores the move tree and
 * the loader walks it back onto the active line. Waits for the debounced write.
 */
async function assertSteppingBackAndReloadingKeepsTheRestOfTheGame(browser) {
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 820 });
  const KEY = "xiangqi:auto-saved-game:v1";
  try {
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=b2b4+b7c7+b4d4", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".mtree-chip", { timeout: 30000 });
    await page.waitForFunction(
      (k) => {
        try { return (JSON.parse(localStorage.getItem(k) || "{}")?.game?.moves || []).length === 3; }
        catch (_) { return false; }
      },
      KEY,
      { timeout: 20000 }
    );

    // Step back to the first move, the way a reader looking something up does.
    await page.locator(".mtree-chip").first().click();
    // Wait for the write, not for a duration.
    await page.waitForFunction(
      (k) => {
        try { return (JSON.parse(localStorage.getItem(k) || "{}")?.game?.moves || []).length === 1; }
        catch (_) { return false; }
      },
      KEY,
      { timeout: 20000 }
    );

    const stored = await page.evaluate((k) => {
      const game = JSON.parse(localStorage.getItem(k) || "{}").game || {};
      const walk = (nodes) => (nodes || []).reduce((n, x) => n + 1 + walk(x.children), 0);
      return { moves: game.moves, treeMoves: walk(game.moveTree) };
    }, KEY);
    if (stored.treeMoves !== 3) {
      throw new Error(`The cursor line was stored without the rest of the game: ${JSON.stringify(stored)}`);
    }

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    const restore = page.getByRole("button", { name: /^restore$/i });
    if (!(await restore.count())) {
      throw new Error("The reload offered no game to restore, so the rest of it could not be checked");
    }
    await restore.first().click();
    await page.waitForFunction(() => document.querySelectorAll(".mtree-chip").length === 3, null, { timeout: 15000 })
      .catch(() => {});

    const back = await page.evaluate(() => ({
      chips: [...document.querySelectorAll(".mtree-chip")].map((c) => c.textContent.trim()),
      active: document.querySelector('[data-testid="move-tree-active"]')?.getAttribute("data-uci") || null,
      canGoForward: [...document.querySelectorAll('button[aria-label="Go to next move"]')].some((b) => !b.disabled),
    }));
    if (back.chips.length !== 3) {
      throw new Error(`A game stepped back through came back cut off at the cursor: ${JSON.stringify(back)}`);
    }
    // And the cursor is still where it was left, not dragged to the end.
    if (!back.active || !back.active.includes("b2b4")) {
      throw new Error(`Restoring moved the reader off the move they were on: ${JSON.stringify(back)}`);
    }
    if (!back.canGoForward) {
      throw new Error(`The restored game could not be stepped forward into: ${JSON.stringify(back)}`);
    }

    await context.close();
  } catch (error) {
    try { await context.close(); } catch (_) {}
    throw error;
  }
}

/**
 * The app flushes the debounced auto-save on `pagehide` (iOS discards background tabs without
 * unload). Storage is read before the flush to prove the debounce didn't do it.
 */
async function assertADiscardedTabKeepsTheLastThingDone(browser) {
  // Its own context: the shared page wipes the auto-save between navigations,
  // which is the thing being read here.
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 820 });
  try {
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=b2b4+b7c7+b4d4", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    // The debounce gets to store the loaded game once, so the checks below are
    // about the *change* that follows rather than about a first write.
    await page.waitForFunction(
      () => (localStorage.getItem("xiangqi:auto-saved-game:v1") || "").includes("b4d4"),
      null,
      { timeout: 20000 }
    );

    // --- the position as it stood when the tab went away ---
    await page.locator('button[aria-label="Go to previous move"]:visible').first().click();
    const stepped = await page.evaluate(() => {
      // The played line, not the raw text: the move tree keeps `b4d4` either
      // way, because stepping back does not delete the move from the tree.
      const line = () => {
        try {
          return JSON.parse(localStorage.getItem("xiangqi:auto-saved-game:v1") || "{}")?.game?.moves ?? null;
        } catch (_) {
          return null;
        }
      };
      const before = line();
      window.dispatchEvent(new Event("pagehide"));
      return { before, after: line() };
    });
    if (!Array.isArray(stepped.before) || stepped.before.length !== 3) {
      throw new Error(`The debounce had already written the step back, so the flush proved nothing: ${JSON.stringify(stepped)}`);
    }
    if (!Array.isArray(stepped.after) || stepped.after.length !== 2) {
      throw new Error(`pagehide did not store the position as it stood: ${JSON.stringify(stepped)}`);
    }

    // --- and a note that had not finished being typed ---
    const NOTE = "Held the file rather than trading it off.";
    await page.locator(".mtree-chip").first().click();
    await page.waitForTimeout(250);
    const typed = await page.evaluate((note) => {
      const read = () => localStorage.getItem("xiangqi:auto-saved-game:v1") || "";
      const field = document.querySelector('[data-testid="move-comment-input"]');
      if (!field) return { error: "no note field" };
      if (field.disabled) return { error: "the note field was disabled on a move" };
      field.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
      setter.call(field, note);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      // Same task as the keystroke: neither the note's debounce nor the
      // auto-save's can have run, so the note is only in the draft ref.
      const before = read();
      window.dispatchEvent(new Event("pagehide"));
      return { error: null, before, after: read() };
    }, NOTE);

    if (typed.error) throw new Error(`Could not type the note: ${typed.error}`);
    if (typed.before.includes("Held the file")) {
      throw new Error("The note reached storage before the flush, so the flush proved nothing");
    }
    if (!typed.after.includes("Held the file")) {
      throw new Error(`pagehide dropped a note that was still being typed: ${typed.after.slice(0, 300)}`);
    }

    // The flushed move tree must also restore onto the board.
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    const restore = page.getByRole("button", { name: /^restore$/i });
    if (!(await restore.count())) {
      throw new Error("The discarded tab left nothing to restore, so the flushed note could not be checked");
    }
    await restore.first().click();
    const back = await page
      .waitForFunction(
        (note) => document.querySelector(".mtree-comment")?.getAttribute("title") === note,
        NOTE,
        { timeout: 15000 }
      )
      .then(() => true)
      .catch(() => false);
    if (!back) {
      const state = await page.evaluate(() => ({
        marks: [...document.querySelectorAll(".mtree-comment")].map((n) => n.getAttribute("title")),
      }));
      throw new Error(`A flushed note reached storage but not the board: ${JSON.stringify(state)}`);
    }

    await context.close();
  } catch (error) {
    try { await context.close(); } catch (_) {}
    throw error;
  }
}

/**
 * A note draft is flushed when the current move changes while the field keeps focus (e.g. the
 * engine replies). Runs in one task so the 600ms debounce can't save it instead.
 */
async function assertANoteSurvivesTheMoveChangingUnderIt(page) {
  const NOTE = "Cannon first, or the horse never gets out.";
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=b2b4+b7c7+b4d4+e9e8", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForSelector(".mtree-chip", { timeout: 15000 });
  await page.waitForTimeout(400);

  // Step onto the third move with a real click, the way a reader would.
  const chips = page.locator(".mtree-chip");
  if ((await chips.count()) < 4) {
    throw new Error(`The four-move game drew ${await chips.count()} moves, so there was nothing to annotate`);
  }
  await chips.nth(2).click();
  await page.waitForTimeout(200);

  const annotated = await page.evaluate(() => {
    const active = document.querySelector('[data-testid="move-tree-active"]');
    return active ? active.getAttribute("data-node-id") : null;
  });
  if (!annotated) throw new Error("Clicking a move did not make it the current one");

  const race = await page.evaluate((note) => {
    const field = document.querySelector('[data-testid="move-comment-input"]');
    if (!field) return { error: "no note field" };
    if (field.disabled) return { error: "the note field was disabled on a move" };
    field.focus();
    // React listens for `input`; assigning `.value` directly does not produce
    // one, so go through the prototype setter the way React's own tests do.
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
    setter.call(field, note);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    // Same task, so the debounce has not run. A *dispatched* click does not
    // move focus the way a real one does, which is the point: no blur fires.
    const chips = document.querySelectorAll(".mtree-chip");
    chips[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return {
      error: null,
      stillFocused: document.activeElement === field,
      steppedTo: chips[0].getAttribute("data-node-id"),
    };
  }, NOTE);

  if (race.error) throw new Error(`Could not run the race: ${race.error}`);
  // Without this the test would be re-proving the blur path.
  if (!race.stillFocused) {
    throw new Error("The field lost focus during the step, so this proved the blur commit rather than the flush");
  }
  if (race.steppedTo === annotated) {
    throw new Error("The step landed on the move being annotated, so nothing changed under the field");
  }

  const landed = await page
    .waitForFunction(
      (note) => document.querySelector(".mtree-comment")?.getAttribute("title") === note,
      NOTE,
      { timeout: 10000 }
    )
    .then(() => true)
    .catch(() => false);

  const where = await page.evaluate(() => {
    const marks = [...document.querySelectorAll(".mtree-comment")];
    return {
      count: marks.length,
      owners: marks.map((mark) => mark.closest(".mtree-chip-wrap")?.querySelector("[data-node-id]")?.getAttribute("data-node-id") || "?"),
      titles: marks.map((mark) => mark.getAttribute("title") || ""),
      draft: document.querySelector('[data-testid="move-comment-input"]')?.value ?? null,
    };
  });

  if (!landed || where.count !== 1) {
    throw new Error(`A note typed as the move changed under it reached ${where.count} moves: ${JSON.stringify(where)}`);
  }
  if (where.owners[0] !== annotated) {
    throw new Error(`The note landed on ${where.owners[0]} rather than the move it was written on (${annotated}): ${JSON.stringify(where)}`);
  }
  // And the field now shows the move that was stepped to, not the old draft.
  if (where.draft !== "") {
    throw new Error(`The field kept the previous move's draft after stepping away: ${JSON.stringify(where)}`);
  }
}

/** A move note survives a reload (a game with notes is stored as a tree, not a move list). */
async function assertAMoveNoteSurvivesAReload(browser) {
  // Own context: the shared page's init script wipes the auto-save on every navigation.
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 820 });
  try {
  const NOTE = "Chariot belongs here first, or the horse has no square.";
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=b2b4+b7c7+b4d4+e9e8", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(600);

  const field = page.getByTestId("move-comment-input");
  if (await field.isDisabled()) {
    throw new Error("The note field was disabled on a move, so there was nothing to write on");
  }
  await field.fill(NOTE);
  await page.evaluate(() => document.querySelector('[data-testid="move-comment-input"]').blur());
  await page.waitForFunction(
    (note) => document.querySelector(".mtree-comment")?.getAttribute("title") === note,
    NOTE,
    { timeout: 10000 }
  );

  // The note is on the move it was written on and nowhere else.
  const written = await page.evaluate(() => ({
    marks: document.querySelectorAll(".mtree-comment").length,
    shown: document.querySelector(".mtree-comment")?.textContent || "",
  }));
  if (written.marks !== 1) {
    throw new Error(`A note reached ${written.marks} moves rather than one: ${JSON.stringify(written)}`);
  }
  if (!written.shown.endsWith("\u2026")) {
    throw new Error(`A long note was not cut for the move list: ${JSON.stringify(written)}`);
  }

  // Auto-save is debounced, and the note has to be in it before the reload.
  await page.waitForFunction(
    (note) => (localStorage.getItem("xiangqi:auto-saved-game:v1") || "").includes(note.slice(0, 24)),
    NOTE,
    { timeout: 15000 }
  );

  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const restore = page.getByRole("button", { name: /^restore$/i });
  if (!(await restore.count())) {
    throw new Error("The reload offered no unfinished game to restore, so the note could not be checked");
  }
  await restore.first().click();

  const recovered = await page
    .waitForFunction(
      (note) => document.querySelector(".mtree-comment")?.getAttribute("title") === note,
      NOTE,
      { timeout: 15000 }
    )
    .then(() => true)
    .catch(() => false);
  if (!recovered) {
    const state = await page.evaluate(() => ({
      marks: [...document.querySelectorAll(".mtree-comment")].map((n) => n.getAttribute("title")),
      stored: (localStorage.getItem("xiangqi:auto-saved-game:v1") || "").slice(0, 300),
    }));
    throw new Error(`A note did not survive the reload: ${JSON.stringify(state)}`);
  }
    await context.close();
  } catch (error) {
    try { await context.close(); } catch (_) {}
    throw error;
  }
}

async function assertACommaSeparatedShareLinkLoads(page) {
  // The app writes share links with spaces. A person writes them with commas
  // as often as not, and the strict token check refused those outright.
  await page.setViewportSize({ width: 1280, height: 820 });
  await clearAutoSaveBetweenNavigations(page);
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b2b6", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  await page.waitForFunction(
    () => document.querySelectorAll(".mtree-chip").length >= 3,
    null,
    { timeout: 10000 },
  ).catch(() => {});
  const state = await page.evaluate(() => ({
    moves: document.querySelectorAll(".mtree-chip").length,
    warning: document.querySelector('[data-testid="share-link-warning"]')?.getAttribute("aria-label") || "",
  }));
  if (state.moves !== 3 || state.warning) {
    throw new Error(`A comma-separated share link did not load its three moves: ${JSON.stringify(state)}`);
  }
  console.log("PASS: a comma-separated share link loads its moves");
}

/** A failed share link says why, on the chip's label and tooltip and in the live region. */
async function assertShareLinkSaysWhyItDidNotLoad(page) {
  const expectations = [
    {
      what: "a move that cannot be played",
      query: "?moves=h2e2+h9g7+h0g2+i9h9+i0h0+h9h4",
      // The sixth ply, which a record counts as Black's third move, and the
      // rules engine's "rook path blocked" turned into a sentence.
      says: ["move 3 for Black", "Chariot path is blocked"],
    },
    {
      what: "a token that is not a move",
      query: "?moves=h2e2+zz99+h0g2",
      says: ['"zz99"', "ask for it again"],
    },
    {
      // A hand-typed, comma-separated line cut short.
      what: "a comma-separated line cut short",
      query: "?moves=h2e2,h9g7,b2",
      says: ['"b2"', "ask for it again"],
    },
    {
      what: "a starting position that cannot exist",
      query: `?fen=${encodeURIComponent("nonsense w - - 0 1")}`,
      says: ["starting position in the link"],
    },
    {
      what: "more moves than a game can hold",
      query: `?moves=${Array.from({ length: 1200 }, () => "h2e2").join("+")}`,
      says: ["more moves than"],
    },
  ];

  for (const { what, query, says } of expectations) {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto(`http://127.0.0.1:8192/web-xiangqi/${query}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("share-link-warning").waitFor({ timeout: 10000 });

    const state = await page.evaluate(() => {
      const chip = document.querySelector('[data-testid="share-link-warning"]');
      return {
        chip: chip?.textContent?.replace(/\s+/g, " ").trim() || "",
        label: chip?.getAttribute("aria-label") || "",
        title: chip?.getAttribute("title") || "",
        announced: document.querySelector('[data-testid="notice-announcement"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      };
    });

    if (state.chip !== "Shared link not loaded") {
      throw new Error(`The headline changed for ${what}: ${JSON.stringify(state)}`);
    }
    for (const phrase of says) {
      if (!state.label.includes(phrase)) {
        throw new Error(`The reason for ${what} did not mention ${phrase}: ${JSON.stringify(state)}`);
      }
    }
    if (state.title !== state.label || state.announced !== state.label) {
      throw new Error(`Seen, heard and hovered disagreed for ${what}: ${JSON.stringify(state)}`);
    }
  }
}

/**
 * With larger browser text the board keeps `--board-min-width` and the stage scrolls (WCAG 1.4.4).
 * Uses Chrome's font setting: `html { font-size }` doesn't move media-query em units.
 */
async function assertLargeTextKeepsAUsableBoard(browser) {
  const FLOOR = 272;
  const cases = [
    { viewport: { width: 1024, height: 600 }, font: 16, floored: false },
    { viewport: { width: 1024, height: 600 }, font: 24, floored: true },
    { viewport: { width: 1024, height: 720 }, font: 32, floored: true },
    { viewport: { width: 1024, height: 720 }, font: 32, floored: true, downloading: true },
    { viewport: { width: 1440, height: 900 }, font: 32, floored: true },
  ];

  for (const { viewport, font, floored, downloading } of cases) {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      await clearAutoSaveBetweenNavigations(page);
      if (downloading) await installFakePikafish(page, { variant: "fake-slow-weights" });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Page.enable");
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: font, fixed: font } });
      await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      if (downloading) {
        await startLayoutAnalysis(page);
        await page.waitForFunction(() => typeof window.__reportWeights === "function");
        await page.evaluate(() => window.__reportWeights(25, false));
        await page.waitForFunction(() => document.querySelector('[aria-label^="Loading engine"]')?.textContent.includes('MB'));
      }
      await page.waitForTimeout(500);

      const measured = await page.evaluate(() => {
        const stage = document.querySelector(".board-stage");
        const box = () => document.querySelector(".xiangqi-board").getBoundingClientRect();
        const before = box();
        // Scroll to the end, then bring the board back; enlarged cards can extend below it.
        stage.scrollTop = stage.scrollHeight;
        document.querySelector(".xiangqi-board").scrollIntoView({ block: "center", inline: "nearest" });
        const scrolled = box();
        // The stage can be shorter than the board here; each rank must be reachable by scrolling.
        const squares = [...document.querySelectorAll(".hitbox")];
        const unreachable = squares.filter(node => {
          node.scrollIntoView({ block: "center", inline: "nearest" });
          const rect = node.getBoundingClientRect();
          return !node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }).map(node => node.getAttribute("aria-label"));
        const reachable = scrolled.bottom <= window.innerHeight + 1 && scrolled.top >= -1
          && squares.length === 90 && unreachable.length === 0;
        stage.scrollTop = 0;
        // The grid row must take the floor too, or the board paints over the dock below.
        const dock = document.querySelector(".position-dock")?.getBoundingClientRect();
        const overlapsDock = Boolean(dock) &&
          Math.min(before.bottom, dock.bottom) - Math.max(before.top, dock.top) > 1 &&
          Math.min(before.right, dock.right) - Math.max(before.left, dock.left) > 1;
        return {
          width: Math.round(before.width),
          ratio: before.width / before.height,
          scrollable: stage.scrollHeight - stage.clientHeight,
          reachable,
          unreachable,
          overlapsDock,
          overflowX: document.body.scrollWidth - document.body.clientWidth,
        };
      });

      const where = `${viewport.width}x${viewport.height} at ${font}px text${downloading ? " during download" : ""}`;
      if (measured.width < FLOOR - 1) {
        throw new Error(`The board fell under its floor at ${where}: ${JSON.stringify(measured)}`);
      }
      if (Math.abs(measured.ratio - 0.9) > 0.02) {
        throw new Error(`The board stopped being 9:10 at ${where}: ${JSON.stringify(measured)}`);
      }
      if (!measured.reachable) {
        throw new Error(
          `The board intersections could not all be reached by scrolling at ${where}: ${JSON.stringify(measured)}. ` +
          `A floor needs somewhere for its overflow to go.`
        );
      }
      if (measured.overlapsDock) {
        throw new Error(
          `The board painted over the position dock at ${where}: ${JSON.stringify(measured)}. ` +
          `The floor has to move the grid row, not just the board inside it.`
        );
      }
      if (measured.overflowX > 2) {
        throw new Error(`The floor pushed the page sideways at ${where}: ${JSON.stringify(measured)}`);
      }
      // The floor must not cost anything where the row was already big enough.
      if (!floored && measured.scrollable > 1) {
        throw new Error(`The stage scrolled where nothing needed it, ${where}: ${JSON.stringify(measured)}`);
      }
      await context.close();
    } catch (error) {
      try { await context.close(); } catch (_) {}
      throw error;
    }
  }
}

/**
 * Crossing the 900px breakpoint never shows a collapsed board, even for one frame: markup and
 * CSS must switch layouts together.
 */
async function assertCrossingTheBreakpointKeepsABoard(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(600);

  const measure = () => page.evaluate(() => {
    const box = document.querySelector(".xiangqi-board")?.getBoundingClientRect();
    return box
      ? { width: Math.round(box.width), height: Math.round(box.height), ratio: box.width / box.height }
      : null;
  });

  for (const [from, to] of [
    [{ width: 1280, height: 820 }, { width: 390, height: 844 }],
    [{ width: 390, height: 844 }, { width: 1280, height: 820 }],
  ]) {
    await page.setViewportSize(from);
    await page.waitForTimeout(400);
    await page.setViewportSize(to);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))));
    const settled = await measure();
    const where = `${from.width}x${from.height} to ${to.width}x${to.height}`;
    if (!settled || settled.width < 200 || Math.abs(settled.ratio - 0.9) > 0.02) {
      throw new Error(
        `The board was still collapsed a frame after the layout changed, ${where}: ` +
        `${JSON.stringify(settled)}. The markup and the stylesheet have to switch on the same query.`
      );
    }
  }
}

/**
 * The capture-free count explains why an ending drifts to level (Pikafish draws at rule60 >= 120).
 * Engine-free: the count comes from the FEN.
 */
async function assertCaptureFreeCountExplainsALevelEnding(page) {
  const ENDING = "3k5/9/9/9/9/9/9/9/4A4/3AK1R2 w - -";
  const load = async (clock, viewport) => {
    await page.setViewportSize(viewport);
    await page.goto(
      `http://127.0.0.1:8192/web-xiangqi/?fen=${encodeURIComponent(`${ENDING} ${clock} 70`)}`,
      { waitUntil: "domcontentloaded", timeout: 60000 }
    );
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    for (const name of [/start fresh|keep the link/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    return page.evaluate(() => {
      const node = document.querySelector('[data-testid="capture-free-notice"]');
      return {
        present: Boolean(node),
        reached: node?.getAttribute("data-reached") || "",
        text: node?.textContent?.replace(/\s+/g, " ").trim() || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });
  };
  const desktop = { width: 1280, height: 820 };

  const quiet = await load(0, desktop);
  if (quiet.present) {
    throw new Error(`The 60-move notice showed on a position with nothing to say: ${JSON.stringify(quiet)}`);
  }

  const counting = await load(98, desktop);
  if (
    !counting.present ||
    counting.reached !== "false" ||
    !counting.text.includes("49 counted moves without a capture") ||
    !counting.text.includes("11 moves left")
  ) {
    throw new Error(`The 60-move notice did not count a capture-free ending: ${JSON.stringify(counting)}`);
  }

  // Past `rule60 >= 120`, which is the point the engine stops calling it a win.
  for (const viewport of [desktop, { width: 390, height: 844 }]) {
    const reached = await load(124, viewport);
    const where = `${viewport.width}x${viewport.height}`;
    if (
      !reached.present ||
      reached.reached !== "true" ||
      !reached.text.includes("62 counted moves without a capture") ||
      !reached.text.includes("Play is not stopped")
    ) {
      throw new Error(`The 60-move notice did not report the limit at ${where}: ${JSON.stringify(reached)}`);
    }
    if (reached.overflowX > 2) {
      throw new Error(`The 60-move notice pushed the page sideways at ${where}: ${JSON.stringify(reached)}`);
    }
  }
}

async function assertEngineMateScoresRenderAsMate(browser) {
  const desktop = await newIsolatedPage(browser);
  try {
    const { context, page } = desktop;
    await installFakePikafish(page, { variant: "fake-mate-telemetry" });
    // Swing, peaks and the Red’s view card are Pro-mode only. Added after the fake engine's init
// script, which clears preferences.
    await page.addInitScript(() => {
      localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({ assistMode: "pro" }));
    });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.waitForFunction(() => {
      return document.querySelector('[data-testid="engine-pv-score-0"]')?.textContent?.includes("+M3") &&
        document.querySelector('[data-testid="eval-bar"]')?.getAttribute("aria-label")?.includes("Red’s view +M3");
    }, null, { timeout: 15000 });
    // The graph renders from deferred props and may lag a render behind.
    await page.waitForFunction(() => /M3/.test(document.querySelector(".graph-legend strong")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});

    const state = await page.evaluate(() => {
      const summaryCard = (label) => {
        const card = [...document.querySelectorAll(".graph-summary-card")]
          .find((node) => node.querySelector("span")?.textContent?.trim() === label);
        return card?.querySelector("strong")?.textContent?.replace(/\s+/g, " ").trim() || "";
      };
      return {
        firstLineLabel: document.querySelector(".pv-line")?.getAttribute("aria-label") || "",
        firstScoreLabel: document.querySelector('[data-testid="engine-pv-score-0"]')?.getAttribute("aria-label") || "",
        firstScoreTitle: document.querySelector('[data-testid="engine-pv-score-0"]')?.getAttribute("title") || "",
        firstScoreText: document.querySelector('[data-testid="engine-pv-score-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
        evalBarLabel: document.querySelector('[data-testid="eval-bar"]')?.getAttribute("aria-label") || "",
        evalBarPainted: (() => {
          const bar = document.querySelector('[data-testid="eval-bar"]');
          if (!bar) return false;
          const rect = bar.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })(),
        graphCurrent: summaryCard("Current"),
        graphSwing: summaryCard("Swing"),
        graphLegend: document.querySelector(".graph-legend strong")?.textContent?.replace(/\s+/g, " ").trim() || "",
        graphPeakRed: document.querySelector(".graph-extrema span")?.textContent?.replace(/\s+/g, " ").trim() || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      !state.firstLineLabel.includes("Red’s view score +M3") ||
      state.firstScoreLabel !== "Red’s view score +M3" ||
      state.firstScoreTitle !== "Red’s view score +M3" ||
      state.firstScoreText !== "+M3Red’s view" ||
      !state.evalBarPainted ||
      state.evalBarLabel !== "Engine evaluation, Red’s view +M3, red advantage indicator 100 out of 100" ||
      state.overflowX > 2
    ) {
      throw new Error(`Engine mate score did not render as mate on desktop: ${JSON.stringify(state)}`);
    }

    // Mate scores must read as mate, not as a huge pawn value; Swing alone stays numeric.
    if (
      state.graphCurrent !== "Red’s view +M3" ||
      state.graphLegend !== "Red’s view +M3" ||
      state.graphPeakRed !== "Peak Red +M3" ||
      !/^[+-]?\d+\.\d\d$/.test(state.graphSwing)
    ) {
      throw new Error(`Eval graph did not name the mate: ${JSON.stringify(state)}`);
    }
    await context.close();
  } catch (error) {
    try { await desktop.context.close(); } catch (_) {}
    throw error;
  }

  const mobile = await newIsolatedPage(browser, { width: 390, height: 844 });
  try {
    const { context, page } = mobile;
    await installFakePikafish(page, { variant: "fake-mate-telemetry" });
    const blackToMoveFen = encodeURIComponent("rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 1");
    await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${blackToMoveFen}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForFunction(() => {
      return document.querySelector(".mobile-eval-chip")?.textContent?.includes("-M3");
    }, null, { timeout: 15000 });

    const state = await page.evaluate(() => ({
      turnText: document.querySelector(".mobile-turn-label")?.textContent?.trim() || "",
      evalText: document.querySelector(".mobile-eval-chip")?.textContent?.replace(/\s+/g, " ").trim() || "",
      evalLabel: document.querySelector(".mobile-eval-chip")?.getAttribute("aria-label") || "",
      evalTitle: document.querySelector(".mobile-eval-chip")?.getAttribute("title") || "",
      evalClass: document.querySelector(".mobile-eval-chip")?.className || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));

    if (
      state.turnText !== "Black" ||
      state.evalText !== "-M3" ||
      state.evalLabel !== "Live engine evaluation, Red’s view -M3" ||
      state.evalTitle !== state.evalLabel ||
      !state.evalClass.includes("eval-negative") ||
      state.overflowX > 2
    ) {
      throw new Error(`Engine mate score did not flip for black-to-move mobile state: ${JSON.stringify(state)}`);
    }
    await context.close();
  } catch (error) {
    try { await mobile.context.close(); } catch (_) {}
    throw error;
  }
}

async function assertEngineRestartDropsBufferedInfo(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-restart-buffer" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("advanced-engine-maintenance").locator("summary").click();
  await page.getByTestId("restart-engine-btn").waitFor({ timeout: 5000 });
    await page.waitForFunction(() => window.__engineCommands?.some((cmd) => /^go\b/.test(cmd)), null, { timeout: 10000 });
    await page.waitForTimeout(40);
    await page.getByTestId("restart-engine-btn").click();
    await page.waitForFunction(() => {
      return window.__engineInstanceCount >= 2 &&
        /Engine ready/i.test(document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "");
    }, null, { timeout: 15000 });
    await page.waitForTimeout(300);

    const state = await page.evaluate(() => ({
      instanceCount: window.__engineInstanceCount,
      goCount: window.__goCount,
      pvText: document.querySelector(".pv-lines-container")?.textContent?.replace(/\s+/g, " ").trim() || "",
      coachText: document.querySelector(".engine-coach-summary")?.textContent?.replace(/\s+/g, " ").trim() || "",
      engine: document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));

    if (
      state.instanceCount < 2 ||
      /b2e2|9\.00|\+9/.test(`${state.pvText} ${state.coachText}`) ||
      !/Engine ready/i.test(state.engine) ||
      state.overflowX > 2
    ) {
      throw new Error(`Engine restart leaked buffered info from the previous worker: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertEngineRestartRestoresDetailOptions(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-restart-options" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.getByTestId("analysis-tab-engine").click();
    await page.waitForFunction(() => {
      return /Engine ready/i.test(document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "");
    }, null, { timeout: 15000 });
    const activeInstanceId = await page.evaluate(() => window.__engineInstanceCount || 0);
    await page.getByTestId("engine-pv-lines-5").click();
    await page.waitForFunction((instanceId) => {
      const firstCommands = (window.__engineCommandsByInstance || [])
        .filter((entry) => entry.instanceId === instanceId)
        .map((entry) => entry.command);
      return firstCommands.includes("setoption name MultiPV value 5") &&
        firstCommands.includes("setoption name UCI_ShowWDL value true");
    }, activeInstanceId, { timeout: 10000 });

    await page.getByTestId("advanced-engine-maintenance").locator("summary").click();
    await page.getByTestId("restart-engine-btn").click();
    await page.waitForFunction((instanceId) => {
      return window.__engineInstanceCount > instanceId &&
        /Engine ready/i.test(document.querySelector(".top-engine-state")?.getAttribute("aria-label") || "");
    }, activeInstanceId, { timeout: 15000 });
    const restartedInstanceId = await page.evaluate(() => window.__engineInstanceCount || 0);
    await page.waitForFunction((instanceId) => {
      const secondCommands = (window.__engineCommandsByInstance || [])
        .filter((entry) => entry.instanceId === instanceId)
        .map((entry) => entry.command);
      return secondCommands.includes("setoption name MultiPV value 5") &&
        secondCommands.includes("setoption name UCI_ShowWDL value true");
    }, restartedInstanceId, { timeout: 10000 });

    const state = await page.evaluate((instanceId) => {
      const secondCommands = (window.__engineCommandsByInstance || [])
        .filter((entry) => entry.instanceId === instanceId)
        .map((entry) => entry.command);
      return {
        instanceCount: window.__engineInstanceCount,
        detail: [...document.querySelectorAll(".engine-stat")]
          .map((el) => el.textContent || "")
          .find((text) => text.includes("Detail")) || "",
        activeFive: document.querySelector('[data-testid="engine-pv-lines-5"]')?.getAttribute("aria-pressed") || "",
        secondCommands,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    }, restartedInstanceId);

    if (
      state.instanceCount <= activeInstanceId ||
      !state.detail.includes("MultiPV 5") ||
      !state.detail.includes("WDL on") ||
      state.activeFive !== "true" ||
      !state.secondCommands.includes("setoption name MultiPV value 5") ||
      !state.secondCommands.includes("setoption name UCI_ShowWDL value true") ||
      state.overflowX > 2
    ) {
      throw new Error(`Engine restart did not restore selected detail options: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertPlayedEnginePvDoesNotStoreRootEval(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, {
      variant: "fake-pv-play",
      setupSource: "window.__goCount = 0;",
      goSource: `
        window.__goCount += 1;
        const isAfterPlayedPv = /\\bmoves\\b.*\\bb0c2\\b/.test(window.__lastPositionCommand || "");
        setTimeout(() => {
          if (!isAfterPlayedPv) {
            emit("info depth 4 multipv 1 score cp 300 pv b0c2");
            emit("bestmove b0c2");
            return;
          }
          emit("bestmove h9g7");
        }, 20);
      `,
    });

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.locator(".xiangqi-board").waitFor();
    await startLayoutAnalysis(page);
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("play-engine-pv-0").waitFor({ timeout: 15000 });
    await page.getByTestId("play-engine-pv-0").click();
    await page.waitForFunction(() => {
      const row = window.mtreeText(document.querySelector(".mtree-row")) || "";
      return row.includes("b0c2");
    }, null, { timeout: 5000 });

    const state = await page.evaluate(() => ({
      graphPoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      graphEval: document.querySelector(".graph-legend strong")?.textContent?.trim() || "",
      rows: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).replace(/\s+/g, " ").trim() || "").join(" "),
      goCount: window.__goCount,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (
      !state.rows.includes("b0c2") ||
      !state.graphPoint.includes("Red H8+7") ||
      state.graphEval !== "Not evaluated" ||
      state.goCount < 1 ||
      state.overflowX > 2
    ) {
      throw new Error(`Playing an engine PV stored the root eval on the child move: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertPreferencePersistence(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const originalGuidePreference = await page.evaluate(() => localStorage.getItem("xiangqi:beginner-guide-dismissed:v1"));
  let guidePeer = null;

  try {
    await page.evaluate(() => localStorage.removeItem("xiangqi:preferences:v1"));
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    await page.evaluate(() => {
      localStorage.setItem("xiangqi:preferences:v1", JSON.stringify({
        assistMode: "pro",
        analysisEngineMode: "stable",
        enginePvLineCount: 5,
        junk: "x".repeat(5000),
      }));
    });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    const oversizedPrefsState = await page.evaluate(() => ({
      assistMode: document.querySelector(".app-shell")?.getAttribute("data-assist-mode") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (oversizedPrefsState.assistMode !== "coach" || oversizedPrefsState.overflowX > 2) {
      throw new Error(`Oversized preferences were not ignored cleanly: ${JSON.stringify(oversizedPrefsState)}`);
    }
    await page.evaluate(() => localStorage.removeItem("xiangqi:preferences:v1"));
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    await page.getByRole("button", { name: "Open settings" }).click();
    const settings = page.locator(".settings-body");
    await settings.getByRole("button", {
      name: "Pro interface, compact analysis with fewer teaching prompts",
      exact: true,
    }).click();
    await page.getByTestId("advanced-engine-settings").locator("summary").click();
    await settings.getByRole("button", {
      name: "Stable analysis engine profile, safer boot and conservative resources",
      exact: true,
    }).click();
    // Move animation has its own Off; this one is the sound's.
    await settings.getByRole("group", { name: "Sound Effects", exact: true }).getByRole("button", { name: "Off", exact: true }).click();
    const settingsA11y = await settings.evaluate((root) => {
      const byId = (id) => root.querySelector(`#${id}`);
      const labelTextFor = (id) => byId(id)?.labels?.[0]?.textContent?.replace(/\s+/g, " ").trim() || "";
      const groupLabel = (id) => root.querySelector(`[aria-labelledby="${id}"]`)?.textContent?.replace(/\s+/g, " ").trim() || "";
      const pressed = (name, within = root) => [...within.querySelectorAll("button")]
        .find((button) => button.textContent?.trim() === name)
        ?.getAttribute("aria-pressed") || "";
      const sound = root.querySelector('[aria-labelledby="settings-sound-label"]');
      const buttonMeta = (name) => {
        const button = [...root.querySelectorAll("button")]
          .find((candidate) => candidate.textContent?.trim() === name);
        return {
          label: button?.getAttribute("aria-label") || "",
          title: button?.getAttribute("title") || "",
        };
      };
      const coachMeta = buttonMeta("Coach");
      const proMeta = buttonMeta("Pro");
      const stableMeta = buttonMeta("Stable");
      const optimizedMeta = buttonMeta("Optimized");
      const noticeLink = root.querySelector(".settings-link");
      return {
        searchDepthLabel: labelTextFor("settings-search-depth"),
        interfaceGroup: groupLabel("settings-interface-label"),
        orientationGroup: groupLabel("settings-orientation-label"),
        layoutGroup: groupLabel("settings-layout-label"),
        engineGroup: groupLabel("settings-analysis-engine-label"),
        soundGroup: groupLabel("settings-sound-label"),
        coachPressed: pressed("Coach"),
        proPressed: pressed("Pro"),
        stablePressed: pressed("Stable"),
        optimizedPressed: pressed("Optimized"),
        redPressed: pressed("Red at bottom"),
        blackPressed: pressed("Black at bottom"),
        graphPressed: pressed("Graph Panel"),
        treePressed: pressed("Tree Panel"),
        onPressed: sound ? pressed("On", sound) : "",
        offPressed: sound ? pressed("Off", sound) : "",
        coachLabel: coachMeta.label,
        coachTitle: coachMeta.title,
        proLabel: proMeta.label,
        proTitle: proMeta.title,
        stableLabel: stableMeta.label,
        stableTitle: stableMeta.title,
        optimizedLabel: optimizedMeta.label,
        optimizedTitle: optimizedMeta.title,
        noticeText: noticeLink?.textContent?.replace(/\s+/g, " ").trim() || "",
        noticeHref: noticeLink?.getAttribute("href") || "",
        noticeTarget: noticeLink?.getAttribute("target") || "",
        noticeRel: noticeLink?.getAttribute("rel") || "",
      };
    });
    if (
      !settingsA11y.searchDepthLabel.startsWith("Search Depth") ||
      !settingsA11y.interfaceGroup.includes("Coach") ||
      !settingsA11y.orientationGroup.includes("Red at bottom") ||
      !settingsA11y.layoutGroup.includes("Graph Panel") ||
      !settingsA11y.engineGroup.includes("Stable") ||
      !settingsA11y.soundGroup.includes("On") ||
      settingsA11y.coachPressed !== "false" ||
      settingsA11y.proPressed !== "true" ||
      settingsA11y.stablePressed !== "true" ||
      settingsA11y.optimizedPressed !== "false" ||
      settingsA11y.redPressed !== "true" ||
      settingsA11y.blackPressed !== "false" ||
      settingsA11y.graphPressed !== "true" ||
      settingsA11y.treePressed !== "true" ||
      settingsA11y.onPressed !== "false" ||
      settingsA11y.offPressed !== "true" ||
      settingsA11y.coachLabel !== "Coach interface, show rule hints and guided move context" ||
      settingsA11y.coachTitle !== "Coach interface: show rule hints and guided move context." ||
      settingsA11y.proLabel !== "Pro interface, compact analysis with fewer teaching prompts" ||
      settingsA11y.proTitle !== "Pro interface: compact analysis with fewer teaching prompts." ||
      settingsA11y.stableLabel !== "Stable analysis engine profile, safer boot and conservative resources" ||
      settingsA11y.stableTitle !== "Stable profile: safer boot and conservative engine resources." ||
      settingsA11y.optimizedLabel !== "Optimized analysis engine profile, faster search when supported" ||
      settingsA11y.optimizedTitle !== "Optimized profile: faster search when this device supports it." ||
      settingsA11y.noticeText !== "Engine Notices" ||
      !settingsA11y.noticeHref.endsWith("/web-xiangqi/THIRD_PARTY_NOTICES.md") ||
      settingsA11y.noticeTarget !== "_blank" ||
      !settingsA11y.noticeRel.includes("noreferrer") ||
      !settingsA11y.noticeRel.includes("noopener")
    ) {
      throw new Error(`Settings controls are not fully accessible: ${JSON.stringify(settingsA11y)}`);
    }
    await settings.getByRole("button", { name: "Close settings" }).click();
    await page.locator(".settings-body").waitFor({ state: "detached", timeout: 5000 });

    await page.getByTestId("analysis-tab-engine").click();
    await page.getByTestId("engine-pv-lines-5").click();

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}"));
    if (
      stored.assistMode !== "pro" ||
      stored.analysisEngineMode !== "stable" ||
      stored.soundEnabled !== false ||
      stored.enginePvLineCount !== 5
    ) {
      throw new Error(`Preferences were not written correctly: ${JSON.stringify(stored)}`);
    }

    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    const restoredAssist = await page.evaluate(() => document.querySelector(".app-shell")?.getAttribute("data-assist-mode") || "");
    if (restoredAssist !== "pro") {
      throw new Error(`Assist mode was not restored from preferences: ${restoredAssist}`);
    }

    await page.getByTestId("analysis-tab-engine").click();
    // The engine panel loads on demand; read it once it has replaced its loading notice.
    await page.getByTestId("engine-pv-lines-5").waitFor({ timeout: 10000 });
    const restored = await page.evaluate(() => ({
      pv5Active: document.querySelector('[data-testid="engine-pv-lines-5"]')?.getAttribute("aria-pressed") || "",
      detail: [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent || "")
        .find((text) => text.includes("Detail")) || "",
      profile: [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent || "")
        .find((text) => text.includes("Profile")) || "",
      terminalRole: document.querySelector('[data-testid="engine-output-terminal"]')?.getAttribute("role") || "",
      terminalLabel: document.querySelector('[data-testid="engine-output-terminal"]')?.getAttribute("aria-label") || "",
      terminalTitle: document.querySelector('[data-testid="engine-output-terminal"]')?.getAttribute("title") || "",
      terminalLive: document.querySelector('[data-testid="engine-output-terminal"]')?.getAttribute("aria-live") || "",
      terminalRelevant: document.querySelector('[data-testid="engine-output-terminal"]')?.getAttribute("aria-relevant") || "",
      terminalText: document.querySelector('[data-testid="engine-output-terminal"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));

    if (
      restored.pv5Active !== "true" ||
      !restored.detail.includes("MultiPV 5") ||
      !restored.profile.includes("stable") ||
      restored.terminalRole !== "log" ||
      !restored.terminalLabel.startsWith("Raw engine UCI output, ") ||
      restored.terminalTitle !== restored.terminalLabel ||
      restored.terminalLive !== "off" ||
      restored.terminalRelevant !== "additions text" ||
      restored.terminalText.length === 0
    ) {
      throw new Error(`Preferences were not restored into the UI: ${JSON.stringify(restored)}`);
    }
    if (restored.overflowX > 2) {
      throw new Error(`Restored preferences introduced horizontal overflow: ${restored.overflowX}`);
    }

    await page.evaluate(() => {
      window.dispatchEvent(new StorageEvent("storage", {
        key: "xiangqi:preferences:v1",
        newValue: JSON.stringify({
          assistMode: "coach",
          analysisEngineMode: "optimized",
          enginePvLineCount: 1,
          soundEnabled: true,
          orientation: "black",
          showArrows: false,
          searchDepth: 3,
          aiStrength: 2,
          aiSpeed: "fast",
        }),
        storageArea: localStorage,
      }));
    });
    await page.waitForFunction(() => {
      const stored = JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}");
      return document.querySelector(".app-shell")?.getAttribute("data-assist-mode") === "coach" &&
        document.querySelector('[data-testid="engine-pv-lines-1"]')?.getAttribute("aria-pressed") === "true" &&
        stored.assistMode === "coach" &&
        stored.analysisEngineMode === "optimized" &&
        stored.enginePvLineCount === 1 &&
        stored.orientation === "black" &&
        stored.showArrows === false &&
        stored.searchDepth === 3 &&
        stored.aiStrength === 2 &&
        stored.aiSpeed === "fast";
    }, null, { timeout: 5000 });
    const synced = await page.evaluate(() => ({
      assistMode: document.querySelector(".app-shell")?.getAttribute("data-assist-mode") || "",
      pv1Active: document.querySelector('[data-testid="engine-pv-lines-1"]')?.getAttribute("aria-pressed") || "",
      profile: [...document.querySelectorAll(".engine-stat")]
        .map((el) => el.textContent || "")
        .find((text) => text.includes("Profile")) || "",
      stored: JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}"),
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (
      synced.assistMode !== "coach" ||
      synced.pv1Active !== "true" ||
      !synced.profile.includes("optimized") ||
      synced.stored.orientation !== "black" ||
      synced.stored.showArrows !== false ||
      synced.stored.searchDepth !== 3 ||
      synced.stored.aiStrength !== 2 ||
      synced.stored.aiSpeed !== "fast" ||
      synced.overflowX > 2
    ) {
      throw new Error(`Cross-tab preference sync did not update the UI cleanly: ${JSON.stringify(synced)}`);
    }

    await page.getByRole("button", { name: "Open settings" }).click();
    const guideToggle = page.getByRole("button", { name: "First-move guide", exact: true });
    if (await guideToggle.getAttribute("aria-pressed") !== "true") await guideToggle.click();
    [guidePeer] = await Promise.all([
      page.waitForEvent("popup"),
      page.evaluate(() => { window.open(location.href, "guide-preference-peer"); }),
    ]);
    await guidePeer.getByTestId("beginner-guide").waitFor();
    await guideToggle.click();
    await guidePeer.getByTestId("beginner-guide").waitFor({ state: "detached", timeout: 5000 });
    await page.getByTestId("reset-preferences-btn").click();
    await guidePeer.getByTestId("beginner-guide").waitFor({ timeout: 5000 });
    const resetState = await page.evaluate(() => ({
      assistMode: document.querySelector(".app-shell")?.getAttribute("data-assist-mode") || "",
      stored: JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}"),
      buttons: [...document.querySelectorAll(".settings-body .pill-btn-active")].map((el) => el.textContent?.trim() || ""),
      guideEnabled: document.querySelector(".settings-guide-toggle")?.getAttribute("aria-pressed"),
    }));

    if (resetState.assistMode !== "coach") {
      throw new Error(`Reset preferences did not restore coach mode: ${JSON.stringify(resetState)}`);
    }
    if (
      resetState.stored.assistMode !== "coach" ||
      resetState.stored.analysisEngineMode !== "optimized" ||
      resetState.stored.soundEnabled !== true ||
      resetState.stored.enginePvLineCount !== 3
    ) {
      throw new Error(`Reset preferences did not rewrite defaults: ${JSON.stringify(resetState.stored)}`);
    }
    if (!resetState.buttons.includes("Coach") || !resetState.buttons.includes("Optimized") || !resetState.buttons.includes("On")) {
      throw new Error(`Reset preferences did not update settings controls: ${resetState.buttons.join(",")}`);
    }
    if (resetState.guideEnabled !== "true") throw new Error("Reset preferences did not restore the first-move guide");
    await guideToggle.click();
    await guidePeer.getByTestId("beginner-guide").waitFor({ state: "detached", timeout: 5000 });
    await page.evaluate(() => localStorage.clear());
    await guidePeer.getByTestId("beginner-guide").waitFor({ timeout: 5000 });
  } finally {
    if (guidePeer) await guidePeer.close().catch(() => {});
    await page.evaluate(original => {
      localStorage.removeItem("xiangqi:preferences:v1");
      if (original === null) localStorage.removeItem("xiangqi:beginner-guide-dismissed:v1");
      else localStorage.setItem("xiangqi:beginner-guide-dismissed:v1", original);
    }, originalGuidePreference).catch(() => {});
  }
}

async function assertBottomNewGameMenuResetsDraft(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  // Only a game that was started is remembered, not a choice in a closed dialog.
  await page.evaluate(() => localStorage.removeItem("xiangqi:last-opponent:v1"));
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /You play Black/i }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill("stale draft fen");
  await page.locator(".new-game-menu").getByRole("button", { name: "Close" }).click();
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.locator(".new-game-menu").waitFor({ timeout: 5000 });

  const selectedMode = await page.locator(".new-game-selection strong").textContent();
  if (String(selectedMode || "").trim() !== "Local board") {
    throw new Error(`Bottom New Game reopened with stale selected mode: ${String(selectedMode || "").trim()}`);
  }

  const fenDraft = await page.getByLabel("FEN string").inputValue();
  if (fenDraft !== "") {
    throw new Error(`Bottom New Game reopened with stale FEN draft: ${fenDraft}`);
  }
}

/** After a refused FEN, the Load button and the message stay until the next keystroke, not a timer. */
async function assertARefusedFenMarksTheLoadButtonUntilAnswered(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  const loadButton = page.locator(".new-game-fen-form button");
  if (String(await loadButton.textContent() || "").trim() !== "Load") {
    throw new Error("The FEN button should read Load before anything is refused.");
  }

  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill("not a legal fen");
  await loadButton.click();
  await page.waitForFunction(
    () => document.querySelector(".new-game-fen-form button")?.textContent?.trim() === "Invalid FEN",
    null,
    { timeout: 5000 }
  );
  await page.locator("#new-game-fen-error").waitFor({ timeout: 5000 });

  // Well past any short auto-dismiss.
  await page.waitForTimeout(3200);
  const waited = await page.evaluate(() => ({
    button: document.querySelector(".new-game-fen-form button")?.textContent?.trim() || "",
    said: document.querySelector("#new-game-fen-error")?.textContent?.trim() || "",
  }));
  if (waited.button !== "Invalid FEN" || !waited.said) {
    throw new Error(`The refusal went away on its own: ${JSON.stringify(waited)}`);
  }

  // The keystroke that answers it takes both down.
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  const answered = await page.evaluate(() => ({
    button: document.querySelector(".new-game-fen-form button")?.textContent?.trim() || "",
    errorVisible: Boolean(document.querySelector("#new-game-fen-error")),
    invalid: document.querySelector('[aria-label="FEN string"]')?.getAttribute("aria-invalid") || "",
    describedBy: document.querySelector('[aria-label="FEN string"]')?.getAttribute("aria-describedby") || "",
  }));
  if (answered.button !== "Load" || answered.errorVisible || answered.invalid || answered.describedBy) {
    throw new Error(`Editing the FEN should retire the refusal: ${JSON.stringify(answered)}`);
  }

  // And closing the dialog does too, so an untouched refusal is not waiting
  // inside the next time it is opened.
  await loadButton.click();
  await page.waitForSelector("#new-game-fen-error", { timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId("new-game-tab-setup").click();
  await page.waitForSelector(".new-game-fen-form", { timeout: 5000 });
  const reopened = await page.evaluate(() => ({
    button: document.querySelector(".new-game-fen-form button")?.textContent?.trim() || "",
    errorVisible: Boolean(document.querySelector("#new-game-fen-error")),
  }));
  if (reopened.button !== "Load" || reopened.errorVisible) {
    throw new Error(`The dialog reopened still holding the last refusal: ${JSON.stringify(reopened)}`);
  }
}

async function assertDisabledControlsLookInactive(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await openShare(page);
  const bottomExportStyle = await page.evaluate(() => {
    const button = document.querySelector('[data-testid="download-pgn-btn"]');
    if (!button) return null;
    const style = getComputedStyle(button);
    return {
      disabled: button.disabled,
      opacity: Number(style.opacity),
      cursor: style.cursor,
    };
  });
  if (!bottomExportStyle?.disabled || bottomExportStyle.opacity > 0.65 || bottomExportStyle.cursor !== "not-allowed") {
    throw new Error(`Disabled bottom export control did not look inactive: ${JSON.stringify(bottomExportStyle)}`);
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  // The dialog is a lazy chunk; read it once it is there, not on the frame
  // after the click.
  await page.getByTestId("new-game-tab-setup").click();
  await page.waitForSelector(".new-game-fen-form button[type='submit']", { timeout: 5000 });
  const dialogDisabledStyles = await page.evaluate(() => {
    const fenLoad = document.querySelector(".new-game-fen-form button[type='submit']");
    const importButton = document.querySelector('[data-testid="import-uci-line-btn"]');
    const read = (button) => {
      if (!button) return null;
      const style = getComputedStyle(button);
      return {
        disabled: button.disabled,
        opacity: Number(style.opacity),
        cursor: style.cursor,
      };
    };
    return {
      fenLoad: read(fenLoad),
      importButton: read(importButton),
    };
  });

  for (const [label, style] of Object.entries(dialogDisabledStyles)) {
    if (!style?.disabled || style.opacity > 0.65 || style.cursor !== "not-allowed") {
      throw new Error(`Disabled ${label} control did not look inactive: ${JSON.stringify(style)}`);
    }
  }
}

async function assertPanelTabAccessibility(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const desktopInitial = await page.evaluate(() => ({
    leftTablist: document.querySelector(".panel.left .analysis-tab-strip")?.getAttribute("role") || "",
    leftGraphRole: document.querySelector('[data-testid="left-panel-tab-graph"]')?.getAttribute("role") || "",
    leftGraphSelected: document.querySelector('[data-testid="left-panel-tab-graph"]')?.getAttribute("aria-selected") || "",
    leftLibrarySelected: document.querySelector('[data-testid="left-panel-tab-library"]')?.getAttribute("aria-selected") || "",
    leftPanelRole: document.querySelector("#left-panel-content")?.getAttribute("role") || "",
    leftPanelLabel: document.querySelector("#left-panel-content")?.getAttribute("aria-labelledby") || "",
    rightTablist: document.querySelector(".panel.right .analysis-tab-strip")?.getAttribute("role") || "",
    treeSelected: document.querySelector('[data-testid="analysis-tab-tree"]')?.getAttribute("aria-selected") || "",
    reviewSelected: document.querySelector('[data-testid="analysis-tab-review"]')?.getAttribute("aria-selected") || "",
    rightPanelRole: document.querySelector("#right-analysis-content")?.getAttribute("role") || "",
    rightPanelLabel: document.querySelector("#right-analysis-content")?.getAttribute("aria-labelledby") || "",
    duplicateLeftPanels: document.querySelectorAll("#left-panel-content").length,
    duplicateRightPanels: document.querySelectorAll("#right-analysis-content").length,
  }));
  if (
    desktopInitial.leftTablist !== "tablist" ||
    desktopInitial.leftGraphRole !== "tab" ||
    desktopInitial.leftGraphSelected !== "true" ||
    desktopInitial.leftLibrarySelected !== "false" ||
    desktopInitial.leftPanelRole !== "tabpanel" ||
    desktopInitial.leftPanelLabel !== "left-panel-tab-graph" ||
    desktopInitial.rightTablist !== "tablist" ||
    desktopInitial.treeSelected !== "true" ||
    desktopInitial.reviewSelected !== "false" ||
    desktopInitial.rightPanelRole !== "tabpanel" ||
    desktopInitial.rightPanelLabel !== "analysis-tab-tree-tab" ||
    desktopInitial.duplicateLeftPanels !== 1 ||
    desktopInitial.duplicateRightPanels !== 1
  ) {
    throw new Error(`Desktop panel tabs are not exposed accessibly: ${JSON.stringify(desktopInitial)}`);
  }

  await page.getByTestId("left-panel-tab-library").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="left-panel-tab-library"]')?.getAttribute("aria-selected") === "true", null, { timeout: 5000 });
  await page.getByTestId("analysis-tab-review").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="analysis-tab-review"]')?.getAttribute("aria-selected") === "true", null, { timeout: 5000 });

  const desktopUpdated = await page.evaluate(() => ({
    leftGraphSelected: document.querySelector('[data-testid="left-panel-tab-graph"]')?.getAttribute("aria-selected") || "",
    leftLibrarySelected: document.querySelector('[data-testid="left-panel-tab-library"]')?.getAttribute("aria-selected") || "",
    leftPanelLabel: document.querySelector("#left-panel-content")?.getAttribute("aria-labelledby") || "",
    treeSelected: document.querySelector('[data-testid="analysis-tab-tree"]')?.getAttribute("aria-selected") || "",
    reviewSelected: document.querySelector('[data-testid="analysis-tab-review"]')?.getAttribute("aria-selected") || "",
    rightPanelLabel: document.querySelector("#right-analysis-content")?.getAttribute("aria-labelledby") || "",
  }));
  if (
    desktopUpdated.leftGraphSelected !== "false" ||
    desktopUpdated.leftLibrarySelected !== "true" ||
    desktopUpdated.leftPanelLabel !== "left-panel-tab-library" ||
    desktopUpdated.treeSelected !== "false" ||
    desktopUpdated.reviewSelected !== "true" ||
    desktopUpdated.rightPanelLabel !== "analysis-tab-review-tab"
  ) {
    throw new Error(`Desktop tab aria-selected state did not update: ${JSON.stringify(desktopUpdated)}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const mobileInitial = await page.evaluate(() => ({
    boardCurrent: document.querySelector('[data-testid="mobile-view-board"]')?.getAttribute("aria-current") || "",
    analysisCurrent: document.querySelector('[data-testid="mobile-view-analysis"]')?.getAttribute("aria-current") || "",
  }));
  if (mobileInitial.boardCurrent !== "page" || mobileInitial.analysisCurrent !== "") {
    throw new Error(`Mobile view nav did not expose the active view: ${JSON.stringify(mobileInitial)}`);
  }

  await page.getByTestId("mobile-view-analysis").click();
  await page.getByTestId("mobile-analysis-tab-moves").waitFor({ timeout: 5000 });
  await page.getByTestId("mobile-analysis-tab-review").click();
  await page.waitForFunction(() => {
    return document.querySelector('[data-testid="mobile-analysis-tab-review"]')?.getAttribute("aria-selected") === "true" &&
      document.querySelector('[data-testid="analysis-tab-review"]')?.getAttribute("aria-selected") === "true";
  }, null, { timeout: 5000 });
  await page.getByTestId("mobile-analysis-tab-engine").click();
  await page.waitForFunction(() => {
    return document.querySelector('[data-testid="mobile-analysis-tab-engine"]')?.getAttribute("aria-selected") === "true" &&
      document.querySelector('[data-testid="analysis-tab-engine"]')?.getAttribute("aria-selected") === "true" &&
      Boolean(document.querySelector(".engine-dashboard"));
  }, null, { timeout: 5000 });
  await page.getByTestId("mobile-open-library-btn").click();
  // Library is a main tab with no tab row of its own; Analysis goes back to the tab left open.
  await page.waitForFunction(() => document.querySelector('[data-testid="mobile-open-library-btn"]')?.getAttribute("aria-current") === "page" &&
    !document.querySelector(".mobile-analysis-tabs"), null, { timeout: 5000 });
  await page.getByTestId("mobile-view-analysis").click();
  await page.getByTestId("mobile-analysis-tab-graph").click();

  const mobileUpdated = await page.evaluate(() => ({
    boardCurrent: document.querySelector('[data-testid="mobile-view-board"]')?.getAttribute("aria-current") || "",
    analysisCurrent: document.querySelector('[data-testid="mobile-view-analysis"]')?.getAttribute("aria-current") || "",
    tablist: document.querySelector(".mobile-analysis-tabs")?.getAttribute("role") || "",
    tabCount: document.querySelectorAll(".mobile-analysis-tabs [role='tab']").length,
    movesSelected: document.querySelector('[data-testid="mobile-analysis-tab-moves"]')?.getAttribute("aria-selected") || "",
    reviewControls: document.querySelector('[data-testid="mobile-analysis-tab-review"]')?.getAttribute("aria-controls") || "",
    engineControls: document.querySelector('[data-testid="mobile-analysis-tab-engine"]')?.getAttribute("aria-controls") || "",
    graphSelected: document.querySelector('[data-testid="mobile-analysis-tab-graph"]')?.getAttribute("aria-selected") || "",
    graphControls: document.querySelector('[data-testid="mobile-analysis-tab-graph"]')?.getAttribute("aria-controls") || "",
    // A phone exposes exactly one tablist (its own); count exposed tabs, not containers,
// since the container also holds the panel's h2.
    exposedTabs: [...document.querySelectorAll("[role='tab']")].filter((el) => {
      for (let node = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") return false;
        if (node.getAttribute && node.getAttribute("aria-hidden") === "true") return false;
      }
      return true;
    }).length,
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    mobileUpdated.boardCurrent !== "" ||
    mobileUpdated.analysisCurrent !== "page" ||
    mobileUpdated.tablist !== "tablist" ||
    // Moves, Review, Engine and Graph; Library and Train are main tabs.
    mobileUpdated.tabCount !== 4 ||
    mobileUpdated.movesSelected !== "false" ||
    mobileUpdated.reviewControls !== "right-analysis-content" ||
    mobileUpdated.engineControls !== "right-analysis-content" ||
    mobileUpdated.graphSelected !== "true" ||
    mobileUpdated.graphControls !== "left-panel-content" ||
    mobileUpdated.exposedTabs !== 4 ||
    mobileUpdated.overflowX > 2
  ) {
    throw new Error(`Mobile panel tabs are not exposed accessibly: ${JSON.stringify(mobileUpdated)}`);
  }
}

/** After a review the bottom bar's chips all stay reachable at 1280px (game loaded from the library). */
async function assertTheBottomBarKeepsItsBadgesAfterAReview(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const moves = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9"];
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-bottom-bar-review",
      savedAt: 1710000008000,
      gameMode: "PvP",
      moves,
      result: "ongoing",
      label: "Bottom bar review QA",
      opening: "Central Cannon vs Screen Horse — Ranked Chariot",
      review: {
        summary: {
          totalMoves: moves.length,
          accuracy: 98,
          averageCentipawnLoss: 4,
          redAccuracy: 98,
          blackAccuracy: 99,
          bestCount: 6,
          goodCount: 0,
          inaccuracyCount: 0,
          mistakeCount: 0,
          blunderCount: 0,
          reviewedAt: 1710000008000,
          lineSignature: moves.join(" "),
          keyMoments: [],
        },
        annotations: moves.map((_, moveIndex) => ({
          moveIndex, evalScore: 20, quality: "best", swing: 0, winPercentLoss: 0, reviewNote: "Engine-approved move.",
        })),
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-bottom-bar-review").click();
  await page.getByTestId("bottom-review-summary").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => {
    const within = (element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.left >= -0.5 && rect.right <= window.innerWidth + 0.5;
    };
    const row = document.querySelector(".game-controls");
    // Hidden chips don't count: on desktop the opening badge is display:none.
    const chips = [...row.children].filter((chip) => getComputedStyle(chip).display !== "none");
    // The row scrolls sideways instead of wrapping; a chip counts if visible before or after
// scrolling the row itself (not a clipping ancestor).
    const clippedAtStart = new Set(chips.filter((chip) => !within(chip)));
    row.scrollLeft = row.scrollWidth;
    const unreachable = chips.filter((chip) => clippedAtStart.has(chip) && !within(chip));
    const lastReachableAtEnd = within(chips[chips.length - 1]);
    row.scrollLeft = 0;
    return {
      chips: chips.length,
      unreachable: unreachable.map((chip) => chip.textContent?.replace(/\s+/g, " ").trim().slice(0, 40)),
      lastReachableAtEnd,
      rowScrolls: row.scrollWidth <= row.clientWidth + 1 || /auto|scroll/.test(getComputedStyle(row).overflowX),
      rows: Math.round(row.getBoundingClientRect().height),
      modeBadge: document.querySelector(".game-mode-badge")?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (state.unreachable.length > 0 || !state.lastReachableAtEnd || !state.rowScrolls || state.modeBadge !== "Local board" || state.overflowX > 2) {
    throw new Error(`The bottom bar clipped its own chips after a review: ${JSON.stringify(state)}`);
  }
  // One line: the reason the row scrolls rather than wraps.
  if (state.rows > 60) {
    throw new Error(`The bottom bar's row wrapped onto several lines, which starves the board at large text: ${JSON.stringify(state)}`);
  }
}

async function assertLibraryLoadsAnalysisWorkspace(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-load-analysis-workspace",
      savedAt: 1710000007000,
      gameMode: "PvAI-Black",
      moves: ["b2e2", "h9g7"],
      result: "ongoing",
      label: "Load analysis workspace QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => {
    const play = [...document.querySelectorAll(".top-mode-pills button")]
      .find((button) => button.textContent?.trim() === "Play");
    return play?.getAttribute("aria-pressed") === "true";
  }, null, { timeout: 5000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-load-analysis-workspace").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => {
    const modeButtons = [...document.querySelectorAll(".top-mode-pills button")];
    const play = modeButtons.find((button) => button.textContent?.trim() === "Play");
    const analysis = modeButtons.find((button) => button.textContent?.trim() === "Analysis");
    return {
      playPressed: play?.getAttribute("aria-pressed") || "",
      analysisPressed: analysis?.getAttribute("aria-pressed") || "",
      treeSelected: document.querySelector('[data-testid="analysis-tab-tree"]')?.getAttribute("aria-selected") || "",
      engineTabVisible: Boolean(document.querySelector('[data-testid="analysis-tab-engine"]')),
      rowText: window.mtreeText(document.querySelector(".mtree-row")).replace(/\s+/g, " ").trim() || "",
      aiPlaybackControls: Boolean(document.querySelector(".wc-play")),
      modeBadge: document.querySelector(".game-mode-badge")?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    state.playPressed !== "false" ||
    state.analysisPressed !== "true" ||
    state.treeSelected !== "true" ||
    !state.engineTabVisible ||
    !state.rowText.includes("b2e2") ||
    state.aiPlaybackControls ||
    !state.modeBadge.includes("You play Red") ||
    state.overflowX > 2
  ) {
    throw new Error(`Saved AI study did not load into Analysis workspace: ${JSON.stringify(state)}`);
  }
}

async function assertNewGameDialogFocusTrap(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.waitForFunction(() => {
    const dialog = document.querySelector(".new-game-menu");
    return Boolean(dialog && dialog.contains(document.activeElement));
  }, null, { timeout: 5000 });

  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press("Tab");
    const focusedInside = await page.evaluate(() => {
      const dialog = document.querySelector(".new-game-menu");
      return Boolean(dialog && dialog.contains(document.activeElement));
    });
    if (!focusedInside) {
      throw new Error(`Focus escaped the New Game dialog after ${i + 1} Tab presses.`);
    }
  }

  await page.keyboard.press("Shift+Tab");
  const focusedInsideAfterReverseTab = await page.evaluate(() => {
    const dialog = document.querySelector(".new-game-menu");
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
  if (!focusedInsideAfterReverseTab) {
    throw new Error("Focus escaped the New Game dialog after Shift+Tab.");
  }

  await page.keyboard.press("Escape");
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
  const activeLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || "");
  if (activeLabel !== "Start new game") {
    throw new Error(`Focus was not restored to the opener after closing New Game: ${activeLabel}`);
  }
}

async function assertMobileNewGameStartButtonVisible(page) {
  await page.setViewportSize({ width: 390, height: 624 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Open new game menu" }).click();
  await page.locator(".new-game-menu").waitFor({ timeout: 5000 });
  const newGameExpanded = await page.evaluate(() => (
    document.querySelector('.mobile-board-actions [aria-label="Open new game menu"]')?.getAttribute("aria-expanded") || ""
  ));
  if (newGameExpanded !== "true") {
    throw new Error(`Mobile New Game trigger did not expose expanded state: ${newGameExpanded}`);
  }
  await page.waitForFunction(() => {
    const menu = document.querySelector(".new-game-menu");
    return Boolean(menu && menu.contains(document.activeElement));
  }, null, { timeout: 5000 });
  await page.locator(".new-game-mode-btn").filter({ hasText: "You play Black" }).click();
  await page.getByRole('button', { name: /Beginner:.*depth 2/ }).click();

  const readLayout = () => page.evaluate(() => {
    const menu = document.querySelector(".new-game-menu");
    const start = document.querySelector(".new-game-start-btn");
    const menuRect = menu?.getBoundingClientRect();
    const startRect = start?.getBoundingClientRect();
    return {
      innerHeight: window.innerHeight,
      menu: menuRect ? { top: menuRect.top, bottom: menuRect.bottom, height: menuRect.height } : null,
      start: startRect ? { top: startRect.top, bottom: startRect.bottom, height: startRect.height } : null,
      contentScrollTop: document.querySelector(".new-game-menu-content")?.scrollTop ?? -1,
      modeButtonLabels: Array.from(document.querySelectorAll(".new-game-mode-btn"))
        .map((button) => ({ label: button.querySelector('span')?.textContent?.trim(), description: button.querySelector('small')?.textContent?.trim() })),
      selectionLabel: document.querySelector(".new-game-selection")?.getAttribute("aria-label") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });

  const layout = await readLayout();
  if (!layout.menu || !layout.start) {
    throw new Error(`Mobile New Game start action was missing: ${JSON.stringify(layout)}`);
  }
  if (!layout.modeButtonLabels.every(({ label, description }) => label && description)) {
    throw new Error(`New Game mode buttons need readable accessible labels: ${JSON.stringify(layout)}`);
  }
  if (!/^Selected .+\. .+/.test(layout.selectionLabel)) {
    throw new Error(`New Game selected mode summary needs a readable accessible label: ${JSON.stringify(layout)}`);
  }
  if (layout.start.bottom > layout.innerHeight - 6 || layout.start.top < 0) {
    throw new Error(`Mobile New Game start button was not immediately reachable: ${JSON.stringify(layout)}`);
  }
  if (layout.overflowX > 2) {
    throw new Error(`Mobile New Game dialog introduced horizontal overflow: ${layout.overflowX}`);
  }
  // The footer sits outside the scrolling form. Verify that Start remains
  // reachable after scrolling, without depending on a CSS positioning mode.
  await page.locator('.new-game-menu-content').evaluate(content => { content.scrollTop = content.scrollHeight; });
  const afterScroll = await readLayout();
  if (afterScroll.contentScrollTop <= 0 || afterScroll.start.top !== layout.start.top || afterScroll.start.bottom > afterScroll.innerHeight - 6) {
    throw new Error(`Scrolling New Game hid its start action: ${JSON.stringify(afterScroll)}`);
  }

  await page.getByTestId("new-game-start-btn").click();
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });
}

async function assertBlackToMoveTreeNumbering(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill("rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 17");
  await page.getByRole("button", { name: "Load" }).click();

  await page.locator('.hitbox[data-file="0"][data-rank="6"]').click();
  await page.locator('.hitbox[data-file="0"][data-rank="5"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const blackGraphPoint = await graphCurrentPoint(page, "Black P1+1");
  if (!String(blackGraphPoint || "").includes("Black P1+1")) {
    throw new Error(`Custom black-to-move graph label used the wrong side: ${String(blackGraphPoint || "").trim()}`);
  }

  await page.locator('.hitbox[data-file="0"][data-rank="3"]').click();
  await page.locator('.hitbox[data-file="0"][data-rank="4"]').click();
  await page.getByTestId("move-tree-row-label-1").waitFor({ timeout: 5000 });
  const redGraphPoint = await page.getByTestId("graph-current-point").textContent();
  if (!String(redGraphPoint || "").includes("Red P9+1")) {
    throw new Error(`Custom black-to-move reply graph label used the wrong side: ${String(redGraphPoint || "").trim()}`);
  }

  const labels = await page.locator(".mtree-num").allTextContents();
  const normalizedLabels = labels.map((label) => String(label || "").trim()).slice(0, 2);
  if (normalizedLabels[0] !== "17..." || normalizedLabels[1] !== "18.") {
    throw new Error(`Custom black-to-move tree labels were wrong: ${normalizedLabels.join(" | ")}`);
  }

  const firstRowText = await page.locator(".mtree-row").first().evaluate((el) => window.mtreeText(el));
  if (!String(firstRowText || "").includes("a6a5")) {
    throw new Error(`Custom black-to-move first move was not rendered in the first tree row: ${String(firstRowText || "").trim()}`);
  }
}

async function assertMoveLineImport(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. B2-E2 h9→g7 2. b0->c2');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-1").waitFor({ timeout: 5000 });

  const activePoint = await graphCurrentPoint(page, "Red H8+7");
  if (!String(activePoint || "").includes("Red H8+7")) {
    throw new Error(`Imported line did not land on the final move: ${String(activePoint || "").trim()}`);
  }

  const labels = await page.locator(".mtree-num").allTextContents();
  const normalizedLabels = labels.map((label) => String(label || "").trim()).slice(0, 2);
  if (normalizedLabels[0] !== "1." || normalizedLabels[1] !== "2.") {
    throw new Error(`Imported line tree labels were wrong: ${normalizedLabels.join(" | ")}`);
  }

  const fen = await page.locator(".bottombar-fen").getAttribute("title");
  if (!fen || !fen.includes(" b ")) {
    throw new Error(`Imported line did not preserve side-to-move after three plies: ${fen}`);
  }
}

/** The import error's advice works: set a handicap position, then paste a Chinese record onto it. */
async function assertANotationRecordCanStartFromAGivenPosition(page) {
  // Red's left horse removed from b0.
  const handicap = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/R1BAKABNR w - - 0 1";
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill(handicap);
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill("炮二平五 马8进7 马二进三");
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => ({
    plies: (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") || null,
    error: (document.querySelector("#new-game-line-error")?.textContent || "").trim(),
    // The square the handicap took the horse from. If the record went in
    // against the opening position instead, the horse is still standing.
    b0: document.querySelector('[data-file="1"][data-rank="0"]')?.getAttribute("aria-label") || "",
  }));

  if (state.error) {
    throw new Error(`A record starting from a set-up position was refused: "${state.error}"`);
  }
  if (state.plies !== "3 / 3") {
    throw new Error(`Expected the three-move record to load, got ${state.plies}`);
  }
  if (/horse/i.test(state.b0)) {
    throw new Error(
      `The record loaded onto the opening position rather than the one given: b0 is "${state.b0}". ` +
      `The import error tells readers to paste a FEN first, so that has to be what happens.`
    );
  }
}

/**
 * When notation is recognised but not the game, the importer says so and suggests a FEN; a
 * partly readable record imports only its valid prefix and reports the rest.
 */
async function assertNotationImportSaysWhatItCouldNotRead(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  // Nothing readable: R5=9 is shaped like a move and names none, because Red
  // has no chariot on its file 5.
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill("R5=9");
  await page.getByTestId("import-uci-line-btn").click();
  // Wait for and read the message in one evaluation; it is briefly empty and can be cleared between trips.
  const errorText = String(
    await page.waitForFunction(
      () => {
        const text = (document.querySelector("#new-game-line-error")?.textContent || "").trim();
        return text.length > 0 ? text : null;
      },
      null,
      { timeout: 5000 },
    ).then((handle) => handle.jsonValue()),
  );
  if (!errorText.includes("R5=9")) {
    throw new Error(`The importer did not name the token it could not read: "${errorText}"`);
  }
  if (!/FEN/i.test(errorText)) {
    throw new Error(`The importer did not offer the fix for a set-up record: "${errorText}"`);
  }
  if (/No moves found/i.test(errorText)) {
    throw new Error(`A readable token was reported as an unreadable format: "${errorText}"`);
  }

  // R5=9 is illegal; H2+3 after it would be legal, so only the true prefix may import.
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill("C2=5 H8+7 R5=9 H2+3");
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const notice = await page.waitForFunction(
    () => {
      const node = document.querySelector('[data-testid="import-notice"]');
      const text = (node?.textContent || "").trim();
      return text.length > 0 ? { text, label: node.getAttribute("aria-label") || "" } : null;
    },
    null,
    { timeout: 5000 },
  ).then((handle) => handle.jsonValue());
  if (!notice.text.includes("R5=9")) {
    throw new Error(`A partly-read record imported without saying so: "${notice.text}"`);
  }
  // The visible slot is ~25 characters; the accessible label carries the full reason.
  if (/first game/i.test(notice.label) || !notice.label.includes("R5=9")) {
    throw new Error(`A partly-read record was announced as "${notice.label}"`);
  }

  // Announced outside the top bar, which is display:none below 900px.
  const announced = await page.evaluate(() => {
    const live = document.querySelector('[data-testid="notice-announcement"]');
    if (!live) return { missing: true };
    let node = live;
    while (node) {
      if (getComputedStyle(node).display === "none") return { hidden: true };
      node = node.parentElement;
    }
    return { text: (live.textContent || "").trim() };
  });
  if (announced.missing || announced.hidden) {
    throw new Error("The notice announcement is not in the accessibility tree.");
  }
  if (!announced.text.includes("R5=9")) {
    throw new Error(`The notice was announced as "${announced.text}"`);
  }
  const plies = await page.evaluate(
    () => (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") || null
  );
  if (plies !== "2 / 2") {
    throw new Error(`Expected the two moves before the unreadable one, got ${plies}`);
  }

  // On phones the compact board header shows it.
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileNotice = page.getByTestId("mobile-request-notice");
  await mobileNotice.waitFor({ state: "visible", timeout: 5000 });
  const mobileState = await mobileNotice.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return {
      text: (node.textContent || "").trim(),
      right: rect.right,
      viewportWidth: window.innerWidth,
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
    };
  });
  if (!mobileState.text.includes("R5=9")) {
    throw new Error(`The phone showed the partial import as "${mobileState.text}".`);
  }
  if (mobileState.right > mobileState.viewportWidth + 1 || mobileState.scrollWidth > mobileState.clientWidth + 1) {
    throw new Error(`The phone import notice overflowed its header: ${JSON.stringify(mobileState)}`);
  }
}

/**
 * A version-10 XQF file via the file picker: h2e2 with a note, then h9g7 h0g2, with h7e7 as a
 * variation on Black's reply. Binary, so it loads straight onto the board.
 */
async function assertAnXqfFileImports(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByRole("button", { name: "Start new game" }).click();

  const header = Buffer.alloc(0x400);
  header.write("XQ", 0, "ascii");
  header[2] = 0x0a;
  const slots = [80, 70, 60, 50, 40, 30, 20, 10, 0, 72, 12, 83, 63, 43, 23, 3, 9, 19, 29, 39, 49, 59, 69, 79, 89, 17, 77, 6, 26, 46, 66, 86];
  slots.forEach((value, index) => { header[0x10 + index] = value; });
  header[0x50] = 3; header.write("XQF", 0x51, "ascii");
  const at = (square) => (square.charCodeAt(0) - 97) * 10 + Number(square[1]);
  const record = (uci, hasNext, hasVariation, comment = "") => {
    const text = Buffer.from(comment, "utf8");
    const length = Buffer.alloc(4);
    length.writeUInt32LE(text.length, 0);
    const head = uci
      ? Buffer.from([(at(uci.slice(0, 2)) + 0x18) & 0xff, (at(uci.slice(2, 4)) + 0x20) & 0xff, (hasNext ? 0xf0 : 0) | (hasVariation ? 1 : 0), 0])
      : Buffer.from([0x18, 0x20, hasNext ? 0xf0 : 0, 0xff]);
    return Buffer.concat([head, length, text]);
  };
  const file = Buffer.concat([
    header,
    record(null, true, false),
    record("h2e2", true, false, "Central cannon."),
    record("h9g7", true, true),
    record("h0g2", false, false),
    record("h7e7", false, false),
  ]);
  await page.getByTestId("new-game-tab-import").click(); await page.getByTestId("uci-line-file-input").setInputFiles({ name: "game.xqf", mimeType: "application/octet-stream", buffer: file });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const state = await page.evaluate(() => ({
    meta: document.querySelector(".wc-meta strong")?.textContent?.trim() ?? "",
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") ?? "",
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).replace(/\s+/g, " ").trim() ?? ""),
    comments: [...document.querySelectorAll(".mtree-comment")].map((el) => el.getAttribute("title") ?? ""),
    dialogOpen: Boolean(document.querySelector(".new-game-menu")),
  }));
  if (state.meta !== "3 / 3" || !state.fen.startsWith("rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C1N2/9/RNBAKAB1R b") || state.dialogOpen) {
    throw new Error(`The XQF file did not load as its main line: ${JSON.stringify(state)}`);
  }
  if (state.variations.length !== 1 || !/C8=5|h7e7/.test(state.variations[0])) {
    throw new Error(`The XQF file's variation was not kept: ${JSON.stringify(state)}`);
  }
  if (state.comments.length !== 1 || state.comments[0] !== "Central cannon.") {
    throw new Error(`The XQF file's note did not land on its move: ${JSON.stringify(state)}`);
  }
}

async function assertMoveLineImportPreservesVariations(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 (1. b0c2 {side line}) h9g7');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const rows = await mtreeTexts(page, ".mtree-row");
  const rowText = rows.join(" ");
  if (!rowText.includes("b2e2") || !rowText.includes("h9g7") || rowText.includes("b0c2")) {
    throw new Error(`PGN variation moves leaked into the imported mainline: ${rowText}`);
  }
  const variationText = await mtreeTexts(page, ".mtree-variation");
  if (!variationText.join(" ").includes("b0c2")) {
    throw new Error(`PGN variation branch was not visible after import: ${variationText.join(" ")}`);
  }

  const activePoint = await graphCurrentPoint(page, "Black H8+7");
  if (!String(activePoint || "").includes("Black H8+7")) {
    throw new Error(`Variation import did not land on the mainline final move: ${String(activePoint || "").trim()}`);
  }
}

async function assertMoveLineImportRecoversUnclosedVariation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7 (1... b9c7');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const rows = await mtreeTexts(page, ".mtree-row");
  const rowText = rows.join(" ");
  if (!rowText.includes("b2e2") || !rowText.includes("h9g7") || rowText.includes("b9c7")) {
    throw new Error(`Unclosed PGN variation changed the imported mainline: ${rowText}`);
  }

  const variationText = await mtreeTexts(page, ".mtree-variation");
  if (!variationText.join(" ").includes("b9c7")) {
    throw new Error(`Unclosed PGN variation was not visible after import: ${variationText.join(" ")}`);
  }

  const activePoint = await graphCurrentPoint(page, "Black H8+7");
  if (!String(activePoint || "").includes("Black H8+7")) {
    throw new Error(`Unclosed variation import did not recover the mainline final move: ${String(activePoint || "").trim()}`);
  }
}

async function assertMoveLineImportRejectsInvalidVariation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId("new-game-tab-import").click();
  const input = page.getByTestId("uci-line-input");
  await input.fill('[Variant "Xiangqi"]\n1. b2e2 (1. a0a9) h9g7');
  await page.getByTestId("import-uci-line-btn").click();

  const error = page.locator("#new-game-line-error");
  await error.waitFor({ timeout: 5000 });
  const errorText = await error.textContent();
  if (!String(errorText || "").includes("Variation a0a9")) {
    throw new Error(`Invalid PGN variation did not show a branch-specific error: ${String(errorText || "").trim()}`);
  }
}

async function assertTheStudyFocusIsAboveTheFoldAtLaptopHeight(page) {
  // At 1280x720 the review's study-focus headline must be visible without scrolling.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const savedAt = 1710000005000;
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "review-fold",
      savedAt,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7"],
      result: "ongoing",
      label: "Review fold QA",
      review: {
        summary: {
          totalMoves: 2,
          accuracy: 66,
          averageCentipawnLoss: 130,
          redAccuracy: 39,
          blackAccuracy: 93,
          redAverageCentipawnLoss: 240,
          blackAverageCentipawnLoss: 20,
          bestCount: 0,
          goodCount: 1,
          inaccuracyCount: 0,
          mistakeCount: 1,
          blunderCount: 0,
          reviewedAt: savedAt,
          lineSignature: "b2e2 h9g7",
          engine: { tier: "high", baseDepth: 10, baseMoveTimeMs: 1500, revisitDepth: 12, revisitMoveTimeMs: 3000 },
          keyMoments: [{
            nodeId: "saved-0", moveIndex: 0, jumpTarget: 0, ply: 1, side: "red", quality: "mistake",
            swing: 240, winPercentLoss: 20.75881993130915, evalBefore: 0, evalAfter: -240,
            bestMove: "b0c2", playedMove: "b2e2",
            note: "Missed a stronger continuation. B0->C2 was stronger by 240cp.",
          }],
        },
        annotations: [
          { moveIndex: 0, evalScore: -240, bestMove: "b0c2", quality: "mistake", swing: 240, winPercentLoss: 20.75881993130915, reviewNote: "Missed a stronger continuation. B0->C2 was stronger by 240cp." },
          { moveIndex: 1, evalScore: -220, quality: "good", swing: 20, winPercentLoss: 1.5, reviewNote: "Solid choice." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-review-fold").click();
  await page.getByTestId("analysis-tab-review").click();
  await page.getByTestId("review-focus-card").waitFor({ timeout: 10000 });

  const layout = await page.evaluate(() => {
    const box = (el) => {
      const rect = el?.getBoundingClientRect();
      return rect ? { top: Math.round(rect.top), bottom: Math.round(rect.bottom) } : null;
    };
    const focus = document.querySelector('[data-testid="review-focus-card"]');
    return {
      panel: box(focus?.closest(".panel-content")),
      focusHeadline: box(focus?.querySelector("strong")),
      focusSuggestion: box(focus?.querySelector('[data-testid="review-focus-best-line"], .review-focus-best-line')),
      summaryHeight: Math.round(document.querySelector(".review-summary-grid")?.getBoundingClientRect().height || 0),
      breakdownHeight: Math.round(document.querySelector(".review-quality-breakdown")?.getBoundingClientRect().height || 0),
      clipped: [...document.querySelectorAll(".review-summary-card, .review-quality-chip")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    };
  });
  if (!layout.panel || !layout.focusHeadline) {
    throw new Error(`Review panel layout could not be measured: ${JSON.stringify(layout)}`);
  }
  if (layout.focusHeadline.bottom > layout.panel.bottom) {
    throw new Error(`The study focus headline sits below the fold at 1280x720: ${JSON.stringify(layout)}`);
  }
  if (layout.clipped > 0) {
    throw new Error(`Compact summary cards clip their text: ${JSON.stringify(layout)}`);
  }
  await page.evaluate(() => localStorage.removeItem("xiangqi:library:v1"));
  console.log(`PASS: the study focus is above the fold at 1280x720 (${JSON.stringify(layout)})`);
}

/**
 * No flex row lets two multi-word children each wrap their own text side by side. Lines are
 * counted with Range.getClientRects(); a heading beside a count badge is not flagged.
 */
async function assertNoRowInterleavesTwoSentences(browser) {
  const scan = `(${function () {
    const describe = (el) => {
      const bits = [];
      for (let n = el; n && n !== document.body && bits.length < 3; n = n.parentElement) {
        bits.unshift(typeof n.className === "string" && n.className.trim()
          ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".")
          : n.tagName.toLowerCase());
      }
      return bits.join(" > ");
    };
    const lineCount = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set();
      for (const rect of range.getClientRects()) {
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        tops.add(Math.round(rect.top));
      }
      return tops.size || 1;
    };
    // Its own text is what renders: nothing inside it is a box of its own.
    const isTextLeafish = (el) => ![...el.querySelectorAll("*")].some((d) =>
      /block|flex|grid|list-item|table/.test(getComputedStyle(d).display));
    const words = (el) => (el.textContent || "").trim().split(/\s+/).length;

    const found = [];
    for (const el of document.querySelectorAll("*")) {
      const style = getComputedStyle(el);
      if (!/flex/.test(style.display) || style.flexWrap !== "nowrap") continue;
      if (/column/.test(style.flexDirection)) continue;
      const kids = [...el.children].filter((child) => {
        const box = child.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && (child.textContent || "").trim() && isTextLeafish(child);
      });
      if (kids.length < 2) continue;
      const byLine = new Map();
      for (const kid of kids) {
        const top = Math.round(kid.getBoundingClientRect().top);
        if (!byLine.has(top)) byLine.set(top, []);
        byLine.get(top).push({ text: (kid.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40), lines: lineCount(kid), words: words(kid) });
      }
      for (const group of byLine.values()) {
        if (group.length < 2) continue;
        const wrapped = group.filter((kid) => kid.lines > 1);
        if (!wrapped.length) continue;
        const sentencesOnTheLine = group.filter((kid) => kid.words > 1).length;
        if (wrapped.length >= 2 || sentencesOnTheLine >= 2) found.push({ row: describe(el), group });
      }
    }
    return found;
  }})()`;

  const GAME = "/web-xiangqi/?moves=h2h9,i9h9,b2b9,b7b5,a0a1,h7i7,b9d9,h9h4,d9d6,i7i3";
  const problems = [];
  for (const [name, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500, isMobile: viewport.width < 500, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      await clearAutoSaveBetweenNavigations(page);
      // 200% text via Chrome's font setting (moves media-query em units, unlike html font-size).
      const cdp = await context.newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 32 } });

      for (const route of ["/web-xiangqi/", GAME]) {
        await page.goto(`http://127.0.0.1:8192${route}`, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
        await page.waitForTimeout(500);
        // The phone's analysis sub-tabs are skipped: their real rows have dedicated assertions.
        for (const state of ["plain", "library", "newgame"]) {
          if (state === "library") await page.evaluate(() => document.querySelector('button[aria-label="Open game library"]')?.click());
          if (state === "newgame") await page.evaluate(() => [...document.querySelectorAll("button")]
            .find((button) => /Start new game|Open new game menu/.test(button.getAttribute("aria-label") || ""))?.click());
          await page.waitForTimeout(300);
          for (const hit of await page.evaluate(scan)) {
            problems.push(`${name} ${route === "/web-xiangqi/" ? "board" : "game"}/${state} ${hit.row}: ` +
              hit.group.map((kid) => `[${kid.text}] ${kid.lines} lines`).join("  "));
          }
          await page.keyboard.press("Escape");
          await page.waitForTimeout(150);
        }
      }
    } finally {
      await context.close();
    }
  }
  if (problems.length) {
    throw new Error(
      "A row let two sentences break their own words side by side, which interleaves them. " +
      "Give the row `flex-wrap: wrap` so the second goes to a line of its own:\n  " +
      [...new Set(problems)].slice(0, 6).join("\n  ")
    );
  }
}

/** The review progress text wraps as a row: a child sharing its line with another must not break. */
async function assertAReviewInProgressReadsAsTwoSentences(browser) {
  // Own page with an engine that never finishes, so the progress card stays up.
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-review-hangs" });
    await measureReviewInProgress(page);
  } finally {
    await context.close();
  }
}

async function measureReviewInProgress(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await startLayoutAnalysis(page);

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7 2. h0g2');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.getByTestId("analysis-tab-review").click();
  // This engine never answers `go`, so the review stays on screen showing its
  // progress card for as long as the assertion needs it.
  await page.getByTestId("start-review-btn").click();
  await page.waitForSelector(".review-progress-copy", { timeout: 10000 });

  const measure = () => page.evaluate(() => {
    const row = document.querySelector(".review-progress-copy");
    if (!row) return null;
    const rowBox = row.getBoundingClientRect();
    const kids = [...row.children].map((child) => {
      const box = child.getBoundingClientRect();
      // One line's worth, from the element's own line-height, so this does not
      // depend on a pixel figure that a font change would move.
      const lineHeight = parseFloat(getComputedStyle(child).lineHeight) || box.height;
      return {
        text: child.textContent.replace(/\s+/g, " ").trim().slice(0, 40),
        top: Math.round(box.top),
        lines: Math.max(1, Math.round(box.height / lineHeight)),
        right: box.right,
      };
    });
    return {
      kids,
      sharingALine: kids.length > 1 && kids.every((kid) => kid.top === kids[0].top),
      overflow: Math.round(Math.max(...kids.map((kid) => kid.right)) - rowBox.right),
      panelWidth: Math.round(rowBox.width),
    };
  });

  for (const width of [1280, 1024, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    // 900px is the phone layout, which remounts the review panel from its lazy
    // chunk; a fixed pause sometimes measured before it was back.
    await page.waitForSelector(".review-progress-copy", { timeout: 5000 }).catch(() => {});
    const state = await measure();
    if (!state) throw new Error(`The review progress card was not on screen at ${width}px.`);
    const broken = state.kids.filter((kid) => kid.lines > 1);
    if (state.sharingALine && broken.length > 0) {
      throw new Error(
        `At ${width}px the progress row is ${state.panelWidth}px and both halves broke their own text on one line, ` +
        `which interleaves them: ${JSON.stringify(state.kids)}`
      );
    }
    if (state.overflow > 1) {
      throw new Error(`At ${width}px the progress row spills ${state.overflow}px past the card: ${JSON.stringify(state.kids)}`);
    }
  }
}

/**
 * Clearing a review removes engine data but keeps the user's comments and NAGs. The engine-note
 * check proves `reviewNote` is cleared, not `quality`. Uses a saved review (the fake engine never finishes).
 */
async function assertClearingAReviewKeepsWhatTheReaderWrote(page) {
  const NOTE = "My own note: the chariot has to come out first.";
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7"];
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate((moves) => {
    const savedAt = 1710000011000;
    const grades = ["mistake", "good", "blunder", "inaccuracy"];
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "clear-keeps-notes", savedAt, gameMode: "PvP", moves, result: "ongoing", label: "Clear QA",
      // A tree as well as the cursor path, so the moves can carry glyphs the
      // reader added by hand -- the other thing Clear must not take.
      moveTree: moves.reduceRight((children, uci) => [{ uci, nags: [1], children }], []),
      review: {
        summary: {
          totalMoves: moves.length, accuracy: 50, averageCentipawnLoss: 200,
          redAccuracy: 45, blackAccuracy: 55, redAverageCentipawnLoss: 250, blackAverageCentipawnLoss: 150,
          bestCount: 0, goodCount: 1, inaccuracyCount: 1, mistakeCount: 1, blunderCount: 1,
          reviewedAt: savedAt, lineSignature: moves.join(" "),
          engine: { tier: "high", baseDepth: 16, baseMoveTimeMs: 1500, revisitDepth: 18, revisitMoveTimeMs: 3000 },
          keyMoments: [],
        },
        annotations: moves.map((uci, moveIndex) => ({
          moveIndex, evalScore: -120, bestMove: uci, quality: grades[moveIndex],
          swing: 120, winPercentLoss: 9, reviewNote: "The engine's note.",
        })),
      },
    }]));
  }, MOVES);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-clear-keeps-notes").click();
  await page.waitForTimeout(700);
  // The note field belongs to a move, and loading leaves the cursor at the
  // start position, where there is no move to write on.
  await page.getByTestId("analysis-tab-tree").click();
  await page.waitForTimeout(300);
  await page.locator(".mtree-chip").last().click();
  await page.waitForTimeout(400);

  // A note of the reader's own, on the move the cursor is sitting on.
  const field = page.getByTestId("move-comment-input");
  if (await field.isDisabled()) throw new Error("The note field was disabled, so there was nothing to write on.");
  await field.fill(NOTE);
  await page.evaluate(() => document.querySelector('[data-testid="move-comment-input"]').blur());
  await page.waitForFunction(
    (note) => [...document.querySelectorAll(".mtree-comment")].some((el) => el.getAttribute("title") === note),
    NOTE, { timeout: 5000 });

  const look = () => page.evaluate(() => ({
    // Not the quality dots: after clearing, the tree shows estimated grades from the eval scores.
    engineNotes: [...document.querySelectorAll(".mtree-review-note")].map((el) => (el.textContent || "").trim()),
    readerNotes: [...document.querySelectorAll(".mtree-comment")].map((el) => el.getAttribute("title")),
    glyphs: [...document.querySelectorAll(".mtree-glyphs")].map((el) => (el.textContent || "").trim()),
  }));
  const before = await look();
  if (!before.engineNotes.length) throw new Error("Expected the loaded review to put its own notes on the moves.");
  if (!before.glyphs.length) throw new Error("Expected the saved moves to carry the reader's glyphs.");

  await page.getByTestId("analysis-tab-review").click();
  await page.waitForTimeout(300);
  await page.getByTestId("clear-review-btn").click();
  await page.waitForTimeout(700);
  await page.getByTestId("analysis-tab-tree").click();
  await page.waitForTimeout(400);

  const after = await look();
  if (after.engineNotes.length) {
    throw new Error(`Clear should take the engine's notes off the tree; ${JSON.stringify(after.engineNotes)} remain.`);
  }
  if (after.glyphs.length !== before.glyphs.length) {
    throw new Error(`Clear took the reader's glyphs with it: ${before.glyphs.length} before, ${after.glyphs.length} after.`);
  }
  if (!after.readerNotes.includes(NOTE)) {
    throw new Error(
      `Clear took the reader's own note with it. Everything Clear removes comes back from Re-run; a note does not: ` +
      `${JSON.stringify(after.readerNotes)}`
    );
  }
}

/**
 * Review grades differ by shape and size, not colour alone (WCAG 1.4.1): bigger is worse, `best`
 * is a ring. Checks that no two grades look alike without colour, and that rows don't move.
 */
async function assertReviewGradesAreNotColourAlone(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    const moves = ("h2h9 i9h9 b2b9 b7b5 a0a1 h7i7 b9d9 h9h4 d9d6 i7i3 i0i2 i3e3 e0e1 h4h0 b0a2 " +
      "e3a3 i2i4 a3a1 d6a6 a9a6 i4i3 h0i0 i3i6 a6a2 i6h6 i0g0 h6g6 f9e8 g6e6 g0f0").split(" ");
    const savedAt = 1710000009000;
    const grades = ["best", "good", "inaccuracy", "mistake", "blunder"];
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "grade-dots", savedAt, gameMode: "PvP", moves, result: "ongoing", label: "Grade dots QA",
      review: {
        summary: {
          totalMoves: moves.length, accuracy: 54, averageCentipawnLoss: 328,
          redAccuracy: 50, blackAccuracy: 58, redAverageCentipawnLoss: 350, blackAverageCentipawnLoss: 306,
          bestCount: 6, goodCount: 6, inaccuracyCount: 6, mistakeCount: 6, blunderCount: 6,
          reviewedAt: savedAt, lineSignature: moves.join(" "),
          engine: { tier: "high", baseDepth: 16, baseMoveTimeMs: 1500, revisitDepth: 18, revisitMoveTimeMs: 3000 },
          keyMoments: [],
        },
        annotations: moves.map((uci, moveIndex) => ({
          moveIndex, evalScore: (moveIndex % 7) * 40 - 120, bestMove: uci,
          quality: grades[moveIndex % grades.length], swing: 40, winPercentLoss: (moveIndex % 9) * 3, reviewNote: "",
        })),
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-grade-dots").click();
  await page.getByTestId("analysis-tab-tree").click();
  await page.waitForFunction(() => document.querySelectorAll(".mtree-chip .mtree-quality-dot").length > 10, null, { timeout: 15000 });
  await page.waitForTimeout(400);

  const grades = await page.evaluate(() => {
    const seen = new Map();
    const rowHeights = new Set();
    for (const chip of document.querySelectorAll(".mtree-chip")) {
      const grade = [...chip.classList].find((c) => c.startsWith("quality-") && c !== "quality-pending");
      const dot = chip.querySelector(".mtree-quality-dot");
      if (!grade || !dot) continue;
      const box = chip.getBoundingClientRect();
      if (box.height < 1) continue;
      rowHeights.add(Math.round(box.height));
      if (seen.has(grade)) continue;
      const style = getComputedStyle(dot);
      // Everything about the mark except its colour.
      seen.set(grade, {
        shape: `${Math.round(parseFloat(style.width))}x${Math.round(parseFloat(style.height))}` +
          `|radius:${style.borderRadius}` +
          `|filled:${style.backgroundColor !== "rgba(0, 0, 0, 0)"}` +
          `|ring:${style.boxShadow === "none" ? "no" : "yes"}`,
      });
    }
    return { grades: [...seen].map(([grade, v]) => ({ grade, shape: v.shape })), rowHeights: [...rowHeights] };
  });

  if (grades.grades.length < 5) {
    throw new Error(`Expected all five grades in the tree; found ${grades.grades.map((g) => g.grade).join(", ")}.`);
  }
  const shapes = new Map();
  for (const { grade, shape } of grades.grades) {
    if (shapes.has(shape)) {
      throw new Error(
        `"${grade}" and "${shapes.get(shape)}" are the same mark once colour is taken away (${shape}), ` +
        `so a reader who cannot separate the two colours cannot tell the grades apart.`
      );
    }
    shapes.set(shape, grade);
  }
  if (grades.rowHeights.length !== 1) {
    throw new Error(`The grade marks changed the row height: ${grades.rowHeights.sort((a, b) => a - b).join(", ")}px.`);
  }

  // The eval graph's rings for the three critical grades also differ beyond colour.
  const rings = await page.evaluate(() => {
    const byGrade = new Map();
    const circles = [];
    for (const mark of document.querySelectorAll(".graph-review-marker")) {
      const grade = [...mark.classList].find((c) => c.startsWith("quality-"));
      if (!grade) continue;
      const style = getComputedStyle(mark);
      circles.push({ x: Number(mark.getAttribute("cx")), y: Number(mark.getAttribute("cy")), r: Number(mark.getAttribute("r")) });
      if (byGrade.has(grade)) continue;
      byGrade.set(grade, `r:${mark.getAttribute("r")}|w:${style.strokeWidth}`);
    }
    // Larger rings must not overlap the closest pair beyond the largest ring's radius.
    let widest = 0;
    for (const c of circles) widest = Math.max(widest, c.r);
    return { grades: [...byGrade], widest };
  });
  if (rings.grades.length < 3) {
    throw new Error(`Expected the three critical grades ringed on the graph; found ${rings.grades.map(([g]) => g).join(", ") || "none"}.`);
  }
  const ringShapes = new Map();
  for (const [grade, shape] of rings.grades) {
    if (ringShapes.has(shape)) {
      throw new Error(`Graph rings for "${grade}" and "${ringShapes.get(shape)}" are identical without colour (${shape}).`);
    }
    ringShapes.set(shape, grade);
  }
  if (rings.widest > 6.4) {
    throw new Error(
      `The largest review ring is now r=${rings.widest}; these already overlap on a long game, ` +
      `so the ramp is capped at the 6.4 every ring used to be.`
    );
  }
}

/** Each phase score (`R 62%`) stays on one line; the row wraps instead. Uses a saved 30-move review. */
async function assertEachPhaseScoreStaysOnOneLine(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    const moves = ("h2h9 i9h9 b2b9 b7b5 a0a1 h7i7 b9d9 h9h4 d9d6 i7i3 i0i2 i3e3 e0e1 h4h0 b0a2 " +
      "e3a3 i2i4 a3a1 d6a6 a9a6 i4i3 h0i0 i3i6 a6a2 i6h6 i0g0 h6g6 f9e8 g6e6 g0f0").split(" ");
    const savedAt = 1710000007000;
    const qualities = ["best", "good", "inaccuracy", "mistake", "blunder"];
    const annotations = moves.map((move, moveIndex) => ({
      moveIndex,
      evalScore: (moveIndex % 7) * 40 - 120,
      bestMove: move,
      quality: qualities[moveIndex % qualities.length],
      swing: 40,
      winPercentLoss: (moveIndex % 9) * 3,
      reviewNote: "",
    }));
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "review-phases",
      savedAt,
      gameMode: "PvP",
      moves,
      result: "ongoing",
      label: "Review phases QA",
      review: {
        summary: {
          totalMoves: moves.length, accuracy: 54, averageCentipawnLoss: 328,
          redAccuracy: 50, blackAccuracy: 58, redAverageCentipawnLoss: 350, blackAverageCentipawnLoss: 306,
          bestCount: 6, goodCount: 6, inaccuracyCount: 6, mistakeCount: 6, blunderCount: 6,
          reviewedAt: savedAt, lineSignature: moves.join(" "),
          engine: { tier: "high", baseDepth: 16, baseMoveTimeMs: 1500, revisitDepth: 18, revisitMoveTimeMs: 3000 },
          keyMoments: [],
        },
        annotations,
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-review-phases").click();
  await page.getByTestId("analysis-tab-review").click();
  await page.waitForSelector(".review-phase-row", { timeout: 15000 });

  const measure = () => page.evaluate(() => {
    const rows = [...document.querySelectorAll(".review-phase-row")];
    return rows.map((row) => {
      const label = row.querySelector(".review-phase-label")?.textContent?.trim() || "";
      const scores = [...(row.querySelector(".review-phase-scores")?.children ?? [])].map((score) => {
        const box = score.getBoundingClientRect();
        const lineHeight = parseFloat(getComputedStyle(score).lineHeight) || box.height;
        return { text: score.textContent.replace(/\s+/g, " ").trim(), lines: Math.max(1, Math.round(box.height / lineHeight)) };
      });
      const rowBox = row.getBoundingClientRect();
      const spill = Math.round(Math.max(0, ...[...row.children].map((child) => child.getBoundingClientRect().right - rowBox.right)));
      return { label, scores, spill };
    });
  });

  // Every width the analysis panel is given, including the one it opens at.
  for (const width of [1280, 1100, 960, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const rows = await measure();
    if (rows.length < 2) {
      throw new Error(`At ${width}px the review showed ${rows.length} phase rows; this fixture spans at least two.`);
    }
    for (const row of rows) {
      const broken = row.scores.filter((score) => score.lines > 1);
      if (broken.length > 0) {
        throw new Error(
          `At ${width}px the ${row.label} row split a score across lines, which separates the number from its side: ` +
          `${JSON.stringify(row.scores)}`
        );
      }
      if (row.spill > 1) {
        throw new Error(`At ${width}px the ${row.label} row spills ${row.spill}px past its own box.`);
      }
    }
  }
}

async function assertTheReviewMomentsAreOneTabStop(page) {
  // Critical moments are one tab stop: Up/Down move between cards.
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    const savedAt = 1710000006000;
    const moment = (moveIndex, side, quality, played, best, evalBefore, evalAfter) => ({
      nodeId: `saved-${moveIndex}`, moveIndex, jumpTarget: moveIndex, ply: moveIndex + 1, side, quality,
      swing: Math.abs(evalAfter - evalBefore), winPercentLoss: 12, evalBefore, evalAfter,
      bestMove: best, playedMove: played, note: `${best} was stronger.`,
    });
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "review-stops",
      savedAt,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7", "h0g2"],
      result: "ongoing",
      label: "Review stops QA",
      review: {
        summary: {
          totalMoves: 3, accuracy: 50, averageCentipawnLoss: 150,
          redAccuracy: 40, blackAccuracy: 70, redAverageCentipawnLoss: 200, blackAverageCentipawnLoss: 100,
          bestCount: 0, goodCount: 0, inaccuracyCount: 1, mistakeCount: 2, blunderCount: 0,
          reviewedAt: savedAt, lineSignature: "b2e2 h9g7 h0g2",
          engine: { tier: "high", baseDepth: 10, baseMoveTimeMs: 1500, revisitDepth: 12, revisitMoveTimeMs: 3000 },
          keyMoments: [
            moment(0, "red", "mistake", "b2e2", "b0c2", 0, -240),
            moment(1, "black", "inaccuracy", "h9g7", "b9c7", -240, -140),
            moment(2, "red", "mistake", "h0g2", "b0c2", -140, -380),
          ],
        },
        annotations: [
          { moveIndex: 0, evalScore: -240, bestMove: "b0c2", quality: "mistake", swing: 240, winPercentLoss: 12, reviewNote: "b0c2 was stronger." },
          { moveIndex: 1, evalScore: -140, bestMove: "b9c7", quality: "inaccuracy", swing: 100, winPercentLoss: 12, reviewNote: "b9c7 was stronger." },
          { moveIndex: 2, evalScore: -380, bestMove: "b0c2", quality: "mistake", swing: 240, winPercentLoss: 12, reviewNote: "b0c2 was stronger." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-review-stops").click();
  await page.getByTestId("analysis-tab-review").click();
  await page.waitForFunction(() => document.querySelectorAll(".review-moment-card").length >= 3, null, { timeout: 10000 });

  const count = () => page.evaluate(() => {
    const stops = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.tabIndex === 0)
      .map((el) => el.getAttribute("data-testid"));
    return {
      cards: document.querySelectorAll(".review-moment-card").length,
      cardStops: stops(".review-moment-card"),
      actionStops: stops(".review-moment-actions button"),
      focused: document.activeElement?.getAttribute("data-testid") || "",
    };
  });
  const before = await count();
  if (before.cards < 3 || before.cardStops.length !== 1 || before.actionStops.length > 2) {
    throw new Error(`The review moment list did not present a single tab stop: ${JSON.stringify(before)}`);
  }
  const firstCard = page.locator(".review-moment-card").first();
  await firstCard.focus();
  await page.keyboard.press("ArrowDown");
  const after = await count();
  const secondId = await page.locator(".review-moment-card").nth(1).getAttribute("data-testid");
  if (after.focused !== secondId || after.cardStops.length !== 1 || after.cardStops[0] !== secondId) {
    throw new Error(`Down did not move the review moment stop to the next card: ${JSON.stringify({ after, secondId })}`);
  }
  await page.keyboard.press("End");
  const end = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || "");
  const lastId = await page.locator(".review-moment-card").last().getAttribute("data-testid");
  if (end !== lastId) {
    throw new Error(`End did not reach the last review moment: ${JSON.stringify({ end, lastId })}`);
  }
  await page.evaluate(() => localStorage.removeItem("xiangqi:library:v1"));
  console.log(`PASS: the review moments are one tab stop (${JSON.stringify(before)})`);
}

async function assertReviewBestMoveBranchAction(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    const savedAt = 1710000005000;
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "review-best-branch",
      savedAt,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7"],
      result: "ongoing",
      label: "Review best branch QA",
      review: {
        summary: {
          totalMoves: 2,
          accuracy: 66,
          averageCentipawnLoss: 130,
          redAccuracy: 39,
          blackAccuracy: 93,
          redAverageCentipawnLoss: 240,
          blackAverageCentipawnLoss: 20,
          bestCount: 0,
          goodCount: 1,
          inaccuracyCount: 0,
          mistakeCount: 1,
          blunderCount: 0,
          reviewedAt: savedAt,
          lineSignature: "b2e2 h9g7",
          engine: {
            tier: "high",
            baseDepth: 10,
            baseMoveTimeMs: 1500,
            revisitDepth: 12,
            revisitMoveTimeMs: 3000,
          },
          keyMoments: [{
            nodeId: "saved-0",
            moveIndex: 0,
            jumpTarget: 0,
            ply: 1,
            side: "red",
            quality: "mistake",
            swing: 240,
            winPercentLoss: 20.75881993130915,
            evalBefore: 0,
            evalAfter: -240,
            bestMove: "b0c2",
            playedMove: "b2e2",
            note: "Missed a stronger continuation. B0->C2 was stronger by 240cp.",
          }],
        },
        annotations: [
          { moveIndex: 0, evalScore: -240, bestMove: "b0c2", quality: "mistake", swing: 240, winPercentLoss: 20.75881993130915, reviewNote: "Missed a stronger continuation. B0->C2 was stronger by 240cp." },
          { moveIndex: 1, evalScore: -220, quality: "good", swing: 20, winPercentLoss: 1.5, reviewNote: "Solid choice." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("review-meta-saved-review-best-branch").waitFor({ timeout: 5000 });
  await savedMenu(page, "review-best-branch", "copy-pgn");
  const libraryReviewMeta = await page.evaluate(() => ({
    metaText: document.querySelector('[data-testid="review-meta-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    metaLabel: document.querySelector('[data-testid="review-meta-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    redAccuracyText: document.querySelector('[data-testid="review-red-accuracy-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    redAccuracyLabel: document.querySelector('[data-testid="review-red-accuracy-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    blackAccuracyText: document.querySelector('[data-testid="review-black-accuracy-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    blackAccuracyLabel: document.querySelector('[data-testid="review-black-accuracy-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    averageLossText: document.querySelector('[data-testid="review-average-loss-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    averageLossLabel: document.querySelector('[data-testid="review-average-loss-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    blunderText: document.querySelector('[data-testid="review-blunders-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    mistakeText: document.querySelector('[data-testid="review-mistakes-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    inaccuracyText: document.querySelector('[data-testid="review-inaccuracies-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    engineText: document.querySelector('[data-testid="review-engine-saved-review-best-branch"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    engineLabel: document.querySelector('[data-testid="review-engine-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    engineTitle: document.querySelector('[data-testid="review-engine-saved-review-best-branch"]')?.getAttribute("title") || "",
    loadLabel: document.querySelector('[data-testid="load-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    copyLabel: document.querySelector('[data-testid="copy-pgn-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    downloadLabel: document.querySelector('[data-testid="download-pgn-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    deleteLabel: document.querySelector('[data-testid="delete-saved-review-best-branch"]')?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !libraryReviewMeta.metaText.includes("42% accuracy") ||
    !libraryReviewMeta.metaText.includes("1.30 lost per move") ||
    !libraryReviewMeta.metaText.includes("Red 39%") ||
    !libraryReviewMeta.metaText.includes("Black 93%") ||
    !libraryReviewMeta.metaLabel.includes("Red 39%") ||
    !libraryReviewMeta.metaLabel.includes("Black 93%") ||
    !libraryReviewMeta.metaLabel.includes("1.30 lost per move") ||
    libraryReviewMeta.redAccuracyText !== "Red 39%" ||
    libraryReviewMeta.redAccuracyLabel !== "Red review accuracy 39%" ||
    libraryReviewMeta.blackAccuracyText !== "Black 93%" ||
    libraryReviewMeta.blackAccuracyLabel !== "Black review accuracy 93%" ||
    libraryReviewMeta.averageLossText !== "1.30 lost per move" ||
    libraryReviewMeta.averageLossLabel !== "Average loss per move: 1.30 pawns" ||
    libraryReviewMeta.blunderText !== "0 blunders" ||
    libraryReviewMeta.mistakeText !== "1 mistake" ||
    libraryReviewMeta.inaccuracyText !== "0 inaccuracies" ||
    !libraryReviewMeta.engineText.includes("D10/1.5s") ||
    !libraryReviewMeta.engineText.includes("revisit D12/3s") ||
    !libraryReviewMeta.engineLabel.includes("Review engine: high tier engine") ||
    !libraryReviewMeta.engineTitle.includes("base depth 10 for 1.5s") ||
    !libraryReviewMeta.metaLabel.includes("Review summary for Review best branch QA") ||
    !libraryReviewMeta.metaLabel.includes("1 mistake") ||
    !libraryReviewMeta.metaLabel.includes("Engine: high tier engine") ||
    libraryReviewMeta.loadLabel !== "Load Review best branch QA" ||
    libraryReviewMeta.copyLabel !== "Copy PGN for Review best branch QA" ||
    libraryReviewMeta.downloadLabel !== "Download PGN file for Review best branch QA" ||
    libraryReviewMeta.deleteLabel !== "Delete Review best branch QA" ||
    libraryReviewMeta.overflowX > 2
  ) {
    throw new Error(`Saved reviewed-game card is not self-describing: ${JSON.stringify(libraryReviewMeta)}`);
  }
  await page.getByTestId("load-saved-review-best-branch").click();
  await page.getByTestId("review-try-best-0").waitFor({ timeout: 5000 });
  await page.locator(".winrate-graph").focus();
  const reviewReadout = await page.evaluate(() => ({
    focus: document.querySelector('[data-testid="review-focus-card"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    focusEval: document.querySelector('[data-testid="review-focus-eval"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    focusEvalLabel: document.querySelector('[data-testid="review-focus-eval"]')?.getAttribute("aria-label") || "",
    focusEvalTitle: document.querySelector('[data-testid="review-focus-eval"]')?.getAttribute("title") || "",
    focusChance: document.querySelector('[data-testid="review-focus-chance"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    focusChanceLabel: document.querySelector('[data-testid="review-focus-chance"]')?.getAttribute("aria-label") || "",
    /** The chance figure is a loss, so it must not use the accent green; compared to the eval transition beside it. */
    focusChanceColour: getComputedStyle(document.querySelector('[data-testid="review-focus-chance"] strong')).color,
    evalTransitionColour: getComputedStyle(document.querySelector(".review-eval-transition strong")).color,
    accentColour: (() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--accent)";
      document.body.appendChild(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    })(),
    redAccuracy: document.querySelector('[data-testid="review-red-accuracy"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    redAccuracyLabel: document.querySelector('[data-testid="review-red-accuracy"]')?.getAttribute("aria-label") || "",
    blackAccuracy: document.querySelector('[data-testid="review-black-accuracy"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    blackAccuracyLabel: document.querySelector('[data-testid="review-black-accuracy"]')?.getAttribute("aria-label") || "",
    averageLoss: document.querySelector('[data-testid="review-average-loss"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    averageLossLabel: document.querySelector('[data-testid="review-average-loss"]')?.getAttribute("aria-label") || "",
    momentCount: document.querySelector('[data-testid="review-moment-count"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    momentSideFilter: document.querySelector('[data-testid="review-moment-side-filter"]')?.value || "",
    momentQualityFilter: document.querySelector('[data-testid="review-moment-quality-filter"]')?.value || "",
    momentEval: document.querySelector('[data-testid="review-moment-eval-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    momentEvalLabel: document.querySelector('[data-testid="review-moment-eval-0"]')?.getAttribute("aria-label") || "",
    momentChance: document.querySelector('[data-testid="review-moment-chance-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    momentChanceLabel: document.querySelector('[data-testid="review-moment-chance-0"]')?.getAttribute("aria-label") || "",
    best: document.querySelector('[data-testid="review-quality-best"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    good: document.querySelector('[data-testid="review-quality-good"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    inaccuracy: document.querySelector('[data-testid="review-quality-inaccuracy"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    mistake: document.querySelector('[data-testid="review-quality-mistake"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    blunder: document.querySelector('[data-testid="review-quality-blunder"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    engine: document.querySelector('[data-testid="review-engine-summary"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    engineLabel: document.querySelector('[data-testid="review-engine-summary"]')?.getAttribute("aria-label") || "",
    engineTitle: document.querySelector('[data-testid="review-engine-summary"]')?.getAttribute("title") || "",
    bestLabel: document.querySelector('[data-testid="review-quality-best"]')?.getAttribute("aria-label") || "",
    goodLabel: document.querySelector('[data-testid="review-quality-good"]')?.getAttribute("aria-label") || "",
    inaccuracyLabel: document.querySelector('[data-testid="review-quality-inaccuracy"]')?.getAttribute("aria-label") || "",
    mistakeLabel: document.querySelector('[data-testid="review-quality-mistake"]')?.getAttribute("aria-label") || "",
    blunderLabel: document.querySelector('[data-testid="review-quality-blunder"]')?.getAttribute("aria-label") || "",
    mistakeTitle: document.querySelector('[data-testid="review-quality-mistake"]')?.getAttribute("title") || "",
    rerunLabel: document.querySelector('[data-testid="rerun-review-btn"]')?.getAttribute("aria-label") || "",
    rerunTitle: document.querySelector('[data-testid="rerun-review-btn"]')?.getAttribute("title") || "",
    clearReviewLabel: document.querySelector('[data-testid="clear-review-btn"]')?.getAttribute("aria-label") || "",
    clearReviewTitle: document.querySelector('[data-testid="clear-review-btn"]')?.getAttribute("title") || "",
    bottomSummaryText: document.querySelector('[data-testid="bottom-review-summary"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    bottomSummaryLabel: document.querySelector('[data-testid="bottom-review-summary"]')?.getAttribute("aria-label") || "",
    bottomRedAccuracy: document.querySelector('[data-testid="bottom-review-red-accuracy"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    bottomRedAccuracyLabel: document.querySelector('[data-testid="bottom-review-red-accuracy"]')?.getAttribute("aria-label") || "",
    bottomBlackAccuracy: document.querySelector('[data-testid="bottom-review-black-accuracy"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    bottomBlackAccuracyLabel: document.querySelector('[data-testid="bottom-review-black-accuracy"]')?.getAttribute("aria-label") || "",
    bottomAverageLoss: document.querySelector('[data-testid="bottom-review-average-loss"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    bottomAverageLossLabel: document.querySelector('[data-testid="bottom-review-average-loss"]')?.getAttribute("aria-label") || "",
    bottomViewLabel: document.querySelector('[data-testid="view-completed-review-btn"]')?.getAttribute("aria-label") || "",
    bottomViewTitle: document.querySelector('[data-testid="view-completed-review-btn"]')?.getAttribute("title") || "",
    bottomClearLabel: document.querySelector('[data-testid="clear-review-bottom-btn"]')?.getAttribute("aria-label") || "",
    bottomClearTitle: document.querySelector('[data-testid="clear-review-bottom-btn"]')?.getAttribute("title") || "",
    graphTooltip: document.querySelector(".graph-tooltip")?.textContent?.replace(/\s+/g, " ").trim() || "",
    // The tooltip's chance figure must not be accent green either.
    tooltipChanceColour: (() => {
      const el = document.querySelector(".graph-tooltip-chance");
      return el ? getComputedStyle(el).color : "";
    })(),
    // Compared to the token: the fixture has no sibling <em> to compare with.
    tooltipSecondaryColour: (() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--text-secondary)";
      document.body.appendChild(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    })(),
    graphValueText: document.querySelector(".winrate-graph")?.getAttribute("aria-valuetext") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  reviewReadout.momentLabel = await page.getByTestId("review-moment-0").ariaSnapshot();
  if (
    !reviewReadout.focus.includes("Study focus") ||
    !reviewReadout.focus.includes("Mistake by Red, move 1") ||
    !reviewReadout.focus.includes("H8+7") ||
    !reviewReadout.focusEval.includes("0.00") ||
    !reviewReadout.focusEval.includes("-2.40") ||
    reviewReadout.focusEvalLabel !== "Red evaluation changed from 0.00 to -2.40" ||
    reviewReadout.focusEvalTitle !== "Red’s view: 0.00 → -2.40" ||
    reviewReadout.focusChance !== "Winning chances-21%" ||
    reviewReadout.focusChanceLabel !== "Red advantage indicator dropped by 21 percentage points" ||
    reviewReadout.focusChanceColour === reviewReadout.accentColour ||
    reviewReadout.focusChanceColour !== reviewReadout.evalTransitionColour ||
    reviewReadout.tooltipChanceColour === reviewReadout.accentColour ||
    reviewReadout.tooltipChanceColour !== reviewReadout.tooltipSecondaryColour ||
    reviewReadout.redAccuracy !== "Red39%2.40 lost per move" ||
    reviewReadout.redAccuracyLabel !== "Red accuracy 39%, average loss per move 2.40 pawns" ||
    reviewReadout.blackAccuracy !== "Black93%0.20 lost per move" ||
    reviewReadout.blackAccuracyLabel !== "Black accuracy 93%, average loss per move 0.20 pawns" ||
    reviewReadout.averageLoss !== "Lost per move1.30" ||
    reviewReadout.averageLossLabel !== "Average loss per move: 1.30 pawns" ||
    reviewReadout.momentCount !== "1/1" ||
    reviewReadout.momentSideFilter !== "all" ||
    reviewReadout.momentQualityFilter !== "all" ||
    !reviewReadout.momentEval.includes("0.00") ||
    !reviewReadout.momentEval.includes("-2.40") ||
    reviewReadout.momentEvalLabel !== "Red evaluation changed from 0.00 to -2.40" ||
    reviewReadout.momentChance !== "Winning chances-21%" ||
    reviewReadout.momentChanceLabel !== "Red advantage indicator dropped by 21 percentage points" ||
    !reviewReadout.momentLabel.includes("Red advantage indicator dropped by 21 percentage points") ||
    !reviewReadout.momentLabel.includes("Red evaluation changed from 0.00 to -2.40") ||
    reviewReadout.best !== "Best0" ||
    reviewReadout.good !== "Good1" ||
    reviewReadout.inaccuracy !== "Inaccuracy0" ||
    reviewReadout.mistake !== "Mistake1" ||
    reviewReadout.blunder !== "Blunder0" ||
    !reviewReadout.engine.includes("D10/1.5s") ||
    !reviewReadout.engine.includes("revisit D12/3s") ||
    !reviewReadout.engineLabel.includes("Review engine: high tier engine") ||
    !reviewReadout.engineTitle.includes("base depth 10 for 1.5s") ||
    reviewReadout.bestLabel !== "0 best moves" ||
    reviewReadout.goodLabel !== "1 good move" ||
    reviewReadout.inaccuracyLabel !== "0 inaccuracies" ||
    reviewReadout.mistakeLabel !== "1 mistake" ||
    reviewReadout.blunderLabel !== "0 blunders" ||
    reviewReadout.mistakeTitle !== "1 mistake" ||
    reviewReadout.rerunLabel !== "Re-run game review" ||
    reviewReadout.rerunTitle !== "Start engine analysis to review this line" ||
    reviewReadout.clearReviewLabel !== "Clear completed game review" ||
    reviewReadout.clearReviewTitle !== "Clear completed game review" ||
    // 42, not the plain mean 66: the game figure is weighted by volatility (utils/accuracyAggregate).
    !reviewReadout.bottomSummaryText.includes("42% accuracy") ||
    !reviewReadout.bottomSummaryText.includes("1.30 lost per move") ||
    !reviewReadout.bottomSummaryText.includes("Red 39%") ||
    !reviewReadout.bottomSummaryText.includes("Black 93%") ||
    !reviewReadout.bottomSummaryText.includes("0 blunders") ||
    !reviewReadout.bottomSummaryText.includes("1 mistake") ||
    !reviewReadout.bottomSummaryText.includes("0 inaccuracies") ||
    !reviewReadout.bottomSummaryLabel.includes("Review summary: 42% accuracy") ||
    !reviewReadout.bottomSummaryLabel.includes("average loss per move 1.30 pawns") ||
    !reviewReadout.bottomSummaryLabel.includes("Red 39% accuracy") ||
    !reviewReadout.bottomSummaryLabel.includes("Black 93% accuracy") ||
    reviewReadout.bottomRedAccuracy !== "Red 39%" ||
    reviewReadout.bottomRedAccuracyLabel !== "Red accuracy 39%" ||
    reviewReadout.bottomBlackAccuracy !== "Black 93%" ||
    reviewReadout.bottomBlackAccuracyLabel !== "Black accuracy 93%" ||
    reviewReadout.bottomAverageLoss !== "1.30 lost per move" ||
    reviewReadout.bottomAverageLossLabel !== "Average loss per move: 1.30 pawns" ||
    !reviewReadout.bottomSummaryLabel.includes("1 mistake") ||
    !reviewReadout.bottomSummaryLabel.includes("Engine: high tier engine") ||
    reviewReadout.bottomViewLabel !== "View completed game review" ||
    reviewReadout.bottomViewTitle !== "Open completed game review" ||
    reviewReadout.bottomClearLabel !== "Clear completed game review" ||
    reviewReadout.bottomClearTitle !== "Clear completed game review" ||
    !reviewReadout.graphTooltip.includes("Chance -1.5%") ||
    !reviewReadout.graphValueText.includes("Black advantage indicator dropped by 1.5 percentage points") ||
    reviewReadout.overflowX > 2
  ) {
    throw new Error(`Completed review readout did not expose quality breakdown and study focus: ${JSON.stringify(reviewReadout)}`);
  }
  await page.getByTestId("review-moment-side-filter").selectOption("black");
  await page.waitForFunction(() => document.querySelector('[data-testid="review-moment-count"]')?.textContent?.trim() === "0/1", null, { timeout: 5000 });
  const blackFilteredMoments = await page.evaluate(() => ({
    count: document.querySelector('[data-testid="review-moment-count"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    cardCount: document.querySelectorAll(".review-moment-card").length,
    emptyText: document.querySelector(".review-panel .empty-state")?.textContent?.replace(/\s+/g, " ").trim() || "",
    sideFilter: document.querySelector('[data-testid="review-moment-side-filter"]')?.value || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    blackFilteredMoments.count !== "0/1" ||
    blackFilteredMoments.cardCount !== 0 ||
    !blackFilteredMoments.emptyText.includes("No moments match these filters.") ||
    blackFilteredMoments.sideFilter !== "black" ||
    blackFilteredMoments.overflowX > 2
  ) {
    throw new Error(`Review side filter did not narrow key moments: ${JSON.stringify(blackFilteredMoments)}`);
  }

  await page.getByTestId("review-moment-side-filter").selectOption("all");
  await page.getByTestId("review-moment-quality-filter").selectOption("mistake");
  await page.waitForFunction(() => document.querySelector('[data-testid="review-moment-count"]')?.textContent?.trim() === "1/1", null, { timeout: 5000 });
  const mistakeFilteredMoments = await page.evaluate(() => ({
    count: document.querySelector('[data-testid="review-moment-count"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    cardCount: document.querySelectorAll(".review-moment-card").length,
    qualityFilter: document.querySelector('[data-testid="review-moment-quality-filter"]')?.value || "",
    firstMoment: document.querySelector('[data-testid="review-moment-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    mistakeFilteredMoments.count !== "1/1" ||
    mistakeFilteredMoments.cardCount !== 1 ||
    mistakeFilteredMoments.qualityFilter !== "mistake" ||
    !mistakeFilteredMoments.firstMoment.includes("Mistake") ||
    mistakeFilteredMoments.overflowX > 2
  ) {
    throw new Error(`Review severity filter did not keep the matching key moment: ${JSON.stringify(mistakeFilteredMoments)}`);
  }

  await page.getByTestId("review-moment-quality-filter").selectOption("blunder");
  await page.waitForFunction(() => document.querySelector('[data-testid="review-moment-count"]')?.textContent?.trim() === "0/1", null, { timeout: 5000 });
  const blunderFilteredMoments = await page.evaluate(() => ({
    count: document.querySelector('[data-testid="review-moment-count"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    cardCount: document.querySelectorAll(".review-moment-card").length,
    emptyText: document.querySelector(".review-panel .empty-state")?.textContent?.replace(/\s+/g, " ").trim() || "",
    qualityFilter: document.querySelector('[data-testid="review-moment-quality-filter"]')?.value || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    blunderFilteredMoments.count !== "0/1" ||
    blunderFilteredMoments.cardCount !== 0 ||
    !blunderFilteredMoments.emptyText.includes("No moments match these filters.") ||
    blunderFilteredMoments.qualityFilter !== "blunder" ||
    blunderFilteredMoments.overflowX > 2
  ) {
    throw new Error(`Review severity filter did not empty unmatched key moments: ${JSON.stringify(blunderFilteredMoments)}`);
  }

  await page.getByTestId("review-moment-quality-filter").selectOption("all");
  await page.waitForSelector('[data-testid="review-try-best-0"]', { timeout: 5000 });
  await page.getByTestId("save-game-btn").click();
  await page.getByTestId("save-game-btn").getByText("Saved").waitFor({ timeout: 5000 });
  const resavedReview = await page.evaluate(() => {
    const games = JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]");
    const copy = games.find((game) => game.id !== "review-best-branch" && game.review);
    return {
      count: games.length,
      annotationChance: copy?.review?.annotations?.[0]?.winPercentLoss,
      keyMomentChance: copy?.review?.summary?.keyMoments?.[0]?.winPercentLoss,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    resavedReview.count !== 2 ||
    typeof resavedReview.annotationChance !== "number" ||
    typeof resavedReview.keyMomentChance !== "number" ||
    Math.abs(resavedReview.annotationChance - 20.75881993130915) > 0.001 ||
    Math.abs(resavedReview.keyMomentChance - 20.75881993130915) > 0.001 ||
    resavedReview.overflowX > 2
  ) {
    throw new Error(`Loaded review chance loss was not preserved when re-saving: ${JSON.stringify(resavedReview)}`);
  }

  await page.getByTestId("review-practice-0").click();
  // The workspace pill shows this state visibly (the board-stage kicker is always hidden).
  await page.waitForFunction(
    () => [...document.querySelectorAll(".top-mode-pills button")]
      .find((button) => button.textContent?.trim() === "Play")?.getAttribute("aria-pressed") === "true",
    null,
    { timeout: 5000 },
  );
  const practiceState = await page.evaluate(() => ({
    workspace: [...document.querySelectorAll(".top-mode-pills button")]
      .find((button) => button.textContent?.trim() === "Play")?.getAttribute("aria-pressed") || "",
    stage: [...document.querySelectorAll(".top-mode-pills button")]
      .find((button) => button.textContent?.trim() === "Analysis")?.getAttribute("aria-pressed") || "",
    mode: document.querySelector(".game-mode-badge")?.textContent?.trim() || "",
    plies: (document.querySelector(".wc-scrubber")?.getAttribute("aria-valuetext")?.replace("No moves", "0 of 0").match(/\d+/g) || []).join(" / ") || "",
    reviewVisible: Boolean(document.querySelector(".review-panel")),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    practiceState.workspace !== "true" ||
    practiceState.stage !== "false" ||
    !practiceState.mode.includes("Red") ||
    practiceState.plies !== "0 / 0" ||
    practiceState.reviewVisible ||
    practiceState.overflowX > 2
  ) {
    throw new Error(`Review practice did not start before the mistake with Red to move: ${JSON.stringify(practiceState)}`);
  }

  // Reload the fixture: the practice route clears the review and starts a new game.
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-review-best-branch").click();
  await page.getByTestId("review-try-best-0").waitFor({ timeout: 5000 });
  await page.getByTestId("review-try-best-0").click();
  await page.getByTestId("move-tree-active").waitFor({ timeout: 5000 });
  const state = await page.evaluate(() => ({
    active: window.mtreeText(document.querySelector('[data-testid="move-tree-active"]')).trim(),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    selectedTab: document.querySelector('[data-testid="analysis-tab-tree"]')?.getAttribute("aria-selected") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
    // The review and its quality dots survive trying the engine's move.
    summaryKept: Boolean(document.querySelector('[data-testid="bottom-review-summary"]')),
    mistakeDotKept: Boolean(document.querySelector(".mtree-chip.quality-mistake")),
  }));
  if (!state.active.includes("b0c2") || !state.variations.includes("b2e2") || state.selectedTab !== "true" || state.overflowX > 2) {
    throw new Error(`Review best-move action did not create a visible study branch: ${JSON.stringify(state)}`);
  }
  if (!state.summaryKept || !state.mistakeDotKept) {
    throw new Error(`Trying the engine's move threw the finished review away: ${JSON.stringify(state)}`);
  }
}

/**
 * Learn from mistakes: the drill starts before the ply-3 mistake (b0c2; engine h0g2) with arrows
 * hidden, accepts the engine move without a search, grades other moves with the real engine,
 * ends with a count, and keeps the review.
 */
async function assertLearnFromMistakesAsksAndGrades(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const moves = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9"];
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-drill",
      savedAt: 1710000009000,
      gameMode: "PvP",
      moves,
      result: "ongoing",
      label: "Drill QA",
      review: {
        summary: {
          totalMoves: 6, accuracy: 80, averageCentipawnLoss: 40, redAccuracy: 70, blackAccuracy: 90,
          bestCount: 4, goodCount: 1, inaccuracyCount: 0, mistakeCount: 1, blunderCount: 0,
          reviewedAt: 1710000009000, lineSignature: moves.join(" "),
          keyMoments: [{
            nodeId: "n3", moveIndex: 2, jumpTarget: 2, ply: 3, side: "red", quality: "mistake",
            swing: 240, winPercentLoss: 20.7, evalBefore: 0, evalAfter: -240,
            bestMove: "h0g2", playedMove: "b0c2", note: "Missed a stronger continuation.",
          }],
        },
        annotations: [
          { moveIndex: 0, evalScore: 0, quality: "best", swing: 0, winPercentLoss: 0, reviewNote: "Engine-approved move." },
          { moveIndex: 1, evalScore: 0, quality: "best", swing: 0, winPercentLoss: 0, reviewNote: "Engine-approved move." },
          { moveIndex: 2, evalScore: -240, bestMove: "h0g2", quality: "mistake", swing: 240, winPercentLoss: 20.7, reviewNote: "Missed a stronger continuation." },
          { moveIndex: 3, evalScore: -240, quality: "best", swing: 0, winPercentLoss: 0, reviewNote: "Engine-approved move." },
          { moveIndex: 4, evalScore: -230, quality: "good", swing: 10, winPercentLoss: 0.5, reviewNote: "Solid choice." },
          { moveIndex: 5, evalScore: -230, quality: "best", swing: 0, winPercentLoss: 0, reviewNote: "Engine-approved move." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await startLayoutAnalysis(page);
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-drill").click();
  await page.getByTestId("learn-from-mistakes-btn").waitFor({ timeout: 5000 });
  // The drill needs the live analysis to grade a move of its own; wait for
  // the engine so the second half of this check is not a wait on the boot.
  await page.waitForFunction(() => document.body.innerText.includes("Engine ready"), null, { timeout: 90000 });
  await page.getByTestId("learn-from-mistakes-btn").click();
  await page.getByTestId("mistake-drill").waitFor({ timeout: 5000 });
  await page.waitForTimeout(1500);

  const read = () => page.evaluate(() => ({
    verdict: document.querySelector('[data-testid="mistake-drill"]')?.getAttribute("data-verdict") ?? null,
    text: document.querySelector('[data-testid="mistake-drill"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    plies: document.querySelector(".wc-meta strong")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    engineArrows: document.querySelectorAll(".board-arrow-engine, .board-arrow-engine-focus, .board-arrow-book").length,
    summary: Boolean(document.querySelector('[data-testid="bottom-review-summary"]')),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));

  const asked = await read();
  if (asked.verdict !== "asking" || asked.plies !== "2 / 6" || !/Red to move/.test(asked.text) || asked.engineArrows !== 0 || asked.overflowX > 2) {
    throw new Error(`The drill did not ask the question from the position before the mistake: ${JSON.stringify(asked)}`);
  }

  // The engine's move is known without a search.
  await page.getByLabel("h0, red horse").click();
  await page.getByLabel("g2, empty, legal move").click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="mistake-drill"]')?.getAttribute("data-verdict") === "best",
    null, { timeout: 5000 },
  );
  const found = await read();
  if (!/engine's move/.test(found.text) || !found.summary) {
    throw new Error(`The engine's move was not recognised as the answer: ${JSON.stringify(found)}`);
  }
  await page.getByTestId("drill-next-btn").click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="mistake-drill"]')?.getAttribute("data-verdict") === "finished",
    null, { timeout: 5000 },
  );
  const finished = await read();
  if (!/Done: 1 of 1 found/.test(finished.text)) {
    throw new Error(`The drill did not count the answer it was given: ${JSON.stringify(finished)}`);
  }
  await page.getByTestId("drill-close-btn").click();

  // A move that is neither the game's nor the engine's is graded by the real engine.
  await page.getByTestId("learn-from-mistakes-btn").click();
  await page.getByTestId("mistake-drill").waitFor({ timeout: 5000 });
  await page.waitForTimeout(800);
  await page.getByLabel("i0, red chariot").click();
  await page.getByLabel("i1, empty, legal move").click();
  await page.waitForFunction(
    () => ["good", "wrong"].includes(document.querySelector('[data-testid="mistake-drill"]')?.getAttribute("data-verdict") ?? ""),
    null, { timeout: 30000 },
  );
  const graded = await read();
  if (!/advantage change/i.test(graded.text) || !graded.summary) {
    throw new Error(`A move of the reader's own was not graded against the review: ${JSON.stringify(graded)}`);
  }
  await page.getByTestId("drill-stop-btn").click();
  if (await page.getByTestId("mistake-drill").count()) {
    throw new Error("Stop did not end the drill");
  }
}

async function assertLastMoveArrowUsesPracticalReviewQuality(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "decisive-arrow-quality",
      savedAt: 1710000006000,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7", "b0c2"],
      result: "ongoing",
      label: "Decisive arrow quality QA",
      review: {
        summary: {
          totalMoves: 3,
          accuracy: 82,
          averageCentipawnLoss: 123,
          redAccuracy: 75,
          blackAccuracy: 95,
          redAverageCentipawnLoss: 175,
          blackAverageCentipawnLoss: 0,
          bestCount: 1,
          goodCount: 1,
          inaccuracyCount: 1,
          mistakeCount: 0,
          blunderCount: 0,
          reviewedAt: 1710000006000,
          lineSignature: "b2e2 h9g7 b0c2",
          keyMoments: [{
            nodeId: "saved-2",
            moveIndex: 2,
            jumpTarget: 2,
            ply: 3,
            side: "red",
            quality: "inaccuracy",
            swing: 350,
            winPercentLoss: 5.9,
            evalBefore: 1000,
            evalAfter: 650,
            bestMove: "h0g2",
            playedMove: "b0c2",
            note: "Still winning, but H0->G2 kept more of the advantage (350cp).",
          }],
        },
        annotations: [
          { moveIndex: 0, evalScore: 20, quality: "good", swing: 20, reviewNote: "Solid choice." },
          { moveIndex: 1, evalScore: 1000, quality: "best", swing: 0, reviewNote: "Engine-approved move." },
          { moveIndex: 2, evalScore: 650, bestMove: "h0g2", quality: "inaccuracy", swing: 350, winPercentLoss: 5.9, reviewNote: "Still winning, but H0->G2 kept more of the advantage (350cp)." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-decisive-arrow-quality").click();
  await page.getByTestId("review-moment-2").waitFor({ timeout: 5000 });
  await page.waitForFunction(() => {
    const arrow = document.querySelector('.board-arrow-last[data-from="1:0"][data-to="2:2"] path');
    return arrow?.getAttribute("stroke") === "#facc15";
  }, null, { timeout: 5000 });

  const state = await page.evaluate(() => ({
    arrowStroke: document.querySelector('.board-arrow-last[data-from="1:0"][data-to="2:2"] path')?.getAttribute("stroke") || "",
    reviewMoment: document.querySelector('[data-testid="review-moment-2"]')?.textContent || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    state.arrowStroke !== "#facc15" ||
    !state.reviewMoment.includes("Inaccuracy") ||
    state.overflowX > 2
  ) {
    throw new Error(`Last-move arrow did not follow practical review quality: ${JSON.stringify(state)}`);
  }
}

async function assertRunningReviewCancelsOnLineChange(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-review-hangs" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2');
    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
    await page.getByTestId("analysis-tab-review").click();
    // Live analysis and the review send identical commands, so reset the counter here.
    await page.evaluate(() => { window.__reviewPositionCounts = {}; });
    await page.evaluate(() => { window.__engineCommands.length = 0; });
    await page.getByTestId("start-review-btn").click();
    await page.getByTestId("cancel-review-bottom-btn").waitFor({ timeout: 5000 });
    // The review's search must keep running: this engine never answers `go`, so a live review
// shows `go` after its last `stop`.
    await page.waitForTimeout(400);
    const reviewCommands = await page.evaluate(() => window.__engineCommands.slice());
    const lastGo = reviewCommands.lastIndexOf(reviewCommands.filter((command) => /^go\b/.test(command)).pop() ?? "");
    const stopAfterGo = reviewCommands.slice(lastGo + 1).some((command) => command === "stop");
    if (lastGo === -1 || stopAfterGo) {
      throw new Error(`The review's search was stopped by something other than the line changing: ${JSON.stringify(reviewCommands)}`);
    }

    await page.getByLabel("h9, black horse").click();
    await page.getByLabel("g7, empty, legal move").click();
    await page.waitForFunction(() => {
      return !document.querySelector('[data-testid="cancel-review-bottom-btn"]') &&
        Boolean(document.querySelector('[data-testid="start-review-bottom-btn"]'));
    }, null, { timeout: 5000 });

    const state = await page.evaluate(() => ({
      moveMeta: document.querySelector(".wc-meta strong")?.textContent?.replace(/\s+/g, " ").trim() || "",
      lastMoveArrow: Boolean(document.querySelector('.board-arrow-last[data-from="7:9"][data-to="6:7"]')),
      cancelExists: Boolean(document.querySelector('[data-testid="cancel-review-bottom-btn"]')),
      restartExists: Boolean(document.querySelector('[data-testid="start-review-bottom-btn"]')),
      reviewPanelText: document.querySelector(".review-panel")?.textContent?.replace(/\s+/g, " ").trim() || "",
      stopSent: (window.__engineCommands || []).includes("stop"),
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    if (
      state.moveMeta !== "2 / 2" ||
      !state.lastMoveArrow ||
      state.cancelExists ||
      !state.restartExists ||
      !state.reviewPanelText.includes("Run Review") ||
      !state.stopSent ||
      state.overflowX > 2
    ) {
      throw new Error(`Running review did not cancel after the reviewed line changed: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

/** Hiding the tab does not stop a running review (no `stop` sent; this engine never answers `go`). */
async function assertARunningReviewSurvivesAHiddenTab(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-review-hangs" });
    await page.addInitScript(() => {
      let qaDocumentHidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => qaDocumentHidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (qaDocumentHidden ? "hidden" : "visible") });
      window.__webXiangqiSetHiddenForQa = (hidden) => {
        qaDocumentHidden = Boolean(hidden);
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2');
    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
    await page.getByTestId("analysis-tab-review").click();
    await page.getByTestId("start-review-btn").click();
    await page.getByTestId("cancel-review-bottom-btn").waitFor({ timeout: 5000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.__engineCommands.length = 0; });

    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(true));
    await page.waitForTimeout(600);
    const hidden = await page.evaluate(() => ({
      commands: window.__engineCommands.slice(),
      stillRunning: Boolean(document.querySelector('[data-testid="cancel-review-bottom-btn"]')),
    }));
    if (hidden.commands.includes("stop") || !hidden.stillRunning) {
      throw new Error(`Hiding the tab interfered with the running review: ${JSON.stringify(hidden)}`);
    }
    await page.evaluate(() => window.__webXiangqiSetHiddenForQa(false));
    await page.waitForTimeout(400);
    const back = await page.evaluate(() => ({
      commands: window.__engineCommands.slice(),
      stillRunning: Boolean(document.querySelector('[data-testid="cancel-review-bottom-btn"]')),
    }));
    if (back.commands.includes("stop") || !back.stillRunning) {
      throw new Error(`Coming back to the tab interfered with the running review: ${JSON.stringify(back)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertReviewMomentFiltersResetOnLoad(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.evaluate(() => {
      const moves = ["b2e2", "h9g7"];
      localStorage.setItem("xiangqi:library:v1", JSON.stringify([
        {
          id: "qa-review-filter-a",
          savedAt: 1710000001000,
          gameMode: "PvP",
          moves,
          result: "ongoing",
          label: "Filter Reset Mistake QA",
          review: {
            summary: {
              totalMoves: 2,
              accuracy: 66,
              redAccuracy: 39,
              blackAccuracy: 93,
              bestCount: 0,
              goodCount: 1,
              inaccuracyCount: 0,
              mistakeCount: 1,
              blunderCount: 0,
              reviewedAt: 1710000001000,
              lineSignature: "b2e2 h9g7",
              keyMoments: [{
                nodeId: "saved-0",
                moveIndex: 0,
                jumpTarget: 0,
                ply: 1,
                side: "red",
                quality: "mistake",
                swing: 240,
                winPercentLoss: 20.75881993130915,
                evalBefore: 0,
                evalAfter: -240,
                bestMove: "b0c2",
                playedMove: "b2e2",
                note: "Red missed a stronger continuation. B0->C2 was stronger by 240cp.",
              }],
            },
            annotations: [
              { moveIndex: 0, evalScore: -240, bestMove: "b0c2", quality: "mistake", swing: 240, winPercentLoss: 20.75881993130915, reviewNote: "Red missed a stronger continuation. B0->C2 was stronger by 240cp." },
              { moveIndex: 1, evalScore: -220, quality: "good", swing: 20, winPercentLoss: 1.5, reviewNote: "Solid choice." },
            ],
          },
        },
        {
          id: "qa-review-filter-b",
          savedAt: 1710000002000,
          gameMode: "PvP",
          moves,
          result: "ongoing",
          label: "Filter Reset Blunder QA",
          review: {
            summary: {
              totalMoves: 2,
              accuracy: 51,
              redAccuracy: 81,
              blackAccuracy: 22,
              bestCount: 0,
              goodCount: 1,
              inaccuracyCount: 0,
              mistakeCount: 0,
              blunderCount: 1,
              reviewedAt: 1710000002000,
              lineSignature: "b2e2 h9g7",
              keyMoments: [{
                nodeId: "saved-1",
                moveIndex: 1,
                jumpTarget: 1,
                ply: 2,
                side: "black",
                quality: "blunder",
                swing: 520,
                winPercentLoss: 35,
                evalBefore: -240,
                evalAfter: 260,
                bestMove: "b9c7",
                playedMove: "h9g7",
                note: "Black missed a defensive resource. B9->C7 was stronger by 520cp.",
              }],
            },
            annotations: [
              { moveIndex: 0, evalScore: -240, quality: "good", swing: 20, winPercentLoss: 1.5, reviewNote: "Solid choice." },
              { moveIndex: 1, evalScore: 260, bestMove: "b9c7", quality: "blunder", swing: 520, winPercentLoss: 35, reviewNote: "Black missed a defensive resource. B9->C7 was stronger by 520cp." },
            ],
          },
        },
      ]));
    });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    await page.locator('button[aria-label="Open game library"]').click();
    await page.getByTestId("load-saved-qa-review-filter-a").click();
    await page.getByTestId("review-moment-quality-filter").selectOption("mistake");
    await page.waitForFunction(() => {
      return document.querySelector('[data-testid="review-moment-quality-filter"]')?.value === "mistake" &&
        document.querySelector('[data-testid="review-moment-count"]')?.textContent?.trim() === "1/1";
    }, null, { timeout: 5000 });

    await page.locator('button[aria-label="Open game library"]').click();
    await page.getByTestId("load-saved-qa-review-filter-b").click();
    await page.waitForFunction(() => {
      return document.querySelector('[data-testid="review-moment-side-filter"]')?.value === "all" &&
        document.querySelector('[data-testid="review-moment-quality-filter"]')?.value === "all" &&
        document.querySelector('[data-testid="review-moment-count"]')?.textContent?.trim() === "1/1";
    }, null, { timeout: 5000 });

    const state = await page.evaluate(() => ({
      count: document.querySelector('[data-testid="review-moment-count"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      sideFilter: document.querySelector('[data-testid="review-moment-side-filter"]')?.value || "",
      qualityFilter: document.querySelector('[data-testid="review-moment-quality-filter"]')?.value || "",
      momentText: document.querySelector('[data-testid="review-moment-1"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      momentEvalText: document.querySelector('[data-testid="review-moment-eval-1"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      momentEvalLabel: document.querySelector('[data-testid="review-moment-eval-1"]')?.getAttribute("aria-label") || "",
      momentEvalTitle: document.querySelector('[data-testid="review-moment-eval-1"]')?.getAttribute("title") || "",
      focusText: document.querySelector('[data-testid="review-focus-card"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      focusEvalText: document.querySelector('[data-testid="review-focus-eval"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      focusEvalLabel: document.querySelector('[data-testid="review-focus-eval"]')?.getAttribute("aria-label") || "",
      focusEvalTitle: document.querySelector('[data-testid="review-focus-eval"]')?.getAttribute("title") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));
    state.momentLabel = await page.getByTestId("review-moment-1").ariaSnapshot();
    if (
      state.count !== "1/1" ||
      state.sideFilter !== "all" ||
      state.qualityFilter !== "all" ||
      !state.momentText.includes("Blunder") ||
      !state.momentText.includes("H8+7") ||
      !state.momentText.includes("Black’s view") ||
      !state.momentEvalText.includes("Black’s view") ||
      !state.momentEvalText.includes("+2.40") ||
      !state.momentEvalText.includes("-2.60") ||
      state.momentEvalLabel !== "Black evaluation changed from +2.40 to -2.60" ||
      state.momentEvalTitle !== "Black’s view: +2.40 → -2.60" ||
      !state.momentLabel.includes("Black evaluation changed from +2.40 to -2.60") ||
      !state.focusText.includes("Blunder by Black, move 1") ||
      !state.focusEvalText.includes("Black’s view") ||
      state.focusEvalLabel !== "Black evaluation changed from +2.40 to -2.60" ||
      state.focusEvalTitle !== "Black’s view: +2.40 → -2.60" ||
      state.overflowX > 2
    ) {
      throw new Error(`Review filters did not reset after loading another review: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

// A review searches each position once, to the same depth on every device (docs/grading.md), so
// even an eight-core machine no longer revisits a decision point to replace its best move (the
// fake engine would answer a second root search with H8+7). The suggestion is the one search's
// best move, and its line is written in the reader's notation.
async function assertReviewSuggestsTheBestMoveOfItsOneSearch(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-review-revisit" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7');
    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
    await page.getByTestId("analysis-tab-review").click();
    // Live analysis and the review send identical commands, so reset the counter here.
    await page.evaluate(() => { window.__reviewPositionCounts = {}; });
    await page.getByTestId("start-review-btn").click();
    await page.getByTestId("review-try-best-0").waitFor({ timeout: 10000 });

    const state = await page.evaluate(() => {
      // The root search is the position command with no moves appended.
      const rootSearches = Object.entries(window.__reviewPositionCounts || {})
        .filter(([position]) => !position.includes(" moves "))
        .reduce((sum, [, count]) => sum + Number(count || 0), 0);
      return {
        tryBestText: document.querySelector('[data-testid="review-try-best-0"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
        tryBestLabel: document.querySelector('[data-testid="review-try-best-0"]')?.getAttribute("aria-label") || "",
        focusText: document.querySelector('[data-testid="review-focus-card"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
        rootSearches,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      !state.tryBestText.includes("C2=5") ||
      state.tryBestText.includes("H8+7") ||
      !state.tryBestLabel.includes("C2=5") ||
      !state.focusText.includes("C2=5") ||
      state.rootSearches !== 1 ||
      state.overflowX > 2
    ) {
      throw new Error(`The review did not suggest the best move of its one search at the decision point: ${JSON.stringify(state)}`);
    }

    // The recommendation's follow-up line, in the user's notation (each move read in sequence).
    const line = await page.evaluate(
      () => document.querySelector('[data-testid="review-focus-best-line"]')?.textContent?.replace(/\s+/g, " ").trim() || ""
    );
    if (!line.startsWith("C2=5") || line.split(" ").length < 3 || /[a-i][0-9][a-i][0-9]/.test(line)) {
      throw new Error(
        `The review did not show the engine's line in the reader's notation: ${JSON.stringify({ line })}`
      );
    }
  } finally {
    await context.close();
  }
}

async function assertReviewRevisitIgnoresGoodScoreSwings(browser) {
  const { context, page } = await newIsolatedPage(browser);
  try {
    await installFakePikafish(page, { variant: "fake-review-good-swing" });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await startLayoutAnalysis(page);

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7');
    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
    await page.getByTestId("analysis-tab-review").click();
    // Live analysis and the review send identical commands, so reset the counter here.
    await page.evaluate(() => { window.__reviewPositionCounts = {}; });
    await page.getByTestId("start-review-btn").click();
    await page.getByTestId("rerun-review-btn").waitFor({ timeout: 10000 });

    const state = await page.evaluate(() => {
      // See the note in the revisit check: the root is the position command
      // with no move list after it.
      const rootSearches = Object.entries(window.__reviewPositionCounts || {})
        .filter(([position]) => !position.includes(" moves "))
        .reduce((sum, [, count]) => sum + Number(count || 0), 0);
      return {
        focusText: document.querySelector('[data-testid="review-focus-card"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
        tryBestCount: document.querySelectorAll('[data-testid^="review-try-best-"]').length,
        rootSearches,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });

    if (
      !state.focusText.includes("Clean main line") ||
      state.tryBestCount !== 0 ||
      state.rootSearches !== 1 ||
      state.overflowX > 2
    ) {
      throw new Error(`Review revisit spent deep search on a good score swing: ${JSON.stringify(state)}`);
    }
  } finally {
    await context.close();
  }
}

async function assertCompletedReviewRerunRespectsEngineState(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.evaluate(() => {
    const savedAt = 1710000006000;
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "review-rerun-state",
      savedAt,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7"],
      result: "ongoing",
      label: "Review rerun QA",
      review: {
        summary: {
          totalMoves: 2,
          accuracy: 76,
          bestCount: 1,
          goodCount: 1,
          inaccuracyCount: 0,
          mistakeCount: 0,
          blunderCount: 0,
          reviewedAt: savedAt,
          lineSignature: "b2e2 h9g7",
          keyMoments: [],
        },
        annotations: [
          { moveIndex: 0, evalScore: 35, quality: "best", swing: 20, reviewNote: "Best move." },
          { moveIndex: 1, evalScore: 20, quality: "good", swing: 15, reviewNote: "Solid choice." },
        ],
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await startLayoutAnalysis(page);

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-review-rerun-state").click();
  await page.getByTestId("rerun-review-btn").waitFor({ timeout: 5000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="rerun-review-btn"]');
    return button && !button.disabled;
  }, null, { timeout: 30000 });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="rerun-review-btn"]');
    return button && button.title.startsWith("Start engine analysis");
  }, null, { timeout: 5000 });

  const state = await page.evaluate(() => {
    const rerun = document.querySelector('[data-testid="rerun-review-btn"]');
    const play = [...document.querySelectorAll(".top-mode-pills button")]
      .find((button) => button.textContent?.trim() === "Play");
    return {
      disabled: Boolean(rerun?.disabled),
      title: rerun?.getAttribute("title") || "",
      playPressed: play?.getAttribute("aria-pressed") || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    // Play has the engine off; Re-run still works there, because it starts the engine first.
    state.disabled ||
    state.title !== "Start engine analysis to review this line" ||
    state.playPressed !== "true" ||
    state.overflowX > 2
  ) {
    throw new Error(`Completed review rerun did not reflect engine availability: ${JSON.stringify(state)}`);
  }
}

async function assertMoveLineImportErrorAccessibility(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId("new-game-tab-import").click();
  const input = page.getByTestId("uci-line-input");
  await input.fill("this is not a move");
  await page.getByTestId("import-uci-line-btn").click();

  const error = page.locator("#new-game-line-error");
  await error.waitFor({ timeout: 5000 });
  const errorText = await error.textContent();
  // The box takes three notations now, so the message names all three rather
  // than only coordinates.
  if (!String(errorText || "").includes("No moves found")) {
    throw new Error(`Invalid import did not show a helpful error: ${String(errorText || "").trim()}`);
  }

  const role = await error.getAttribute("role");
  const invalid = await input.getAttribute("aria-invalid");
  const describedBy = await input.getAttribute("aria-describedby");
  if (role !== "alert" || invalid !== "true" || !String(describedBy).split(/\s+/).includes("new-game-line-error")) {
    throw new Error(`Invalid import was not announced accessibly: role=${role} invalid=${invalid} describedBy=${describedBy}`);
  }

  await input.fill(Array.from({ length: 1025 }, () => "b2e2").join(" "));
  await page.getByTestId("import-uci-line-btn").click();
  await error.getByText("Study is too large").waitFor({ timeout: 5000 });
  const oversizedState = await page.evaluate(() => ({
    errorText: document.querySelector("#new-game-line-error")?.textContent?.trim() || "",
    invalid: document.querySelector('[data-testid="uci-line-input"]')?.getAttribute("aria-invalid") || "",
    moveRows: document.querySelectorAll(".mtree-row").length,
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !oversizedState.errorText.includes("1024 moves per line and 8192 across all variations") ||
    oversizedState.invalid !== "true" ||
    oversizedState.moveRows !== 0 ||
    oversizedState.overflowX > 2
  ) {
    throw new Error(`Oversized import did not fail cleanly: ${JSON.stringify(oversizedState)}`);
  }
}

async function assertRootMoveVariationsVisible(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const activeRowText = await page.locator(".mtree-row").first().evaluate((el) => window.mtreeText(el));
  const variationText = await mtreeTexts(page, ".mtree-variation");
  const combinedVariationText = variationText.join(" ");
  if (!String(activeRowText || "").includes("b0c2")) {
    throw new Error(`Root variation setup did not keep the second first move active: ${String(activeRowText || "").trim()}`);
  }
  if (!combinedVariationText.includes("b2e2")) {
    throw new Error(`Alternate root move was hidden from the move tree: ${combinedVariationText}`);
  }
}

/**
 * Replaying an existing move keeps its stored evaluation. Uses PGN `[%eval]` so no engine
 * re-evaluates and hides a loss. No NAGs: a stored quality would mask the evaluation.
 */
async function assertReplayingAMoveKeepsItsEvaluation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(600);

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill(
    '[Variant "Xiangqi"]\n\n1. b2e2 {[%eval 0.30]} h9g7 {[%eval -0.20]} 2. b0c2 {[%eval 0.45]} *'
  );
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);

  const graded = () => page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll("[data-node-id]")]
      .map((chip) => [chip.getAttribute("data-node-id"), !/quality-pending/.test(String(chip.className))]))
  );

  const before = await graded();
  if (!before.n3) {
    throw new Error(`An imported [%eval] did not reach the move: ${JSON.stringify(before)}`);
  }

  // Step back one, then play the same move again. The move is already in the
  // tree, so this is the branch that has to carry the evaluation forward.
  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.waitForTimeout(300);
  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;
  await page.click(square(1, 0));
  await page.waitForSelector(`${square(2, 2)}[aria-label*="legal"]`, { timeout: 5000 });
  await page.click(square(2, 2));
  await page.waitForTimeout(500);

  const after = await graded();
  if (!after.n3) {
    throw new Error(
      "Replaying a move threw away the evaluation it already had: the move lost its colour " +
      `and reads as unevaluated. ${JSON.stringify(after)}`
    );
  }
}

/**
 * Replaying a move keeps the line being read: sitting on the older of two branches, replaying
 * the move into them must not jump to the newest branch.
 */
async function assertReplayingAMoveKeepsTheLineBeingRead(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(800);

  const square = (file, rank) => `[data-file="${file}"][data-rank="${rank}"]`;
  const play = async (fromFile, fromRank, toFile, toRank) => {
    await page.click(square(fromFile, fromRank));
    await page.waitForSelector(`${square(toFile, toRank)}[aria-label*="legal"]`, { timeout: 5000 });
    await page.click(square(toFile, toRank));
    await page.waitForTimeout(300);
  };

  await play(7, 2, 4, 2); // h2e2
  await play(7, 9, 6, 7); // h9g7 -- the first reply, and the one to come back to
  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.waitForTimeout(250);
  await play(1, 9, 2, 7); // b9c7 -- a second reply, now the most recent branch

  // Back onto the first reply, which is now the older of the two.
  await page.click('[data-node-id="n2"]');
  await page.waitForTimeout(300);
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.waitForTimeout(250);

  await play(7, 2, 4, 2); // replay h2e2, which is already in the tree
  await page.locator('.watch-controls button[aria-label="Go to latest move"]').click();
  await page.waitForTimeout(300);

  const active = await page.evaluate(() => {
    const node = document.querySelector('[data-testid="move-tree-active"]');
    return {
      nodeId: node?.getAttribute("data-node-id") || "",
      label: (node?.getAttribute("aria-label") || "").trim(),
    };
  });

  if (active.nodeId !== "n2") {
    throw new Error(
      `Replaying a move moved the reader off the line they were on: ended on ${active.nodeId || "nothing"} ` +
      `(${active.label}) rather than the reply they had gone back to.`
    );
  }
}

async function assertReplayedMoveKeepsChosenContinuation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="7"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="3"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="4"]').click();

  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.locator('.hitbox[data-file="7"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="2"]').click();

  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.locator('.watch-controls button[aria-label="Go to previous move"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="7"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => ({
    rows: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    active: window.mtreeText(document.querySelector('[data-testid="move-tree-active"]')).trim(),
    activeCurrent: document.querySelector('[data-testid="move-tree-active"]')?.getAttribute("aria-current") || "",
    activeLabel: document.querySelector('[data-testid="move-tree-active"]')?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !state.active.includes("b9c7") ||
    state.activeCurrent !== "step" ||
    !state.activeLabel.includes("Current move") ||
    !state.activeLabel.includes("Black horse from B9 moves to C7") ||
    !state.rows.includes("h0g2") ||
    !state.variations.includes("c3c4") ||
    state.overflowX > 2
  ) {
    throw new Error(`Replaying an existing move did not preserve the chosen continuation: ${JSON.stringify(state)}`);
  }
}

async function assertMoveTreeRespectsReducedMotion(page) {
  await page.emulateMedia({ reducedMotion: "reduce" });

  try {
    await page.setViewportSize({ width: 1280, height: 820 });
    // The tree reveals moves by writing scrollTop or with scrollIntoView's default behaviour, so
    // the scroller's CSS decides: it must not glide, and no call may ask for a smooth scroll.
    // A long line, walked from its first move to its last, shows the scroll is instant.
    const cycle = ["a0a1", "a9a8", "a1a0", "a8a9"];
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=" + Array.from({ length: 80 }, (_, i) => cycle[i % 4]).join("+"), {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".mtree-scroll .mtree-chip", { timeout: 30000 });
    await page.evaluate(() => {
      window.__moveTreeScrollCalls = [];
      window.__originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value(options) {
          window.__moveTreeScrollCalls.push(options || null);
          return window.__originalScrollIntoView.call(this, options);
        },
      });
    });
    await page.locator(".mtree-scroll .mtree-chip").first().click();
    await page.waitForFunction(() => document.querySelector(".mtree-scroll").scrollTop === 0, null, { timeout: 5000 });
    await page.keyboard.press("End");
    const motion = await page.evaluate(async () => {
      const scroller = document.querySelector(".mtree-scroll");
      // Two frames: an instant scroll has landed; a smooth one is still under way.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const focused = document.activeElement;
      const box = focused.getBoundingClientRect(), view = scroller.getBoundingClientRect();
      return {
        scrollBehavior: getComputedStyle(scroller).scrollBehavior,
        overflows: scroller.scrollHeight > scroller.clientHeight + 1,
        focusedLastChip: focused === [...scroller.querySelectorAll(".mtree-chip")].at(-1),
        inView: box.top >= view.top - 1 && box.bottom <= view.bottom + 1,
        smoothCalls: (window.__moveTreeScrollCalls || []).filter((call) => call && call.behavior === "smooth").length,
      };
    });
    if (
      motion.scrollBehavior !== "auto" ||
      !motion.overflows ||
      !motion.focusedLastChip ||
      !motion.inView ||
      motion.smoothCalls !== 0
    ) {
      throw new Error(`Move tree did not disable smooth scroll for reduced motion: ${JSON.stringify(motion)}`);
    }

    const arrowMotionState = await page.evaluate(() => {
      const arrowGroup = document.querySelector(".board-arrow-group");
      return {
        arrowVisible: Boolean(arrowGroup),
        smilAnimations: document.querySelectorAll(".board-arrow-group animate").length,
        animationName: arrowGroup ? getComputedStyle(arrowGroup).animationName : "",
        bodyScrollBehavior: getComputedStyle(document.body).scrollBehavior,
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });
    if (
      !arrowMotionState.arrowVisible ||
      arrowMotionState.smilAnimations !== 0 ||
      arrowMotionState.animationName !== "none" ||
      arrowMotionState.bodyScrollBehavior !== "auto" ||
      arrowMotionState.overflowX > 2
    ) {
      throw new Error(`Board arrows did not respect reduced motion: ${JSON.stringify(arrowMotionState)}`);
    }
  } finally {
    await page.evaluate(() => {
      if (typeof window.__originalScrollIntoView === "function") {
        HTMLElement.prototype.scrollIntoView = window.__originalScrollIntoView;
      }
    }).catch(() => {});
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}

async function assertPgnTreeVariationExport(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => {
    window.__treePgnWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__treePgnWrites.push(String(text));
        },
      },
    });
  });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="7"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="7"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  await openShare(page);
  await page.getByTestId("copy-pgn-btn").click();
  await page.getByTestId("copy-pgn-btn").getByText("Copied").waitFor({ timeout: 5000 });

  const exported = await page.evaluate(() => ({
    pgn: window.__treePgnWrites?.[0] ?? "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
    activeRow: window.mtreeText(document.querySelector(".mtree-row")).trim() || "",
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
  }));
  if (!exported.pgn.includes('[Variant "Xiangqi"]')) {
    throw new Error(`Tree PGN export omitted the variant tag:\n${exported.pgn}`);
  }
  if (!exported.pgn.includes("1. b0c2 (1. b2e2 h9g7) *")) {
    throw new Error(`Tree PGN export did not preserve the root variation:\n${exported.pgn}`);
  }
  if (!exported.activeRow.includes("b0c2") || !exported.variations.includes("b2e2") || exported.overflowX > 2) {
    throw new Error(`Tree PGN export setup did not keep the UI variation visible: ${JSON.stringify(exported)}`);
  }
}

async function assertCurrentPgnDownload(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await openShare(page);
  const downloadButton = page.getByTestId("download-pgn-btn");
  if (!(await downloadButton.isDisabled())) {
    throw new Error("Current-line PGN download should be disabled before any move.");
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await openShare(page);

  if (await downloadButton.isDisabled()) {
    throw new Error("Current-line PGN download stayed disabled after importing moves.");
  }

  const downloadPromise = page.waitForEvent("download");
  await downloadButton.click();
  const download = await downloadPromise;
  const suggestedFilename = download.suggestedFilename();
  if (!/^web-xiangqi-\d{4}-\d{2}-\d{2}-[\w-]+\.pgn$/.test(suggestedFilename)) {
    throw new Error(`Unexpected PGN filename: ${suggestedFilename}`);
  }

  const savePath = path.resolve(__dirname, "..", ".current-line-export-test.pgn");
  try {
    await download.saveAs(savePath);
    const exportedPgn = fs.readFileSync(savePath, "utf8");
    if (!exportedPgn.includes('[Variant "Xiangqi"]')) {
      throw new Error(`Downloaded PGN omitted the Xiangqi variant tag:\n${exportedPgn}`);
    }
    if (!exportedPgn.includes('[Event "PvP"]')) {
      throw new Error(`Downloaded PGN omitted the current game mode:\n${exportedPgn}`);
    }
    if (!/1\. b2e2 h9g7 \*/i.test(exportedPgn)) {
      throw new Error(`Downloaded PGN omitted the current imported line:\n${exportedPgn}`);
    }
  } finally {
    fs.rmSync(savePath, { force: true });
  }
}

async function assertMainExportFailureFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException("Simulated clipboard denial", "NotAllowedError");
        },
      },
    });
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: () => false,
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: undefined,
    });
  });

  const assertFailedButton = async (testId, expectedText, expectedTitleFragment, warningClass) => {
    const button = page.getByTestId(testId);
    await button.getByText(expectedText).waitFor({ timeout: 5000 });
    const state = await button.evaluate((el) => ({
      title: el.getAttribute("title") || "",
      className: el.className || "",
      text: el.textContent?.trim() || "",
    }));
    if (!state.title.includes(expectedTitleFragment) || !state.className.includes(warningClass)) {
      throw new Error(`Export failure feedback missing on ${testId}: ${JSON.stringify(state)}`);
    }
  };

  await openShare(page);
  await page.getByTestId("copy-pgn-btn").click();
  await assertFailedButton("copy-pgn-btn", "Copy Failed", "Could not copy", "gc-btn-warning");

  await page.getByTestId("copy-share-link-btn").click();
  await assertFailedButton("copy-share-link-btn", "Copy Failed", "Could not copy", "gc-btn-warning");

  await page.getByTestId("copy-fen-btn").click();
  await assertFailedButton("copy-fen-btn", "Failed", "Could not copy", "gc-btn-warning");

  await page.getByTestId("download-pgn-btn").click();
  await assertFailedButton("download-pgn-btn", "Export Failed", "Could not export", "gc-btn-warning");

  const overflowX = await page.evaluate(() => document.body.scrollWidth - document.body.clientWidth);
  if (overflowX > 2) {
    throw new Error(`Export failure feedback introduced horizontal overflow: ${overflowX}`);
  }
}

async function assertShareLinkRoundTrip(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => {
    window.__shareLinkWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__shareLinkWrites.push(String(text));
        },
      },
    });
  });

  await openShare(page);
  const shareButton = page.getByTestId("copy-share-link-btn");
  if (!(await shareButton.isDisabled())) {
    throw new Error("Share link should be disabled before a line or custom root exists.");
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. b2e2 h9g7');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  await openShare(page);
  if (await shareButton.isDisabled()) {
    throw new Error("Share link stayed disabled after importing a line.");
  }
  await shareButton.click();
  await page.getByTestId("copy-share-link-btn").getByText("Copied").waitFor({ timeout: 5000 });

  const copiedUrl = await page.evaluate(() => window.__shareLinkWrites?.[0] ?? "");
  const parsed = new URL(copiedUrl);
  if (parsed.origin !== "http://127.0.0.1:8192") {
    throw new Error(`Share link used the wrong origin: ${copiedUrl}`);
  }
  if (parsed.searchParams.get("moves") !== "b2e2 h9g7") {
    throw new Error(`Share link omitted the current line: ${copiedUrl}`);
  }
  if (parsed.searchParams.has("fen")) {
    throw new Error(`Share link included an unnecessary start FEN: ${copiedUrl}`);
  }

  await page.goto(copiedUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const activePoint = await graphCurrentPoint(page, "Black H8+7");
  if (!String(activePoint || "").includes("Black H8+7")) {
    throw new Error(`Share link did not restore the final move: ${String(activePoint || "").trim()}`);
  }
  const fen = await page.locator(".bottombar-fen").getAttribute("title");
  if (!fen || !fen.includes(" w ")) {
    throw new Error(`Share link did not restore side-to-move after two plies: ${fen}`);
  }
}

async function assertShareTreeRoundTrip(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => {
    window.__shareTreeWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__shareTreeWrites.push(String(text));
        },
      },
    });
  });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="7"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="7"]').click();
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  await openShare(page);
  await page.getByTestId("copy-share-link-btn").click();
  await page.getByTestId("copy-share-link-btn").getByText("Copied").waitFor({ timeout: 5000 });

  const copiedUrl = await page.evaluate(() => window.__shareTreeWrites?.[0] ?? "");
  const parsed = new URL(copiedUrl);
  if (parsed.searchParams.get("moves") !== "b0c2" || !parsed.searchParams.has("tree")) {
    throw new Error(`Share link did not include the active line and study tree: ${copiedUrl}`);
  }

  await page.goto(copiedUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const loaded = await page.evaluate(() => ({
    activeRow: window.mtreeText(document.querySelector(".mtree-row")).trim() || "",
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!loaded.activeRow.includes("b0c2") || !loaded.variations.includes("b2e2") || !loaded.variations.includes("h9g7") || loaded.overflowX > 2) {
    throw new Error(`Share tree link did not restore visible variations: ${JSON.stringify(loaded)}`);
  }
}

async function assertRootStudyTreeShareExportSave(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => {
    localStorage.removeItem("xiangqi:library:v1");
    window.__rootStudyWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__rootStudyWrites.push(String(text));
        },
      },
    });
  });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="7"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="7"]').click();
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Start"),
    null,
    { timeout: 5000 }
  );

  await openShare(page);
  const rootActionState = await page.evaluate(() => ({
    shareDisabled: Boolean(document.querySelector('[data-testid="copy-share-link-btn"]')?.disabled),
    copyPgnDisabled: Boolean(document.querySelector('[data-testid="copy-pgn-btn"]')?.disabled),
    saveDisabled: Boolean(document.querySelector('[data-testid="save-game-btn"]')?.disabled),
    activeMove: Boolean(document.querySelector('[data-testid="move-tree-active"]')),
    currentPoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    rootActionState.shareDisabled ||
    rootActionState.copyPgnDisabled ||
    rootActionState.saveDisabled ||
    rootActionState.activeMove ||
    !rootActionState.currentPoint.includes("Start") ||
    rootActionState.overflowX > 2
  ) {
    throw new Error(`Root study actions were not available while staying at Start: ${JSON.stringify(rootActionState)}`);
  }

  await openShare(page);
  await page.getByTestId("copy-share-link-btn").click();
  await page.getByTestId("copy-share-link-btn").getByText("Copied").waitFor({ timeout: 5000 });
  await page.getByTestId("copy-pgn-btn").click();
  await page.getByTestId("copy-pgn-btn").getByText("Copied").waitFor({ timeout: 5000 });
  await page.getByTestId("save-game-btn").click();
  await page.getByTestId("save-game-btn").getByText("Saved").waitFor({ timeout: 5000 });

  const exported = await page.evaluate(() => {
    const copiedUrl = window.__rootStudyWrites?.[0] ?? "";
    const copiedPgn = window.__rootStudyWrites?.[1] ?? "";
    const saved = JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]")[0] || null;
    const parsed = new URL(copiedUrl);
    return {
      copiedUrl,
      copiedPgn,
      moves: parsed.searchParams.get("moves"),
      hasTree: parsed.searchParams.has("tree"),
      saved,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    exported.moves !== null ||
    !exported.hasTree ||
    !exported.copiedPgn.includes("1. b0c2 (1. b2e2 h9g7) *") ||
    exported.saved?.moves?.length !== 0 ||
    exported.saved?.moveTree?.length !== 2 ||
    exported.saved?.startFen ||
    exported.overflowX > 2
  ) {
    throw new Error(`Root study share/export/save did not preserve a root-position tree: ${JSON.stringify(exported)}`);
  }

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId(`load-saved-${exported.saved.id}`).waitFor({ timeout: 5000 });
  const librarySummary = await page.evaluate((savedId) => {
    const card = document.querySelector(`[data-testid="load-saved-${savedId}"]`)?.closest(".lib-card");
    return {
      meta: card?.querySelector(".lib-card-meta")?.textContent?.replace(/\s+/g, " ").trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  }, exported.saved.id);
  if (
    !librarySummary.meta.includes("2 main-line moves") ||
    !librarySummary.meta.includes("saved at move 0") ||
    !librarySummary.meta.includes("2 study lines") ||
    librarySummary.overflowX > 2
  ) {
    throw new Error(`Root study library card did not summarize the study tree: ${JSON.stringify(librarySummary)}`);
  }
  await page.getByTestId(`load-saved-${exported.saved.id}`).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Start"),
    null,
    { timeout: 5000 }
  );
  const loadedSaved = await page.evaluate(() => ({
    activeMove: Boolean(document.querySelector('[data-testid="move-tree-active"]')),
    rowText: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    loadedSaved.activeMove ||
    !loadedSaved.rowText.includes("b2e2") ||
    !loadedSaved.rowText.includes("h9g7") ||
    !loadedSaved.variations.includes("b0c2") ||
    !loadedSaved.fen.includes("RNBAKABNR w - - 0 1") ||
    loadedSaved.overflowX > 2
  ) {
    throw new Error(`Saved root study did not reload at Start with visible branches: ${JSON.stringify(loadedSaved)}`);
  }

  await page.goto(exported.copiedUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  // The graph loads on demand after a fresh page load; read it once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });
  const loadedShare = await page.evaluate(() => ({
    activeMove: Boolean(document.querySelector('[data-testid="move-tree-active"]')),
    currentPoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    rowText: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    loadedShare.activeMove ||
    !loadedShare.currentPoint.includes("Start") ||
    !loadedShare.rowText.includes("b2e2") ||
    !loadedShare.rowText.includes("h9g7") ||
    !loadedShare.variations.includes("b0c2") ||
    !loadedShare.fen.includes("RNBAKABNR w - - 0 1") ||
    loadedShare.overflowX > 2
  ) {
    throw new Error(`Root study share link did not preserve the Start view and branches: ${JSON.stringify(loadedShare)}`);
  }
}

async function assertOversizedShareTreeWarning(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const branch = {
      uci: "b2e2",
      children: [{
        uci: "h9g7",
        children: [{
          uci: "b0c2",
          children: [{ uci: "b9c7" }],
        }],
      }],
    };
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-oversized-share-tree",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7", "b0c2", "b9c7"],
      moveTree: Array.from({ length: 128 }, () => branch),
      result: "ongoing",
      label: "Oversized share tree QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => {
    window.__oversizedShareWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__oversizedShareWrites.push(String(text));
        },
      },
    });
  });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("Oversized share tree QA").waitFor({ timeout: 10000 });
  await page.getByTestId("load-saved-qa-oversized-share-tree").click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Move 2"),
    null,
    { timeout: 5000 }
  );

  await openShare(page);
  await page.getByTestId("copy-share-link-btn").click();
  await page.getByTestId("copy-share-link-btn").getByText("Copied").waitFor({ timeout: 5000 });
  await page.getByTestId("share-link-warning").getByText("Variations omitted").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => {
    const copiedUrl = window.__oversizedShareWrites?.[0] ?? "";
    const parsed = new URL(copiedUrl);
    return {
      moves: parsed.searchParams.get("moves"),
      hasTree: parsed.searchParams.has("tree"),
      warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
      brandTextHeight: document.querySelector(".app-brand-text")?.getBoundingClientRect().height ?? 0,
      brandWhiteSpace: document.querySelector(".app-brand-text")
        ? getComputedStyle(document.querySelector(".app-brand-text")).whiteSpace
        : "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });

  if (
    state.moves !== "b2e2 h9g7 b0c2 b9c7" ||
    state.hasTree ||
    !state.warning.includes("Variations omitted") ||
    state.brandTextHeight > 22 ||
    state.brandWhiteSpace !== "nowrap" ||
    state.overflowX > 2
  ) {
    throw new Error(`Oversized study share did not warn and fall back to a mainline-only link: ${JSON.stringify(state)}`);
  }

  await page.locator('.hitbox[data-file="7"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="2"]').click();
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="share-link-warning"]'),
    null,
    { timeout: 5000 }
  );
}

async function assertLongShareVariationVisible(page) {
  const tree = [
    {
      uci: "b2e2",
      children: [
        {
          uci: "h9g7",
          children: [
            {
              uci: "b0c2",
              children: [
                {
                  uci: "b9c7",
                  children: [
                    {
                      uci: "c3c4",
                      children: [
                        {
                          uci: "c6c5",
                          children: [
                            {
                              uci: "h0g2",
                              children: [{ uci: "g6g5" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    { uci: "b0c2" },
  ];
  const url = `http://127.0.0.1:8192/web-xiangqi/?moves=b0c2&tree=${encodeShareTreeParam(tree)}`;
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const loaded = await page.evaluate(() => ({
    activeRow: window.mtreeText(document.querySelector(".mtree-row")).trim() || "",
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!loaded.activeRow.includes("b0c2") || !loaded.variations.includes("h0g2") || !loaded.variations.includes("g6g5") || loaded.overflowX > 2) {
    throw new Error(`Long share variation was truncated or broke layout: ${JSON.stringify(loaded)}`);
  }
}

async function assertInvalidShareTreeFallsBackToMainline(page) {
  const tree = [
    { uci: "b2e2", children: [{ uci: "h9g7" }] },
    { uci: "a0a9" },
  ];
  const url = `http://127.0.0.1:8192/web-xiangqi/?moves=b2e2%20h9g7&tree=${encodeShareTreeParam(tree)}`;
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.getByTestId("share-link-warning").waitFor({ timeout: 5000 });
  // The graph loads on demand after a fresh page load; read it once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });
  const loaded = await page.evaluate(() => ({
    warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
    rows: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !loaded.warning.includes("Shared variations not loaded") ||
    !loaded.rows.includes("b2e2") ||
    !loaded.rows.includes("h9g7") ||
    loaded.variations.includes("a0a9") ||
    !loaded.activePoint.includes("Black H8+7") ||
    loaded.overflowX > 2
  ) {
    throw new Error(`Invalid share tree did not fall back cleanly to the mainline: ${JSON.stringify(loaded)}`);
  }
}

async function assertMismatchedShareTreeFallsBackToMainline(page) {
  const tree = [
    { uci: "b2e2", children: [{ uci: "h9g7" }] },
  ];
  const url = `http://127.0.0.1:8192/web-xiangqi/?moves=b0c2&tree=${encodeShareTreeParam(tree)}`;
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  await page.getByTestId("share-link-warning").waitFor({ timeout: 5000 });
  // The graph loads on demand after a fresh page load; read it once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });
  const loaded = await page.evaluate(() => ({
    warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
    rows: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !loaded.warning.includes("Shared variations not loaded") ||
    !loaded.rows.includes("b0c2") ||
    loaded.rows.includes("b2e2") ||
    loaded.variations.includes("h9g7") ||
    !loaded.activePoint.includes("Red H8+7") ||
    loaded.overflowX > 2
  ) {
    throw new Error(`Mismatched share tree did not fall back to the explicit mainline: ${JSON.stringify(loaded)}`);
  }
}

async function assertInvalidShareLinkFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=a0a9", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByTestId("share-link-warning").waitFor({ timeout: 5000 });
  // The graph loads on demand; read its current point once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });

  const state = await page.evaluate(() => ({
    warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
    hitboxCount: document.querySelectorAll(".hitbox").length,
  }));
  if (!state.warning.includes("Shared link not loaded")) {
    throw new Error(`Invalid share link warning was not visible: ${JSON.stringify(state)}`);
  }
  if (!state.activePoint.includes("Start") || !state.fen.includes(" w - - 0 1")) {
    throw new Error(`Invalid share link did not leave the app at the start position: ${JSON.stringify(state)}`);
  }
  if (state.overflowX > 2 || state.hitboxCount !== 90) {
    throw new Error(`Invalid share link warning broke layout: ${JSON.stringify(state)}`);
  }

  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=not-a-xiangqi-move", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByTestId("share-link-warning").waitFor({ timeout: 5000 });
  // The graph loads on demand; read its current point once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });

  const malformedState = await page.evaluate(() => ({
    warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !malformedState.warning.includes("Shared link not loaded") ||
    !malformedState.activePoint.includes("Start") ||
    !malformedState.fen.includes(" w - - 0 1") ||
    malformedState.overflowX > 2
  ) {
    throw new Error(`Malformed share move parameter did not show feedback: ${JSON.stringify(malformedState)}`);
  }

  const impossibleFen = encodeURIComponent("4k4/4R4/9/9/9/9/9/9/9/4K4 w - - 0 1");
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${impossibleFen}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByTestId("share-link-warning").waitFor({ timeout: 5000 });
  // The graph loads on demand; read its current point once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });

  const impossibleFenState = await page.evaluate(() => ({
    warning: document.querySelector('[data-testid="share-link-warning"]')?.textContent?.trim() || "",
    // The chip's slot is 192px, so the sentence lives on its label.
    detail: document.querySelector('[data-testid="share-link-warning"]')?.getAttribute("aria-label") || "",
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.trim() || "",
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !impossibleFenState.warning.includes("Shared link not loaded") ||
    !impossibleFenState.activePoint.includes("Start") ||
    !impossibleFenState.fen.includes(" w - - 0 1") ||
    impossibleFenState.overflowX > 2
  ) {
    throw new Error(`Impossible checked-side FEN did not show feedback: ${JSON.stringify(impossibleFenState)}`);
  }
  // The detail says which impossibility, so the recipient can tell damage from a bad position.
  if (!/Black's general is in check, but it is Red's move/.test(impossibleFenState.detail)) {
    throw new Error(`The share notice named no reason: ${JSON.stringify(impossibleFenState.detail)}`);
  }
}

async function assertMoveLineFileImport(page) {
  const importPath = path.resolve(__dirname, "..", ".move-line-import-test.pgn");
  fs.writeFileSync(importPath, '[Variant "Xiangqi"]\n1. B2E2 h9g7 2. b0c2\n');

  try {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId("new-game-tab-import").click(); await page.getByTestId("uci-line-file-input").setInputFiles(importPath);

    await page.waitForFunction(() => {
      const input = document.querySelector('[data-testid="uci-line-input"]');
      return input && "value" in input && String(input.value).includes("B2E2 h9g7");
    }, null, { timeout: 5000 });
    const loadedText = await page.getByTestId("uci-line-input").inputValue();
    if (!loadedText.includes("B2E2 h9g7")) {
      throw new Error(`Move-line file did not load into the import box:\n${loadedText}`);
    }
    await page.getByText(".move-line-import-test.pgn").waitFor({ timeout: 5000 });

    await page.getByTestId("import-uci-line-btn").click();
    await page.getByTestId("move-tree-row-label-1").waitFor({ timeout: 5000 });
    const activePoint = await graphCurrentPoint(page, "Red H8+7");
    if (!String(activePoint || "").includes("Red H8+7")) {
      throw new Error(`File-imported line did not land on the final move: ${String(activePoint || "").trim()}`);
    }
  } finally {
    fs.rmSync(importPath, { force: true });
  }
}

/**
 * At a 24px root on 1024px, a container step drops the tab icons so labels aren't cut, and must
 * not fire at the default size. Gates the mechanism; clipping isn't measurable in the DOM.
 */
async function assertScaledUpTextDoesNotCutTheTabLabels(page) {
  const tabState = async (rootPx) => {
    await page.setViewportSize({ width: 1024, height: 720 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    // Via a stylesheet: it reliably triggers re-evaluation of rem container queries.
    await page.addStyleTag({ content: `html { font-size: ${rootPx}px; }` });
    // Font-size changes also transition the tab padding. A fixed delay can
    // expire before a loaded CI browser starts that transition.
    await page.locator(".analysis-tab-strip").last().evaluate(async strip => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(strip.getAnimations({ subtree: true })
        .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
    });
    return page.evaluate(() => {
      const strip = [...document.querySelectorAll(".analysis-tab-strip")].pop();
      const tabs = [...strip.querySelectorAll(".analysis-tab-btn")];
      const rows = new Set(tabs.map((b) => Math.round(b.getBoundingClientRect().top)));
      return {
        tabs: tabs.length,
        rows: rows.size,
        iconsShown: tabs.filter((b) => {
          const icon = b.querySelector("svg");
          return icon ? getComputedStyle(icon).display !== "none" : false;
        }).length,
        padding: [...new Set(tabs.map((b) => getComputedStyle(b).paddingLeft))],
        rootPx: getComputedStyle(document.documentElement).fontSize,
      };
    });
  };

  const plain = await tabState(16);
  if (plain.tabs < 2) throw new Error("The analysis tab strip lost its tabs.");
  if (plain.iconsShown !== plain.tabs) {
    throw new Error(`At the default text size every tab should keep its icon; ${plain.iconsShown} of ${plain.tabs} did.`);
  }
  if (plain.rows !== 1) throw new Error(`The tab strip wrapped to ${plain.rows} rows at the default text size.`);

  const scaled = await tabState(24);
  if (scaled.iconsShown !== 0) {
    throw new Error(`At a 24px root font the tab icons should give up their space; ${scaled.iconsShown} still held it.`);
  }
  if (scaled.rows !== 1) throw new Error(`The tab strip wrapped to ${scaled.rows} rows at a 24px root font.`);
  if (JSON.stringify(scaled.padding) === JSON.stringify(plain.padding)) {
    throw new Error(`The tabs kept their full side padding (${plain.padding.join(", ")}) at a 24px root font.`);
  }
}

/** The analysis tabs advertise T/R/E via aria-keyshortcuts, and each key opens its tab. */
async function assertTheAnalysisTabsAdvertiseTheirShortcuts(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const tabs = [
    ["analysis-tab-tree", "T", "tree"],
    ["analysis-tab-review", "R", "review"],
    ["analysis-tab-engine", "E", "engine"],
  ];

  for (const [testid, key, panel] of tabs) {
    const advertised = await page.evaluate((id) => {
      const button = document.querySelector(`[data-testid="${id}"]`);
      return button
        ? { keyshortcuts: button.getAttribute("aria-keyshortcuts"), title: button.getAttribute("title") }
        : null;
    }, testid);
    if (!advertised) throw new Error(`No ${testid} button to check.`);
    if (advertised.keyshortcuts !== key) {
      throw new Error(`${testid} should carry aria-keyshortcuts="${key}"; it carried ${JSON.stringify(advertised.keyshortcuts)}.`);
    }
    if (!String(advertised.title || "").includes(`(${key})`)) {
      throw new Error(`${testid}'s title should name the ${key} shortcut; it read ${JSON.stringify(advertised.title)}.`);
    }

    // And the key it advertises actually opens that panel.
    await page.getByTestId("analysis-tab-tree").click();
    await page.waitForTimeout(150);
    await page.locator("body").press(key);
    await page.waitForFunction(
      (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("aria-selected") === "true",
      testid,
      { timeout: 5000 },
    ).catch(() => {
      throw new Error(`Pressing ${key} did not open the ${panel} panel, so advertising it would be a lie.`);
    });
  }
}

/**
 * A repeated position offers a chase ruling from chessdb, sends nothing before the user asks,
 * and is not offered on perpetual check.
 */
async function assertARepeatedPositionCanAskAboutAChase(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);

    const asks = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!url.includes("chessdb.cn")) return route.continue();
      asks.push(url);
      return route.fulfill({ status: 200, contentType: "text/plain", body: "unknown" });
    });

    const load = async (query) => {
      await page.goto(`http://127.0.0.1:8192/web-xiangqi/${query}`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.waitForSelector('[data-testid="repetition-notice"]', { timeout: 10000 });
    };

    // A chariot shuffle: repeated, and nobody is checking in it.
    await load("?moves=a0a1,a9a8,a1a0,a8a9,a0a1,a9a8,a1a0,a8a9");
    const offered = await page.evaluate(() => {
      const button = document.querySelector('[data-testid="repetition-ask-cloud"]');
      return {
        verdict: document.querySelector('[data-testid="repetition-notice"]')?.getAttribute("data-verdict") || "",
        present: Boolean(button),
        title: button?.getAttribute("title") || "",
        height: button ? Math.round(button.getBoundingClientRect().height) : 0,
      };
    });
    if (offered.verdict !== "unforced") {
      throw new Error(`The shuffle was ruled "${offered.verdict}"; this check needs the cycle nobody is forcing.`);
    }
    if (!offered.present) {
      throw new Error("An unforced repetition offered no way to ask chessdb whether it is a chase.");
    }
    if (!/chessdb\.cn/i.test(offered.title) || !/leave this machine/i.test(offered.title)) {
      throw new Error(
        `The offer must name where the position goes before it goes there: ${JSON.stringify(offered.title)}`
      );
    }
    if (offered.height < 44) {
      throw new Error(`The offer is ${offered.height}px tall; a touch target is 44.`);
    }
    if (asks.length > 0) {
      throw new Error(`Nothing may reach chessdb.cn before the reader asks: ${JSON.stringify(asks.slice(0, 2))}`);
    }

    await page.getByTestId("repetition-ask-cloud").click();
    await page.waitForFunction(
      () => {
        const said = document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent?.trim() ?? "";
        return said.length > 0 && !/checking/i.test(said);
      },
      null,
      { timeout: 20000 },
    ).catch(() => { throw new Error("Pressing the offer never produced a ruling, settled or otherwise."); });

    const after = await page.evaluate(() => ({
      stillOffered: Boolean(document.querySelector('[data-testid="repetition-ask-cloud"]')),
      said: document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      stored: (() => { try { return localStorage.getItem("xiangqi:preferences:v1") || ""; } catch { return ""; } })(),
    }));
    if (after.stillOffered) throw new Error("The offer stayed on screen after the book was turned on.");
    if (!after.said) throw new Error("The ruling did not take the offer's place in the notice.");
    if (!/"cloudBookEnabled":true/.test(after.stored)) {
      throw new Error(`Pressing the offer did not turn the cloud book on: ${JSON.stringify(after.stored)}`);
    }
    if (!asks.some((url) => new URL(url).searchParams.get("action") === "queryrule")) {
      throw new Error("The cloud book came on but no ruling was ever asked for.");
    }

    // A perpetual check is already adjudicated; offering a lookup there is noise.
    await page.evaluate(() => { try { localStorage.removeItem("xiangqi:preferences:v1"); } catch {} });
    await load(
      "?fen=3k5%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F4KR3%20w%20-%20-%200%201" +
      "&moves=f0f9,d9d8,f9f8,d8d9,f8f9,d9d8,f9f8,d8d9"
    );
    const forced = await page.evaluate(() => ({
      verdict: document.querySelector('[data-testid="repetition-notice"]')?.getAttribute("data-verdict") || "",
      present: Boolean(document.querySelector('[data-testid="repetition-ask-cloud"]')),
    }));
    if (forced.verdict !== "red-perpetual-check") {
      throw new Error(`The perpetual-check fixture was ruled "${forced.verdict}"; this half of the check proves nothing.`);
    }
    if (forced.present) {
      throw new Error("A perpetual check is already decided; it must not offer to look the ruling up.");
    }
  } finally {
    await context.close();
  }
}

/** chessdb's `unknown` is shown as "no ruling", not a failure, and is cached (no repeated identical queries). */
async function assertACloudRulingItDoesNotHaveIsNotAFailure(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);

    const ruleAsks = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!url.includes("chessdb.cn")) return route.continue();
      if (new URL(url).searchParams.get("action") === "queryrule") ruleAsks.push(url);
      // Everything answers the way the service answers for a position it does
      // not hold, so nothing here is an error path.
      return route.fulfill({ status: 200, contentType: "text/plain", body: "unknown" });
    });

    // Shuffles back onto a position it has already stood on, which is what
    // makes the app ask for a ruling at all.
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,e2h2,g7h9,h2e2,h9g7,e2h2,g7h9", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(600);
    await page.getByTestId("cloud-book-enable").click();

    // Settled, not merely present: "checking the repetition ruling..." is text
    // too, and reading it would pass this check on a request still in flight.
    await page.waitForFunction(
      () => {
        const said = document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent?.trim() ?? "";
        return said.length > 0 && !/checking/i.test(said);
      },
      null,
      { timeout: 20000 },
    ).catch(() => { throw new Error("The repetition ruling never settled on anything."); });

    const said = await page.evaluate(() =>
      document.querySelector('[data-testid="repetition-cloud-rule"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "");
    if (/unavailable/i.test(said)) {
      throw new Error(`A clean "unknown" was reported as a failed request: ${JSON.stringify(said)}`);
    }
    if (!/no ruling/i.test(said) || !/has not been checked/i.test(said)) {
      throw new Error(
        `An unheld position must say chessdb has no ruling AND that chase went unchecked -- silence there reads as "no ruling means legal": ${JSON.stringify(said)}`
      );
    }
    if (ruleAsks.length === 0) {
      throw new Error("No ruling was ever requested, so this check proves nothing.");
    }

    // Step away and back twice; no identical query may be sent twice (the previous ply repeats too).
    for (let lap = 0; lap < 2; lap++) {
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(700);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(1200);
    }
    const seen = new Set();
    const repeated = ruleAsks.filter((url) => (seen.has(url) ? true : (seen.add(url), false)));
    if (repeated.length > 0) {
      throw new Error(
        `chessdb.cn was asked the same ruling twice (${ruleAsks.length} requests, ${seen.size} distinct). An answer of "unknown" is an answer and belongs in the cache: ${repeated[0]}`
      );
    }
    if (seen.size < 2) {
      throw new Error(`Stepping back and forth should have asked about more than one line; it asked ${seen.size}.`);
    }
  } finally {
    await context.close();
  }
}

/**
 * The cloud book sends only what its copy promises (the position, plus the move list once a
 * position repeats), and a request with no reply ends in a visible failure.
 */
async function assertTheCloudBookKeepsItsPromiseAndSaysWhenItFails(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);

    const attempted = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.includes("chessdb.cn")) {
        attempted.push(url);
        return route.abort("failed");
      }
      return route.continue();
    });

    // A repeating line, so the repetition ruling (which sends moves) fires too.
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,e2h2,g7h9,h2e2,h9g7,e2h2,g7h9", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(800);

    const card = () => page.evaluate(() => {
      const el = document.querySelector('[data-testid="cloud-book-card"]');
      return el
        ? { status: el.getAttribute("data-status"), text: el.textContent.replace(/\s+/g, " ").trim() }
        : null;
    });

    const before = await card();
    if (!before || before.status !== "off") {
      throw new Error(`The cloud book should start off: ${JSON.stringify(before)}`);
    }
    if (attempted.length !== 0) {
      throw new Error(`Nothing should reach chessdb.cn before the reader turns it on: ${JSON.stringify(attempted)}`);
    }

    await page.getByTestId("cloud-book-enable").click();

    // It has to stop asking. A card stuck on "Asking..." is a reader waiting on
    // something that is never coming.
    await page.waitForFunction(
      () => document.querySelector('[data-testid="cloud-book-card"]')?.getAttribute("data-status") === "error",
      null,
      { timeout: 20000 },
    ).catch(async () => {
      throw new Error(`The cloud book never reported the failure: ${JSON.stringify(await card())}`);
    });

    const failed = await card();
    if (!/did not answer/.test(failed.text) || !await page.getByTestId('cloud-book-retry').isEnabled()) {
      throw new Error(`The failure should say what happened and what happens next: ${JSON.stringify(failed.text)}`);
    }

    if (attempted.length === 0) {
      throw new Error("Turning the cloud book on sent nothing, so the promise below is untested.");
    }
    /** Position lookups carry only the position; the repetition ruling adds `movelist`. */
    const actions = new Set();
    for (const url of attempted) {
      const parsed = new URL(url);
      const action = parsed.searchParams.get("action");
      actions.add(action);
      const allowed = action === "queryrule"
        ? ["action", "board", "movelist"]
        : ["action", "board"];
      const keys = [...parsed.searchParams.keys()].sort();
      if (JSON.stringify(keys) !== JSON.stringify(allowed)) {
        throw new Error(
          `The cloud book promises it sends the position "and nothing else"; ${action} carried ${JSON.stringify(keys)}, expected ${JSON.stringify(allowed)}.`
        );
      }
    }
    if (!actions.has("queryrule")) {
      throw new Error(
        `This line repeats, so the ruling should have been asked for -- the clause that sends moves is otherwise untested. Saw ${JSON.stringify([...actions])}.`
      );
    }
  } finally {
    await context.close();
  }
}

/**
 * The manifest is installable, checked with Chrome's own parser: relative `start_url` and
 * `scope` must resolve under the app's base path.
 */
async function assertTheAppIsInstallable(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    const cdp = await context.newCDPSession(page);
    const manifest = await cdp.send("Page.getAppManifest");
    if (manifest.errors && manifest.errors.length) {
      throw new Error(`Chrome reported manifest errors: ${JSON.stringify(manifest.errors)}`);
    }
    if (!manifest.data) {
      throw new Error(`No manifest was fetched from ${manifest.url || "(no url)"}.`);
    }
    const parsed = JSON.parse(manifest.data);
    if (parsed.display !== "standalone") {
      throw new Error(`The manifest should ask for a standalone display; it asked for "${parsed.display}".`);
    }
    if (!(parsed.icons || []).some((icon) => icon.purpose === "maskable")) {
      throw new Error("The manifest has no maskable icon, so a platform that crops will crop the piece.");
    }

    // Every URL the manifest names has to resolve from where the manifest is,
    // which is the half a JSON check cannot see.
    const base = new URL(manifest.url);
    const targets = [parsed.start_url, ...parsed.icons.map((icon) => icon.src)];
    const results = await page.evaluate(async (urls) => {
      const out = [];
      for (const url of urls) {
        try {
          const response = await fetch(url);
          out.push({ url, status: response.status, type: response.headers.get("content-type") });
        } catch (error) {
          out.push({ url, error: String(error) });
        }
      }
      return out;
    }, targets.map((relative) => new URL(relative, base).href));
    const broken = results.filter((row) => row.status !== 200);
    if (broken.length) {
      throw new Error(`The manifest names URLs that do not resolve: ${JSON.stringify(broken)}`);
    }

    // Safari ignores the manifest's display, so the iOS half is its own check.
    const appleCapable = await page.evaluate(() => {
      const meta = document.querySelector('meta[name="apple-mobile-web-app-capable"]');
      return meta ? meta.getAttribute("content") : null;
    });
    if (appleCapable !== "yes") {
      throw new Error(`iOS needs apple-mobile-web-app-capable="yes" to launch standalone; found ${JSON.stringify(appleCapable)}.`);
    }

    // The apple-touch-icon must be raster (iOS ignores SVG here).
    const appleIcon = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="apple-touch-icon"]');
      if (!link) return { missing: true };
      const href = link.getAttribute("href");
      try {
        const response = await fetch(new URL(href, document.baseURI).href);
        return { href, status: response.status, type: response.headers.get("content-type") || "" };
      } catch (error) {
        return { href, error: String(error) };
      }
    });
    if (appleIcon.missing) {
      throw new Error("No apple-touch-icon, so an iOS home-screen launch gets a screenshot of the page.");
    }
    if (appleIcon.status !== 200) {
      throw new Error(`The apple-touch-icon does not resolve: ${JSON.stringify(appleIcon)}`);
    }
    // Must be an image type: a 404 falls back to index.html with status 200.
    if (!/^image\/(png|jpeg|webp)\b/i.test(appleIcon.type)) {
      throw new Error(`The apple-touch-icon must be a raster image iOS can read; it is served as ${JSON.stringify(appleIcon)}`);
    }
  } finally {
    await context.close();
  }
}

/**
 * Pinch-zoom works on the board (no touch-action: none). Uses raw Input.dispatchTouchEvent;
 * Input.synthesizePinchGesture ignores touch-action and proves nothing.
 */
async function assertAPhoneCanPinchTheBoard(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(600);

    const centre = await page.evaluate(() => {
      const box = document.querySelector(".xiangqi-board").getBoundingClientRect();
      return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    });
    const cdp = await context.newCDPSession(page);
    const scale = () => page.evaluate(() => window.visualViewport.scale);
    const before = await scale();

    const touch = (type, spread) => cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [
        { x: centre.x - spread, y: centre.y, id: 1 },
        { x: centre.x + spread, y: centre.y, id: 2 },
      ],
    });
    await touch("touchStart", 30);
    for (let spread = 40; spread <= 120; spread += 10) {
      await touch("touchMove", spread);
      await page.waitForTimeout(30);
    }
    await touch("touchEnd", 120);
    await page.waitForTimeout(700);

    const after = await scale();
    if (!(after > before + 0.2)) {
      const declared = await page.evaluate(() => {
        const hit = document.querySelector(".hitbox");
        const restricting = [];
        let el = hit;
        while (el && el !== document.documentElement) {
          const value = getComputedStyle(el).touchAction;
          if (value !== "auto") restricting.push(`${el.tagName.toLowerCase()}.${String(el.className || "").split(/\s+/)[0]}=${value}`);
          el = el.parentElement;
        }
        return restricting;
      });
      throw new Error(
        `Two fingers on the board did not zoom it: scale ${before} -> ${after}. touch-action on the way up from a square: ${JSON.stringify(declared)}`
      );
    }
  } finally {
    await context.close();
  }
}

/** Selecting an engine option changes aria-pressed, not the control's accessible name. */
async function assertChoosingAnEngineOptionDoesNotRenameIt(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".xiangqi-board").waitFor();
  await startLayoutAnalysis(page);
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByRole("button", { name: "Open settings" }).first().click();
  await page.waitForSelector('.settings-body[role="dialog"]', { timeout: 10000 });
  await page.waitForTimeout(400);

  const readGroup = (labelId) => page.evaluate((id) => {
    const group = document.querySelector(`[aria-labelledby="${id}"]`);
    if (!group) return null;
    return [...group.querySelectorAll("button")].map((b) => ({
      name: b.getAttribute("aria-label") || (b.textContent || "").trim(),
      pressed: b.getAttribute("aria-pressed"),
      text: (b.textContent || "").trim(),
    }));
  }, labelId);

  for (const labelId of ["settings-engine-threads-label", "settings-engine-hash-label"]) {
    const before = await readGroup(labelId);
    if (!before || before.length < 2) continue;   // one choice cannot be re-chosen
    const target = before.findIndex((pill) => pill.pressed !== "true");
    if (target < 0) throw new Error(`${labelId}: no unselected option to choose.`);

    await page.evaluate(([id, index]) => {
      const group = document.querySelector(`[aria-labelledby="${id}"]`);
      group.querySelectorAll("button")[index].click();
    }, [labelId, target]);
    await page.waitForTimeout(500);

    const after = await readGroup(labelId);
    const renamed = before
      .map((pill, index) => ({ was: pill.name, now: after[index]?.name }))
      .filter((row) => row.was !== row.now);
    if (renamed.length > 0) {
      throw new Error(
        `${labelId}: choosing an option renamed ${renamed.length} of them -- state belongs in aria-pressed, not in the name: ${JSON.stringify(renamed)}`
      );
    }
    if (after[target]?.pressed !== "true") {
      throw new Error(`${labelId}: the chosen option is not aria-pressed, so nothing carries the state at all: ${JSON.stringify(after)}`);
    }
    // WCAG 2.5.3: whatever the name is, it has to contain what the pill says.
    for (const pill of after) {
      if (pill.text && !pill.name.includes(pill.text.replace(/MB$/, ""))) {
        throw new Error(`${labelId}: the name "${pill.name}" does not contain the visible "${pill.text}".`);
      }
    }
  }

  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
}

/**
 * "Start fresh" on the recovery modal and deleting a saved study can be undone, verified in
 * storage so the undo survives a reload.
 */
async function assertDestructiveActionsCanBeTakenBack(browser) {
  // Isolated: the shared page clears the auto-save key on every navigation,
  // and half of this is about that key surviving one.
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 900 });
  try {
    const autoSaved = () => page.evaluate(() => {
      const raw = localStorage.getItem("xiangqi:auto-saved-game:v1");
      if (!raw) return null;
      try { return JSON.parse(raw).game?.moves?.length ?? null; } catch { return null; }
    });
    const savedGames = () => page.evaluate(() => {
      try { return JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]").map((game) => game.id); } catch { return ["(unreadable)"]; }
    });

    // ── Start fresh ──────────────────────────────────────────────────────
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2,b9c7,a0b0,a9b9", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(1500);
    for (const name of [/keep the link|start fresh/i, /restore/i]) {
      const button = page.getByRole("button", { name });
      if (await button.count()) { await button.first().click().catch(() => {}); break; }
    }
    await page.waitForTimeout(1200);
    if (await autoSaved() !== 6) throw new Error(`Expected the six played moves to be auto-saved; found ${await autoSaved()}.`);

    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".auto-save-modal", { timeout: 15000 });
    await page.getByRole("button", { name: /start fresh/i }).click();
    await page.waitForTimeout(600);
    if (await autoSaved() !== null) throw new Error("Start fresh should clear the auto-save.");

    const toast = page.getByTestId("discard-undo-toast");
    if (!(await toast.count())) {
      throw new Error("Discarding an unfinished game offered no way back: the only copy of it is gone on one click.");
    }
    if (!/6 moves/.test((await toast.textContent()) || "")) {
      throw new Error(`The discard notice should say how much is at stake: ${await toast.textContent()}`);
    }
    await page.getByTestId("discard-undo-btn").click();
    // Inside the 600ms debounce on purpose: undo must write immediately.
    await page.waitForTimeout(250);
    const restored = await page.evaluate(() => ({
      board: (document.querySelector(".wc-meta strong")?.textContent || "").trim(),
      stored: (() => {
        const raw = localStorage.getItem("xiangqi:auto-saved-game:v1");
        try { return raw ? JSON.parse(raw).game?.moves?.length ?? null : null; } catch { return null; }
      })(),
    }));
    if (restored.board !== "6 / 6") throw new Error(`Undo should put the six moves back on the board; it shows ${JSON.stringify(restored.board)}.`);
    if (restored.stored !== 6) {
      throw new Error(`Undo repaired the board but not the auto-save, so the game is still one closed tab from gone: ${restored.stored}.`);
    }

    // ── Deleting a saved study ───────────────────────────────────────────
    await page.getByTestId("save-game-btn").click();
    await page.waitForTimeout(700);
    await page.locator('button[aria-label="Open game library"]').click();
    await page.waitForTimeout(500);
    const before = await savedGames();
    if (before.length !== 1) throw new Error(`Expected one saved study to delete; found ${before.length}.`);
    const id = before[0];

    // Cancelling the confirm must change nothing.
    await (await savedMenu(page, `${id}`, 'delete')).click();
    await page.waitForTimeout(300);
    await page.getByTestId(`cancel-delete-saved-${id}`).click();
    await page.waitForTimeout(400);
    if ((await savedGames()).length !== 1) throw new Error("Cancelling the delete removed the study anyway.");

    await (await savedMenu(page, `${id}`, 'delete')).click();
    await page.waitForTimeout(300);
    await page.getByTestId(`confirm-delete-saved-${id}`).click();
    await page.waitForTimeout(600);
    if ((await savedGames()).length !== 0) throw new Error("Confirming the delete left the study in storage.");

    if (!(await page.getByTestId("library-undo-toast").count())) {
      throw new Error("Deleting a saved study offered no way back.");
    }
    await page.getByTestId("library-undo-btn").click();
    await page.waitForTimeout(700);
    const after = await savedGames();
    if (after.length !== 1) throw new Error(`Undo restored ${after.length} studies, expected 1.`);
    // Its own id, so an open study or a saved review still points at it.
    if (after[0] !== id) throw new Error(`Undo restored a copy (${after[0]}) rather than the study that was deleted (${id}).`);

    // When storage refuses the undo, the toast shows the failure and offers a retry.
    await (await savedMenu(page, `${id}`, 'delete')).click();
    await page.waitForTimeout(300);
    await page.getByTestId(`confirm-delete-saved-${id}`).click();
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function refuseLibraryWrites(key, value) {
        if (String(key).includes("library")) {
          const error = new Error("QuotaExceededError");
          error.name = "QuotaExceededError";
          throw error;
        }
        return real.call(this, key, value);
      };
    });
    await page.getByTestId("library-undo-btn").click();
    await page.waitForTimeout(600);
    const refused = await page.evaluate(() => {
      const toast = document.querySelector('[data-testid="library-undo-toast"]');
      if (!toast) return null;
      return {
        text: (toast.textContent || "").replace(/\s+/g, " ").trim(),
        stillOffersUndo: Boolean(toast.querySelector('[data-testid="library-undo-btn"]')),
        offersRetry: Boolean(toast.querySelector('[data-testid="library-retry-undo-btn"]')),
        marked: toast.className.includes("undo-toast-failed"),
        borderColour: getComputedStyle(toast).borderTopColor,
      };
    });
    if (!refused) {
      throw new Error("A refused undo closed its toast, so the deletion stands with nothing said about it.");
    }
    if (!/could not put it back/i.test(refused.text) || refused.stillOffersUndo || !refused.offersRetry) {
      throw new Error(`A refused undo should say so and offer an explicit retry: ${JSON.stringify(refused)}`);
    }
    if (!refused.marked) throw new Error("The refused toast is not marked as a failure.");
    // And the marking has to be visible, not just a class name.
    const plain = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.className = "undo-toast";
      probe.style.position = "absolute";
      document.body.appendChild(probe);
      const colour = getComputedStyle(probe).borderTopColor;
      probe.remove();
      return colour;
    });
    if (refused.borderColour === plain) {
      throw new Error(`The refused toast is drawn exactly like the ordinary one (${plain}), which is the one moment it must not be.`);
    }
  } finally {
    await context.close();
  }
}

/** The recovery modal traps Tab. Own context: the shared page clears the auto-save. */
async function assertTheRecoveryModalHoldsTheKeyboard(browser) {
  const { context, page } = await newIsolatedPage(browser, { width: 1280, height: 820 });
  try {
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
    // A game to come back to, then a fresh visit with nothing in the URL.
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".auto-save-modal", { timeout: 15000 });
    await page.waitForTimeout(500);

    const modal = await page.evaluate(() => {
      const el = document.querySelector(".auto-save-modal");
      return {
        role: el?.getAttribute("role") || "",
        ariaModal: el?.getAttribute("aria-modal") || "",
        buttons: [...(el?.querySelectorAll("button") ?? [])].map((b) => (b.textContent || "").trim()),
        focused: (document.activeElement?.textContent || "").trim(),
      };
    });
    if (modal.role !== "dialog" || modal.ariaModal !== "true") {
      throw new Error(`The recovery modal is not exposed as a modal dialog: ${JSON.stringify(modal)}`);
    }
    if (modal.buttons.length < 2) {
      throw new Error(`The recovery modal needs both of its choices to have a cycle at all: ${JSON.stringify(modal)}`);
    }
    if (modal.focused !== modal.buttons[0]) {
      throw new Error(`The recovery modal did not focus its primary action: ${JSON.stringify(modal)}`);
    }

    const focused = () => page.evaluate(() => ({
      text: (document.activeElement?.textContent || "").trim(),
      inside: Boolean(document.querySelector(".auto-save-modal")?.contains(document.activeElement)),
    }));

    // All the way round, twice, so a cycle that leaks on the second lap fails.
    const walk = [];
    for (let i = 0; i < modal.buttons.length * 2; i++) {
      await page.keyboard.press("Tab");
      walk.push(await focused());
    }
    if (walk.some((step) => !step.inside)) {
      throw new Error(`Tab left the recovery modal: ${JSON.stringify(walk)}`);
    }

    await page.keyboard.press("Shift+Tab");
    const back = await focused();
    if (!back.inside) {
      throw new Error(`Shift+Tab left the recovery modal: ${JSON.stringify(back)}`);
    }

    // Focus dropped on the modal's own prose is still the modal's problem: the
    // next Tab must come back inside rather than walk into the page behind.
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    });
    await page.keyboard.press("Tab");
    const recovered = await focused();
    if (!recovered.inside) {
      throw new Error(`Tab from outside the recovery modal did not come back into it: ${JSON.stringify(recovered)}`);
    }

    await page.keyboard.press("Escape");
    await page.locator(".auto-save-modal").waitFor({ state: "detached", timeout: 5000 });
  } finally {
    await context.close();
  }
}

/**
 * After a review fills the bottom bar, the row scrolls so its last chips stay reachable. Also
 * measures the no-review case so the check can't pass vacuously.
 */
async function assertTheBottomBarChipsSurviveAReview(browser) {
  const withReview = (moves) => ({
    id: "qa-bar-overflow",
    savedAt: 1710000009000,
    gameMode: "PvP",
    moves,
    result: "ongoing",
    label: "Bottom bar QA",
    review: {
      summary: {
        totalMoves: moves.length, accuracy: 41, averageCentipawnLoss: 120,
        redAccuracy: 38, blackAccuracy: 44,
        bestCount: 10, goodCount: 12, inaccuracyCount: 13, mistakeCount: 13, blunderCount: 14,
        reviewedAt: 1710000009000, lineSignature: moves.join(" "),
        keyMoments: moves.slice(0, 3).map((uci, index) => ({
          nodeId: `n${index + 1}`, moveIndex: index, jumpTarget: index, ply: index + 1,
          side: index % 2 === 0 ? "red" : "black", quality: "blunder", swing: 300,
          winPercentLoss: 22, evalBefore: 10, evalAfter: -290,
          bestMove: moves[0], playedMove: uci, note: "A stronger continuation was available.",
        })),
      },
      annotations: moves.map((_uci, index) => ({
        moveIndex: index, evalScore: 10, quality: "best", swing: 0, winPercentLoss: 0,
        reviewNote: "Engine-approved move.",
      })),
    },
  });

  // A line the opening book names, so there is a badge at the end of the row.
  const MOVES = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9"];

  /** Scroll with a wheel: script can scroll an `overflow: hidden` box, a user can't. */
  const read = async (page, cdp) => {
    const before = await page.evaluate(() => {
      const row = document.querySelector(".game-controls");
      const badge = document.querySelector(".opening-badge");
      if (!row || !badge) return { row: Boolean(row), badge: Boolean(badge) };
      const rowBox = row.getBoundingClientRect();
      row.scrollLeft = 0;
      return {
        row: true, badge: true,
        canScroll: row.scrollWidth > row.clientWidth + 1,
        hiddenAtRest: Math.round(Math.max(0, badge.getBoundingClientRect().right - Math.min(rowBox.right, window.innerWidth))),
        hasTitle: Boolean(badge.getAttribute("title")),
        at: { x: Math.round(rowBox.left + rowBox.width / 2), y: Math.round(rowBox.top + rowBox.height / 2) },
      };
    });
    if (!before.row || !before.badge) return before;
    for (let i = 0; i < 12; i++) {
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel", x: before.at.x, y: before.at.y, deltaX: 240, deltaY: 0,
      });
    }
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => {
      const row = document.querySelector(".game-controls");
      const badge = document.querySelector(".opening-badge");
      const rowBox = row.getBoundingClientRect();
      return {
        scrolled: row.scrollLeft > 1,
        reachable: badge.getBoundingClientRect().right <= Math.min(rowBox.right, window.innerWidth) + 2,
      };
    });
    return { ...before, ...after };
  };

  for (const width of [1280, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    try {
      const page = await context.newPage();
      await clearAutoSaveBetweenNavigations(page);
      await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.evaluate((game) => {
        localStorage.setItem("xiangqi:library:v1", JSON.stringify([game]));
      }, withReview(MOVES));
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.waitForTimeout(900);
      await page.locator('button[aria-label="Open game library"]').first().click();
      await page.getByTestId("load-saved-qa-bar-overflow").click();
      await page.waitForTimeout(1600);

      const loaded = await page.evaluate(() => {
        const fen = (document.body.textContent.match(/FEN:\s*(\S+)/) || [])[1] || "";
        return !fen.startsWith("rnbakabnr/9/1c5c1");
      });
      if (!loaded) {
        throw new Error(`The saved game did not load at ${width}px, so nothing below is a reading of it.`);
      }

      const cdp = await context.newCDPSession(page);
      const state = await read(page, cdp);
      if (!state.row || !state.badge) {
        throw new Error(`The bottom bar needs its control row and an opening badge to check: ${JSON.stringify(state)}`);
      }
      if (!state.canScroll && state.hiddenAtRest > 0) {
        throw new Error(`The bottom control row clips badges without allowing scrolling: ${JSON.stringify(state)}`);
      }
      if (state.canScroll && !state.scrolled) {
        throw new Error(
          `At ${width}px a wheel over the bottom control row moved nothing: ${JSON.stringify(state)}. \`.game-controls\` must keep \`overflow-x: auto\` -- with \`hidden\` the row still scrolls to a script and not to a reader, so the review summary silently eats the end of it.`
        );
      }
      if (!state.reachable) {
        throw new Error(
          `At ${width}px the opening badge never came into the control row even scrolled to its end: ${JSON.stringify(state)}.`
        );
      }
      if (!state.hasTitle) {
        throw new Error("The opening badge must carry its full name in a title; it is the first thing the row hides.");
      }
    } finally {
      await context.close();
    }
  }
}

/**
 * Board editor brushes are at least 44x44 on phones, stay 44 on desktop, and the board and
 * palette both fit without scrolling.
 */
async function assertTheBoardEditorBrushesAreThumbSized(browser) {
  const measure = async (page) => {
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(500);
    await page.keyboard.type("Set up a position");
    await page.waitForTimeout(450);
    await page.keyboard.press("Enter");
    await page.waitForSelector(".board-editor-palette", { timeout: 15000 });
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const editor = document.querySelector(".board-editor");
      editor.scrollTop = 0;
      const brushes = [...document.querySelectorAll(".board-editor-brush")];
      const box = editor.getBoundingClientRect();
      const shown = (el) => {
        const r = el.getBoundingClientRect();
        const top = Math.max(r.top, box.top, 0);
        const bottom = Math.min(r.bottom, box.bottom, window.innerHeight);
        return r.height > 0 ? Math.round((100 * Math.max(0, bottom - top)) / r.height) : 0;
      };
      const sizes = brushes.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      return {
        count: brushes.length,
        smallest: sizes.reduce((a, b) => (Math.min(b.w, b.h) < Math.min(a.w, a.h) ? b : a)),
        boardShown: shown(document.querySelector(".board-editor-board .xiangqi-board")),
        paletteShown: shown(document.querySelector(".board-editor-palette")),
      };
    });
  };

  for (const viewport of [{ width: 375, height: 812 }, { width: 320, height: 640 }]) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      await clearAutoSaveBetweenNavigations(page);
      await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
      await page.waitForTimeout(700);
      const result = await measure(page);
      if (result.count < 10) {
        throw new Error(`The editor palette should hold a brush per piece and an eraser; found ${result.count}.`);
      }
      if (result.smallest.w < 44 || result.smallest.h < 44) {
        throw new Error(
          `A board-editor brush is ${result.smallest.w}x${result.smallest.h} at ${viewport.width}x${viewport.height}; a thumb needs 44x44. ${JSON.stringify(result)}`
        );
      }
      if (result.boardShown < 100 || result.paletteShown < 100) {
        throw new Error(
          `The editor's board and palette must both be on screen at the top of the dialog at ${viewport.width}x${viewport.height}; got ${JSON.stringify(result)}.`
        );
      }
    } finally {
      await context.close();
    }
  }

  // The desktop side panel is 190px of four columns; keep it that way rather
  // than letting one rule shrink a mouse's target to make a phone's fit.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(700);
    const result = await measure(page);
    if (result.smallest.w < 44 || result.smallest.h < 44) {
      throw new Error(`A desktop board-editor brush shrank to ${result.smallest.w}x${result.smallest.h}.`);
    }
  } finally {
    await context.close();
  }
}

/**
 * Board action buttons (36px) accept taps in their 44px bleed: a click 3px above the painted
 * button must fire it, and the header must stay 36px.
 */
async function assertAPhoneCanTapTheBoardActionsSlightlyHigh(browser) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    await page.waitForTimeout(600);

    const box = await page.evaluate(() => {
      const el = [...document.querySelectorAll(".mobile-board-actions .mobile-action-btn")]
        .find((candidate) => /more board actions/i.test(candidate.getAttribute("aria-label") || ""));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    if (!box) {
      throw new Error("The phone header has no overflow button to tap.");
    }
    if (Math.round(box.height) !== 36 || Math.round(box.width) !== 36) {
      throw new Error(
        `The board action chrome is meant to stay 36x36 and bleed its hit area; found ${JSON.stringify(box)}.`
      );
    }

    const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y) - 3 };
    if (point.y >= box.y) {
      throw new Error(`The tap point ${JSON.stringify(point)} is inside the button, so it proves nothing.`);
    }

    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(500);
    const opened = await page.evaluate(() => Boolean(document.querySelector('#mobile-board-action-menu[role="menu"]')));
    if (!opened) {
      // Report the geometry rather than guess a cause; the margin is 1px, so sub-pixel layout decides it.
      const why = await page.evaluate(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        const chain = [];
        for (let node = hit; node && chain.length < 4; node = node.parentElement) {
          chain.push(`${node.tagName.toLowerCase()}.${String(node.className || "").trim().split(/\s+/)[0] || ""}`);
        }
        const button = [...document.querySelectorAll(".mobile-board-actions .mobile-action-btn")]
          .find((candidate) => /more board actions/i.test(candidate.getAttribute("aria-label") || ""));
        const header = button && button.closest(".mobile-board-header");
        const style = button && getComputedStyle(button, "::after");
        const headerStyle = header && getComputedStyle(header);
        return {
          atPoint: chain.length ? chain : ["nothing"],
          bleed: button && getComputedStyle(button).getPropertyValue("--tap-bleed").trim(),
          afterInset: style && `${style.top} ${style.right} ${style.bottom} ${style.left}`,
          headerClip: headerStyle && `${headerStyle.overflow} / clip-margin ${headerStyle.overflowClipMargin}`,
          headerRect: header && JSON.stringify(header.getBoundingClientRect().toJSON()),
          dialogs: document.querySelectorAll('[role="dialog"]').length,
        };
      }, [point.x, point.y]);
      await page.screenshot({ path: `/tmp/xiangqi-tap-bleed-failure-${Date.now()}.png` });
      throw new Error(
        `A tap ${Math.round(box.y) - point.y}px above the overflow button did not open its menu. ` +
        `Tapped ${JSON.stringify(point)} for a button at ${JSON.stringify(box)}. ` +
        `At that point: ${why.atPoint.join(" < ")}. --tap-bleed ${why.bleed}, ::after inset ${why.afterInset}, ` +
        `header ${why.headerClip} rect ${why.headerRect}, dialogs open ${why.dialogs}.`
      );
    }
  } finally {
    await context.close();
  }
}

/** Palette commands set each notation (findable by "chinese", "coordinates", "wxf"); the current one is disabled. */
async function assertNotationCanBeChosenFromThePalette(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 10000 });

  const firstMove = () => page.evaluate(() => {
    const row = document.querySelector('[data-testid="move-tree-row-label-0"]')?.parentElement;
    return (row?.textContent || "").replace(/\s+/g, " ").trim();
  });

  const pick = async (query, expectedLabel) => {
    await page.getByTestId("command-palette-btn").click();
    await page.waitForSelector("[data-command-input]", { timeout: 5000 });
    await page.fill("[data-command-input]", query);
    await page.waitForSelector('.command-palette-list [role="option"]', { timeout: 5000 });
    const ranked = await page.$$eval('.command-palette-list [role="option"]', (nodes) =>
      nodes.map((node) => ({ text: node.textContent.trim(), disabled: node.getAttribute("aria-disabled") }))
    );
    if (!ranked.length || !ranked[0].text.startsWith(expectedLabel)) {
      throw new Error(`Typing "${query}" ranked: ${JSON.stringify(ranked.map((r) => r.text))}`);
    }
    await page.keyboard.press("Enter");
    await page.waitForSelector("[data-command-input]", { state: "detached", timeout: 5000 });
    return ranked;
  };

  // WXF is the default, so the Chinese command is live and the WXF one is not.
  const started = await firstMove();
  if (!/C2=5/.test(started)) throw new Error(`Expected WXF to start; the first move read "${started}".`);

  await pick("chinese", "Write moves in Chinese");
  await page.waitForFunction(() => {
    const row = document.querySelector('[data-testid="move-tree-row-label-0"]')?.parentElement;
    // Match the whole move: the piece glyph alone appears in every notation.
    return /\u70ae\u4e8c\u5e73\u4e94/.test(row?.textContent || "");
  }, null, { timeout: 5000 });

  await pick("coordinates", "Write moves in coordinates");
  await page.waitForFunction(() => {
    const row = document.querySelector('[data-testid="move-tree-row-label-0"]')?.parentElement;
    // The move list renders UCI as an arrow pair, not as the raw `h2e2` a
    // share link carries.
    return /H2\u2192E2/.test(row?.textContent || "");
  }, null, { timeout: 5000 });

  // The one in use is offered and refused, rather than quietly absent.
  await page.getByTestId("command-palette-btn").click();
  await page.waitForSelector("[data-command-input]", { timeout: 5000 });
  await page.fill("[data-command-input]", "write moves");
  await page.waitForSelector('.command-palette-list [role="option"]', { timeout: 5000 });
  const all = await page.$$eval('.command-palette-list [role="option"]', (nodes) =>
    nodes.map((node) => ({ text: node.textContent.trim(), disabled: node.getAttribute("aria-disabled") }))
  );
  const inUse = all.find((row) => row.text.startsWith("Write moves in coordinates"));
  if (!inUse || inUse.disabled !== "true") {
    throw new Error(`The notation in use should be listed and disabled: ${JSON.stringify(all)}`);
  }
  if (all.filter((row) => row.text.startsWith("Write moves in")).length !== 3) {
    throw new Error(`Expected all three notations to be offered: ${JSON.stringify(all)}`);
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-command-input]", { state: "detached", timeout: 5000 });

  /** Restore WXF: notation is persisted and later assertions read the move list. */
  await pick("wxf letters", "Write moves in WXF letters");
  await page.waitForFunction(() => {
    const row = document.querySelector('[data-testid="move-tree-row-label-0"]')?.parentElement;
    return /C2=5/.test(row?.textContent || "");
  }, null, { timeout: 5000 });
  const restored = await page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}").notationStyle;
    } catch {
      return "(unreadable)";
    }
  });
  // WXF is what English uses anyway, so it is stored as no choice (`pickedNotation`).
  if (restored !== undefined) {
    throw new Error(`This assertion must leave the notation on English's own WXF; it left "${restored}".`);
  }
}

/** "mute" finds a palette command that silences the app, survives a reload, and agrees with the settings row. */
async function assertSoundCanBeMutedFromThePalette(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const storedSound = () => page.evaluate(() => {
    try {
      const raw = localStorage.getItem("xiangqi:preferences:v1");
      return raw ? JSON.parse(raw).soundEnabled : undefined;
    } catch {
      return "(unreadable)";
    }
  });
  const settingsRow = async () => {
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.waitForTimeout(250);
    const state = await page.evaluate(() => {
      const group = document.querySelector('[aria-labelledby="settings-sound-label"]');
      if (!group) return null;
      return [...group.querySelectorAll("button")].map((button) => ({
        label: button.textContent.trim(),
        pressed: button.getAttribute("aria-pressed"),
      }));
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    return state;
  };

  const runSoundCommand = async (expectedLabel) => {
    await page.getByTestId("command-palette-btn").click();
    await page.waitForSelector("[data-command-input]", { timeout: 5000 });
    await page.fill("[data-command-input]", "mute");
    await page.waitForSelector('.command-palette-list [role="option"]', { timeout: 5000 });
    const ranked = await page.$$eval('.command-palette-list [role="option"]', (nodes) =>
      nodes.map((node) => node.textContent.trim())
    );
    if (!ranked.length || !ranked[0].startsWith(expectedLabel)) {
      throw new Error(`Typing "mute" ranked: ${JSON.stringify(ranked)} (wanted "${expectedLabel}" first)`);
    }
    await page.keyboard.press("Enter");
    await page.waitForSelector("[data-command-input]", { state: "detached", timeout: 5000 });
  };

  await runSoundCommand("Turn sound off");
  await page.waitForFunction(() => {
    try {
      return JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}").soundEnabled === false;
    } catch {
      return false;
    }
  }, null, { timeout: 5000 });

  const mutedRow = await settingsRow();
  if (!mutedRow || mutedRow.find((button) => button.label === "Off")?.pressed !== "true") {
    throw new Error(`The settings row disagrees with the palette after muting: ${JSON.stringify(mutedRow)}`);
  }

  // A reload, because a preference that does not survive one has not been set.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  if ((await storedSound()) !== false) {
    throw new Error("Muting did not survive a reload.");
  }

  await runSoundCommand("Turn sound on");
  await page.waitForFunction(() => {
    try {
      return JSON.parse(localStorage.getItem("xiangqi:preferences:v1") || "{}").soundEnabled === true;
    } catch {
      return false;
    }
  }, null, { timeout: 5000 });
  const restoredRow = await settingsRow();
  if (!restoredRow || restoredRow.find((button) => button.label === "On")?.pressed !== "true") {
    throw new Error(`The settings row disagrees with the palette after unmuting: ${JSON.stringify(restoredRow)}`);
  }
}

/** On a 390px phone arrows can be toggled both ways from the board's More menu and from the palette. */
async function assertArrowsCanBeTurnedOffOnAPhone(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForSelector(".board-arrow-group", { timeout: 10000 });

  // Assert the top-bar toggle is absent rather than assume the phone layout.
  const toolbarToggle = await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Toggle board arrows and markers"]');
    if (!el) return "absent";
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? "visible" : "hidden";
  });
  if (toolbarToggle === "visible") {
    throw new Error("The 390px layout now shows the top bar Arrows button; this gate's premise is stale.");
  }

  // Route one: the board's More menu. It stays open after toggling.
  const openBoardMenu = async () => {
    const more = page.getByTestId("mobile-more-actions-btn");
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  };
  const runMenuItem = async (name) => {
    await openBoardMenu();
    await page.getByRole("menuitem", { name }).click({ timeout: 5000 });
  };
  await runMenuItem(/^Hide arrows$/);
  await page.waitForFunction(
    () => document.querySelectorAll(".board-arrow-group").length === 0,
    null,
    { timeout: 5000 }
  );
  await runMenuItem(/^Show arrows$/);
  await page.waitForFunction(
    () => document.querySelectorAll(".board-arrow-group").length > 0,
    null,
    { timeout: 5000 }
  );

  // Route two: the palette, by name.

  const runArrowCommand = async (expectedLabel) => {
    // Two taps on a phone: the palette lives behind the board's More menu.
    await openBoardMenu();
    await page.getByTestId("mobile-command-palette-btn").click();
    await page.waitForSelector("[data-command-input]", { timeout: 5000 });
    await page.fill("[data-command-input]", "arrows");
    await page.waitForSelector('.command-palette-list [role="option"]', { timeout: 5000 });
    const ranked = await page.$$eval('.command-palette-list [role="option"]', (nodes) =>
      nodes.map((node) => node.textContent.trim())
    );
    if (!ranked.length || !ranked[0].startsWith(expectedLabel)) {
      throw new Error(
        `Typing "arrows" on a phone ranked: ${JSON.stringify(ranked)} (wanted "${expectedLabel}" first)`
      );
    }
    await page.keyboard.press("Enter");
  };

  await runArrowCommand("Hide arrows and markers");
  await page.waitForFunction(
    () => document.querySelectorAll(".board-arrow-group").length === 0,
    null,
    { timeout: 5000 }
  );

  // Both ways: a preference a reader cannot restore is a worse trap than one
  // they cannot reach.
  await runArrowCommand("Show arrows and markers");
  await page.waitForFunction(
    () => document.querySelectorAll(".board-arrow-group").length > 0,
    null,
    { timeout: 5000 }
  );
}

/** The palette combobox reports aria-expanded/aria-controls only while its listbox exists, and has aria-autocomplete. */
async function assertTheCommandPaletteDoesNotClaimAnEmptyPopup(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByTestId("command-palette-btn").click();
  await page.waitForSelector("[data-command-input]", { timeout: 5000 });

  const comboboxState = () => page.evaluate(() => {
    const input = document.querySelector("[data-command-input]");
    const controls = input.getAttribute("aria-controls");
    return {
      expanded: input.getAttribute("aria-expanded"),
      autocomplete: input.getAttribute("aria-autocomplete"),
      controls,
      controlsResolves: controls ? Boolean(document.getElementById(controls)) : null,
      options: document.querySelectorAll('.command-palette-list [role="option"]').length,
      count: document.querySelector("[data-command-count]")?.textContent?.trim() ?? "",
    };
  });

  const withMatches = await comboboxState();
  if (withMatches.autocomplete !== "list") {
    throw new Error(`The command input should say aria-autocomplete="list"; it said ${withMatches.autocomplete}.`);
  }
  if (withMatches.expanded !== "true" || withMatches.controlsResolves !== true || withMatches.options === 0) {
    throw new Error(`A palette with matches should be an expanded combobox: ${JSON.stringify(withMatches)}`);
  }

  await page.fill("[data-command-input]", "zzzznotacommand");
  await page.waitForFunction(
    () => document.querySelectorAll('.command-palette-list [role="option"]').length === 0,
    null,
    { timeout: 5000 }
  );
  const empty = await comboboxState();
  if (empty.expanded !== "false") {
    throw new Error(`With no matches the combobox still claimed to be expanded: ${JSON.stringify(empty)}`);
  }
  if (empty.controls !== null && empty.controlsResolves !== true) {
    throw new Error(`aria-controls named an element that is not in the document: ${JSON.stringify(empty)}`);
  }
  if (!/no commands match/i.test(empty.count)) {
    throw new Error(`The live region should say what happened; it said "${empty.count}".`);
  }
}

/** An "import" palette command opens the paste field with the caret in it (the palette restores focus on close). */
async function assertPaletteImportsAGameRecord(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByTestId("command-palette-btn").click();
  await page.waitForSelector("[data-command-input]", { timeout: 5000 });
  await page.fill("[data-command-input]", "import");

  const ranked = await page.$$eval(".command-palette-list [role=\"option\"]", (nodes) =>
    nodes.map((node) => node.textContent.trim())
  );
  if (!ranked.length || !ranked[0].startsWith("Import a game record")) {
    throw new Error(
      `Typing "import" in the command palette ranked: ${JSON.stringify(ranked)}`
    );
  }

  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-testid="uci-line-input"]', { timeout: 5000 });
  await page.waitForFunction(
    () => document.activeElement === document.getElementById("new-game-line-input"),
    null,
    { timeout: 5000 }
  );

  // Focus is worth gating only because it makes the field live: a record on the
  // clipboard goes in without the mouse ever moving.
  await page.keyboard.type("1. b2e2 h9g7 2. b0c2");
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-1").waitFor({ timeout: 5000 });
  const landed = await graphCurrentPoint(page, "Red H8+7");
  if (!String(landed || "").includes("Red H8+7")) {
    throw new Error(`Palette-imported line did not land on its final move: ${String(landed || "").trim()}`);
  }
}

async function assertOversizedMoveLineFileRejected(page) {
  const importPath = path.resolve(__dirname, "..", ".move-line-oversized-test.pgn");
  fs.writeFileSync(importPath, "b2e2 ".repeat(42000));

  try {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId("new-game-tab-import").click(); await page.getByTestId("uci-line-file-input").setInputFiles(importPath);
    await page.getByText("File is too large").waitFor({ timeout: 5000 });

    const state = await page.evaluate(() => {
      const input = document.querySelector('[data-testid="uci-line-input"]');
      const importButton = document.querySelector('[data-testid="import-uci-line-btn"]');
      return {
        valueLength: input && "value" in input ? String(input.value).length : -1,
        invalid: input?.getAttribute("aria-invalid") || "",
        describedBy: input?.getAttribute("aria-describedby") || "",
        fileNameVisible: Boolean(document.querySelector(".new-game-file-name")),
        importDisabled: Boolean(importButton?.disabled),
        error: document.querySelector("#new-game-line-error")?.textContent?.trim() || "",
        overflowX: document.body.scrollWidth - document.body.clientWidth,
      };
    });
    if (
      state.valueLength !== 0 ||
      state.invalid !== "true" ||
      !String(state.describedBy).split(/\s+/).includes("new-game-line-error") ||
      state.fileNameVisible ||
      !state.importDisabled ||
      !state.error.includes("Library → Import PGN collection, then Open on board.") ||
      state.overflowX > 2
    ) {
      throw new Error(`Oversized move-line file was not rejected cleanly: ${JSON.stringify(state)}`);
    }
  } finally {
    fs.rmSync(importPath, { force: true });
  }
}

async function assertOversizedMoveLinePasteRejected(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill("b2e2 ".repeat(42000));
  await page.getByText("Move line is too large").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => {
    const input = document.querySelector('[data-testid="uci-line-input"]');
    const importButton = document.querySelector('[data-testid="import-uci-line-btn"]');
    return {
      valueLength: input && "value" in input ? String(input.value).length : -1,
      invalid: input?.getAttribute("aria-invalid") || "",
      describedBy: input?.getAttribute("aria-describedby") || "",
      importDisabled: Boolean(importButton?.disabled),
      error: document.querySelector("#new-game-line-error")?.textContent?.trim() || "",
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    state.valueLength !== 0 ||
    state.invalid !== "true" ||
    !String(state.describedBy).split(/\s+/).includes("new-game-line-error") ||
    !state.importDisabled ||
    !state.error.includes("1024 moves or fewer") ||
    state.overflowX > 2
  ) {
    throw new Error(`Oversized pasted move line was not rejected cleanly: ${JSON.stringify(state)}`);
  }
}

async function assertFenTaggedMoveLineImport(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill([
    '[Variant "Xiangqi"]',
    '[FEN "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 17"]',
    "",
    "17... h9g7 *",
  ].join("\n"));
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  const labels = await page.locator(".mtree-num").allTextContents();
  const firstLabel = String(labels[0] || "").trim();
  if (firstLabel !== "17...") {
    throw new Error(`FEN-tagged import did not use black-to-move numbering: ${firstLabel}`);
  }

  const fen = await page.locator(".bottombar-fen").getAttribute("title");
  // ` 1 18`: the clock tag was 0 and h9g7 is a quiet move.
  if (!fen || !fen.includes(" w - - 1 18")) {
    throw new Error(`FEN-tagged import did not advance from the tagged root FEN: ${fen}`);
  }
}

async function assertDialogsBlockMoveShortcuts(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-import').click(); await page.getByTestId("uci-line-input").fill('[Variant "Xiangqi"]\n1. B2E2 h9g7 2. b0c2');
  await page.getByTestId("import-uci-line-btn").click();
  await page.getByTestId("move-tree-row-label-1").waitFor({ timeout: 5000 });
  const beforePoint = (await graphCurrentPoint(page, "Ply 3")).trim();
  if (!beforePoint.includes("Move 2")) {
    throw new Error(`Shortcut guard setup did not land on ply 3: ${beforePoint}`);
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.waitForFunction(() => {
    const dialog = document.querySelector(".new-game-menu");
    return Boolean(dialog && dialog.contains(document.activeElement));
  }, null, { timeout: 5000 });
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });

  const afterPoint = String(await page.getByTestId("graph-current-point").textContent() || "").trim();
  if (afterPoint !== beforePoint) {
    throw new Error(`Move navigation shortcut changed the game behind a dialog. Before: ${beforePoint}; after: ${afterPoint}`);
  }
}

/**
 * With a dialog open and focus on body, arrow keys must not navigate the game behind it.
 * Shortcuts work before and after.
 */
async function assertAnOpenDialogHoldsTheMoveShortcuts(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,h0g2,i9h9", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  const point = async () =>
    String((await page.getByTestId("graph-current-point").textContent()) || "").trim();

  const atLatest = (await graphCurrentPoint(page, "Move 2")).trim();
  if (!/Black .*Move 2$/.test(atLatest)) throw new Error(`Setup did not land on ply 4: ${atLatest}`);

  // With nothing open the shortcut must work, or the rest of this proves nothing.
  await page.keyboard.press("ArrowUp");
  await page.waitForFunction(() => /Start/i.test(
    document.querySelector('[data-testid="graph-current-point"]')?.textContent || ""
  ), null, { timeout: 5000 });
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(() => /Black .*Move 2$/.test(
    document.querySelector('[data-testid="graph-current-point"]')?.textContent || ""
  ), null, { timeout: 5000 });

  await page.getByTestId("command-palette-btn").click();
  await page.waitForSelector("[data-command-input]", { timeout: 5000 });

  // A click on the palette's own chrome must not cost it the focus, because a
  // palette that cannot be typed into is the whole point of one gone.
  await page.locator("[data-command-count]").click();
  const afterClick = await page.evaluate(() => ({
    tag: document.activeElement ? document.activeElement.tagName : "(none)",
    isField: document.activeElement === document.querySelector("[data-command-input]"),
  }));
  if (!afterClick.isField) {
    throw new Error(`Clicking the palette's count line moved focus to ${JSON.stringify(afterClick)}.`);
  }

  // Then force the condition the guard is actually for: focus outside the
  // dialog, however it got there.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const focus = await page.evaluate(() => ({
    tag: document.activeElement ? document.activeElement.tagName : "(none)",
    inDialog: Boolean(document.activeElement && document.activeElement.closest('[role="dialog"]')),
  }));
  if (focus.inDialog) {
    throw new Error(
      `This gate needs focus outside the dialog to mean anything; blurring left it on ${JSON.stringify(focus)}.`
    );
  }

  const beforeArrows = await point();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(250);
  const afterArrows = await point();
  if (afterArrows !== beforeArrows) {
    throw new Error(
      `Arrow keys moved the game behind the open command palette. Before: ${beforeArrows}; after: ${afterArrows}`
    );
  }

  // Escape closes it from outside the dialog too, and the shortcut comes back
  // rather than the dialog having turned it off for good.
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-command-input]", { state: "detached", timeout: 5000 });
  await page.keyboard.press("ArrowUp");
  await page.waitForFunction(() => /Start/i.test(
    document.querySelector('[data-testid="graph-current-point"]')?.textContent || ""
  ), null, { timeout: 5000 });
}

/**
 * A FEN that parses but breaks a rule can be opened in the editor to fix by hand; an unparseable
 * one still opens the editor on the current game.
 */
async function assertARefusedFenCanBeFixedByHand(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  const editorButton = page.getByTestId("open-board-editor-btn");
  const openDialog = async () => {
    await page.getByRole("button", { name: "Start new game" }).click();
    await page.getByTestId('new-game-tab-setup').click(); await page.waitForSelector(".new-game-fen-input", { timeout: 10000 });
  };

  // Nothing refused: the button means what it always meant.
  await openDialog();
  if (String(await editorButton.textContent() || "").trim() !== "Set up the board by hand") {
    throw new Error(`With nothing refused the button should offer a fresh board: ${await editorButton.textContent()}`);
  }
  await page.keyboard.press("Escape");
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });

  // A layout that draws no board is still a dead end, and must not pretend.
  await openDialog();
  await page.getByTestId('new-game-tab-setup').click(); await page.locator(".new-game-fen-input").fill("not a position at all");
  await page.locator(".new-game-fen-form button[type=submit]").click();
  await page.waitForSelector("#new-game-fen-error", { timeout: 5000 });
  if (String(await editorButton.textContent() || "").trim() !== "Set up the board by hand") {
    throw new Error(`An unreadable layout has no position to carry: ${await editorButton.textContent()}`);
  }
  await page.keyboard.press("Escape");
  await page.locator(".new-game-menu").waitFor({ state: "detached", timeout: 5000 });

  // A board that breaks a rule: two generals on the d-file, facing.
  await openDialog();
  await page.getByTestId('new-game-tab-setup').click(); await page.locator(".new-game-fen-input").fill("3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1");
  await page.locator(".new-game-fen-form button[type=submit]").click();
  await page.waitForSelector("#new-game-fen-error", { timeout: 5000 });
  if (String(await editorButton.textContent() || "").trim() !== "Fix this position by hand") {
    throw new Error(`A refused board should be offered for fixing: ${await editorButton.textContent()}`);
  }

  await editorButton.click();
  await page.waitForSelector('[data-testid="board-editor"]', { timeout: 10000 });
  await page.waitForTimeout(400);
  const carried = await page.evaluate(() => ({
    fen: document.querySelector('[data-testid="editor-fen"]')?.value || "",
    pieces: document.querySelectorAll(".board-editor .pieces-layer .piece").length,
    problem: document.querySelector('[data-testid="editor-problem"]')?.textContent?.trim() || "",
    done: document.querySelector('[data-testid="editor-done"]')?.disabled,
  }));
  if (carried.fen !== "3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1" || carried.pieces !== 2) {
    throw new Error(`The editor opened on something other than the refused position: ${JSON.stringify(carried)}`);
  }
  if (!/generals face each other/.test(carried.problem) || carried.done !== true) {
    throw new Error(`The editor should repeat the refusal and hold Done: ${JSON.stringify(carried)}`);
  }

  // One general one square sideways, and it is a position again.
  await page.locator('.board-editor .hitbox[data-file="4"][data-rank="0"]').click();
  await page.waitForTimeout(200);
  await page.locator('.board-editor .hitbox[data-file="3"][data-rank="0"]').click();
  await page.waitForTimeout(300);
  const fixed = await page.evaluate(() => ({
    fen: document.querySelector('[data-testid="editor-fen"]')?.value || "",
    problem: document.querySelector('[data-testid="editor-problem"]')?.textContent?.trim() || "",
    done: document.querySelector('[data-testid="editor-done"]')?.disabled,
  }));
  if (fixed.done !== false || /face each other/.test(fixed.problem)) {
    throw new Error(`Moving the general off the file should answer the refusal: ${JSON.stringify(fixed)}`);
  }
  await page.getByTestId("editor-done").click();
  await page.waitForSelector('[data-testid="board-editor"]', { state: "detached", timeout: 5000 });
  const onBoard = await page.evaluate(() =>
    document.querySelector(".bottombar-fen")?.getAttribute("title") || "");
  if (!/^3k5\/9\/9\/9\/9\/9\/9\/9\/9\/4K4 w/.test(onBoard)) {
    throw new Error(`Done loaded ${JSON.stringify(onBoard)} rather than the position as fixed.`);
  }

  // The carried board is one-shot: opening the editor from the palette must not reuse it.
  const openFromPalette = async () => {
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(400);
    await page.keyboard.type("Set up a position");
    await page.waitForTimeout(400);
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="board-editor"]', { timeout: 15000 });
    await page.waitForTimeout(400);
    return page.evaluate(() => document.querySelector('[data-testid="editor-fen"]')?.value || "");
  };

  const afterApply = await openFromPalette();
  if (!afterApply.startsWith("3k5/9/9/9/9/9/9/9/9/4K4")) {
    throw new Error(`After a fix was applied the palette opened on a stale board: ${JSON.stringify(afterApply)}`);
  }
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForSelector('[data-testid="board-editor"]', { state: "detached", timeout: 5000 });

  // Same again for a refusal that was carried in and then abandoned.
  await openDialog();
  await page.getByTestId('new-game-tab-setup').click(); await page.locator(".new-game-fen-input").fill("4k4/9/9/9/9/9/9/9/9/4KR3 w - - 0 1");
  await page.locator(".new-game-fen-form button[type=submit]").click();
  await page.waitForSelector("#new-game-fen-error", { timeout: 5000 });
  await editorButton.click();
  await page.waitForSelector('[data-testid="board-editor"]', { timeout: 10000 });
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForSelector('[data-testid="board-editor"]', { state: "detached", timeout: 5000 });

  const afterCancel = await openFromPalette();
  if (!afterCancel.startsWith("3k5/9/9/9/9/9/9/9/9/4K4")) {
    throw new Error(`After a carried board was abandoned the palette opened on it anyway: ${JSON.stringify(afterCancel)}`);
  }
}

/** The editor's FEN box accepts a pasted FEN, can be copied out, and keeps a half-typed FEN until a piece is placed. */
async function assertTheBoardEditorTakesAndGivesAFen(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByTestId("open-board-editor-btn").click();
  await page.waitForSelector('[data-testid="board-editor"]', { timeout: 5000 });

  const field = page.getByTestId("editor-fen");
  const read = () => page.evaluate(() => ({
    fen: document.querySelector('[data-testid="editor-fen"]')?.value || "",
    pieces: document.querySelectorAll(".board-editor .pieces-layer .piece").length,
    black: document.querySelector('[data-testid="editor-side-black"]')?.getAttribute("aria-pressed") === "true",
    notice: document.querySelector('[data-testid="editor-fen-notice"]')?.textContent?.trim() || "",
    // A `role="status"` announces once and is gone. These are what a reader
    // who tabs back to the field to fix it is told.
    invalid: document.querySelector('[data-testid="editor-fen"]')?.getAttribute("aria-invalid") || "",
    describedBy: (() => {
      const id = document.querySelector('[data-testid="editor-fen"]')?.getAttribute("aria-describedby");
      return id ? (document.getElementById(id)?.textContent?.trim() || "(no such element)") : "";
    })(),
    problem: document.querySelector('[data-testid="editor-problem"]')?.textContent?.trim() || "",
    done: document.querySelector('[data-testid="editor-done"]')?.disabled,
  }));

  const opened = await read();
  if (!/^rnbakabnr\/9\/1c5c1/.test(opened.fen) || opened.pieces !== 32) {
    throw new Error(`The editor opened showing ${JSON.stringify(opened)} rather than the position it was given.`);
  }
  const box = await field.boundingBox();
  if (!box || box.height < 44) throw new Error(`The FEN field is ${box && Math.round(box.height)}px tall; a touch target is 44.`);

  // An endgame typed in by hand, side and all.
  await field.fill("3k5/9/9/9/9/9/9/9/9/4KR3 b - - 0 1");
  await page.getByTestId("editor-fen-load").click();
  const loaded = await read();
  if (loaded.pieces !== 3) throw new Error(`Loading a three-piece endgame left ${loaded.pieces} pieces.`);
  if (!loaded.black) throw new Error("The FEN named Black to move and the editor did not take it.");
  if (loaded.done !== false) throw new Error(`A legal loaded position left Done disabled: ${JSON.stringify(loaded)}`);
  if (loaded.fen !== "3k5/9/9/9/9/9/9/9/9/4KR3 b - - 0 1") {
    throw new Error(`After loading, the field should describe the board: ${JSON.stringify(loaded.fen)}`);
  }

  // Something that is not a position leaves the board alone and says so.
  await field.fill("not a position at all");
  await page.getByTestId("editor-fen-load").click();
  const refused = await read();
  if (!refused.notice) throw new Error("An unreadable FEN was refused silently.");
  if (refused.invalid !== "true" || refused.describedBy !== refused.notice) {
    throw new Error(`A refused FEN left the field unmarked for a screen reader: ${JSON.stringify(refused)}`);
  }
  if (refused.pieces !== 3) throw new Error(`An unreadable FEN changed the board to ${refused.pieces} pieces.`);
  if (refused.fen !== "not a position at all") {
    throw new Error(`A refused draft was overwritten rather than left to be corrected: ${JSON.stringify(refused.fen)}`);
  }

  // Placing a piece means the field is describing the board again.
  await page.locator('.board-editor .hitbox[data-file="0"][data-rank="0"]').click();
  const painted = await read();
  if (painted.notice) throw new Error(`The refusal outlived the edit that answered it: ${JSON.stringify(painted.notice)}`);
  if (painted.invalid || painted.describedBy) {
    throw new Error(`The field still reads as invalid after the edit that answered it: ${JSON.stringify(painted)}`);
  }
  if (painted.pieces !== 4 || !/^3k5/.test(painted.fen)) {
    throw new Error(`After placing a piece the field should follow the board: ${JSON.stringify(painted)}`);
  }

  // And the position the editor hands over is the one the field showed.
  await field.fill("3k5/9/9/9/9/9/9/9/9/4KR3 w - - 0 1");
  await page.getByTestId("editor-fen-load").click();
  await page.getByTestId("editor-done").click();
  await page.waitForSelector('[data-testid="board-editor"]', { state: "detached", timeout: 5000 });
  const onBoard = await page.evaluate(() =>
    document.querySelector(".bottombar-fen")?.getAttribute("title") || "");
  if (!onBoard.startsWith("3k5/9/9/9/9/9/9/9/9/4KR3 w")) {
    throw new Error(`Done loaded ${JSON.stringify(onBoard)} rather than the position in the field.`);
  }
}

/** At 320px with 200% text (Chrome's font setting) the editor's FEN field stays usably wide. */
async function assertTheBoardEditorFenFieldSurvivesLargeText(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  try {
    const page = await context.newPage();
    await clearAutoSaveBetweenNavigations(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 32 } });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    // The top bar is display:none below 900px, so the phone route in is the
    // board-actions button rather than the toolbar's.
    await page.getByRole("button", { name: "Open new game menu" }).click();
    await page.getByTestId('new-game-tab-setup').click(); await page.getByTestId("open-board-editor-btn").click();
    await page.waitForSelector('[data-testid="editor-fen"]', { timeout: 15000 });
    await page.waitForTimeout(300);

    const measured = await page.evaluate(() => {
      const box = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return { w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) };
      };
      return {
        row: box(".board-editor-fen-row"),
        field: box('[data-testid="editor-fen"]'),
        load: box('[data-testid="editor-fen-load"]'),
        copy: box('[data-testid="editor-fen-copy"]'),
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    const { row, field, load, copy } = measured;
    if (!row || !field || !load || !copy) throw new Error(`The FEN row did not render: ${JSON.stringify(measured)}`);
    if (field.w < row.w * 0.6) {
      throw new Error(
        `The FEN field is ${field.w}px of a ${row.w}px row; the buttons squeezed it out. ${JSON.stringify(measured)}`
      );
    }
    for (const [name, control] of [["field", field], ["Load", load], ["Copy", copy]]) {
      if (control.right > row.right + 1) {
        throw new Error(`The ${name} runs ${control.right - row.right}px past its row. ${JSON.stringify(measured)}`);
      }
      if (control.h < 44) {
        throw new Error(`The ${name} is ${control.h}px tall at 200% text; a touch target is 44. ${JSON.stringify(measured)}`);
      }
    }
    if (measured.overflowX > 2) {
      throw new Error(`The editor pushed the page ${measured.overflowX}px sideways. ${JSON.stringify(measured)}`);
    }
  } finally {
    await context.close();
  }
}

/**
 * Text fields are 16px on touch (iOS zooms smaller fields and never zooms back) and 44px tall.
 * Measured with offsetHeight: the new-game menu animates from scale(0.97). One page per dialog.
 */
async function assertThumbSizedTextFields(browser) {
  const measure = (page, selector) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { px: Number(parseFloat(cs.fontSize).toFixed(1)), h: el.offsetHeight };
    }, selector);

  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    try {
      const fresh = async () => {
        const page = await context.newPage();
        await clearAutoSaveBetweenNavigations(page);
        await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
        return page;
      };
      const found = [];

      let page = await fresh();
      await page.getByRole("button", { name: "Open game library" }).click();
      await page.waitForSelector(".lib-search", { timeout: 20000 });
      found.push(["library search", await measure(page, ".lib-search")]);
      await page.close();

      // Below 900px the top bar is `display: none`, so the phone's way into the
      // new-game dialog is the board's own action row.
      page = await fresh();
      await page.getByRole("button", { name: "Open new game menu" }).click();
      await page.getByTestId('new-game-tab-setup').click(); await page.waitForSelector(".new-game-fen-input", { timeout: 20000 });
      found.push(["new-game FEN", await measure(page, ".new-game-fen-input")]);
      await page.getByTestId("new-game-tab-import").click();
      found.push(["new-game move line", await measure(page, ".new-game-line-input")]);
      await page.getByTestId('new-game-tab-setup').click(); await page.getByTestId("open-board-editor-btn").click();
      await page.waitForSelector('[data-testid="editor-fen"]', { timeout: 25000 });
      await page.waitForTimeout(300);
      found.push(["editor FEN", await measure(page, '[data-testid="editor-fen"]')]);
      await page.close();

      for (const [name, info] of found) {
        if (!info) {
          throw new Error(`At ${viewport.width}px the ${name} field was not on screen to measure.`);
        }
        if (info.px < 16) {
          throw new Error(
            `At ${viewport.width}px the ${name} field computes ${info.px}px; iOS Safari zooms the page in on anything under 16px and never zooms back out.`
          );
        }
        if (info.h < 44) {
          throw new Error(
            `At ${viewport.width}px the ${name} field is ${info.h}px tall; a text field a thumb has to hit exactly wants the 44px every other control here gets.`
          );
        }
      }
    } finally {
      await context.close();
    }
  }
}

/**
 * "Set up the board by hand" closes the New Game menu (no two modals at once) and keeps the
 * mode chosen in it, captured when the editor opens.
 */
async function assertTheBoardEditorStandsAloneAndKeepsTheChosenMode(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  // The bottom bar badge; the board stage heading is hidden at every width.
  const modeHeading = async () =>
    String((await page.locator(".game-mode-badge").first().textContent()) || "").trim();
  if ((await modeHeading()) !== "Local board") {
    throw new Error(`Expected to start on the local board; the heading read "${await modeHeading()}".`);
  }

  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByRole("button", { name: /^You play Red\b/ }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByTestId("open-board-editor-btn").click();
  await page.waitForSelector("[data-testid=\"board-editor\"]", { timeout: 5000 });

  const modals = await page.$$eval('[aria-modal="true"]', (nodes) =>
    nodes.map((node) => node.getAttribute("aria-label") || node.className)
  );
  if (modals.length !== 1 || modals[0] !== "Set up a position") {
    throw new Error(`The editor should be the only modal on screen; found ${JSON.stringify(modals)}.`);
  }

  // One Tab is all it took to fall out of the editor into the menu behind it.
  await page.keyboard.press("Tab");
  const held = await page.evaluate(() => {
    const editor = document.querySelector('[data-testid="board-editor"]');
    const active = document.activeElement;
    return {
      inside: Boolean(editor && active && editor.contains(active)),
      landedOn: active ? active.tagName + "." + String(active.className || "").split(/\s+/)[0] : "(none)",
    };
  });
  if (!held.inside) {
    throw new Error(`Tab left the board editor and landed on ${held.landedOn}.`);
  }

  await page.getByTestId("editor-start").click();
  await page.getByTestId("editor-done").click();
  await page.waitForSelector("[data-testid=\"board-editor\"]", { state: "detached", timeout: 5000 });

  // The chosen mode must survive the menu closing.
  await page.waitForFunction(() => {
    const badge = document.querySelector(".game-mode-badge");
    return badge && badge.textContent.trim() === "You play Red";
  }, null, { timeout: 5000 }).catch(async () => {
    throw new Error(`The mode chosen in New Game did not survive the editor; the heading reads "${await modeHeading()}".`);
  });
}

async function assertBoardMarkersSurviveSelection(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('.hitbox[data-file="4"][data-rank="4"]').focus();
  const markerShortcuts = await page.evaluate(() => document.activeElement?.getAttribute("aria-keyshortcuts") || "");
  if (!markerShortcuts.includes("Shift+Enter") || !markerShortcuts.includes("Shift+Space")) {
    throw new Error(`Board markers are not keyboard discoverable from square shortcuts: ${markerShortcuts}`);
  }

  await page.keyboard.press("Shift+Enter");
  await page.waitForFunction(() => document.querySelectorAll(".marker-highlight").length === 1, null, { timeout: 5000 });
  await page.keyboard.press("Shift+Space");
  await page.waitForFunction(() => document.querySelectorAll(".marker-highlight").length === 0, null, { timeout: 5000 });

  await page.locator('button[aria-label="Toggle board arrows and markers"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="4"]').focus();
  const hiddenMarkerShortcuts = await page.evaluate(() => document.activeElement?.getAttribute("aria-keyshortcuts") || "");
  if (hiddenMarkerShortcuts.includes("Shift+Enter") || hiddenMarkerShortcuts.includes("Shift+Space")) {
    throw new Error(`Hidden marker mode should not advertise marker shortcuts: ${hiddenMarkerShortcuts}`);
  }
  await page.keyboard.press("Shift+Enter");
  await page.waitForTimeout(100);
  const hiddenMarkerCount = await page.locator(".marker-highlight").count();
  if (hiddenMarkerCount !== 0) {
    throw new Error(`Hidden marker mode created an invisible marker: ${hiddenMarkerCount}`);
  }
  await page.locator('button[aria-label="Toggle board arrows and markers"]').click();

  await page.locator('.hitbox[data-file="4"][data-rank="4"]').click({ button: "right" });
  await page.waitForFunction(() => document.querySelectorAll(".marker-highlight").length === 1, null, { timeout: 5000 });

  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  const markerCountAfterSelect = await page.locator(".marker-highlight").count();
  if (markerCountAfterSelect !== 1) {
    throw new Error(`Board marker cleared during piece selection: ${markerCountAfterSelect}`);
  }

  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.waitForFunction(() => document.querySelectorAll(".marker-highlight").length === 0, null, { timeout: 5000 });
}

async function assertMobileBoardLayout(page, viewport) {
  await page.setViewportSize(viewport);
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(500);

  const layout = await page.evaluate(() => {
    const toRect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };
    };

    return {
      body: {
        scrollWidth: document.body.scrollWidth,
        clientWidth: document.body.clientWidth,
      },
      boardSurface: toRect(".xiangqi-board"),
      mobileHeader: toRect(".mobile-board-header"),
      mobileNav: toRect(".mobile-board-nav"),
      mobileFirstLabel: document.querySelector(".mobile-board-nav .mobile-nav-btn")?.getAttribute("aria-label") || "",
      mobilePositionText: document.querySelector(".mobile-nav-label")?.textContent?.trim() || "",
      mobilePositionLabel: document.querySelector(".mobile-nav-label")?.getAttribute("aria-label") || "",
      bottomTab: toRect(".mobile-tab-bar"),
      hitboxCount: document.querySelectorAll(".hitbox").length,
    };
  });

  if (layout.body.scrollWidth > layout.body.clientWidth + 2) {
    throw new Error(
      `Horizontal overflow at ${viewport.width}x${viewport.height}: ${layout.body.scrollWidth} > ${layout.body.clientWidth}`
    );
  }
  if (layout.hitboxCount !== 90) {
    throw new Error(`Expected 90 board hitboxes, found ${layout.hitboxCount}.`);
  }
  if (
    layout.mobileFirstLabel !== "Go to first position" ||
    layout.mobilePositionText !== "No moves" ||
    layout.mobilePositionLabel !== "No moves"
  ) {
    throw new Error(`Mobile move navigation labels were unclear: ${JSON.stringify(layout)}`);
  }
  rectWithinLayout(layout);
}

/**
 * Typing in a field never triggers board shortcuts (arrow keys in WatchControls, letters in
 * App.tsx). The library search is outside any dialog, so only the tagName guard protects it.
 */
async function assertTypingDoesNotDriveTheBoard(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-typing-game",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2"],
      result: "ongoing",
      label: "Typing guard QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });

  const activeMove = () => page.evaluate(() =>
    window.mtreeText(document.querySelector('[data-testid="move-tree-active"]')).trim());
  await page.waitForFunction(() =>
    Boolean(document.querySelector('[data-testid="move-tree-active"]')), null, { timeout: 10000 });
  const atStart = await activeMove();

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByLabel("Search library").click();
  await page.keyboard.type("typ");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  const whileTyping = await activeMove();

  if (whileTyping !== atStart) {
    throw new Error(
      `Arrow keys navigated the game while typing in the library search: "${atStart}" -> "${whileTyping}"`
    );
  }

  // Letter shortcuts (f, t/r/e, space) are a separate listener with their own guard.
  const piecePlacement = () => page.evaluate(() =>
    document.querySelector('[class*="piece"][style]')?.getAttribute("style") || "");
  const placedBefore = await piecePlacement();
  await page.keyboard.type("ftre");
  await page.waitForTimeout(150);
  const placedAfter = await piecePlacement();
  if (!placedBefore || placedAfter !== placedBefore) {
    throw new Error(
      `Letter shortcuts fired while typing in the library search: board went "${placedBefore}" -> "${placedAfter}"`
    );
  }
  if (await page.getByLabel("Search library").inputValue() === "") {
    throw new Error("The search field took none of the typing, so the check above proves nothing");
  }

  // The note textarea is spared by the TEXTAREA arm alone.
  await page.locator('button[aria-label="Open game library"]').click();
  const note = page.locator('[data-testid="move-comment-input"]');
  if (await note.count()) {
    await note.first().click();
    await page.keyboard.type("note");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    const whileWritingNote = await activeMove();
    if (whileWritingNote !== atStart) {
      throw new Error(
        `Arrow keys navigated the game while writing a move note: "${atStart}" -> "${whileWritingNote}"`
      );
    }
  } else {
    throw new Error("Move note field not found; this check no longer covers the textarea guard");
  }

  // Arrow keys in the annotation select change the option only.
  await page.evaluate(() => {
    // Open via the attribute: clicking the summary toggles and could close it.
    document.querySelector('[data-testid="imported-glyphs"]')?.setAttribute("open", "");
  });
  const picker = page.getByLabel("Add study annotation");
  if (await picker.count()) {
    await picker.first().focus();
    const focused = await page.evaluate(() => document.activeElement?.tagName || "");
    if (focused !== "SELECT") {
      throw new Error(`Annotation select did not take focus (got ${focused}); this check proves nothing`);
    }
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    const whileChoosing = await activeMove();
    if (whileChoosing !== atStart) {
      throw new Error(
        `Arrow keys navigated the game while choosing an annotation: "${atStart}" -> "${whileChoosing}"`
      );
    }
  }

  // Modifier chords (Cmd/Alt+Left = Back) belong to the browser.
  await page.locator(".board-grid, .board-wrap, body").first().click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+ArrowLeft");
  await page.keyboard.press("Alt+ArrowLeft");
  await page.waitForTimeout(150);
  const afterChord = await activeMove();
  if (afterChord !== atStart) {
    throw new Error(
      `A modifier chord navigated the game: "${atStart}" -> "${afterChord}"`
    );
  }

  // The control. Without it "nothing moved" could mean the shortcut is broken
  // everywhere, or that this line never had a move to step back from.
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(150);
  const afterBoardArrow = await activeMove();
  if (afterBoardArrow === atStart) {
    throw new Error(
      `Arrow key did not navigate with focus outside a text field, so the checks above prove nothing (still "${afterBoardArrow}")`
    );
  }
}

/** Arrow keys at either end of the line do nothing (only jumpToMove's bound check prevents it). */
async function assertArrowsStopAtTheEndsOfTheLine(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/?moves=h2e2,h9g7,b0c2,b9c7", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector('[data-testid="move-tree-active"]', { timeout: 10000 });
  const read = () => page.evaluate(() => ({
    counter: document.querySelector(".wc-meta strong")?.textContent?.trim() || "",
    active: window.mtreeText(document.querySelector('[data-testid="move-tree-active"]')).trim(),
  }));
  await page.locator("body").click({ position: { x: 5, y: 5 } });

  const atEnd = await read();
  if (atEnd.counter !== "4 / 4" || !atEnd.active) {
    throw new Error(`Did not start at the end of the line: ${JSON.stringify(atEnd)}`);
  }
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  const pastEnd = await read();
  if (pastEnd.counter !== atEnd.counter || pastEnd.active !== atEnd.active) {
    throw new Error(`Right past the last move moved the game: ${JSON.stringify(atEnd)} -> ${JSON.stringify(pastEnd)}`);
  }

  // And the other end, which is the `index < -1` half of the same guard.
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(150);
  const pastStart = await read();
  if (pastStart.counter !== "Start / 4") {
    throw new Error(`Left past the first move did not settle at the start: ${JSON.stringify(pastStart)}`);
  }

  // The control: the keys work at all, so "nothing moved" means the guard and
  // not a broken shortcut.
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  const stepped = await read();
  if (stepped.counter !== "1 / 4") {
    throw new Error(`ArrowRight did not step forward from the start: ${JSON.stringify(stepped)}`);
  }
}

/**
 * A blank page explains itself: `noscript` when scripting is off, a `nomodule` script for old
 * browsers. Neither message may appear over a working board.
 */
async function assertABlankPageExplainsItself(browser) {
  const withoutJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await withoutJs.newPage();
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
    if (!/needs JavaScript/i.test(text)) {
      throw new Error(`With scripting off the page said ${JSON.stringify(text.slice(0, 120)) || "nothing at all"}`);
    }
  } finally {
    await withoutJs.close();
  }

  const withJs = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  try {
    const page = await withJs.newPage();
    await clearAutoSaveBetweenNavigations(page);
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
    const text = await page.locator("body").innerText();
    if (/needs JavaScript|too old for Web Xiangqi/i.test(text)) {
      throw new Error("A fallback message is showing on a browser that ran the app.");
    }

    // Check the attribute itself: without `nomodule` React would overwrite the message too fast to see.
    const guarded = await page.evaluate(() => {
      const fallback = [...document.querySelectorAll("script")]
        .find((script) => /too old for Web Xiangqi/.test(script.textContent || ""));
      return fallback ? fallback.hasAttribute("nomodule") : null;
    });
    if (guarded === null) {
      throw new Error("The old-browser fallback script is gone, so an unsupported browser gets a blank page.");
    }
    if (!guarded) {
      throw new Error("The old-browser fallback lost its `nomodule` attribute, so it runs on every browser.");
    }
  } finally {
    await withJs.close();
  }
}

async function assertLibraryDeleteConfirmation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-delete-game",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2"],
      result: "ongoing",
      label: "Delete confirmation QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("Delete confirmation QA").waitFor({ timeout: 10000 });
  await savedMenu(page, "qa-delete-game", "delete");
  const initialDeleteLabels = await page.evaluate(() => {
    const button = document.querySelector('[data-testid="delete-saved-qa-delete-game"]');
    return {
      label: button?.getAttribute("aria-label") || "",
      title: button?.getAttribute("title") || "",
    };
  });
  if (
    initialDeleteLabels.label !== "Delete Delete confirmation QA" ||
    initialDeleteLabels.title !== "Delete Delete confirmation QA"
  ) {
    throw new Error(`Saved game delete action was not game-specific: ${JSON.stringify(initialDeleteLabels)}`);
  }

  await (await savedMenu(page, "qa-delete-game", 'delete')).click();
  await page.getByTestId("confirm-delete-saved-qa-delete-game").waitFor({ timeout: 5000 });
  const pendingDeleteLabels = await page.evaluate(() => {
    const confirm = document.querySelector('[data-testid="confirm-delete-saved-qa-delete-game"]');
    const cancel = document.querySelector('[data-testid="cancel-delete-saved-qa-delete-game"]');
    return {
      confirmLabel: confirm?.getAttribute("aria-label") || "",
      confirmTitle: confirm?.getAttribute("title") || "",
      cancelLabel: cancel?.getAttribute("aria-label") || "",
      cancelTitle: cancel?.getAttribute("title") || "",
    };
  });
  if (
    pendingDeleteLabels.confirmLabel !== "Confirm delete Delete confirmation QA" ||
    pendingDeleteLabels.confirmTitle !== "Confirm delete Delete confirmation QA" ||
    pendingDeleteLabels.cancelLabel !== "Cancel delete Delete confirmation QA" ||
    pendingDeleteLabels.cancelTitle !== "Cancel delete Delete confirmation QA"
  ) {
    throw new Error(`Saved game delete confirmation controls were not game-specific: ${JSON.stringify(pendingDeleteLabels)}`);
  }
  if (await page.getByText("Delete confirmation QA").count() !== 1) {
    throw new Error("Saved game disappeared before delete confirmation.");
  }

  await page.getByRole("button", { name: "Cancel delete Delete confirmation QA" }).click();
  if (await page.getByTestId("confirm-delete-saved-qa-delete-game").count() !== 0) {
    throw new Error("Delete confirmation remained visible after cancel.");
  }
  if (await page.getByText("Delete confirmation QA").count() !== 1) {
    throw new Error("Saved game disappeared after canceling delete.");
  }

  await (await savedMenu(page, "qa-delete-game", 'delete')).click();
  await page.getByTestId("confirm-delete-saved-qa-delete-game").click();
  await page.getByText("No saved games yet. Games you save from the board appear here.").waitFor({ timeout: 5000 });
  const remaining = await page.evaluate(() => {
    const raw = localStorage.getItem("xiangqi:library:v1");
    return raw ? JSON.parse(raw).length : 0;
  });
  if (remaining !== 0) {
    throw new Error(`Saved game remained in localStorage after confirmed delete: ${remaining}`);
  }
}

async function assertLibraryRespondsToStorageChanges(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", "[]");
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("No saved games yet. Games you save from the board appear here.").waitFor({ timeout: 10000 });

  await page.evaluate(() => {
    const key = "xiangqi:library:v1";
    const nextValue = JSON.stringify([{
      id: "qa-storage-sync-game",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2"],
      result: "ongoing",
      label: "Storage sync QA",
    }]);
    localStorage.setItem(key, nextValue);
    window.dispatchEvent(new StorageEvent("storage", {
      key,
      newValue: nextValue,
      storageArea: localStorage,
    }));
  });

  await page.getByText("Storage sync QA").waitFor({ timeout: 5000 });
  const state = await page.evaluate(() => ({
    savedCards: document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length,
    summaryText: document.querySelector(".lib-summary-row")?.textContent?.replace(/\s+/g, " ").trim() || "",
    summaryLabel: document.querySelector(".lib-summary-row")?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    state.savedCards !== 1 ||
    !state.summaryText.includes("1 saved") ||
    !state.summaryLabel.includes("1 saved game.") ||
    state.overflowX > 2
  ) {
    throw new Error(`Library did not refresh after storage change: ${JSON.stringify(state)}`);
  }
}

async function assertTheSavedLibraryIsOneTabStop(page) {
  // One card's buttons are in the tab order; Up/Down move to the same button on adjacent cards.
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([1, 2, 3].map((n) => ({
      id: `qa-stop-${n}`,
      savedAt: 1710000000000 + n * 1000,
      gameMode: "PvP",
      moves: ["b2e2"],
      result: "ongoing",
      label: `Tab stop QA ${n}`,
    }))));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-stop-1").waitFor({ timeout: 5000 });

  const count = () => page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-testid="saved-game-list"] .lib-card')];
    return {
      cards: cards.length,
      stopsPerCard: cards.map((card) => [...card.querySelectorAll("button")].filter((b) => b.tabIndex === 0).length),
      focused: document.activeElement?.getAttribute("data-testid") || "",
    };
  });
  const before = await count();
  if (before.cards !== 3 || before.stopsPerCard.filter((n) => n > 0).length !== 1) {
    throw new Error(`The saved-game list did not present a single card's buttons as tab stops: ${JSON.stringify(before)}`);
  }
  const firstLoad = await page.evaluate(() => document.querySelector('[data-testid="saved-game-list"] [data-testid^="load-saved-"]')?.getAttribute("data-testid"));
  await page.getByTestId(firstLoad).focus();
  await page.keyboard.press("ArrowDown");
  const after = await count();
  const secondLoad = await page.evaluate(() => document.querySelectorAll('[data-testid="saved-game-list"] [data-testid^="load-saved-"]')[1]?.getAttribute("data-testid"));
  if (after.focused !== secondLoad || after.stopsPerCard[1] === 0 || after.stopsPerCard[0] !== 0) {
    throw new Error(`Down did not move the library stop to the next card's Load: ${JSON.stringify({ after, secondLoad })}`);
  }
  await page.keyboard.press("End");
  const end = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") || "");
  if (!end.startsWith("load-saved-") || end === secondLoad) {
    throw new Error(`End did not reach the last card: ${end}`);
  }
  await page.evaluate(() => localStorage.removeItem("xiangqi:library:v1"));
  console.log(`PASS: the saved library is one tab stop (${JSON.stringify(before)})`);
}

/** A finished review says when the board has left the reviewed line, and stops saying it on return. */
async function assertAReviewSaysWhenTheBoardHasLeftItsLine(page) {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.evaluate(() => {
    const moves = ["h2e2", "h9g7", "b0c2", "b9c7", "a0b0", "a9b9"];
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-offline-review",
      savedAt: 1710000009000,
      gameMode: "PvP",
      moves,
      result: "ongoing",
      label: "Off-line review QA",
      review: {
        summary: {
          totalMoves: 6, accuracy: 94, averageCentipawnLoss: 20, redAccuracy: 97, blackAccuracy: 91,
          bestCount: 5, goodCount: 1, inaccuracyCount: 0, mistakeCount: 0, blunderCount: 0,
          reviewedAt: 1710000009000, lineSignature: moves.join(" "), keyMoments: [],
        },
        annotations: moves.map((_uci, index) => ({
          moveIndex: index, evalScore: 10, quality: "best", swing: 0, winPercentLoss: 0,
          reviewNote: "Engine-approved move.",
        })),
      },
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.locator('button[aria-label="Open game library"]').first().click();
  await page.getByTestId("load-saved-qa-offline-review").click();
  await page.waitForTimeout(1500);
  await page.getByTestId("analysis-tab-review").click();
  await page.waitForTimeout(700);

  const state = async () => page.evaluate(() => ({
    notice: Boolean(document.querySelector('[data-testid="review-off-line"]')),
    accuracyShown: /accuracy/i.test(document.querySelector(".panel.right")?.textContent || ""),
    plies: document.querySelector(".wc-meta strong")?.textContent?.trim() ?? "",
  }));

  const onLine = await state();
  if (onLine.notice) {
    throw new Error(`The review is on its own line and should say nothing: ${JSON.stringify(onLine)}`);
  }
  if (!onLine.accuracyShown) {
    throw new Error(`The review never rendered, so the half below proves nothing: ${JSON.stringify(onLine)}`);
  }

  // Use the buttons: focus is on the Review tab, where arrow keys switch tabs.
  await page.locator('button[aria-label="Go to previous move"]').first().click();
  await page.waitForTimeout(350);
  await page.locator('button[aria-label="Go to previous move"]').first().click();
  await page.waitForTimeout(500);
  await page.locator('.hitbox[data-file="8"][data-rank="0"]').click();
  await page.waitForTimeout(250);
  await page.locator('.hitbox[data-file="8"][data-rank="1"]').click();
  await page.waitForTimeout(1200);

  const offLine = await state();
  if (offLine.plies === onLine.plies) {
    throw new Error(`The board never left the line, so this check proves nothing: ${JSON.stringify({ onLine, offLine })}`);
  }
  if (!offLine.notice) {
    throw new Error(
      `The board is on a different line and the review still claims its figures without saying so: ${JSON.stringify(offLine)}`
    );
  }
  if (!offLine.accuracyShown) {
    throw new Error(`The figures should stay -- they are the reviewed game's: ${JSON.stringify(offLine)}`);
  }

  /** The save tooltip's claim (moves saved, review not) is verified against the library. */
  const saveTitle = await page.locator('[data-testid="save-game-btn"]').getAttribute("title");
  if (!/different line/i.test(saveTitle || "")) {
    throw new Error(`The Save button should say the review will not go with the moves: ${JSON.stringify(saveTitle)}`);
  }

  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]").length);
  await page.getByTestId("save-game-btn").click();
  await page.waitForTimeout(1200);
  const written = await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]");
    const last = all[all.length - 1] || {};
    return { count: all.length, moves: (last.moves || []).length, hasReview: Boolean(last.review), hasTree: Boolean(last.moveTree) };
  });
  if (written.count !== before + 1) {
    throw new Error(`Saving from the new line wrote nothing: ${JSON.stringify(written)}`);
  }
  if (written.hasReview) {
    throw new Error(
      `A review of another line was saved beside these moves, which is how it gets read back onto the wrong ones: ${JSON.stringify(written)}`
    );
  }
  if (!written.hasTree) {
    throw new Error(`The moves must survive the save even when the review does not: ${JSON.stringify(written)}`);
  }
}

/**
 * The `oldest` and `black-accuracy-high` sorts, on data where red and black accuracy orders are
 * opposed (so a red/black mix-up fails).
 */
async function assertLibrarySortsByBlackAccuracyAndByAge(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => {
    const review = (redAccuracy, blackAccuracy) => ({
      summary: {
        totalMoves: 1, accuracy: 70, averageCentipawnLoss: 40,
        redAccuracy, blackAccuracy,
        bestCount: 0, goodCount: 1, inaccuracyCount: 0, mistakeCount: 0, blunderCount: 0,
        reviewedAt: 1710000000000, lineSignature: "b2e2", keyMoments: [],
      },
      annotations: [],
    });
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([
      { id: "qa-side-a", savedAt: 1710000001000, gameMode: "PvP", moves: ["b2e2"], result: "ongoing", label: "Side Sort A QA", review: review(90, 40) },
      { id: "qa-side-b", savedAt: 1710000002000, gameMode: "PvP", moves: ["b2e2"], result: "ongoing", label: "Side Sort B QA", review: review(60, 60) },
      { id: "qa-side-c", savedAt: 1710000003000, gameMode: "PvP", moves: ["b2e2"], result: "ongoing", label: "Side Sort C QA", review: review(30, 90) },
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.locator('button[aria-label="Open game library"]').first().click();
  await page.waitForTimeout(600);

  const orderFor = async (sortValue) => {
    await page.getByLabel("Sort saved games").selectOption(sortValue);
    await page.waitForTimeout(350);
    return page.evaluate(() => [...document.querySelectorAll('[data-testid^="load-saved-qa-side-"]')]
      .map((el) => (el.getAttribute("data-testid") || "").replace("load-saved-qa-side-", "")));
  };

  const expected = {
    oldest: ["a", "b", "c"],
    recent: ["c", "b", "a"],
    "red-accuracy-high": ["a", "b", "c"],
    "black-accuracy-high": ["c", "b", "a"],
  };
  const got = {};
  for (const sortValue of Object.keys(expected)) got[sortValue] = await orderFor(sortValue);

  if (got.length === 0) {
    throw new Error("The three sort fixtures never rendered.");
  }
  // The proof that this fixture separates the two side sorts at all.
  if (JSON.stringify(got["red-accuracy-high"]) === JSON.stringify(got["black-accuracy-high"])) {
    throw new Error(
      `Red and black accuracy sorted the same way, so this check cannot tell them apart: ${JSON.stringify(got)}`
    );
  }
  for (const [sortValue, want] of Object.entries(expected)) {
    if (JSON.stringify(got[sortValue]) !== JSON.stringify(want)) {
      throw new Error(`Saved-game sort ${sortValue} gave ${JSON.stringify(got[sortValue])}, expected ${JSON.stringify(want)}.`);
    }
  }
}

async function assertLibrarySavedGameSorting(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const makeReview = (accuracy, redAccuracy, blackAccuracy, averageCentipawnLoss) => ({
      summary: {
        totalMoves: 1,
        accuracy,
        averageCentipawnLoss,
        redAccuracy,
        blackAccuracy,
        bestCount: 0,
        goodCount: 1,
        inaccuracyCount: 0,
        mistakeCount: 0,
        blunderCount: 0,
        reviewedAt: 1710000000000,
        lineSignature: "b2e2",
        keyMoments: [],
      },
      annotations: [{ moveIndex: 0, evalScore: 20, quality: "good", swing: 20, reviewNote: "Solid choice." }],
    });
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([
      {
        id: "qa-sort-strong-red",
        savedAt: 1710000000500,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "Red Accuracy Peak QA",
        review: makeReview(70, 90, 99, 35),
      },
      {
        id: "qa-sort-high",
        savedAt: 1710000001000,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "High Accuracy QA",
        review: makeReview(92, 88, 95, 12),
      },
      {
        id: "qa-sort-low",
        savedAt: 1710000002000,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "Low Accuracy QA",
        review: makeReview(42, 35, 70, 280),
      },
      {
        id: "qa-sort-recent-unreviewed",
        savedAt: 1710000003000,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "Recent Unreviewed QA",
      },
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByLabel("Sort saved games").waitFor({ timeout: 5000 });

  const readOrder = async () => page.evaluate(() => ({
    labels: Array.from(document.querySelectorAll('[data-testid="saved-game-list"] .lib-game-name-button'))
      .map((node) => node.textContent?.trim() || ""),
    summaryText: document.querySelector(".lib-summary-row")?.textContent?.replace(/\s+/g, " ").trim() || "",
    summaryLabel: document.querySelector(".lib-summary-row")?.getAttribute("aria-label") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  const assertOrder = async (sortValue, expectedPrefix, expectedSummary) => {
    await page.getByLabel("Sort saved games").selectOption(sortValue);
    await page.waitForFunction((expected) => {
      const labels = Array.from(document.querySelectorAll('[data-testid="saved-game-list"] .lib-game-name-button'))
        .map((node) => node.textContent?.trim() || "");
      return expected.every((label, index) => labels[index] === label);
    }, expectedPrefix, { timeout: 5000 });
    const state = await readOrder();
    if (
      expectedPrefix.some((label, index) => state.labels[index] !== label) ||
      !state.summaryLabel.includes(expectedSummary) ||
      !state.summaryText.includes("3 reviewed") ||
      !state.summaryText.includes("68% avg") ||
      !state.summaryText.includes("1.09 lost per move") ||
      !state.summaryLabel.includes("3 reviewed games") ||
      !state.summaryLabel.includes("average accuracy 68%") ||
      !state.summaryLabel.includes("average loss 1.09 pawns a move") ||
      state.overflowX > 2
    ) {
      throw new Error(`Saved-game sort ${sortValue} produced the wrong order: ${JSON.stringify(state)}`);
    }
  };

  await assertOrder("recent", [
    "Recent Unreviewed QA",
    "Low Accuracy QA",
    "High Accuracy QA",
    "Red Accuracy Peak QA",
  ], "Sorted by Recently modified.");
  await assertOrder("accuracy-high", [
    "High Accuracy QA",
    "Red Accuracy Peak QA",
    "Low Accuracy QA",
    "Recent Unreviewed QA",
  ], "Sorted by Highest accuracy.");
  await assertOrder("accuracy-low", [
    "Low Accuracy QA",
    "Red Accuracy Peak QA",
    "High Accuracy QA",
    "Recent Unreviewed QA",
  ], "Sorted by Lowest accuracy.");
  await assertOrder("average-loss-low", [
    "High Accuracy QA",
    "Red Accuracy Peak QA",
    "Low Accuracy QA",
    "Recent Unreviewed QA",
  ], "Sorted by Lowest avg loss.");
  await assertOrder("red-accuracy-high", [
    "Red Accuracy Peak QA",
    "High Accuracy QA",
    "Low Accuracy QA",
    "Recent Unreviewed QA",
  ], "Sorted by Red accuracy.");
  await assertOrder("black-accuracy-high", [
    "Red Accuracy Peak QA",
    "High Accuracy QA",
    "Low Accuracy QA",
    "Recent Unreviewed QA",
  ], "Sorted by Black accuracy.");

  await page.getByRole("button", { name: "Reset" }).click();
  await page.waitForFunction(() => {
    const labels = Array.from(document.querySelectorAll('[data-testid="saved-game-list"] .lib-game-name-button'))
      .map((node) => node.textContent?.trim() || "");
    return labels[0] === "Recent Unreviewed QA";
  }, null, { timeout: 5000 });
}

async function assertLargeLibraryRendersProgressively(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    const savedAtBase = 1710000000000;
    const games = Array.from({ length: 150 }, (_, index) => {
      const baseGame = {
        id: `qa-large-library-${index}`,
        savedAt: savedAtBase + index,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: `Bulk saved game ${index}`,
      };
      if (index === 0) {
        return {
          ...baseGame,
          label: "Move metadata QA",
          moves: ["b0c2", "h9g7"],
          moveTree: [{ uci: "b0c2", children: [{ uci: "c0e2" }] }],
          review: {
            summary: {
              totalMoves: 2,
              accuracy: 51,
              averageCentipawnLoss: 220,
              redAccuracy: 42,
              blackAccuracy: 60,
              bestCount: 0,
              goodCount: 1,
              inaccuracyCount: 0,
              mistakeCount: 0,
              blunderCount: 1,
              reviewedAt: savedAtBase,
              lineSignature: "b0c2 h9g7",
              keyMoments: [{
                nodeId: "qa-large-library-0-0",
                moveIndex: 0,
                jumpTarget: 0,
                ply: 1,
                side: "red",
                quality: "blunder",
                swing: 420,
                winPercentLoss: 35,
                evalBefore: 0,
                evalAfter: -420,
                bestMove: "c0e2",
                playedMove: "b0c2",
                note: "Hidden branch move decides the study.",
              }],
            },
            annotations: [
              { moveIndex: 0, evalScore: -420, bestMove: "c0e2", quality: "blunder", swing: 420, winPercentLoss: 35, reviewNote: "Hidden branch move decides the study." },
              { moveIndex: 1, evalScore: -390, quality: "good", swing: 30, winPercentLoss: 2, reviewNote: "Solid reply." },
            ],
          },
        };
      }
      if (index === 1) {
        return {
          ...baseGame,
          label: "Needle hidden QA",
        };
      }
      return baseGame;
    });
    localStorage.setItem("xiangqi:library:v1", JSON.stringify(games));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("library-show-more-saved").waitFor({ timeout: 10000 });

  const initial = await page.evaluate(() => ({
    savedCards: document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length,
    historicalCards: document.querySelectorAll('[data-testid="historical-game-list"] .lib-card').length,
    // Compare against the panel's own count, not a fixed number of bundled games.
    historicalClaimed: Number(document.querySelector('[data-testid="library-classics-count"] strong')?.textContent || "0"),
    showMoreText: document.querySelector('[data-testid="library-show-more-saved"]')?.textContent?.trim() || "",
    needleVisible: document.body.textContent?.includes("Needle hidden QA") || false,
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    initial.savedCards !== 100 ||
    initial.historicalCards !== initial.historicalClaimed ||
    !initial.showMoreText.includes("50 more") ||
    initial.needleVisible ||
    initial.overflowX > 2
  ) {
    throw new Error(`Large library did not render progressively: ${JSON.stringify(initial)}`);
  }

  await page.getByTestId("library-show-more-saved").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length === 150, null, { timeout: 5000 });

  await page.getByLabel("Search library").fill("Needle hidden QA");
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('[data-testid="saved-game-list"] .lib-card');
    return cards.length === 1 && document.body.textContent?.includes("Needle hidden QA");
  }, null, { timeout: 5000 });

  const searched = await page.evaluate(() => ({
    savedCards: document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length,
    needleVisible: document.body.textContent?.includes("Needle hidden QA") || false,
    showMoreVisible: Boolean(document.querySelector('[data-testid="library-show-more-saved"]')),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (searched.savedCards !== 1 || !searched.needleVisible || searched.showMoreVisible || searched.overflowX > 2) {
    throw new Error(`Large library search did not reach hidden saved games: ${JSON.stringify(searched)}`);
  }

  await page.getByLabel("Search library").fill("c0e2");
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('[data-testid="saved-game-list"] .lib-card');
    return cards.length === 1 && document.body.textContent?.includes("Move metadata QA");
  }, null, { timeout: 5000 });

  const branchSearched = await page.evaluate(() => ({
    savedCards: document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length,
    metadataVisible: document.body.textContent?.includes("Move metadata QA") || false,
    needleVisible: document.body.textContent?.includes("Needle hidden QA") || false,
    showMoreVisible: Boolean(document.querySelector('[data-testid="library-show-more-saved"]')),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    branchSearched.savedCards !== 1 ||
    !branchSearched.metadataVisible ||
    branchSearched.needleVisible ||
    branchSearched.showMoreVisible ||
    branchSearched.overflowX > 2
  ) {
    throw new Error(`Large library search did not find hidden branch moves: ${JSON.stringify(branchSearched)}`);
  }

  await page.getByLabel("Search library").fill("blunder");
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('[data-testid="saved-game-list"] .lib-card');
    return cards.length === 1 && document.body.textContent?.includes("1 blunder");
  }, null, { timeout: 5000 });

  const reviewSearched = await page.evaluate(() => ({
    savedCards: document.querySelectorAll('[data-testid="saved-game-list"] .lib-card').length,
    metadataVisible: document.body.textContent?.includes("Move metadata QA") || false,
    reviewText: document.querySelector('[data-testid="review-blunders-saved-qa-large-library-0"]')?.textContent?.trim() || "",
    showMoreVisible: Boolean(document.querySelector('[data-testid="library-show-more-saved"]')),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    reviewSearched.savedCards !== 1 ||
    !reviewSearched.metadataVisible ||
    reviewSearched.reviewText !== "1 blunder" ||
    reviewSearched.showMoreVisible ||
    reviewSearched.overflowX > 2
  ) {
    throw new Error(`Large library search did not find hidden review metadata: ${JSON.stringify(reviewSearched)}`);
  }
}

async function assertLibraryPgnCopy(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  const blackToMoveFen = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 0 17";
  await page.evaluate((fen) => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([
      {
        id: "qa-copy-pgn-game",
        savedAt: 1710000000000,
        gameMode: "PvAI-Black",
        moves: ["a6a5", "a3a4"],
        startFen: fen,
        result: "ongoing",
        label: "PGN copy QA",
        opening: "Custom study",
      },
      {
        id: "qa-mismatched-tree-pgn-game",
        savedAt: 1710000001000,
        gameMode: "PvP",
        moves: ["b0c2"],
        moveTree: [{ uci: "b2e2", comment: "Preserve this variation note", children: [{ uci: "h9g7" }] }],
        result: "ongoing",
        label: "Mismatched tree PGN QA",
      },
    ]));
  }, blackToMoveFen);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => {
    window.__libraryPgnWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__libraryPgnWrites.push(String(text));
        },
      },
    });
  });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("PGN copy QA").waitFor({ timeout: 10000 });
  await (await savedMenu(page, "qa-copy-pgn-game", 'copy-pgn')).click();
  await page.getByRole("button", { name: "Copied PGN for PGN copy QA" }).waitFor({ timeout: 5000 });

  const copiedPgn = await page.evaluate(() => window.__libraryPgnWrites?.[0] ?? "");
  if (!copiedPgn.includes('[SetUp "1"]')) {
    throw new Error("Copied saved-game PGN omitted SetUp.");
  }
  if (!copiedPgn.includes(`[FEN "${blackToMoveFen}"]`)) {
    throw new Error(`Copied saved-game PGN omitted the root FEN:\n${copiedPgn}`);
  }
  if (!copiedPgn.includes("17... a6a5 18. a3a4 *")) {
    throw new Error(`Copied saved-game PGN used the wrong move numbering:\n${copiedPgn}`);
  }

  const downloadPromise = page.waitForEvent("download");
  await (await savedMenu(page, "qa-copy-pgn-game", 'download-pgn')).click();
  const download = await downloadPromise;
  const suggestedFilename = download.suggestedFilename();
  if (!/^web-xiangqi-2024-03-09-pgn-copy-qa\.pgn$/.test(suggestedFilename)) {
    throw new Error(`Unexpected saved-game PGN filename: ${suggestedFilename}`);
  }

  const savePath = path.resolve(__dirname, "..", ".saved-game-export-test.pgn");
  try {
    await download.saveAs(savePath);
    const exportedPgn = fs.readFileSync(savePath, "utf8");
    if (!exportedPgn.includes(`[FEN "${blackToMoveFen}"]`)) {
      throw new Error(`Downloaded saved-game PGN omitted the root FEN:\n${exportedPgn}`);
    }
    if (!exportedPgn.includes("17... a6a5 18. a3a4 *")) {
      throw new Error(`Downloaded saved-game PGN used the wrong move numbering:\n${exportedPgn}`);
    }
  } finally {
    fs.rmSync(savePath, { force: true });
  }

  await page.getByText("Mismatched tree PGN QA").waitFor({ timeout: 10000 });
  const beforeRefusal = await page.evaluate(() => ({
    writes: window.__libraryPgnWrites?.length ?? 0,
    library: localStorage.getItem("xiangqi:library:v1"),
  }));
  await (await savedMenu(page, "qa-mismatched-tree-pgn-game", 'copy-pgn')).click();
  await page.getByTestId("library-action-error").getByText(/saved moves do not match its variations/).waitFor({ timeout: 5000 });
  const refused = await page.evaluate(() => ({
    writes: window.__libraryPgnWrites?.length ?? 0,
    library: localStorage.getItem("xiangqi:library:v1"),
    message: document.querySelector('[data-testid="library-action-error"]')?.textContent || "",
    label: document.querySelector('[data-testid="copy-pgn-saved-qa-mismatched-tree-pgn-game"]')?.getAttribute("aria-label") || "",
  }));
  if (refused.writes !== beforeRefusal.writes || refused.library !== beforeRefusal.library
      || !refused.message.includes("Download library backup") || refused.label.startsWith("Copied")) {
    throw new Error(`Inconsistent saved-game export must preserve its variations and offer a complete backup: ${JSON.stringify(refused)}`);
  }
}

async function assertSavedStudyTreeRoundTrip(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.removeItem("xiangqi:library:v1");
    window.__savedStudyPgnWrites = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__savedStudyPgnWrites.push(String(text));
        },
      },
    });
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="7"][data-rank="9"]').click();
  await page.locator('.hitbox[data-file="6"][data-rank="7"]').click();
  await page.locator('.watch-controls button[aria-label="Go to first position"]').click();
  await page.locator('.hitbox[data-file="1"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="2"][data-rank="2"]').click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });

  await page.getByTestId("save-game-btn").click();
  const saved = await page.waitForFunction(() => {
    const raw = localStorage.getItem("xiangqi:library:v1");
    if (!raw) return null;
    const games = JSON.parse(raw);
    return games.length === 1 ? games[0] : null;
  }, null, { timeout: 5000 }).then((handle) => handle.jsonValue());
  if (!saved?.id || saved.moves?.join(" ") !== "b0c2" || saved.moveTree?.length !== 2) {
    throw new Error(`Saved study tree did not persist the mainline and branches: ${JSON.stringify(saved)}`);
  }

  await page.locator('button[aria-label="Open game library"]').click();
  await (await savedMenu(page, `${saved.id}`, 'copy-pgn')).click();
  await page.waitForFunction((savedId) => {
    return (document.querySelector(`[data-testid="copy-pgn-saved-${savedId}"]`)?.getAttribute("aria-label") || "").startsWith("Copied PGN for ");
  }, saved.id, { timeout: 5000 });
  const copiedPgn = await page.evaluate(() => window.__savedStudyPgnWrites?.[0] ?? "");
  if (!copiedPgn.includes("1. b0c2 (1. b2e2 h9g7) *")) {
    throw new Error(`Saved study tree PGN did not preserve variations:\n${copiedPgn}`);
  }

  await page.getByTestId(`load-saved-${saved.id}`).click();
  await page.waitForFunction(() => window.mtreeText(document.querySelector(".mtree-row")).includes("b0c2"), null, { timeout: 5000 });
  const loaded = await page.evaluate(() => ({
    activeRow: window.mtreeText(document.querySelector(".mtree-row")).trim() || "",
    variations: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).trim() || "").join(" "),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!loaded.activeRow.includes("b0c2") || !loaded.variations.includes("b2e2") || !loaded.variations.includes("h9g7") || loaded.overflowX > 2) {
    throw new Error(`Saved study tree did not reload with variations visible: ${JSON.stringify(loaded)}`);
  }
}

async function assertVariationPreviewMatchesNavigation(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([
      {
        id: "qa-variation-preview",
        savedAt: 1710000000000,
        gameMode: "PvP",
        moves: ["h2e2"],
        moveTree: [
          { uci: "h2e2" },
          { uci: "b0c2", children: [{ uci: "b9c7" }, { uci: "h9g7" }] },
        ],
        result: "ongoing",
        label: "Variation Preview QA",
      },
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-variation-preview").click();
  await page.waitForFunction(() => window.mtreeText(document.querySelector(".mtree-row")).includes("h2e2"), null, { timeout: 5000 });

  const preview = await page.evaluate(() => ({
    activeRow: window.mtreeText(document.querySelector(".mtree-row")).replace(/\s+/g, " ").trim() || "",
    variationText: [...document.querySelectorAll(".mtree-variation")].map((el) => window.mtreeText(el).replace(/\s+/g, " ").trim() || "").join(" "),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    !preview.activeRow.includes("h2e2") ||
    !preview.variationText.includes("b0c2") ||
    !preview.variationText.includes("h9g7") ||
    preview.variationText.includes("b9c7") ||
    preview.overflowX > 2
  ) {
    throw new Error(`Variation preview did not match the preferred continuation: ${JSON.stringify(preview)}`);
  }

  await page.evaluate(() => {
    const branch = [...document.querySelectorAll(".mtree-variation .mtree-chip")]
      .find((el) => el.dataset.uci === "b0c2");
    branch?.click();
  });
  await page.waitForFunction(
    () => [...document.querySelectorAll(".mtree-row")].some((el) => window.mtreeText(el).includes("b0c2") && window.mtreeText(el).includes("h9g7")),
    null,
    { timeout: 5000 }
  );
  const navigated = await page.evaluate(() => ({
    rows: [...document.querySelectorAll(".mtree-row")].map((el) => window.mtreeText(el).replace(/\s+/g, " ").trim() || "").join(" "),
    active: window.mtreeText(document.querySelector('[data-testid="move-tree-active"]')).replace(/\s+/g, " ").trim(),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (!navigated.rows.includes("b0c2") || !navigated.rows.includes("h9g7") || !navigated.active.includes("b0c2") || navigated.overflowX > 2) {
    throw new Error(`Variation branch navigation did not follow the previewed continuation: ${JSON.stringify(navigated)}`);
  }
}

async function assertLibraryPgnFailureFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-library-export-failure",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2", "h9g7"],
      result: "ongoing",
      label: "Library export failure QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          if (window.__libraryClipboardDenied) throw new DOMException("Simulated clipboard denial", "NotAllowedError");
        },
      },
    });
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: () => false,
    });
    const createObjectURL = URL.createObjectURL.bind(URL);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: (blob) => {
        if (window.__libraryDownloadDenied) throw new Error("Simulated download failure");
        return createObjectURL(blob);
      },
    });
  });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("Library export failure QA").waitFor({ timeout: 10000 });
  await (await savedMenu(page, "qa-library-export-failure", 'copy-pgn')).click();
  await page.getByRole("button", { name: "Copied PGN for Library export failure QA", exact: true }).waitFor();
  await page.evaluate(() => { window.__libraryClipboardDenied = true; });
  await (await savedMenu(page, "qa-library-export-failure", 'copy-pgn')).click();
  await page.getByTestId("library-action-error").getByText("Could not copy this PGN").waitFor({ timeout: 5000 });

  const afterCopy = await page.evaluate(() => ({
    role: document.querySelector('[data-testid="library-action-error"]')?.getAttribute("role") || "",
    copyText: document.querySelector('[data-testid="copy-pgn-saved-qa-library-export-failure"]')?.textContent?.trim() || "",
    copyClass: document.querySelector('[data-testid="copy-pgn-saved-qa-library-export-failure"]')?.className || "",
  }));
  if (afterCopy.role !== "alert" || afterCopy.copyText.includes("Copied") || !afterCopy.copyClass.includes("chip-btn-warning")) {
    throw new Error(`Library copy failure did not expose retryable alert state: ${JSON.stringify(afterCopy)}`);
  }

  const downloadEvent = page.waitForEvent("download");
  await (await savedMenu(page, "qa-library-export-failure", 'download-pgn')).click();
  await downloadEvent;
  await page.getByRole("button", { name: "Saved PGN file for Library export failure QA", exact: true }).waitFor();
  await page.evaluate(() => { window.__libraryDownloadDenied = true; });
  await (await savedMenu(page, "qa-library-export-failure", 'download-pgn')).click();
  await page.getByTestId("library-action-error").getByText("Could not download this PGN").waitFor({ timeout: 5000 });

  const afterDownload = await page.evaluate(() => ({
    role: document.querySelector('[data-testid="library-action-error"]')?.getAttribute("role") || "",
    downloadText: document.querySelector('[data-testid="download-pgn-saved-qa-library-export-failure"]')?.textContent?.trim() || "",
    downloadClass: document.querySelector('[data-testid="download-pgn-saved-qa-library-export-failure"]')?.className || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (afterDownload.role !== "alert" || afterDownload.downloadText.includes("Saved") || !afterDownload.downloadClass.includes("chip-btn-warning") || afterDownload.overflowX > 2) {
    throw new Error(`Library download failure did not expose retryable alert state: ${JSON.stringify(afterDownload)}`);
  }
}

async function assertLibraryInvalidSavedGameLoadFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([
      {
        id: "qa-long-label",
        savedAt: 1710000001000,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "Long saved game label ".repeat(12),
        opening: "Long opening name ".repeat(12),
      },
      {
        id: "qa-invalid-load",
        savedAt: 1710000000000,
        gameMode: "PvP",
        moves: ["a0a9"],
        result: "ongoing",
        label: "Invalid load QA",
      },
      {
        id: "qa-invalid-timestamp",
        savedAt: 1e100,
        gameMode: "PvP",
        moves: ["b2e2"],
        result: "ongoing",
        label: "Invalid timestamp QA",
      },
    ]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });

  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByTestId("load-saved-qa-invalid-load").waitFor({ timeout: 10000 });
  await page.getByTestId("load-saved-qa-invalid-load").click();
  await page.getByTestId("library-action-error").getByText("Could not load this game").waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => ({
    role: document.querySelector('[data-testid="library-action-error"]')?.getAttribute("role") || "",
    loadClass: document.querySelector('[data-testid="load-saved-qa-invalid-load"]')?.className || "",
    titleClipped: (() => {
      const title = document.querySelector(".lib-game-name-button");
      if (!title) return true;
      return title.scrollWidth - title.clientWidth > 1;
    })(),
    titleDisplay: (() => {
      const title = document.querySelector(".lib-game-name-button");
      return title ? getComputedStyle(title).display : "";
    })(),
    titleTextAlign: (() => {
      const title = document.querySelector(".lib-game-name-button");
      return title ? getComputedStyle(title).textAlign : "";
    })(),
    longTitleLength: (() => {
      const title = document.querySelector('[data-testid="load-saved-qa-long-label"]')?.closest(".lib-card")?.querySelector(".lib-game-name-button");
      return title?.textContent?.trim().length || 0;
    })(),
    longTitleClipped: (() => {
      const title = document.querySelector('[data-testid="load-saved-qa-long-label"]')?.closest(".lib-card")?.querySelector(".lib-game-name-button");
      if (!title) return true;
      return title.scrollWidth - title.clientWidth > 1;
    })(),
    stillVisible: document.body.textContent?.includes("Invalid load QA") || false,
    invalidTimestampVisible: document.body.textContent?.includes("Invalid timestamp QA") || false,
    moveRows: document.querySelectorAll(".mtree-row").length,
  }));
  if (
    state.role !== "alert" ||
    !state.loadClass.includes("lib-game-name-failed") ||
    state.titleClipped ||
    state.titleDisplay !== "block" ||
    state.titleTextAlign !== "left" ||
    state.longTitleLength > 120 ||
    state.longTitleClipped ||
    !state.stillVisible ||
    state.invalidTimestampVisible ||
    state.moveRows !== 0
  ) {
    throw new Error(`Invalid saved-game load did not preserve library state with retry feedback: ${JSON.stringify(state)}`);
  }
}

async function assertLibraryMutationFailureFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.setItem("xiangqi:library:v1", JSON.stringify([{
      id: "qa-library-failure",
      savedAt: 1710000000000,
      gameMode: "PvP",
      moves: ["b2e2"],
      result: "ongoing",
      label: "Mutation failure QA",
    }]));
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator('button[aria-label="Open game library"]').click();
  await page.getByText("Mutation failure QA").waitFor({ timeout: 10000 });
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItemWithLibraryFailure(key, value) {
      if (key === "xiangqi:library:v1") {
        throw new DOMException("Simulated full storage", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await (await savedMenu(page, "qa-library-failure", "rename")).click();
  const renameForm = page.getByTestId("rename-form-saved-qa-library-failure");
  const renameLabels = await page.evaluate(() => {
    const form = document.querySelector('[data-testid="rename-form-saved-qa-library-failure"]');
    const save = document.querySelector('[data-testid="save-rename-saved-qa-library-failure"]');
    const cancel = document.querySelector('[data-testid="cancel-rename-saved-qa-library-failure"]');
    return {
      formLabel: form?.getAttribute("aria-label") || "",
      saveLabel: save?.getAttribute("aria-label") || "",
      saveTitle: save?.getAttribute("title") || "",
      cancelLabel: cancel?.getAttribute("aria-label") || "",
      cancelTitle: cancel?.getAttribute("title") || "",
    };
  });
  if (
    renameLabels.formLabel !== "Rename Mutation failure QA" ||
    renameLabels.saveLabel !== "Save rename for Mutation failure QA" ||
    renameLabels.saveTitle !== "Save rename for Mutation failure QA" ||
    renameLabels.cancelLabel !== "Cancel rename for Mutation failure QA" ||
    renameLabels.cancelTitle !== "Cancel rename for Mutation failure QA"
  ) {
    throw new Error(`Saved game rename controls were not game-specific: ${JSON.stringify(renameLabels)}`);
  }
  await renameForm.locator("input").fill("Renamed failure");
  await renameForm.getByRole("button", { name: "Save rename for Mutation failure QA" }).click();
  await page.getByTestId("library-action-error").getByText("Could not rename").waitFor({ timeout: 5000 });

  const afterRename = await page.evaluate(() => ({
    label: JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]")[0]?.label || "",
    editing: Boolean(document.querySelector('[data-testid="rename-form-saved-qa-library-failure"]')),
    alertRole: document.querySelector('[data-testid="library-action-error"]')?.getAttribute("role") || "",
  }));
  if (afterRename.label !== "Mutation failure QA" || !afterRename.editing || afterRename.alertRole !== "alert") {
    throw new Error(`Rename failure did not preserve data and editing state: ${JSON.stringify(afterRename)}`);
  }

  await renameForm.getByRole("button", { name: "Cancel rename for Mutation failure QA" }).click();
  await (await savedMenu(page, "qa-library-failure", 'delete')).click();
  await page.getByTestId("confirm-delete-saved-qa-library-failure").click();
  await page.getByTestId("library-action-error").getByText("Could not delete").waitFor({ timeout: 5000 });

  const afterDelete = await page.evaluate(() => ({
    gameCount: JSON.parse(localStorage.getItem("xiangqi:library:v1") || "[]").length,
    stillVisible: document.body.textContent?.includes("Mutation failure QA") || false,
    confirmVisible: Boolean(document.querySelector('[data-testid="confirm-delete-saved-qa-library-failure"]')),
  }));
  if (afterDelete.gameCount !== 1 || !afterDelete.stillVisible || !afterDelete.confirmVisible) {
    throw new Error(`Delete failure did not preserve the saved game and retry state: ${JSON.stringify(afterDelete)}`);
  }
}

async function assertSaveFailureFeedback(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.removeItem("xiangqi:library:v1");
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });

  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await page.getByTestId("save-game-btn").waitFor({ timeout: 5000 });
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItemWithLibraryFailure(key, value) {
      if (key === "xiangqi:library:v1") {
        throw new DOMException("Simulated full storage", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.getByTestId("save-game-btn").click();
  await page.getByTestId("save-game-btn").getByText("Save Failed").waitFor({ timeout: 5000 });
  const state = await page.evaluate(() => ({
    stored: localStorage.getItem("xiangqi:library:v1"),
    title: document.querySelector('[data-testid="save-game-btn"]')?.getAttribute("title") || "",
    className: document.querySelector('[data-testid="save-game-btn"]')?.className || "",
  }));

  if (state.stored !== null) {
    throw new Error(`Failed save wrote a library entry anyway: ${state.stored}`);
  }
  if (!state.title.includes("Could not save") || !state.className.includes("gc-btn-warning")) {
    throw new Error(`Failed save did not expose warning feedback: ${JSON.stringify(state)}`);
  }
}

async function assertMobileSaveLibraryActions(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.removeItem("xiangqi:library:v1");
  });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(500);

  const saveButton = page.getByTestId("mobile-save-game-btn");
  const libraryButton = page.getByTestId("mobile-open-library-btn");
  const moreButton = page.getByTestId("mobile-more-actions-btn");
  if ((await saveButton.count()) !== 0) throw new Error("Save action should stay in the More menu until opened.");
  await libraryButton.waitFor({ timeout: 10000 });
  await moreButton.waitFor({ timeout: 10000 });
  await moreButton.click();
  // The menu's items load on demand; read them once they are in.
  await page.locator('.mobile-board-action-menu [aria-label="Open settings"]').waitFor({ timeout: 10000 });

  const mobileTriggerA11y = await page.evaluate(() => {
    const actions = document.querySelector(".mobile-board-actions");
    const newGame = actions?.querySelector('[aria-label="Open new game menu"]');
    const settings = document.querySelector('.mobile-board-action-menu [aria-label="Open settings"]');
    return {
      newGamePopup: newGame?.getAttribute("aria-haspopup") || "",
      newGameExpanded: newGame?.getAttribute("aria-expanded") || "",
      newGameControls: newGame?.getAttribute("aria-controls") || "",
      settingsPopup: settings?.getAttribute("aria-haspopup") || "",
      settingsExpanded: settings?.getAttribute("aria-expanded") || "",
      settingsControls: settings?.getAttribute("aria-controls") || "",
    };
  });
  if (
    mobileTriggerA11y.newGamePopup !== "dialog" ||
    mobileTriggerA11y.newGameExpanded !== "false" ||
    mobileTriggerA11y.newGameControls !== "new-game-menu-dialog" ||
    mobileTriggerA11y.settingsPopup !== "dialog" ||
    mobileTriggerA11y.settingsExpanded !== "false" ||
    mobileTriggerA11y.settingsControls !== "settings-dialog"
  ) {
    throw new Error(`Mobile dialog triggers were not exposed accessibly: ${JSON.stringify(mobileTriggerA11y)}`);
  }

  if (!(await saveButton.isDisabled())) {
    throw new Error("Mobile save action should be disabled before any move or custom position.");
  }
  if ((await page.getByTestId("mobile-download-pgn-btn").count()) !== 0) {
    throw new Error("Mobile PGN export action should stay hidden until there is a line to export.");
  }
  if ((await page.getByTestId("mobile-copy-share-link-btn").count()) !== 0) {
    throw new Error("Mobile share action should stay hidden until there is a line or custom root.");
  }

  await moreButton.click();
  await page.locator('.hitbox[data-file="1"][data-rank="2"]').click();
  await page.locator('.hitbox[data-file="4"][data-rank="2"]').click();
  await moreButton.click();
  if (await saveButton.isDisabled()) {
    throw new Error("Mobile save action stayed disabled after a legal move.");
  }
  await page.getByTestId("mobile-download-pgn-btn").waitFor({ timeout: 5000 });
  await page.getByTestId("mobile-copy-share-link-btn").waitFor({ timeout: 5000 });
  const actionStrip = await page.evaluate(() => {
    const el = document.querySelector(".mobile-board-actions");
    const info = document.querySelector(".mobile-board-turn-info");
    const turnLabel = document.querySelector(".mobile-turn-label");
    return {
      clientWidth: el?.clientWidth ?? 0,
      scrollWidth: el?.scrollWidth ?? 0,
      overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      turnLabelClientWidth: turnLabel?.clientWidth ?? 0,
      turnLabelScrollWidth: turnLabel?.scrollWidth ?? 0,
      turnLabelText: turnLabel?.textContent?.trim() || "",
      turnLabelRight: turnLabel?.getBoundingClientRect().right ?? 0,
      turnInfoRight: info?.getBoundingClientRect().right ?? 0,
      menuItems: document.querySelectorAll(".mobile-board-action-menu button").length,
    };
  });
  if (actionStrip.scrollWidth - actionStrip.clientWidth > 2 || actionStrip.overflowX > 2) {
    throw new Error(`Mobile board actions did not fit after export/share appeared: ${JSON.stringify(actionStrip)}`);
  }
  if (
    actionStrip.turnLabelText !== "Black" ||
    actionStrip.turnLabelScrollWidth - actionStrip.turnLabelClientWidth > 1 ||
    actionStrip.turnLabelRight > actionStrip.turnInfoRight + 1 ||
    actionStrip.menuItems < 5
  ) {
    throw new Error(`Mobile turn label was clipped after export/share appeared: ${JSON.stringify(actionStrip)}`);
  }

  await page.locator(".mobile-board-action-backdrop").click();
  await page.waitForFunction(() => !document.querySelector(".mobile-board-action-menu"), null, { timeout: 2000 });
  await moreButton.click();
  await page.getByTestId("mobile-download-pgn-btn").waitFor({ timeout: 5000 });
  await page.getByTestId("mobile-view-analysis").click();
  await page.getByTestId("mobile-view-board").click();
  if ((await page.locator(".mobile-board-action-menu").count()) !== 0) {
    throw new Error("Mobile board action menu reopened after switching away from the board view.");
  }

  // On phones the palette is reached via the More menu (no Cmd/Ctrl+K, top-bar button hidden).
  await moreButton.click();
  const mobilePaletteButton = page.getByTestId("mobile-command-palette-btn");
  await mobilePaletteButton.waitFor({ timeout: 5000 });
  await mobilePaletteButton.click();
  await page.getByRole("dialog", { name: "Commands" }).waitFor({ timeout: 5000 });
  // The lazy-loading dialog has the same name; wait for the actual palette.
  await page.getByRole("combobox", { name: "Search commands" }).waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-command-input") !== null
    && document.activeElement?.getAttribute("role") === "combobox");
  const paletteState = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Commands"]');
    const input = dialog?.querySelector("input");
    const rect = dialog?.getBoundingClientRect();
    return {
      menuStillOpen: Boolean(document.querySelector(".mobile-board-action-menu")),
      optionCount: dialog?.querySelectorAll('[role="option"]').length ?? 0,
      inputFocused: Boolean(input) && document.activeElement === input,
      fits: Boolean(rect) && rect.width <= window.innerWidth && rect.height <= window.innerHeight,
      topBarButtonWidth:
        document.querySelector('[data-testid="command-palette-btn"]')?.getBoundingClientRect().width ?? 0,
    };
  });
  if (paletteState.menuStillOpen) {
    throw new Error("Mobile action menu stayed open behind the command palette.");
  }
  if (paletteState.optionCount === 0 || !paletteState.inputFocused || !paletteState.fits) {
    throw new Error(`Command palette opened from the mobile menu in a bad state: ${JSON.stringify(paletteState)}`);
  }
  if (paletteState.topBarButtonWidth !== 0) {
    throw new Error(
      `Top-bar palette button is visible at mobile width, so this check no longer covers the only mobile route: ${JSON.stringify(paletteState)}`,
    );
  }

  // Panel commands must switch a phone to that panel.
  const commandSearch = page.getByRole("combobox", { name: "Search commands" });
  await commandSearch.fill("engine panel");
  await page.getByRole("option", { name: /^Engine panel/ }).click();
  await page.getByTestId("mobile-analysis-tab-engine").waitFor({ state: "visible", timeout: 5000 });
  const engineRoute = await page.evaluate(() => ({
    analysisSelected: document.querySelector('[data-testid="mobile-view-analysis"]')?.getAttribute("aria-current"),
    engineSelected: document.querySelector('[data-testid="mobile-analysis-tab-engine"]')?.getAttribute("aria-selected"),
  }));
  if (engineRoute.analysisSelected !== "page" || engineRoute.engineSelected !== "true") {
    throw new Error(`Engine panel command did not route the phone to Engine: ${JSON.stringify(engineRoute)}`);
  }
  await page.getByTestId("mobile-view-board").click();
  await page.waitForFunction(
    () => !document.querySelector('[role="dialog"][aria-label="Commands"]'),
    null,
    { timeout: 2000 },
  );

  await moreButton.click();

  await saveButton.click();
  const savedGame = await page.waitForFunction(() => {
    const raw = localStorage.getItem("xiangqi:library:v1");
    if (!raw) return null;
    const games = JSON.parse(raw);
    return games.length === 1 ? games[0] : null;
  }, null, { timeout: 5000 }).then((handle) => handle.jsonValue());
  const savedGameId = savedGame?.id;

  if (!savedGameId) {
    throw new Error("Mobile save did not create a saved game.");
  }
  if (Object.prototype.hasOwnProperty.call(savedGame, "startFen")) {
    throw new Error(`Default-start saves should not persist a redundant root FEN: ${JSON.stringify(savedGame)}`);
  }

  await libraryButton.click();
  await page.getByText("My Games").waitFor({ timeout: 5000 });
  await page.getByTestId(`load-saved-${savedGameId}`).waitFor({ timeout: 5000 });
  const activeMobileTab = await page.locator(".mobile-tab-btn.active").textContent();
  if (!String(activeMobileTab || "").includes("Library")) {
    throw new Error(`Mobile library opened under the wrong analysis tab: ${String(activeMobileTab || "").trim()}`);
  }

  await page.getByTestId(`load-saved-${savedGameId}`).click();
  await page.getByTestId("move-tree-row-label-0").waitFor({ timeout: 5000 });
  const loadedState = await page.evaluate(() => ({
    activeMobileTab: document.querySelector(".mobile-tab-btn.active")?.textContent?.replace(/\s+/g, " ").trim() || "",
    rowText: window.mtreeText(document.querySelector(".mtree-row")).replace(/\s+/g, " ").trim() || "",
    rightPanelVisible: getComputedStyle(document.querySelector(".panel.right")).display !== "none",
    leftPanelHidden: getComputedStyle(document.querySelector(".panel.left")).display === "none",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    loadedState.activeMobileTab !== "Moves" ||
    !loadedState.rowText.includes("b2e2") ||
    !loadedState.rightPanelVisible ||
    !loadedState.leftPanelHidden ||
    loadedState.overflowX > 2
  ) {
    throw new Error(`Mobile saved-game load did not switch to the move tree: ${JSON.stringify(loadedState)}`);
  }
}

/**
 * A perpetual check loaded from moves is named and binds the checking side (the app must derive
 * `inCheck` itself). Red's chariot checks along the rank (a9/a8) as the general shuffles e9/e8.
 */
async function assertPerpetualCheckIsNamedAndBinding(page) {
  const fen = encodeURIComponent("R3k4/9/9/9/9/9/9/9/9/3K5 b - - 0 1");
  const moves = ["e9e8", "a9a8", "e8e9", "a8a9", "e9e8", "a9a8", "e8e9", "a8a9"];
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${fen}&moves=${moves.join("+")}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForTimeout(1200);
  for (const name of [/start fresh|keep the link/i, /restore/i]) {
    const button = page.getByRole("button", { name });
    if (await button.count()) { await button.first().click().catch(() => {}); break; }
  }
  const loaded = await page
    .waitForFunction(
      (want) => Number(document.querySelector(".wc-scrubber")?.max ?? -1) === want,
      moves.length,
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!loaded) throw new Error("The perpetual-check line did not load whole.");

  const state = await page.evaluate(() => {
    const stat = document.querySelector(".position-stat-repetition");
    return {
      present: Boolean(stat),
      verdict: stat?.getAttribute("data-verdict") || "",
      binding: stat?.className.includes("position-stat-repetition-binding") ?? false,
      text: stat?.textContent?.trim() || "",
    };
  });

  if (!state.present) {
    throw new Error("A position repeated four times over showed no repetition notice at all.");
  }
  if (state.verdict !== "red-perpetual-check") {
    throw new Error(
      `A cycle where every red move checks was read as "${state.verdict}". ` +
      `In xiangqi that is the difference between a draw and a loss for Red.`
    );
  }
  if (!/Red is checking perpetually/i.test(state.text)) {
    throw new Error(`The notice reads "${state.text}" and does not name what is happening.`);
  }
  if (!/Red has to vary/i.test(state.text)) {
    throw new Error(`The notice reads "${state.text}" without telling Red what the rule requires.`);
  }
  if (!state.binding) {
    throw new Error("The notice was not marked as binding, so it reads like an observation.");
  }
}

async function assertSimpleRepetitionDoesNotAutoDraw(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  const repeatedLine = [
    "b0c2", "b9c7", "c2b0", "c7b9",
    "b0c2", "b9c7", "c2b0", "c7b9",
  ].join(" ");
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${encodeURIComponent(repeatedLine)}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll(".mtree-chip").length >= 8, null, { timeout: 5000 });

  // The graph loads on demand after a fresh page load; read it once it is there.
  await page.getByTestId("graph-current-point").waitFor({ state: "attached", timeout: 10000 });
  const repetitionState = await page.evaluate(() => ({
    modalTitle: document.querySelector(".game-over-title")?.textContent?.trim() || "",
    modalSubtitle: document.querySelector(".game-over-subtitle")?.textContent?.trim() || "",
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    moveChips: document.querySelectorAll(".mtree-chip").length,
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (repetitionState.modalTitle || repetitionState.modalSubtitle || repetitionState.moveChips < 8 || repetitionState.overflowX > 2) {
    throw new Error(`Simple repeated position was prematurely adjudicated: ${JSON.stringify(repetitionState)}`);
  }

  const beforeFen = await page.locator(".bottombar-fen").getAttribute("title");
  await page.locator('.hitbox[data-file="0"][data-rank="0"]').click();
  await page.locator('.hitbox[data-file="0"][data-rank="1"]').click();
  await page.waitForFunction((fen) => {
    return document.querySelector(".bottombar-fen")?.getAttribute("title") !== fen;
  }, beforeFen, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelectorAll(".mtree-chip").length >= 9, null, { timeout: 5000 });

  const continuedState = await page.evaluate(() => ({
    modalTitle: document.querySelector(".game-over-title")?.textContent?.trim() || "",
    activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
    moveChips: document.querySelectorAll(".mtree-chip").length,
  }));
  if (continuedState.modalTitle || continuedState.moveChips < 9 || !continuedState.activePoint.includes("Red R9+1")) {
    throw new Error(`Repeated position did not remain playable: ${JSON.stringify(continuedState)}`);
  }
}

async function assertDenseEvalGraphLimitsPointMarkers(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  const cycle = ["b0c2", "b9c7", "c2b0", "c7b9"];
  const denseLine = Array.from({ length: 64 }, () => cycle).flat().join(" ");
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?moves=${encodeURIComponent(denseLine)}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Move 128"),
    null,
    { timeout: 10000 }
  );

  const initial = await page.evaluate(() => {
    const graph = document.querySelector(".winrate-graph");
    const moveTree = document.querySelector(".mtree-scroll");
    const activeMove = document.querySelector('[data-testid="move-tree-active"]');
    const breadcrumb = document.querySelector(".tree-breadcrumb");
    const activeBreadcrumb = document.querySelector(".tree-breadcrumb-chip-active");
    const treeRect = moveTree?.getBoundingClientRect();
    const activeMoveRect = activeMove?.getBoundingClientRect();
    const breadcrumbRect = breadcrumb?.getBoundingClientRect();
    const activeBreadcrumbRect = activeBreadcrumb?.getBoundingClientRect();
    const activeMoveVisible = Boolean(
      treeRect &&
      activeMoveRect &&
      activeMoveRect.top >= treeRect.top - 1 &&
      activeMoveRect.bottom <= treeRect.bottom + 1
    );
    return {
      totalPoints: Number(graph?.getAttribute("data-total-points") || 0),
      renderedPoints: Number(graph?.getAttribute("data-rendered-points") || 0),
      pointNodes: document.querySelectorAll(".graph-point").length,
      activePoints: document.querySelectorAll(".graph-point-active").length,
      valueMax: graph?.getAttribute("aria-valuemax") || "",
      activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      activeMove: window.mtreeText(activeMove).replace(/\s+/g, " ").trim(),
      activeMoveVisible,
      activeMoveOffsetTop: treeRect && activeMoveRect ? Math.round(activeMoveRect.top - treeRect.top) : null,
      activeMoveOffsetBottom: treeRect && activeMoveRect ? Math.round(activeMoveRect.bottom - treeRect.top) : null,
      moveTreeScrollTop: moveTree ? Math.round(moveTree.scrollTop) : null,
      moveTreeClientHeight: moveTree ? Math.round(moveTree.clientHeight) : null,
      breadcrumbHeight: breadcrumbRect ? Math.round(breadcrumbRect.height) : null,
      breadcrumbScrollWidth: breadcrumb ? Math.round(breadcrumb.scrollWidth) : null,
      breadcrumbClientWidth: breadcrumb ? Math.round(breadcrumb.clientWidth) : null,
      breadcrumbScrollLeft: breadcrumb ? Math.round(breadcrumb.scrollLeft) : null,
      activeBreadcrumbText: activeBreadcrumb?.textContent?.replace(/\s+/g, " ").trim() || "",
      activeBreadcrumbLabel: activeBreadcrumb?.getAttribute("aria-label") || "",
      activeBreadcrumbVisible: Boolean(
        breadcrumbRect &&
        activeBreadcrumbRect &&
        activeBreadcrumbRect.left >= breadcrumbRect.left - 1 &&
        activeBreadcrumbRect.right <= breadcrumbRect.right + 1
      ),
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    initial.totalPoints !== 257 ||
    initial.renderedPoints >= 90 ||
    initial.pointNodes !== initial.renderedPoints ||
    initial.activePoints !== 1 ||
    initial.valueMax !== "256" ||
    !initial.activePoint.includes("Move 128") ||
    !initial.activeMove.includes("c7b9") ||
    !initial.activeMoveVisible ||
    !(initial.moveTreeScrollTop > 0) ||
    !(initial.moveTreeClientHeight >= 200) ||
    !(initial.breadcrumbHeight <= 60) ||
    !(initial.breadcrumbScrollWidth > initial.breadcrumbClientWidth) ||
    !(initial.breadcrumbScrollLeft > 0) ||
    !initial.activeBreadcrumbText.includes("H3-2") ||
    !initial.activeBreadcrumbLabel.includes("128... H3-2: Black horse from C7 moves to B9") ||
    !initial.activeBreadcrumbVisible ||
    initial.overflowX > 2
  ) {
    throw new Error(`Dense evaluation graph did not thin decorative markers: ${JSON.stringify(initial)}`);
  }

  await page.locator(".winrate-graph").focus();
  await page.keyboard.press("Home");
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Start"),
    null,
    { timeout: 5000 }
  );
  await page.keyboard.press("End");
  await page.waitForFunction(
    () => document.querySelector('[data-testid="graph-current-point"]')?.textContent?.includes("Move 128"),
    null,
    { timeout: 5000 }
  );

  const navigated = await page.evaluate(() => {
    const moveTree = document.querySelector(".mtree-scroll");
    const activeMove = document.querySelector('[data-testid="move-tree-active"]');
    const breadcrumb = document.querySelector(".tree-breadcrumb");
    const activeBreadcrumb = document.querySelector(".tree-breadcrumb-chip-active");
    const treeRect = moveTree?.getBoundingClientRect();
    const activeMoveRect = activeMove?.getBoundingClientRect();
    const breadcrumbRect = breadcrumb?.getBoundingClientRect();
    const activeBreadcrumbRect = activeBreadcrumb?.getBoundingClientRect();
    return {
      activePoint: document.querySelector('[data-testid="graph-current-point"]')?.textContent?.replace(/\s+/g, " ").trim() || "",
      activePoints: document.querySelectorAll(".graph-point-active").length,
      activeMove: window.mtreeText(activeMove).replace(/\s+/g, " ").trim(),
      activeBreadcrumbText: activeBreadcrumb?.textContent?.replace(/\s+/g, " ").trim() || "",
      activeBreadcrumbLabel: activeBreadcrumb?.getAttribute("aria-label") || "",
      activeMoveVisible: Boolean(
        treeRect &&
        activeMoveRect &&
        activeMoveRect.top >= treeRect.top - 1 &&
        activeMoveRect.bottom <= treeRect.bottom + 1
      ),
      activeBreadcrumbVisible: Boolean(
        breadcrumbRect &&
        activeBreadcrumbRect &&
        activeBreadcrumbRect.left >= breadcrumbRect.left - 1 &&
        activeBreadcrumbRect.right <= breadcrumbRect.right + 1
      ),
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    };
  });
  if (
    !navigated.activePoint.includes("Move 128") ||
    navigated.activePoints !== 1 ||
    !navigated.activeMove.includes("c7b9") ||
    !navigated.activeBreadcrumbText.includes("H3-2") ||
    !navigated.activeBreadcrumbLabel.includes("128... H3-2: Black horse from C7 moves to B9") ||
    !navigated.activeMoveVisible ||
    !navigated.activeBreadcrumbVisible ||
    navigated.overflowX > 2
  ) {
    throw new Error(`Dense evaluation graph navigation failed after marker thinning: ${JSON.stringify(navigated)}`);
  }
}

async function assertStalemateLossIsLabeled(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  // Two chariots cover d9/f9; the soldier on e7 covers e8 without checking e9.
  const stalemateFen = encodeURIComponent("4k4/9/4P4/9/9/9/9/9/9/3RKR3 b - - 0 1");
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${stalemateFen}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  // By heading role: the live region also says "Red wins.", which breaks strict text matching.
  await page.getByRole("heading", { name: "Red Wins" }).waitFor({ timeout: 5000 });

  const stalemateState = await page.evaluate(() => ({
    title: document.querySelector(".game-over-title")?.textContent?.trim() || "",
    subtitle: document.querySelector(".game-over-subtitle")?.textContent?.trim() || "",
    fen: document.querySelector(".bottombar-fen")?.getAttribute("title") || "",
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    stalemateState.title !== "Red Wins" ||
    stalemateState.subtitle !== "No legal moves - Xiangqi counts this as a loss" ||
    !stalemateState.fen.includes(" b ") ||
    stalemateState.overflowX > 2
  ) {
    throw new Error(`Stalemate loss was not labeled correctly: ${JSON.stringify(stalemateState)}`);
  }
}

async function assertGameOverReviewPreservesResult(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.evaluate(() => {
    localStorage.removeItem("xiangqi:library:v1");
  });

  const terminalFen = "R3k4/R8/9/9/9/9/9/9/9/3K5 b - - 0 1";
  await page.getByRole("button", { name: "Start new game" }).click();
  await page.getByTestId('new-game-tab-setup').click(); await page.getByLabel("FEN string").fill(terminalFen);
  await page.getByRole("button", { name: "Load" }).click();

  // By heading role: the live region also says "Red wins.", which breaks strict text matching.
  await page.getByRole("heading", { name: "Red Wins" }).waitFor({ timeout: 5000 });
  await page.waitForFunction(() => document.activeElement?.classList.contains("game-over-btn-primary"), null, { timeout: 5000 });
  const dialogState = await page.evaluate(() => {
    const modal = document.querySelector(".game-over-modal");
    return {
      role: modal?.getAttribute("role") || "",
      ariaModal: modal?.getAttribute("aria-modal") || "",
      subtitle: document.querySelector(".game-over-subtitle")?.textContent?.trim() || "",
      activeText: document.activeElement?.textContent?.trim() || "",
      activeIsPrimary: document.activeElement?.classList.contains("game-over-btn-primary") || false,
    };
  });
  if (dialogState.role !== "dialog" || dialogState.ariaModal !== "true") {
    throw new Error(`Game-over modal was not exposed as a modal dialog: ${JSON.stringify(dialogState)}`);
  }
  if (!dialogState.activeIsPrimary) {
    throw new Error(`Game-over modal did not focus the primary action: ${JSON.stringify(dialogState)}`);
  }
  if (dialogState.subtitle !== "Checkmate") {
    throw new Error(`Checkmate finish was mislabeled: ${JSON.stringify(dialogState)}`);
  }

  await page.keyboard.press("Shift+Tab");
  const wrappedBackward = await page.evaluate(() => document.activeElement?.textContent?.trim() || "");
  await page.keyboard.press("Tab");
  const wrappedForward = await page.evaluate(() => document.activeElement?.textContent?.trim() || "");
  await page.keyboard.press("Tab");
  const cycledForward = await page.evaluate(() => document.activeElement?.textContent?.trim() || "");
  if (wrappedBackward !== "View board" || wrappedForward !== "New Game" || cycledForward !== "Review") {
    throw new Error(`Game-over modal focus escaped or did not wrap: ${JSON.stringify({ wrappedBackward, wrappedForward, cycledForward })}`);
  }

  await page.mouse.click(12, 12);
  if (await page.locator(".game-over-modal").count() !== 1) {
    throw new Error("Game-over modal closed after a backdrop click.");
  }

  await page.locator(".game-over-modal").getByRole("button", { name: "Review", exact: true }).click();
  await page.locator(".game-over-modal").waitFor({ state: "detached", timeout: 5000 });
  await page.getByText("Game Review").waitFor({ timeout: 5000 });

  await page.getByTestId("save-game-btn").click();
  const savedResult = await page.waitForFunction(() => {
    const raw = localStorage.getItem("xiangqi:library:v1");
    if (!raw) return null;
    const games = JSON.parse(raw);
    return games.length === 1 ? games[0].result : null;
  }, null, { timeout: 5000 }).then((handle) => handle.jsonValue());

  if (savedResult !== "red") {
    throw new Error(`Game-over Review action lost the finished result before save: ${savedResult}`);
  }
}

async function assertMobileGameOverReviewOpensReviewTab(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const terminalFen = encodeURIComponent("R3k4/R8/9/9/9/9/9/9/9/3K5 b - - 0 1");
  await page.goto(`http://127.0.0.1:8192/web-xiangqi/?fen=${terminalFen}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForSelector(".xiangqi-board", { timeout: 30000 });
  // By heading role: the live region also says "Red wins.", which breaks strict text matching.
  await page.getByRole("heading", { name: "Red Wins" }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="mobile-analysis-tab-review"]')?.getAttribute("aria-selected") === "true", null, { timeout: 5000 });
  await page.locator('.review-panel').waitFor({ timeout: 5000 });

  const state = await page.evaluate(() => ({
    mobileAnalysisCurrent: document.querySelector('[data-testid="mobile-view-analysis"]')?.getAttribute("aria-current") || "",
    activeMobileTab: document.querySelector(".mobile-tab-btn.active")?.textContent?.replace(/\s+/g, " ").trim() || "",
    reviewSelected: document.querySelector('[data-testid="analysis-tab-review"]')?.getAttribute("aria-selected") || "",
    reviewPanelVisible: Boolean(document.querySelector(".review-panel")),
    overflowX: document.body.scrollWidth - document.body.clientWidth,
  }));
  if (
    state.mobileAnalysisCurrent !== "page" ||
    state.activeMobileTab !== "Review" ||
    state.reviewSelected !== "true" ||
    !state.reviewPanelVisible ||
    state.overflowX > 2
  ) {
    throw new Error(`Mobile game-over Review did not open the Review tab: ${JSON.stringify(state)}`);
  }
}

const mtreeTexts = (page, selector) => page.locator(selector).evaluateAll((nodes) => nodes.map((node) => window.mtreeText(node)));

function addMtreeText() {
  /** The moves as shown, each followed by its coordinates, so a check can name a move exactly. */
  window.mtreeText = (node) => {
    const copy = document.createElement("div");
    if (node) copy.append(node.cloneNode(true));
    for (const chip of copy.querySelectorAll("[data-uci]")) chip.append(chip.dataset.uci);
    return copy.textContent;
  };
}

/** Clears the auto-save before every navigation so the recovery modal doesn't block later layout tests. */
async function clearAutoSaveBetweenNavigations(page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.removeItem("xiangqi:auto-saved-game:v1");
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("xiangqi:recovery-draft:v1:")) localStorage.removeItem(key);
      }
    } catch {
      // Storage unavailable in this context; nothing to clear.
    }
  });
}

async function assertAppErrorBoundaryFallback(browser) {
  const page = await browser.newPage();
  await clearAutoSaveBetweenNavigations(page);
  try {
    await page.setViewportSize({ width: 390, height: 720 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/?qa-error-boundary=1", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector(".app-error-fallback", { timeout: 10000 });

    const state = await page.evaluate(() => ({
      role: document.querySelector(".app-error-fallback")?.getAttribute("role") || "",
      title: document.querySelector("#app-error-title")?.textContent?.trim() || "",
      message: document.querySelector("#app-error-message")?.textContent?.replace(/\s+/g, " ").trim() || "",
      button: document.querySelector(".app-error-fallback button")?.textContent?.trim() || "",
      detail: document.querySelector(".app-error-fallback code")?.textContent?.trim() || "",
      boardCount: document.querySelectorAll(".xiangqi-board").length,
      overflowX: document.body.scrollWidth - document.body.clientWidth,
    }));

    if (
      state.role !== "alert" ||
      state.title !== "Something interrupted the board" ||
      state.message !== "Reload the app to recover the analysis board." ||
      state.button !== "Reload App" ||
      state.detail !== "Forced error boundary QA" ||
      state.boardCount !== 0 ||
      state.overflowX > 2
    ) {
      throw new Error(`App error boundary fallback is not recoverable: ${JSON.stringify(state)}`);
    }
  } finally {
    await page.close();
  }
}

/**
 * The AudioContext is built at idle, not on the first tap (device startup blocks ~125ms); the tap
 * only resumes it. Contexts are forced to start suspended because Playwright's evaluations grant
 * user activation.
 */
async function assertSoundUnlockIsNotOnTheFirstTap(browser) {
  const page = await browser.newPage();
  await clearAutoSaveBetweenNavigations(page);
  try {
    // Count AudioContext constructions/resumes and whether each happens inside an input event task.
    await page.addInitScript(() => {
      window.__audio = { built: 0, builtDuringInput: 0, resumedDuringInput: 0, last: null };
      let inInput = false;
      const mark = () => {
        inInput = true;
        setTimeout(() => { inInput = false; }, 0);
      };
      window.addEventListener("pointerdown", mark, true);
      window.addEventListener("keydown", mark, true);
      const Native = window.AudioContext;
      if (!Native) return;
      const nativeResume = Native.prototype.resume;
      Native.prototype.resume = function (...args) {
        if (inInput) window.__audio.resumedDuringInput += 1;
        return nativeResume.apply(this, args);
      };
      function Counted(...args) {
        window.__audio.built += 1;
        if (inInput) window.__audio.builtDuringInput += 1;
        const instance = new Native(...args);
        window.__audio.last = instance;
        instance.suspend().catch(() => {});
        return instance;
      }
      Counted.prototype = Native.prototype;
      window.AudioContext = Counted;
    });

    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("http://127.0.0.1:8192/web-xiangqi/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForSelector('[aria-label="Flip board orientation"]', { timeout: 20000 });
    // The idle prime runs via requestIdleCallback; time out if it never happens.
    await page.waitForFunction(
      () => window.__audio.built > 0 && window.__audio.last.state === "suspended",
      null,
      { timeout: 20000 }
    ).catch(() => {});

    const before = await page.evaluate(() => ({
      built: window.__audio.built,
      builtDuringInput: window.__audio.builtDuringInput,
      resumedDuringInput: window.__audio.resumedDuringInput,
      state: window.__audio.last ? window.__audio.last.state : null,
    }));
    if (before.built !== 1 || before.builtDuringInput !== 0 || before.resumedDuringInput !== 0) {
      throw new Error(
        "Sound is not primed at idle before the first tap, so the first tap pays " +
        "for the audio device: " + JSON.stringify(before)
      );
    }

    await page.click('[aria-label="Flip board orientation"]');
    await page.waitForFunction(
      () => window.__audio.last.state === "running",
      null,
      { timeout: 10000 }
    ).catch(() => {});

    const after = await page.evaluate(() => ({
      built: window.__audio.built,
      builtDuringInput: window.__audio.builtDuringInput,
      resumedDuringInput: window.__audio.resumedDuringInput,
      state: window.__audio.last ? window.__audio.last.state : null,
    }));
    if (after.builtDuringInput !== 0) {
      throw new Error(
        "The first tap built the audio device instead of resuming one: " + JSON.stringify(after)
      );
    }
    if (after.resumedDuringInput < 1 || after.state !== "running") {
      throw new Error(
        "The first tap left sound locked: " + JSON.stringify(after)
      );
    }
  } finally {
    await page.close();
  }
}

/**
 * The eval graph tooltip is measured once on appear and then only by a ResizeObserver, not per
 * move. The first point's clamp to the y-axis gutter (read from the labels) proves the size is current.
 */
async function assertEvalGraphTooltipIsNotMeasuredPerMove(browser) {
  const MOVES = ["h0i2", "b7g7", "h2h0", "i9i8", "f0e1", "h7h6", "b2a2", "i8d8",
                 "h0h1", "g9i7", "h1h2", "d8a8", "h2h3", "a8g8", "e3e4", "d9e8"];
  const page = await browser.newPage();
  await clearAutoSaveBetweenNavigations(page);
  try {
    // Split tooltip measurements by caller: inside ResizeObserver ("ResizeObserver.<fn>" in the stack) is free.
    await page.addInitScript(() => {
      window.__tip = { measured: 0, forced: 0 };
      const native = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function (...args) {
        if (this.classList && this.classList.contains("graph-tooltip")) {
          window.__tip.measured += 1;
          if (!/ResizeObserver/.test(new Error().stack || "")) window.__tip.forced += 1;
        }
        return native.apply(this, args);
      };
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(
      `http://127.0.0.1:8192/web-xiangqi/?moves=${MOVES.join("+")}`,
      { waitUntil: "domcontentloaded", timeout: 60000 }
    );
    // Details appear only while the graph is active. Keyboard stepping keeps
    // that focus and exercises resizing without remounting the tooltip.
    const graph = page.locator(".winrate-graph");
    await graph.focus();
    await page.waitForSelector(".graph-tooltip", { timeout: 20000 });
    // Let load-time eval streaming settle first.
    await page.waitForTimeout(2500);

    const mounted = await page.evaluate(() => window.__tip.measured);
    if (mounted < 1) {
      throw new Error("The eval graph tooltip is never measured, so it cannot be placed");
    }

    await page.evaluate(() => { window.__tip = { measured: 0, forced: 0 }; });
    for (let step = 0; step < 4; step += 1) {
      await graph.press("ArrowLeft");
      await page.waitForTimeout(180);
    }
    await page.waitForTimeout(600);

    // Four steps produce two observer callbacks, one per box size.
    const stepping = await page.evaluate(() => window.__tip);
    if (stepping.forced !== 0) {
      throw new Error(
        "Stepping through moves forced " + stepping.forced +
        " synchronous layout(s) to measure the eval graph tooltip: " + JSON.stringify(stepping)
      );
    }

    await graph.press("Home");
    await page.waitForTimeout(1600);

    const placement = await page.evaluate(() => {
      const svg = document.querySelector(".graph-wrap svg");
      const tip = document.querySelector(".graph-tooltip");
      if (!svg || !tip) return null;
      const labels = [...svg.querySelectorAll("text")]
        .filter((t) => t.getAttribute("text-anchor") === "end");
      if (labels.length === 0) return null;
      const chart = svg.getBoundingClientRect();
      const gutter = Math.max(...labels.map((t) => t.getBoundingClientRect().right));
      return {
        gutterFromChart: Math.round((gutter - chart.left) * 100) / 100,
        tooltipLeftFromChart: Math.round((tip.getBoundingClientRect().left - chart.left) * 100) / 100,
        width: Math.round(tip.getBoundingClientRect().width * 100) / 100,
      };
    });
    if (!placement) {
      throw new Error("Could not find the eval graph tooltip and its y-axis labels");
    }
    if (Math.abs(placement.tooltipLeftFromChart - placement.gutterFromChart) > 1) {
      throw new Error(
        "The eval graph tooltip is placed from a stale measurement of itself: " +
        JSON.stringify(placement)
      );
    }
  } finally {
    await page.close();
  }
}

function layoutChecks(page, browser) {
  return [
    { name: "assertDesktopBoardLayout 1024", run: () => assertDesktopBoardLayout(page, { width: 1024, height: 720 }) },
    { name: "assertLargeDisplayBoardAndEvalBar", run: () => assertLargeDisplayBoardAndEvalBar(page) },
    { name: "assertForcedColoursRemainReadable", run: () => assertForcedColoursRemainReadable(browser) },
    { name: "assertSkipLinkReachesTheBoard", run: () => assertSkipLinkReachesTheBoard(page) },
    { name: "assertDialogsReturnFocusOnClose", run: () => assertDialogsReturnFocusOnClose(page) },
    { name: "assertEveryTabStopShowsItsFocus", run: () => assertEveryTabStopShowsItsFocus(page) },
    { name: "assertAnOpenDialogHidesThePageBehindIt", run: () => assertAnOpenDialogHidesThePageBehindIt(browser) },
    { name: "assertBoardMatchesThePlyItIsOn", run: () => assertBoardMatchesThePlyItIsOn(page) },
    { name: "assertAdvertisedMoveShortcuts", run: () => assertAdvertisedMoveShortcuts(page) },
    { name: "assertNotationStylesRenderDifferently", run: () => assertNotationStylesRenderDifferently(page) },
    { name: "assertThePieceStyleSettingDrawsLetters", run: () => assertThePieceStyleSettingDrawsLetters(page) },
    { name: "assertLibraryExplorerCountsOwnGames", run: () => assertLibraryExplorerCountsOwnGames(page) },
    { name: "assertDataFromBeforeTheKeyRenameStillArrives", run: () => assertDataFromBeforeTheKeyRenameStillArrives(page) },
    { name: "assertPlayFromHereKeepsThePosition", run: () => assertPlayFromHereKeepsThePosition(page) },
    { name: "assertNoDanglingAriaControls", run: () => assertNoDanglingAriaControls(page) },
    { name: "assertOpeningBookArrowsGuideBoard", run: () => assertOpeningBookArrowsGuideBoard(page) },
    { name: "assertBoardKeyboardNavigation", run: () => assertBoardKeyboardNavigation(page) },
    { name: "assertBoardKeyboardNavigationFlipped", run: () => assertBoardKeyboardNavigationFlipped(page) },
    { name: "assertDesktopResizeFeedback", run: () => assertDesktopResizeFeedback(page) },
    { name: "assertPausedAiTurnBlocksManualMove", run: () => assertPausedAiTurnBlocksManualMove(page) },
    { name: "assertIllegalMoveShowsRuleHint", run: () => assertIllegalMoveShowsRuleHint(page) },
    { name: "assertReachingForTheOtherSideSaysWhy", run: () => assertReachingForTheOtherSideSaysWhy(page) },
    { name: "assertAiPlayModeShowsEngineStatus", run: () => assertAiPlayModeShowsEngineStatus(page) },
    { name: "assertAiNewGameSwitchesToPlayWorkspace", run: () => assertAiNewGameSwitchesToPlayWorkspace(page) },
    { name: "assertLocalNewGameReturnsTheWorkspaceAiTook", run: () => assertLocalNewGameReturnsTheWorkspaceAiTook(page) },
    { name: "assertARefusedFenSaysWhichThingIsWrong", run: () => assertARefusedFenSaysWhichThingIsWrong(page) },
    { name: "assertTakeBackRemovesTheExchange", run: () => assertTakeBackRemovesTheExchange(browser) },
    { name: "assertBeginnerAiUsesCandidatePv", run: () => assertBeginnerAiUsesCandidatePv(browser) },
    { name: "assertAnalysisWorkspaceDoesNotAutoPlayAi", run: () => assertAnalysisWorkspaceDoesNotAutoPlayAi(browser) },
    { name: "assertEngineLoaderFailureShowsNotice", run: () => assertEngineLoaderFailureShowsNotice(browser) },
    { name: "assertEngineCreateTimeoutShowsNotice", run: () => assertEngineCreateTimeoutShowsNotice(browser) },
    { name: "assertEngineReadyTimeoutShowsNotice", run: () => assertEngineReadyTimeoutShowsNotice(browser) },
    { name: "assertAnalysisResumesAfterVisibilityReturn", run: () => assertAnalysisResumesAfterVisibilityReturn(browser) },
    { name: "assertAiPlayPausesWhileHidden", run: () => assertAiPlayPausesWhileHidden(browser) },
    { name: "assertEnginePvLineControl", run: () => assertEnginePvLineControl(page) },
    { name: "assertClickingIntoAnEngineLinePlaysItUpToThere", run: () => assertClickingIntoAnEngineLinePlaysItUpToThere(browser) },
    { name: "assertAnEngineLineIsOneTabStop", run: () => assertAnEngineLineIsOneTabStop(browser) },
    { name: "assertEngineTelemetryDashboard", run: () => assertEngineTelemetryDashboard(browser) },
    { name: "assertTwoEngineLinesFitAtLaptopHeight", run: () => assertTwoEngineLinesFitAtLaptopHeight(browser) },
    { name: "assertTheHeadingOutlineHasNoGaps", run: () => assertTheHeadingOutlineHasNoGaps(browser) },
    { name: "assertADeepSearchSurvivesAHiddenTab", run: () => assertADeepSearchSurvivesAHiddenTab(browser) },
    { name: "assertAMoveNoteSurvivesAReload", run: () => assertAMoveNoteSurvivesAReload(browser) },
    { name: "assertANoteSurvivesTheMoveChangingUnderIt", run: () => assertANoteSurvivesTheMoveChangingUnderIt(page) },
    { name: "assertADiscardedTabKeepsTheLastThingDone", run: () => assertADiscardedTabKeepsTheLastThingDone(browser) },
    { name: "assertSteppingBackAndReloadingKeepsTheRestOfTheGame", run: () => assertSteppingBackAndReloadingKeepsTheRestOfTheGame(browser) },
    { name: "assertShareLinkSaysWhyItDidNotLoad", run: () => assertShareLinkSaysWhyItDidNotLoad(page) },
    { name: "assertACommaSeparatedShareLinkLoads", run: () => assertACommaSeparatedShareLinkLoads(page) },
    { name: "assertLargeTextKeepsAUsableBoard", run: () => assertLargeTextKeepsAUsableBoard(browser) },
    { name: "assertCrossingTheBreakpointKeepsABoard", run: () => assertCrossingTheBreakpointKeepsABoard(page) },
    { name: "assertCaptureFreeCountExplainsALevelEnding", run: () => assertCaptureFreeCountExplainsALevelEnding(page) },
    { name: "assertEngineDownloadReportsItsProgress", run: () => assertEngineDownloadReportsItsProgress(browser) },
    { name: "assertEngineMateScoresRenderAsMate", run: () => assertEngineMateScoresRenderAsMate(browser) },
    { name: "assertEngineRestartDropsBufferedInfo", run: () => assertEngineRestartDropsBufferedInfo(browser) },
    { name: "assertEngineRestartRestoresDetailOptions", run: () => assertEngineRestartRestoresDetailOptions(browser) },
    { name: "assertPlayedEnginePvDoesNotStoreRootEval", run: () => assertPlayedEnginePvDoesNotStoreRootEval(browser) },
    { name: "assertPreferencePersistence", run: () => assertPreferencePersistence(page) },
    { name: "assertBottomNewGameMenuResetsDraft", run: () => assertBottomNewGameMenuResetsDraft(page) },
    { name: "assertARefusedFenMarksTheLoadButtonUntilAnswered", run: () => assertARefusedFenMarksTheLoadButtonUntilAnswered(page) },
    { name: "assertDisabledControlsLookInactive", run: () => assertDisabledControlsLookInactive(page) },
    { name: "assertPanelTabAccessibility", run: () => assertPanelTabAccessibility(page) },
    { name: "assertLibraryLoadsAnalysisWorkspace", run: () => assertLibraryLoadsAnalysisWorkspace(page) },
    { name: "assertTheBottomBarKeepsItsBadgesAfterAReview", run: () => assertTheBottomBarKeepsItsBadgesAfterAReview(page) },
    { name: "assertNewGameDialogFocusTrap", run: () => assertNewGameDialogFocusTrap(page) },
    { name: "assertMobileNewGameStartButtonVisible", run: () => assertMobileNewGameStartButtonVisible(page) },
    { name: "assertBlackToMoveTreeNumbering", run: () => assertBlackToMoveTreeNumbering(page) },
    { name: "assertMoveLineImport", run: () => assertMoveLineImport(page) },
    { name: "assertNotationImportSaysWhatItCouldNotRead", run: () => assertNotationImportSaysWhatItCouldNotRead(page) },
    { name: "assertANotationRecordCanStartFromAGivenPosition", run: () => assertANotationRecordCanStartFromAGivenPosition(page) },
    { name: "assertAnXqfFileImports", run: () => assertAnXqfFileImports(page) },
    { name: "assertMoveLineImportPreservesVariations", run: () => assertMoveLineImportPreservesVariations(page) },
    { name: "assertMoveLineImportRecoversUnclosedVariation", run: () => assertMoveLineImportRecoversUnclosedVariation(page) },
    { name: "assertMoveLineImportRejectsInvalidVariation", run: () => assertMoveLineImportRejectsInvalidVariation(page) },
    { name: "assertReviewBestMoveBranchAction", run: () => assertReviewBestMoveBranchAction(page) },
    { name: "assertTheStudyFocusIsAboveTheFoldAtLaptopHeight", run: () => assertTheStudyFocusIsAboveTheFoldAtLaptopHeight(page) },
    { name: "assertTheReviewMomentsAreOneTabStop", run: () => assertTheReviewMomentsAreOneTabStop(page) },
    { name: "assertReviewGradesAreNotColourAlone", run: () => assertReviewGradesAreNotColourAlone(page) },
    { name: "assertClearingAReviewKeepsWhatTheReaderWrote", run: () => assertClearingAReviewKeepsWhatTheReaderWrote(page) },
    { name: "assertAReviewInProgressReadsAsTwoSentences", run: () => assertAReviewInProgressReadsAsTwoSentences(browser) },
    { name: "assertEachPhaseScoreStaysOnOneLine", run: () => assertEachPhaseScoreStaysOnOneLine(page) },
    { name: "assertNoRowInterleavesTwoSentences", run: () => assertNoRowInterleavesTwoSentences(browser) },
    { name: "assertLearnFromMistakesAsksAndGrades", run: () => assertLearnFromMistakesAsksAndGrades(page) },
    { name: "assertLastMoveArrowUsesPracticalReviewQuality", run: () => assertLastMoveArrowUsesPracticalReviewQuality(page) },
    { name: "assertRunningReviewCancelsOnLineChange", run: () => assertRunningReviewCancelsOnLineChange(browser) },
    { name: "assertARunningReviewSurvivesAHiddenTab", run: () => assertARunningReviewSurvivesAHiddenTab(browser) },
    { name: "assertReviewMomentFiltersResetOnLoad", run: () => assertReviewMomentFiltersResetOnLoad(browser) },
    { name: "assertReviewSuggestsTheBestMoveOfItsOneSearch", run: () => assertReviewSuggestsTheBestMoveOfItsOneSearch(browser) },
    { name: "assertReviewRevisitIgnoresGoodScoreSwings", run: () => assertReviewRevisitIgnoresGoodScoreSwings(browser) },
    { name: "assertCompletedReviewRerunRespectsEngineState", run: () => assertCompletedReviewRerunRespectsEngineState(page) },
    { name: "assertMoveLineImportErrorAccessibility", run: () => assertMoveLineImportErrorAccessibility(page) },
    { name: "assertRootMoveVariationsVisible", run: () => assertRootMoveVariationsVisible(page) },
    { name: "assertReplayedMoveKeepsChosenContinuation", run: () => assertReplayedMoveKeepsChosenContinuation(page) },
    { name: "assertReplayingAMoveKeepsTheLineBeingRead", run: () => assertReplayingAMoveKeepsTheLineBeingRead(page) },
    { name: "assertReplayingAMoveKeepsItsEvaluation", run: () => assertReplayingAMoveKeepsItsEvaluation(page) },
    { name: "assertMoveTreeRespectsReducedMotion", run: () => assertMoveTreeRespectsReducedMotion(page) },
    { name: "assertPgnTreeVariationExport", run: () => assertPgnTreeVariationExport(page) },
    { name: "assertCurrentPgnDownload", run: () => assertCurrentPgnDownload(page) },
    { name: "assertMainExportFailureFeedback", run: () => assertMainExportFailureFeedback(page) },
    { name: "assertShareLinkRoundTrip", run: () => assertShareLinkRoundTrip(page) },
    { name: "assertShareTreeRoundTrip", run: () => assertShareTreeRoundTrip(page) },
    { name: "assertRootStudyTreeShareExportSave", run: () => assertRootStudyTreeShareExportSave(page) },
    { name: "assertOversizedShareTreeWarning", run: () => assertOversizedShareTreeWarning(page) },
    { name: "assertLongShareVariationVisible", run: () => assertLongShareVariationVisible(page) },
    { name: "assertInvalidShareTreeFallsBackToMainline", run: () => assertInvalidShareTreeFallsBackToMainline(page) },
    { name: "assertMismatchedShareTreeFallsBackToMainline", run: () => assertMismatchedShareTreeFallsBackToMainline(page) },
    { name: "assertInvalidShareLinkFeedback", run: () => assertInvalidShareLinkFeedback(page) },
    { name: "assertMoveLineFileImport", run: () => assertMoveLineFileImport(page) },
    { name: "assertTheCommandPaletteDoesNotClaimAnEmptyPopup", run: () => assertTheCommandPaletteDoesNotClaimAnEmptyPopup(page) },
    { name: "assertPaletteImportsAGameRecord", run: () => assertPaletteImportsAGameRecord(page) },
    { name: "assertArrowsCanBeTurnedOffOnAPhone", run: () => assertArrowsCanBeTurnedOffOnAPhone(page) },
    { name: "assertSoundCanBeMutedFromThePalette", run: () => assertSoundCanBeMutedFromThePalette(page) },
    { name: "assertNotationCanBeChosenFromThePalette", run: () => assertNotationCanBeChosenFromThePalette(page) },
    { name: "assertAPhoneCanPinchTheBoard", run: () => assertAPhoneCanPinchTheBoard(browser) },
    { name: "assertAPhoneCanTapTheBoardActionsSlightlyHigh", run: () => assertAPhoneCanTapTheBoardActionsSlightlyHigh(browser) },
    { name: "assertTheBoardEditorBrushesAreThumbSized", run: () => assertTheBoardEditorBrushesAreThumbSized(browser) },
    { name: "assertTheBottomBarChipsSurviveAReview", run: () => assertTheBottomBarChipsSurviveAReview(browser) },
    { name: "assertTheRecoveryModalHoldsTheKeyboard", run: () => assertTheRecoveryModalHoldsTheKeyboard(browser) },
    { name: "assertDestructiveActionsCanBeTakenBack", run: () => assertDestructiveActionsCanBeTakenBack(browser) },
    { name: "assertChoosingAnEngineOptionDoesNotRenameIt", run: () => assertChoosingAnEngineOptionDoesNotRenameIt(page) },
    { name: "assertTheAppIsInstallable", run: () => assertTheAppIsInstallable(browser) },
    { name: "assertTheCloudBookKeepsItsPromiseAndSaysWhenItFails", run: () => assertTheCloudBookKeepsItsPromiseAndSaysWhenItFails(browser) },
    { name: "assertACloudRulingItDoesNotHaveIsNotAFailure", run: () => assertACloudRulingItDoesNotHaveIsNotAFailure(browser) },
    { name: "assertARepeatedPositionCanAskAboutAChase", run: () => assertARepeatedPositionCanAskAboutAChase(browser) },
    { name: "assertTheAnalysisTabsAdvertiseTheirShortcuts", run: () => assertTheAnalysisTabsAdvertiseTheirShortcuts(page) },
    { name: "assertScaledUpTextDoesNotCutTheTabLabels", run: () => assertScaledUpTextDoesNotCutTheTabLabels(page) },
    { name: "assertOversizedMoveLineFileRejected", run: () => assertOversizedMoveLineFileRejected(page) },
    { name: "assertOversizedMoveLinePasteRejected", run: () => assertOversizedMoveLinePasteRejected(page) },
    { name: "assertFenTaggedMoveLineImport", run: () => assertFenTaggedMoveLineImport(page) },
    { name: "assertDialogsBlockMoveShortcuts", run: () => assertDialogsBlockMoveShortcuts(page) },
    { name: "assertAnOpenDialogHoldsTheMoveShortcuts", run: () => assertAnOpenDialogHoldsTheMoveShortcuts(page) },
    { name: "assertTheBoardEditorStandsAloneAndKeepsTheChosenMode", run: () => assertTheBoardEditorStandsAloneAndKeepsTheChosenMode(page) },
    { name: "assertTheBoardEditorTakesAndGivesAFen", run: () => assertTheBoardEditorTakesAndGivesAFen(page) },
    { name: "assertARefusedFenCanBeFixedByHand", run: () => assertARefusedFenCanBeFixedByHand(page) },
    { name: "assertTheBoardEditorFenFieldSurvivesLargeText", run: () => assertTheBoardEditorFenFieldSurvivesLargeText(browser) },
    { name: "assertThumbSizedTextFields", run: () => assertThumbSizedTextFields(browser) },
    { name: "assertBoardMarkersSurviveSelection", run: () => assertBoardMarkersSurviveSelection(page) },
    { name: "assertMobileBoardLayout 596", run: () => assertMobileBoardLayout(page, { width: 596, height: 668 }) },
    { name: "assertMobileBoardLayout 390", run: () => assertMobileBoardLayout(page, { width: 390, height: 844 }) },
    { name: "assertSaveFailureFeedback", run: () => assertSaveFailureFeedback(page) },
    { name: "assertMobileSaveLibraryActions", run: () => assertMobileSaveLibraryActions(page) },
    { name: "assertLibraryPgnCopy", run: () => assertLibraryPgnCopy(page) },
    { name: "assertSavedStudyTreeRoundTrip", run: () => assertSavedStudyTreeRoundTrip(page) },
    { name: "assertVariationPreviewMatchesNavigation", run: () => assertVariationPreviewMatchesNavigation(page) },
    { name: "assertLibraryPgnFailureFeedback", run: () => assertLibraryPgnFailureFeedback(page) },
    { name: "assertLibraryInvalidSavedGameLoadFeedback", run: () => assertLibraryInvalidSavedGameLoadFeedback(page) },
    { name: "assertLibraryMutationFailureFeedback", run: () => assertLibraryMutationFailureFeedback(page) },
    { name: "assertTypingDoesNotDriveTheBoard", run: () => assertTypingDoesNotDriveTheBoard(page) },
    { name: "assertArrowsStopAtTheEndsOfTheLine", run: () => assertArrowsStopAtTheEndsOfTheLine(page) },
    { name: "assertABlankPageExplainsItself", run: () => assertABlankPageExplainsItself(browser) },
    { name: "assertLibraryDeleteConfirmation", run: () => assertLibraryDeleteConfirmation(page) },
    { name: "assertLibraryRespondsToStorageChanges", run: () => assertLibraryRespondsToStorageChanges(page) },
    { name: "assertLibrarySavedGameSorting", run: () => assertLibrarySavedGameSorting(page) },
    { name: "assertLibrarySortsByBlackAccuracyAndByAge", run: () => assertLibrarySortsByBlackAccuracyAndByAge(page) },
    { name: "assertAReviewSaysWhenTheBoardHasLeftItsLine", run: () => assertAReviewSaysWhenTheBoardHasLeftItsLine(page) },
    { name: "assertTheSavedLibraryIsOneTabStop", run: () => assertTheSavedLibraryIsOneTabStop(page) },
    { name: "assertLargeLibraryRendersProgressively", run: () => assertLargeLibraryRendersProgressively(page) },
    { name: "assertDenseEvalGraphLimitsPointMarkers", run: () => assertDenseEvalGraphLimitsPointMarkers(page) },
    { name: "assertSimpleRepetitionDoesNotAutoDraw", run: () => assertSimpleRepetitionDoesNotAutoDraw(page) },
    { name: "assertPerpetualCheckIsNamedAndBinding", run: () => assertPerpetualCheckIsNamedAndBinding(page) },
    { name: "assertStalemateLossIsLabeled", run: () => assertStalemateLossIsLabeled(page) },
    { name: "assertSettingsExplainTheirOwnOptions", run: () => assertSettingsExplainTheirOwnOptions(page) },
    { name: "assertTheFenBoxRefusesImpossiblePositions", run: () => assertTheFenBoxRefusesImpossiblePositions(page) },
    { name: "assertAPastedHalfmoveClockIsKeptAndCounted", run: () => assertAPastedHalfmoveClockIsKeptAndCounted(page) },
    { name: "assertCheckmateByPlayingTheMove", run: () => assertCheckmateByPlayingTheMove(page) },
    { name: "assertPlayedMovesAreNumberedFromOne", run: () => assertPlayedMovesAreNumberedFromOne(page) },
    { name: "assertBoardAnimatesAMoveInBothDirections", run: () => assertBoardAnimatesAMoveInBothDirections(page) },
    { name: "assertBreadcrumbAndMoveListAgreeOnMoveNumbers", run: () => assertBreadcrumbAndMoveListAgreeOnMoveNumbers(page) },
    { name: "assertTheMoveTreeIsOneTabStop", run: () => assertTheMoveTreeIsOneTabStop(page) },
    { name: "assertPiecesCanBeDraggedWithoutBreakingClicks", run: () => assertPiecesCanBeDraggedWithoutBreakingClicks(page) },
    { name: "assertShowThreatIsSeparateFromTheAnalysis", run: () => assertShowThreatIsSeparateFromTheAnalysis(page) },
    { name: "assertAPlayedCaptureRecordsWhatItDid", run: () => assertAPlayedCaptureRecordsWhatItDid(page) },
    { name: "assertALoadedCaptureRecordsWhatItDid", run: () => assertALoadedCaptureRecordsWhatItDid(page) },
    { name: "assertGameOverReviewPreservesResult", run: () => assertGameOverReviewPreservesResult(page) },
    { name: "assertMobileGameOverReviewOpensReviewTab", run: () => assertMobileGameOverReviewOpensReviewTab(page) },
    { name: "assertAppErrorBoundaryFallback", run: () => assertAppErrorBoundaryFallback(browser) },
    { name: "assertSoundUnlockIsNotOnTheFirstTap", run: () => assertSoundUnlockIsNotOnTheFirstTap(browser) },
    { name: "assertEvalGraphTooltipIsNotMeasuredPerMove", run: () => assertEvalGraphTooltipIsNotMeasuredPerMove(browser) },
  ];
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--list" && !arg.startsWith("--shard=") && !arg.startsWith("--only=")) || args.filter(arg => arg.startsWith("--shard=")).length > 1) throw new Error("Usage: test-ui-layout.cjs [--shard=INDEX/TOTAL] [--only=NAME[,NAME...]] [--list]");
  const shard = args.find(arg => arg.startsWith("--shard="))?.slice(8) || "1/1";
  // Re-run named checks on their own, e.g. a failure from a full run.
  const only = args.find(arg => arg.startsWith("--only="))?.slice(7).split(",").filter(Boolean);
  const { selectShard } = require("./ui-audit-suites.cjs");
  const pick = (checks) => {
    const selected = selectShard(checks, shard);
    if (!only) return selected;
    const unknown = only.filter(name => !checks.some(check => check.name === name));
    if (unknown.length) throw new Error(`No layout check named ${unknown.join(", ")}`);
    return selected.filter(check => only.includes(check.name));
  };
  const names = pick(layoutChecks()).map(check => check.name);
  if (args.includes("--list")) { console.log(names.join("\n")); return; }
  const results = [];
  let playwright;
  try {
    playwright = require("playwright");
  } catch (_) {
    throw new Error(
      "Missing playwright dependency. Install it first (e.g. `npm install --no-save playwright`) before running this script."
    );
  }

  const root = path.resolve(__dirname, "..");
  const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
  const server = spawn(process.execPath, [viteBin, "--host", "127.0.0.1", "--port", "8192", "--strictPort"], {
    cwd: root,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverStdout = "";
  let serverStderr = "";
  server.stdout.on("data", (chunk) => { serverStdout += String(chunk); });
  server.stderr.on("data", (chunk) => { serverStderr += String(chunk); });

  let browser;
  try {
    await waitForHttp("http://127.0.0.1:8192/web-xiangqi/", 30000);
    browser = await playwright.chromium.launch({
      headless: true,
      args: ["--no-sandbox"],
    });
    // Every page a check opens can read moves with their coordinates.
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (...options) => {
      const context = await newContext(...options);
      await context.addInitScript(addMtreeText);
      return context;
    };
    browser.newPage = async (...options) => {
      const context = await browser.newContext(...options);
      const opened = await context.newPage();
      opened.on("close", () => { context.close().catch(() => {}); });
      return opened;
    };
    const page = await browser.newPage();
    const selected = pick(layoutChecks(page, browser));
    await clearAutoSaveBetweenNavigations(page);
    const pageConsole = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") pageConsole.push(msg.text());
    });
    page.on("pageerror", (err) => pageConsole.push(err && err.stack ? err.stack : String(err)));

    for (const check of selected) {
      const started = Date.now();
      console.log(`::group::${check.name}`);
      try {
        await check.run();
        results.push({ name: check.name, status: "passed", seconds: (Date.now() - started) / 1000 });
      } catch (error) {
        results.push({ name: check.name, status: "failed", seconds: (Date.now() - started) / 1000 });
        console.error(error);
      } finally {
        console.log(`${check.name}: ${((Date.now() - started) / 1000).toFixed(1)}s`);
        console.log("::endgroup::");
      }
    }

    // Ignore recovered engine boot failures (useEngine retries); assertions above already fail
// if the engine never becomes ready.
    const RECOVERED_ENGINE_BOOT = /Failed to boot Pikafish engine/i;
    const unexpected = pageConsole.filter((line) => !RECOVERED_ENGINE_BOOT.test(line));
    if (unexpected.length > 0) {
      throw new Error("Unexpected browser console errors:\n" + unexpected.join("\n"));
    }

    if (results.some(result => result.status === "failed")) throw new Error("Layout checks failed; see per-check diagnostics above");
    console.log(`Layout shard ${shard}: ${selected.length} checks passed.`);
  } catch (e) {
    throw new Error(
      (e && e.stack ? e.stack : String(e)) +
      "\nServer stdout:\n" + serverStdout.slice(-4000) +
      "\nServer stderr:\n" + serverStderr.slice(-4000)
    );
  } finally {
    fs.mkdirSync(path.join(root, ".cache"), { recursive: true });
    fs.writeFileSync(path.join(root, `.cache/ui-layout-${shard.replace("/", "-of-")}.json`), JSON.stringify({ shard, planned: names, results }, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Layout ${shard}\n\n| Check | Result | Seconds |\n| --- | --- | ---: |\n${results.map(row => `| ${row.name} | ${row.status} | ${row.seconds.toFixed(1)} |`).join("\n")}\n`);
    }
    try { if (browser) await browser.close(); } catch (_) {}
    if (!server.killed) {
      server.kill("SIGTERM");
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { server.kill("SIGKILL"); } catch (_) {}
          resolve();
        }, 2000);
        server.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}

module.exports = { layoutChecks };

if (require.main === module) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
