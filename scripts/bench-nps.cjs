#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execSync } = require("child_process");
const { performance } = require("perf_hooks");
const { createHash } = require("crypto");
const { compareSnapshots, validateBaseline } = require("./bench-comparison.cjs");

const START_FEN = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || "");
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (key === "json" || key === "quiet" || key === "no-depth-check") {
      out[key] = true;
      continue;
    }
    out[key] = next;
    i += 1;
  }
  return out;
}

function safeInt(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function safeNumber(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clampInt(v, min, max) {
  return Math.max(min, Math.min(max, safeInt(v, min)));
}

function optionalPositiveNumber(v) {
  const n = safeNumber(v, 0);
  return n > 0 ? n : 0;
}

function getGitRef(rootDir) {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: rootDir, stdio: ["ignore", "pipe", "ignore"] })
      .toString("utf8")
      .trim();
  } catch (_) {
    return "";
  }
}

function artifactStamp(file) {
  const stat = fs.statSync(file, { bigint: true });
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

async function fingerprintArtifacts(artifacts) {
  const records = {};
  for (const [name, artifact] of Object.entries(artifacts)) {
    const unchanged = () => artifactStamp(artifact.source) === artifact.stamp;
    if (!unchanged()) throw new Error("Benchmark artifact changed during the run: " + artifact.source);
    const hash = createHash("sha256");
    let bytes = 0;
    for await (const chunk of fs.createReadStream(artifact.loadedPath || artifact.source)) {
      hash.update(chunk); bytes += chunk.length;
    }
    if (!unchanged()) throw new Error("Benchmark artifact changed during the run: " + artifact.source);
    records[name] = { file: path.basename(artifact.source), bytes, sha256: hash.digest("hex") };
  }
  return records;
}

function median(values) {
  if (!values.length) return 0;
  const arr = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[mid] : ((arr[mid - 1] + arr[mid]) / 2);
}

function avg(values) {
  if (!values.length) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function formatPct(delta) {
  if (!Number.isFinite(delta)) return "n/a";
  const pct = delta * 100;
  return (pct >= 0 ? "+" : "") + pct.toFixed(1) + "%";
}

function coreJsFileForVariant(variant) {
  switch (String(variant || "").trim()) {
    case "single":
      return "pikafish-core-single.js";
    case "single-simd":
      return "pikafish-core-single-simd.js";
    case "single-relaxed-simd":
      return "pikafish-core-single-relaxed-simd.js";
    case "threaded":
      return "pikafish-core.js";
    case "threaded-simd":
      return "pikafish-core-simd.js";
    case "threaded-relaxed-simd":
      return "pikafish-core-relaxed-simd.js";
    default:
      throw new Error("Unknown benchmark variant: " + variant);
  }
}

function parseInfoLine(line) {
  const text = String(line || "");
  if (!/^info depth\s+/i.test(text)) return null;
  const depth = Number((text.match(/\bdepth\s+(\d+)/i) || [])[1] || 0);
  const nps = Number((text.match(/\bnps\s+(\d+)/i) || [])[1] || 0);
  const nodes = Number((text.match(/\bnodes\s+(\d+)/i) || [])[1] || 0);
  const time = Number((text.match(/\btime\s+(\d+)/i) || [])[1] || 0);
  const multipv = Number((text.match(/\bmultipv\s+(\d+)/i) || [])[1] || 1);
  return { depth, nps, nodes, time, multipv };
}

function waitForLiveLine(engine, predicate, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timeout waiting for " + label));
    }, timeoutMs);

    function onLine(line) {
      let ok = false;
      try { ok = !!predicate(String(line)); } catch (e) {
        cleanup();
        reject(e);
        return;
      }
      if (!ok) return;
      cleanup();
      resolve(String(line));
    }

    function cleanup() {
      clearTimeout(timer);
      try { engine.removeMessageListener(onLine); } catch (_) {}
    }

    engine.addMessageListener(onLine);
  });
}

