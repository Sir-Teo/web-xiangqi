#!/usr/bin/env node
/**
 * Turns mined puzzle lines (JSON lines from scripts/mine-puzzles.cjs) into the
 * shipped set, src/data/puzzles.json: drops duplicates (mirror images too),
 * tags themes, estimates a rating and keeps mate-in-one puzzles to a share of
 * the set.
 *
 *   node scripts/build-puzzle-set.cjs mined-1.jsonl mined-2.jsonl [--mate-in-one-share 0.3]
 *
 * Ids are a hash of the position, so rebuilding with more puzzles keeps every
 * existing id (progress in the browser refers to them).
 *
 * The rating is an estimate, not a measurement: 700, plus 220 per solver move
 * after the first, 18 per ply of search the engine needed before it settled on
 * the first move (up to 16), 180 for a quiet first move, 150 for a sacrifice,
 * 60 for a material puzzle, minus 60 for a first move that checks.
 */
const fs = require("fs");
const path = require("path");
const tools = require("./puzzle-tools.cjs");

const args = process.argv.slice(2);
const files = args.filter((arg, index) => !arg.startsWith("--") && !(args[index - 1] || "").startsWith("--"));
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const mateInOneShare = option("mate-in-one-share", 0.3);
const out = path.join(__dirname, "..", "src", "data", "puzzles.json");

const SOURCE = {
  id: "self-play-2026-12",
  title: "Self-play by the shipped Pikafish",
  licence: "CC0-1.0",
  description: "Positions from games the app's own engine played against itself at short searches with occasional shallow-search slips (scripts/mine-puzzles.cjs), December 2026. Original data: no third-party games or problems.",
};

function fnv(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function placement(fen) {
  return fen.split(" ")[0];
}

function mirror(fen) {
  const [board, side] = fen.split(" ");
  const rows = board.split("/").map((row) => {
    const squares = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) squares.push("1");
      else squares.push(ch);
    }
    return squares.reverse().join("").replace(/1+/g, (run) => String(run.length));
  });
  return `${rows.join("/")} ${side}`;
}

function themesFor(entry) {
  const themes = [];
  const solverMoves = entry.details.length;
  if (entry.goal.kind === "mate") themes.push(`mateIn${solverMoves}`, "mate");
  else themes.push("winMaterial");
  if (entry.heavy <= 22) themes.push("endgame");
  else if (entry.ply < 24 && entry.heavy >= 60) themes.push("opening");
  else themes.push("middlegame");
  const first = entry.details[0];
  if (first.check) themes.push("check");
  if (first.capture) themes.push("capture");
  if (!first.check && !first.capture) themes.push("quietMove");
  if (entry.sacrifice) themes.push("sacrifice");
  return themes;
}

function ratingFor(entry, themes) {
  const first = entry.details[0];
  const found = Math.min(16, first.foundDepth ?? 16);
  let rating = 700 + 220 * (entry.details.length - 1) + 18 * found;
  if (themes.includes("quietMove")) rating += 180;
  if (themes.includes("sacrifice")) rating += 150;
  if (themes.includes("winMaterial")) rating += 60;
  if (themes.includes("check")) rating -= 60;
  return Math.max(600, Math.min(2400, Math.round(rating / 10) * 10));
}

const entries = [];
const seen = new Set();
for (const file of files) {
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line);
    const key = `${placement(entry.fen)} ${entry.fen.split(" ")[1]}`;
    if (seen.has(key) || seen.has(mirror(entry.fen))) continue;
    seen.add(key);
    // Every line must still replay under the app's rules.
    let position = tools.parseFen(entry.fen);
    for (const move of entry.moves) position = position && tools.play(position, move);
    if (!position) throw new Error(`Illegal line in ${file}: ${entry.fen} ${entry.moves.join(" ")}`);
    if (entry.goal.kind === "mate" && !tools.isMated(position)) throw new Error(`Mate line does not mate: ${entry.fen}`);
    entries.push(entry);
  }
}

const puzzles = entries.map((entry) => {
  const themes = themesFor(entry);
  const fen = `${entry.fen.split(" ").slice(0, 2).join(" ")} - - 0 1`;
  return {
    id: `p${fnv(fen.split(" ").slice(0, 2).join(" ")).toString(36).padStart(7, "0")}`,
    fen,
    side: fen.split(" ")[1] === "b" ? "black" : "red",
    moves: entry.moves,
    themes,
    rating: ratingFor(entry, themes),
    source: SOURCE.id,
    origin: `seed ${entry.seed} game ${entry.game} ply ${entry.ply}`,
  };
});

// Mate in one is the most common find; keep it to its share, preferring quiet first moves.
const mateInOne = puzzles.filter((puzzle) => puzzle.themes.includes("mateIn1"));
const others = puzzles.filter((puzzle) => !puzzle.themes.includes("mateIn1"));
const mateInOneCap = Math.floor((others.length * mateInOneShare) / (1 - mateInOneShare));
const keptMateInOne = [...mateInOne]
  .sort((a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1))
  .slice(0, mateInOneCap);
const chosen = [...others, ...keptMateInOne].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
if (new Set(chosen.map((puzzle) => puzzle.id)).size !== chosen.length) throw new Error("Puzzle id collision");

const text = `{"version":1,"sources":${JSON.stringify([SOURCE])},"puzzles":[\n${chosen.map((puzzle) => JSON.stringify(puzzle)).join(",\n")}\n]}\n`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text);

const counts = {};
for (const puzzle of chosen) for (const theme of puzzle.themes) counts[theme] = (counts[theme] || 0) + 1;
console.log(`Wrote ${chosen.length} puzzles (${mateInOne.length - keptMateInOne.length} mate-in-one left out) to ${path.relative(process.cwd(), out)}`);
console.log(JSON.stringify(counts));
