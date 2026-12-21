#!/usr/bin/env node
"use strict";

/**
 * Records patches/pikafish.profdata, the profile the engine build optimises with: builds an
 * instrumented single-threaded core of each kind (scalar, SIMD, relaxed SIMD), runs the engine's
 * own `bench` in it and merges the counts. The threaded cores share that code, so they use the
 * same profile. Takes a few minutes.
 *
 * Needs the patched checkout and emsdk that `npm run build` leaves in .deps/; build again after.
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(process.env.PIKAFISH_UPSTREAM_DIR || path.join(ROOT, ".deps/pikafish"), "src");
const EMSDK = process.env.EMSDK_DIR || path.join(ROOT, ".deps/emsdk");
const PROFILE = path.join(ROOT, "patches/pikafish.profdata");
const NETWORK = path.join(ROOT, "public/pikafish.nnue");

/** `depth` keeps the slow scalar core's run about as long as the others'. */
const CORES = [
  { simd: "no", file: "pikafish-core-single.js", depth: 11 },
  { simd: "yes", file: "pikafish-core-single-simd.js", depth: 13 },
  { simd: "relaxed", file: "pikafish-core-single-relaxed-simd.js", depth: 13 },
];

function make(target, simd) {
  const jobs = process.env.JOBS || String(os.cpus().length);
  const settings = "ARCH=wasm NO_SYZYGY=yes debug=no optimize=no WASM_SINGLE_THREADED=yes WASM_PGO=generate WASM_SIMD=" + simd;
  execFileSync("bash", ["-c", `source "$1/emsdk_env.sh" >/dev/null 2>&1; make -C "$2" -j${jobs} ${settings} ${target}`, "make", EMSDK, SRC],
    { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 1 << 28 }); // stderr shows only if it fails
}

async function record(core, work, output) {
  // Outside this repo, whose package.json would make Node read the core as an ES module.
  for (const file of [core.file, core.file.replace(/js$/, "wasm")]) fs.copyFileSync(path.join(SRC, file), path.join(work, file));
  const lines = [];
  const engine = await require(path.join(work, core.file))({ listener: line => lines.push(line) });
  const command = text => engine.ccall("command", null, ["string"], [text]);
  engine.FS.writeFile("/pikafish.nnue", fs.readFileSync(NETWORK));
  command("setoption name EvalFile value /pikafish.nnue");
  command(`bench 16 1 ${core.depth} default depth`);
  if (!lines.some(line => /Nodes searched/.test(line))) throw new Error(`${core.file}: bench did not finish`);
  if (engine.ccall("__llvm_profile_write_file", "number", [], []) !== 0) throw new Error(`${core.file}: no profile written`);
  const file = engine.FS.readdir("/").find(name => name.endsWith(".profraw"));
  fs.writeFileSync(output, engine.FS.readFile("/" + file));
}

async function main() {
  if (!fs.existsSync(path.join(SRC, "emscripten"))) throw new Error("No patched Pikafish checkout. Run `npm run build` first.");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "pikafish-profile-"));
  try {
    const profiles = [];
    for (const core of CORES) {
      console.log(`Recording ${core.file}`);
      make("objclean", core.simd);
      make("build", core.simd);
      const output = path.join(work, core.simd + ".profraw");
      await record(core, work, output);
      profiles.push(output);
    }
    execFileSync(path.join(EMSDK, "upstream/bin/llvm-profdata"), ["merge", "-sparse", "-o", PROFILE, ...profiles], { stdio: "inherit" });
    console.log(`Wrote ${path.relative(ROOT, PROFILE)}. Run \`npm run build\` to use it.`);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