async function runSearch(engine, cfg, state) {
  state.activeRun = { bestmove: "", maxInfo: null };
  try {
    engine.postMessage("ucinewgame");
    try { engine.setOption("Clear Hash"); } catch (_) {}
    await engine.isReady({ timeoutMs: cfg.timeoutMs });
    engine.postMessage("position fen " + cfg.fen);
    const bestmoveP = waitForLiveLine(engine, (line) => /^bestmove\s+/i.test(line), cfg.timeoutMs, "bestmove");
    const t0 = performance.now();
    engine.postMessage("go depth " + cfg.depth);
    const bestLine = await bestmoveP;
    const wallMs = performance.now() - t0;
    const bestmove = (bestLine.match(/^bestmove\s+(\S+)/i) || [])[1] || state.activeRun.bestmove || "";
    const info = state.activeRun.maxInfo || null;
    return {
      wallMs,
      bestmove,
      info,
      nps: info && Number.isFinite(info.nps) ? info.nps : 0,
      nodes: info && Number.isFinite(info.nodes) ? info.nodes : 0,
      time: info && Number.isFinite(info.time) ? info.time : 0,
      depth: info && Number.isFinite(info.depth) ? info.depth : 0
    };
  } finally {
    state.activeRun = null;
  }
}

function printSummary(snapshot, compareTo, comparison) {
  console.log("");
  console.log("Benchmark Summary");
  console.log("  label:          " + (snapshot.label || ""));
  console.log("  requested:      " + snapshot.requestedVariant);
  console.log("  resolved:       " + snapshot.resolvedVariant);
  console.log("  engine:         " + (snapshot.engineName || "not reported"));
  console.log("  position:       " + snapshot.fen);
  console.log("  network SHA256: " + snapshot.artifacts.network.sha256);
  console.log("  depth:          " + snapshot.depth);
  console.log("  repeats:        " + snapshot.repeats + " (warmup " + snapshot.warmup + ")");
  console.log("  threads/hash:   " + snapshot.threads + " / " + snapshot.hashMB + " MB");
  console.log("  cold start ms:  " + Math.round(snapshot.coldStartMs));
  console.log("  avg wall ms:    " + Math.round(snapshot.avgWallMs));
  console.log("  median wall ms: " + Math.round(snapshot.medianWallMs));
  console.log("  avg nps:        " + Math.round(snapshot.avgNps));
  console.log("  median nps:     " + Math.round(snapshot.medianNps));
  console.log("  bestmove:       " + (snapshot.lastBestmove || ""));
  if (!compareTo) return;

  console.log("");
  console.log("Comparison vs " + (compareTo.label || compareTo.createdAt || "saved snapshot"));
  console.log("  recorded FEN/depth: " + comparison.workloadStatus);
  for (const item of [...comparison.workload, ...comparison.context]) {
    if (item.status === "same") continue;
    console.log("  " + item.field + " (" + item.status + "): " + (item.before ?? "not recorded") + " -> " + (item.after ?? "not recorded"));
  }
  if (comparison.workloadStatus !== "same") {
    console.log("  Search deltas withheld: FEN/depth differ or were not recorded.");
  }
  console.log("  avg nps delta:  " + formatPct(comparison.deltas.avgNps) + " (" + Math.round(compareTo.avgNps) + " -> " + Math.round(snapshot.avgNps) + ")");
  console.log("  avg wall delta: " + formatPct(comparison.deltas.avgWallMs) + " (" + Math.round(compareTo.avgWallMs) + " -> " + Math.round(snapshot.avgWallMs) + ")");
  console.log("  cold start:     " + formatPct(comparison.deltas.coldStartMs) + " (" + Math.round(compareTo.coldStartMs) + " -> " + Math.round(snapshot.coldStartMs) + ")");
  console.log("  Deltas describe these runs; recorded inputs do not establish equal hardware, load or cache state.");
}

