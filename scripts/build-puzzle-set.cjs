#!/usr/bin/env node
/**
 * Adds mined puzzle lines (JSON lines from scripts/mine-puzzles.cjs) to the
 * shipped set, src/data/puzzles.json. Every shipped puzzle stays, except those
 * named in --drop. New ones are left out if they repeat a position (mirror
 * images too) or are nearly the same as one kept: the same solution, with at
 * most four points of the board different. They get themes and an estimated
 * rating, and new mates in one and one-move wins of material each stop at a
 * share of the set.
 *
 *   node scripts/build-puzzle-set.cjs mined-1.jsonl mined-2.jsonl \
 *     [--mate-in-one-share 0.15] [--one-move-win-share 0.35] [--drop id,id,...]
 *
 * The shipped set came from these mine-puzzles.cjs runs, each stopped by hand
 * (a puzzle's `origin` names its seed, game and ply):
 *   seeds 1, 2   default options
 *   seed 3       --skip-mate-in-one yes
 *   seeds 4, 5, 7  --probe 0.3 --skip-mate-in-one yes
 *   seeds 8, 9   --probe 0.3 --slip-depth 3-6 --skip-mate-in-one yes
 *   seeds 20-22  the same, on a second day
 *   seeds 30-32, 40-42, 77-80  mates of more than one move, played on from the
 *                wins of material found so far:
 *                --from ... --nodes 2500 --slip 0.2 --slip-depth 1-4
 * and leaves out these, which failed `check:puzzles --all`:
 *   p01l9q97,p0seu7wd,p1dm089x,p15dx5g5,p0vezosv,
 *   p00m19zo,p0anl0rh,p0d3yft5,p0k2e98p,p0wxmfry,p15atukr,p15mw174,
 *   p1dhgeq1,p1dn6x1r,p1k8d0bz,p1klntqe,p1posoto,p1szyg17,p1y6sidr,
 *   p1ysalwt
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
const mateInOneShare = option("mate-in-one-share", 0.15);
const oneMoveWinShare = option("one-move-win-share", 0.35);
// Ids that failed `check:puzzles --all`; dropped after the shares are applied,
// so no puzzle the full check has not seen takes their place.
const dropped = new Set(args.includes("--drop") ? args[args.indexOf("--drop") + 1].split(",") : []);
const out = path.join(__dirname, "..", "src", "data", "puzzles.json");

const SOURCE = {
  id: "self-play-2026-12",
  title: "Self-play by the shipped Pikafish",
  licence: "CC0-1.0",
  description: "Positions from games the app's own engine played against itself at short searches, with shallow-search slips played now and then or tried on the side, and from play continued after such a win (scripts/mine-puzzles.cjs), December 2026. Original data: no third-party games or problems.",
};

function fnv(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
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

const shipped = JSON.parse(fs.readFileSync(out, "utf8")).puzzles.filter((puzzle) => !dropped.has(puzzle.id));

const boardKey = (fen) => fen.split(" ").slice(0, 2).join(" ");
const squares = (fen) => fen.split(" ")[0].replace(/\d/g, (run) => "1".repeat(Number(run)));
/** Points of the board on which two positions differ. */
function difference(a, b) {
  const left = squares(a);
  const right = squares(b);
  let count = 0;
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) count += 1;
  return count;
}

const seen = new Set(shipped.map((puzzle) => boardKey(puzzle.fen)));
const bySolution = new Map(); // solution moves -> positions kept with it
function nearlyKept(fen, moves) {
  const key = moves.join(" ");
  const alike = bySolution.get(key) || [];
  if (alike.some((other) => difference(other, fen) <= 4)) return true;
  bySolution.set(key, [...alike, fen]);
  return false;
}
for (const puzzle of shipped) nearlyKept(puzzle.fen, puzzle.moves);

let alike = 0;
const mined = [];
for (const file of files) {
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line);
    if (seen.has(boardKey(entry.fen)) || seen.has(mirror(entry.fen))) continue;
    seen.add(boardKey(entry.fen));
    // Every line must still replay under the app's rules.
    let position = tools.parseFen(entry.fen);
    for (const move of entry.moves) position = position && tools.play(position, move);
    if (!position) throw new Error(`Illegal line in ${file}: ${entry.fen} ${entry.moves.join(" ")}`);
    if (entry.goal.kind === "mate" && !tools.isMated(position)) throw new Error(`Mate line does not mate: ${entry.fen}`);
    if (nearlyKept(entry.fen, entry.moves)) {
      alike += 1;
      continue;
    }
    const themes = themesFor(entry);
    const fen = `${boardKey(entry.fen)} - - 0 1`;
    mined.push({
      id: `p${fnv(boardKey(fen)).toString(36).padStart(7, "0")}`,
      fen,
      side: fen.split(" ")[1] === "b" ? "black" : "red",
      moves: entry.moves,
      themes,
      rating: ratingFor(entry, themes),
      source: SOURCE.id,
      origin: `seed ${entry.seed} game ${entry.game} ply ${entry.ply}`,
    });
  }
}

// Mate in one and one-move wins of material (mostly a piece left hanging) are
// the commonest finds: new ones of each join only up to its share of the set, the
// higher-rated first (quiet first moves, moves the engine found late).
const isMateInOne = (puzzle) => puzzle.themes.includes("mateIn1");
const isOneMoveWin = (puzzle) => puzzle.themes.includes("winMaterial") && puzzle.moves.length === 1;
const byRating = (a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1);
const newMates = mined.filter(isMateInOne).sort(byRating);
const newWins = mined.filter(isOneMoveWin).sort(byRating);
const longer = mined.filter((puzzle) => !isMateInOne(puzzle) && !isOneMoveWin(puzzle));
const shippedMates = shipped.filter(isMateInOne).length;
const shippedWins = shipped.filter(isOneMoveWin).length;
let mates = newMates.length;
let wins = newWins.length;
for (;;) {
  const total = shipped.length + longer.length + mates + wins;
  const nextMates = Math.min(mates, Math.max(0, Math.floor(total * mateInOneShare) - shippedMates));
  const nextWins = Math.min(wins, Math.max(0, Math.floor(total * oneMoveWinShare) - shippedWins));
  if (nextMates === mates && nextWins === wins) break;
  mates = nextMates;
  wins = nextWins;
}
const chosen = [...shipped, ...[...longer, ...newMates.slice(0, mates), ...newWins.slice(0, wins)].filter((puzzle) => !dropped.has(puzzle.id))]
  .sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
if (new Set(chosen.map((puzzle) => puzzle.id)).size !== chosen.length) throw new Error("Puzzle id collision");

const text = `{"version":1,"sources":${JSON.stringify([SOURCE])},"puzzles":[\n${chosen.map((puzzle) => JSON.stringify(puzzle)).join(",\n")}\n]}\n`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text);

const counts = {};
for (const puzzle of chosen) for (const theme of puzzle.themes) counts[theme] = (counts[theme] || 0) + 1;
console.log(`Wrote ${chosen.length} puzzles to ${path.relative(process.cwd(), out)}: ${shipped.length} already there, ${longer.length} new of more than one move, ${mates} of ${newMates.length} new mates in one, ${wins} of ${newWins.length} new one-move wins (before --drop); ${alike} nearly the same as another`);
console.log(`${chosen.filter((puzzle) => puzzle.moves.length > 1).length} of ${chosen.length} take more than one move`);
console.log(JSON.stringify(counts));
