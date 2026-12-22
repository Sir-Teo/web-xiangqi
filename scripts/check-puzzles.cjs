#!/usr/bin/env node
/**
 * Re-checks src/data/puzzles.json with the shipped engine (single-threaded
 * SIMD build from public/, as check:endgames uses).
 *
 *   node scripts/check-puzzles.cjs [--all | --sample 30] [--depth 16] [--shard 1/4]
 *
 * Every puzzle is replayed under the app's rules (ids, sides, themes, mates).
 * The engine then checks a sample, by default 30 spread across the set, or
 * every puzzle with --all (well over an hour in one process; --shard i/n checks
 * every n-th puzzle from the i-th, so n processes can share the work). For
 * each solver move it searches with MultiPV 2 and needs the move to be best by
 * 0.4 in win chance (tanh(cp / 500), mate = 1) over the second; the set was
 * built with a 0.5 margin at depth 14, so a stronger or different net has room
 * to differ. A mate needs instead that no other move mates less than two moves
 * later, and its last move may be any mate. Each reply must be
 * within 0.25 of the engine's best answer, and a material puzzle must end at
 * least two points up after the best answer.
 */
const fs = require("fs");
const path = require("path");
const tools = require("./puzzle-tools.cjs");

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const all = args.includes("--all");
const sampleSize = option("sample", 30);
const depth = option("depth", 16);
const only = args.includes("--id") ? args[args.indexOf("--id") + 1] : null;
const [shard, shards] = (args.includes("--shard") ? args[args.indexOf("--shard") + 1] : "1/1").split("/").map(Number);

const set = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "data", "puzzles.json"), "utf8"));
const sources = new Set(set.sources.map((source) => source.id));

function staticProblems(puzzle) {
  const problems = [];
  const position = tools.parseFen(puzzle.fen);
  if ((position.side === "w" ? "red" : "black") !== puzzle.side) problems.push("side does not match the FEN");
  if (puzzle.moves.length % 2 === 0) problems.push("the line must end on the solver's move");
  if (!sources.has(puzzle.source)) problems.push(`unknown source ${puzzle.source}`);
  let current = position;
  for (const move of puzzle.moves) {
    current = current && tools.play(current, move);
    if (!current) {
      problems.push(`illegal move ${move}`);
      return problems;
    }
  }
  const mate = puzzle.themes.find((theme) => /^mateIn\d$/.test(theme));
  if (mate && Number(mate.slice(6)) !== Math.ceil(puzzle.moves.length / 2)) problems.push(`${mate} but ${Math.ceil(puzzle.moves.length / 2)} solver moves`);
  if (mate && !tools.isMated(current)) problems.push("a mate line that does not mate");
  if (!mate && !puzzle.themes.includes("winMaterial")) problems.push("neither a mate nor a material puzzle");
  return problems;
}

async function main() {
  let failures = 0;
  const ids = new Set();
  for (const puzzle of set.puzzles) {
    const problems = staticProblems(puzzle);
    if (ids.has(puzzle.id)) problems.push("duplicate id");
    ids.add(puzzle.id);
    if (problems.length) {
      failures += 1;
      console.log(`FAIL ${puzzle.id}: ${problems.join("; ")}`);
    }
  }
  console.log(`${set.puzzles.length} puzzles replay under the app's rules${failures ? ` (${failures} failed)` : ""}.`);

  let chosen = set.puzzles;
  if (only) chosen = set.puzzles.filter((puzzle) => puzzle.id === only);
  else if (!all) {
    // Spread over the set, which is sorted by rating, so every level is sampled.
    const step = set.puzzles.length / Math.min(sampleSize, set.puzzles.length);
    chosen = Array.from({ length: Math.min(sampleSize, set.puzzles.length) }, (_, index) => set.puzzles[Math.floor(index * step)]);
  }
  chosen = chosen.filter((_, index) => index % shards === shard - 1);
  const engine = await tools.createEngine({ hash: 64, label: "check-puzzles" });
  const started = Date.now();
  for (const puzzle of chosen) {
    const problems = await tools.verifyPuzzle(engine, puzzle, { depth });
    if (problems.length) failures += 1;
    console.log(`${problems.length ? "FAIL" : "ok  "} ${puzzle.id} ${puzzle.themes[0].padEnd(11)} ${puzzle.moves.join(" ")}${problems.length ? `\n     ${problems.join("\n     ")}` : ""}`);
  }
  await engine.terminate();
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  if (failures > 0) {
    console.error(`${failures} puzzle(s) failed (${chosen.length} checked by the engine at depth ${depth} in ${seconds}s).`);
    process.exit(1);
  }
  console.log(`${chosen.length} of ${set.puzzles.length} puzzles agree with the engine at depth ${depth} (${seconds}s).${all || only ? "" : " Run with --all to check every one."}`);
  process.exit(0);
}

const keepAlive = setInterval(() => {}, 1000);
main().catch((error) => {
  clearInterval(keepAlive);
  console.error(error);
  process.exit(1);
});