function validateSnapshot(snapshot, cfg) {
  const failures = [];
  if (snapshot.runs.length === 0) {
    failures.push("no benchmark runs completed");
  }

  for (const run of snapshot.runs) {
    if (!run.bestmove) {
      failures.push(`run ${run.index} did not return a bestmove`);
    }
    if (cfg.requireDepth && run.depth < snapshot.depth) {
      failures.push(`run ${run.index} reached depth ${run.depth || 0}, expected at least ${snapshot.depth}`);
    }
    if (run.nps < cfg.minRunNps) {
      failures.push(`run ${run.index} reported ${Math.round(run.nps || 0)} nps, expected at least ${Math.round(cfg.minRunNps)}`);
    }
  }

  if (cfg.minMedianNps > 0 && snapshot.medianNps < cfg.minMedianNps) {
    failures.push(`median nps ${Math.round(snapshot.medianNps)} below threshold ${Math.round(cfg.minMedianNps)}`);
  }
  if (cfg.maxMedianWallMs > 0 && snapshot.medianWallMs > cfg.maxMedianWallMs) {
    failures.push(`median wall ${Math.round(snapshot.medianWallMs)}ms above threshold ${Math.round(cfg.maxMedianWallMs)}ms`);
  }
  if (cfg.maxColdStartMs > 0 && snapshot.coldStartMs > cfg.maxColdStartMs) {
    failures.push(`cold start ${Math.round(snapshot.coldStartMs)}ms above threshold ${Math.round(cfg.maxColdStartMs)}ms`);
  }

  if (failures.length > 0) {
    throw new Error("Benchmark sanity checks failed:\n- " + failures.join("\n- "));
  }
}

async function main() {
  const rootDir = path.resolve(__dirname, "..");
  const distDir = path.resolve(rootDir, "dist");
  const args = parseArgs(process.argv.slice(2));

  const cpuCount = Math.max(1, (os.cpus() || []).length || 1);
  const requestedThreads = args.threads ?? process.env.PIKAFISH_BENCH_THREADS;
  const explicitThreads = Object.hasOwn(args, "threads") || (requestedThreads !== undefined && requestedThreads !== "");
  if (explicitThreads && (!Number.isSafeInteger(Number(requestedThreads)) || Number(requestedThreads) < 1)) {
    throw new Error("Benchmark threads must be a positive integer.");
  }
  const cfg = {
    variant: String(args.variant || process.env.PIKAFISH_BENCH_VARIANT || "threaded-simd").trim(),
    depth: clampInt(args.depth || process.env.PIKAFISH_BENCH_DEPTH || 8, 1, 64),
    repeats: clampInt(args.repeats || process.env.PIKAFISH_BENCH_REPEATS || 3, 1, 20),
    warmup: clampInt(args.warmup || process.env.PIKAFISH_BENCH_WARMUP || 1, 0, 10),
    hashMB: clampInt(args.hash || process.env.PIKAFISH_BENCH_HASH || 256, 1, 4096),
    threads: explicitThreads ? Number(requestedThreads) : null,
    timeoutMs: clampInt(args.timeout || process.env.PIKAFISH_BENCH_TIMEOUT_MS || 120000, 1000, 600000),
    outPath: args.out ? path.resolve(String(args.out)) : "",
    comparePath: args.compare ? path.resolve(String(args.compare)) : "",
    label: String(args.label || process.env.PIKAFISH_BENCH_LABEL || "").trim(),
    fen: String(args.fen || process.env.PIKAFISH_BENCH_FEN || START_FEN).trim(),
    json: !!args.json,
    quiet: !!args.quiet,
    requireDepth: args["no-depth-check"] ? false : process.env.PIKAFISH_BENCH_REQUIRE_DEPTH !== "0",
    minRunNps: optionalPositiveNumber(args["min-run-nps"] || process.env.PIKAFISH_BENCH_MIN_RUN_NPS || 1),
    minMedianNps: optionalPositiveNumber(args["min-median-nps"] || process.env.PIKAFISH_BENCH_MIN_MEDIAN_NPS || 0),
    maxMedianWallMs: optionalPositiveNumber(args["max-median-wall-ms"] || process.env.PIKAFISH_BENCH_MAX_MEDIAN_WALL_MS || 0),
    maxColdStartMs: optionalPositiveNumber(args["max-cold-start-ms"] || process.env.PIKAFISH_BENCH_MAX_COLD_START_MS || 0)
  };
  const coreJsFile = coreJsFileForVariant(cfg.variant);
  const compareSnapshot = cfg.comparePath
    ? validateBaseline(JSON.parse(fs.readFileSync(cfg.comparePath, "utf8"))) : null;

  if (!fs.existsSync(path.join(distDir, "pikafish.js"))) {
    throw new Error("dist/pikafish.js not found. Build first.");
  }

  const wrapperSrcPath = path.join(distDir, "pikafish.js");
  const coreJsSrcPath = path.join(distDir, coreJsFile);
  const artifacts = Object.fromEntries(Object.entries({
    wrapper: wrapperSrcPath, coreJs: coreJsSrcPath,
    coreWasm: path.join(distDir, coreJsFile.replace(/\.js$/, ".wasm")),
    network: path.join(distDir, "pikafish.nnue"),
  }).map(([name, source]) => [name, { source, stamp: artifactStamp(source) }]));
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "pikafish-bench-"));
  const wrapperCjsPath = path.join(tempDir, "wrapper.cjs");
  const coreFactoryCjsPath = path.join(tempDir, "core.cjs");
  artifacts.wrapper.loadedPath = wrapperCjsPath;
  artifacts.coreJs.loadedPath = coreFactoryCjsPath;
  const state = { activeRun: null, threadLimits: null };
  let engine = null;

  const snapshot = {
    createdAt: new Date().toISOString(),
    label: cfg.label || ("bench-" + cfg.variant + "-d" + cfg.depth),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuCount,
    gitRef: getGitRef(rootDir),
    distDir,
    requestedVariant: cfg.variant,
    resolvedVariant: "",
    engineName: null,
    fen: cfg.fen,
    artifacts: null,
    depth: cfg.depth,
    repeats: cfg.repeats,
    warmup: cfg.warmup,
    hashMB: cfg.hashMB,
    threads: cfg.threads,
    timeoutMs: cfg.timeoutMs,
    coldStartMs: 0,
    runs: [],
    avgWallMs: 0,
    medianWallMs: 0,
    avgNps: 0,
    medianNps: 0,
    lastBestmove: ""
  };

  try {
    fs.copyFileSync(wrapperSrcPath, wrapperCjsPath);
    fs.copyFileSync(coreJsSrcPath, coreFactoryCjsPath);
    const createPikafish = require(wrapperCjsPath);
    const coreFactory = require(coreFactoryCjsPath);
    const initT0 = performance.now();
    engine = await createPikafish({
      basePath: distDir,
      nnuePath: path.join(distDir, "pikafish.nnue"),
      variant: cfg.variant,
      allowSIMD: cfg.variant.endsWith("-simd"),
      allowRelaxedSIMD: cfg.variant.includes("relaxed"),
      coreFactory,
      autoTune: false,
      lineHistoryMax: 200
    });
    if (engine.variant !== cfg.variant) {
      throw new Error(`Engine resolved ${engine.variant}, but benchmark loaded the ${cfg.variant} core.`);
    }

    const lineListener = (line) => {
      const text = String(line);
      if (text.startsWith("id name ")) snapshot.engineName = text.slice(8).trim() || null;
      const threadsOption = text.match(/^option name Threads type spin default \d+ min (\d+) max (\d+)\s*$/i);
      if (threadsOption) state.threadLimits = { min: Number(threadsOption[1]), max: Number(threadsOption[2]) };
      const run = state.activeRun;
      if (!run) return;
      const info = parseInfoLine(text);
      if (info && info.multipv <= 1) {
        if (!run.maxInfo ||
            info.depth > run.maxInfo.depth ||
            (info.depth === run.maxInfo.depth && info.time >= run.maxInfo.time)) {
          run.maxInfo = info;
        }
      }
      const bm = text.match(/^bestmove\s+(\S+)/i);
      if (bm) run.bestmove = bm[1];
    };
    engine.addMessageListener(lineListener);

    await engine.uci({ timeoutMs: cfg.timeoutMs });
    const limits = state.threadLimits;
    if (!limits || limits.min < 1 || limits.max < limits.min) {
      throw new Error("Engine did not advertise a valid Threads range; cannot verify benchmark configuration.");
    }
    if (!explicitThreads) cfg.threads = Math.max(limits.min, Math.min(cpuCount - 1, limits.max, 64));
    if (cfg.threads < limits.min || cfg.threads > limits.max) {
      throw new Error(`Threads ${cfg.threads} outside engine's supported range ${limits.min}–${limits.max} (${cfg.variant}).`);
    }
    snapshot.threads = cfg.threads;
    try { engine.setOption("Hash", cfg.hashMB); } catch (_) {}
    engine.setOption("Threads", cfg.threads);
    try { engine.setOption("MultiPV", 1); } catch (_) {}
    try { engine.setOption("UCI_ShowWDL", "false"); } catch (_) {}
    try { engine.setOption("Ponder", "false"); } catch (_) {}
    await engine.isReady({ timeoutMs: cfg.timeoutMs });
    snapshot.coldStartMs = performance.now() - initT0;
    snapshot.resolvedVariant = String(engine.variant || cfg.variant);

    if (!cfg.quiet) {
      console.log("Benchmarking " + snapshot.resolvedVariant + " (requested " + cfg.variant + ")");
      console.log("depth=" + cfg.depth + " repeats=" + cfg.repeats + " warmup=" + cfg.warmup + " threads=" + cfg.threads + " hash=" + cfg.hashMB + "MB");
    }

    for (let i = 0; i < cfg.warmup; i++) {
      if (!cfg.quiet) console.log("warmup " + (i + 1) + "/" + cfg.warmup + "...");
      await runSearch(engine, cfg, state);
    }

    for (let i = 0; i < cfg.repeats; i++) {
      if (!cfg.quiet) console.log("run " + (i + 1) + "/" + cfg.repeats + "...");
      const out = await runSearch(engine, cfg, state);
      snapshot.runs.push({
        index: i + 1,
        wallMs: out.wallMs,
        nps: out.nps,
        nodes: out.nodes,
        time: out.time,
        depth: out.depth,
        bestmove: out.bestmove
      });
      snapshot.lastBestmove = out.bestmove || snapshot.lastBestmove;
      if (!cfg.quiet) {
        console.log(
          "  wall=" + Math.round(out.wallMs) + "ms" +
          " nps=" + Math.round(out.nps || 0) +
          " depth=" + (out.depth || 0) +
          " bestmove=" + (out.bestmove || "?")
        );
      }
    }

    const wallValues = snapshot.runs.map((r) => Number(r.wallMs) || 0);
    const npsValues = snapshot.runs.map((r) => Number(r.nps) || 0);
    snapshot.avgWallMs = avg(wallValues);
    snapshot.medianWallMs = median(wallValues);
    snapshot.avgNps = avg(npsValues);
    snapshot.medianNps = median(npsValues);

    validateSnapshot(snapshot, cfg);
    // Fingerprint after the measured work, without prewarming the network
    // file or charging hashing time to initialization/search. Stat guards
    // reject ordinary concurrent rebuilds instead of labeling a mixed run.
    snapshot.artifacts = await fingerprintArtifacts(artifacts);

    const comparison = compareSnapshot ? compareSnapshots(snapshot, compareSnapshot) : null;

    if (cfg.outPath) {
      fs.mkdirSync(path.dirname(cfg.outPath), { recursive: true });
      fs.writeFileSync(cfg.outPath, JSON.stringify(snapshot, null, 2) + "\n");
      if (!cfg.quiet) console.log("saved snapshot: " + cfg.outPath);
    }

    if (cfg.json) {
      console.log(JSON.stringify({ snapshot, compareTo: compareSnapshot, comparison }, null, 2));
    } else {
      printSummary(snapshot, compareSnapshot, comparison);
    }

    try { engine.removeMessageListener(lineListener); } catch (_) {}
  } finally {
    if (engine) {
      try { await engine.terminate(); } catch (_) {}
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
