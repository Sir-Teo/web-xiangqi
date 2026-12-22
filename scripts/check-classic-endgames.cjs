#!/usr/bin/env node
/**
 * Prove the `goal` of every classic endgame in src/utils/classicEndgames.ts with the
 * shipped engine, and fail if one does not hold.
 *
 *   node scripts/check-classic-endgames.cjs [depth=24] [--only id,id] [--plies 100]
 *
 * An evaluation alone proves little with so few pieces, so the engine also plays each
 * ending out against itself from the start position:
 *  - a win needs a mate score or at least +3 pawns for Red, and the game must end with
 *    Black mated or without a move;
 *  - a draw needs an evaluation within one pawn of level at the start and at the end, and
 *    neither side may find a mate (nor the game end) in `plies` half-moves.
 *
 * Uses the single-threaded SIMD build from public/, so it runs anywhere Node does.
 */
const fs = require("fs");
const path = require("path");
const { loadPikafishNode } = require("./load-pikafish-node.cjs");

const { values, positionals } = require("util").parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" }, plies: { type: "string", default: "100" } },
});
const depth = Number(positionals[0] || 24);
const maxPlies = Number(values.plies);
if (!Number.isInteger(depth) || depth < 1 || !Number.isInteger(maxPlies) || maxPlies < 1) {
  throw new Error("depth and --plies must be positive whole numbers");
}
/** Each self-play move is searched a little shallower than the start position. */
const playDepth = Math.max(8, depth - 6);
const WIN_PAWNS = 3;
const DRAW_PAWNS = 1;

const source = fs.readFileSync(path.join(__dirname, "..", "src", "utils", "classicEndgames.ts"), "utf8");
const all = [...source.matchAll(/id: '([^']+)'[\s\S]*?fen: '([^']+)'[\s\S]*?goal: '(win|draw)'/g)]
  .map(([, id, fen, goal]) => ({ id, fen, goal }));
if (all.length === 0 || all.length !== source.match(/^\s+id: '/gm).length) {
  throw new Error("Could not read every endgame in classicEndgames.ts");
}
const only = values.only ? values.only.split(",") : null;
const unknown = (only ?? []).filter((id) => !all.some((endgame) => endgame.id === id));
if (unknown.length > 0) throw new Error(`No such endgame: ${unknown.join(", ")}`);
const endgames = only ? all.filter((endgame) => only.includes(endgame.id)) : all;

async function main() {
  const dir = path.join(__dirname, "..", "public");
  const pikafish = loadPikafishNode(dir, "single-simd", "classic-endgames");
  const engine = await pikafish.createPikafish({
    basePath: dir,
    nnuePath: path.join(dir, "pikafish.nnue"),
    variant: pikafish.variant,
    coreFactory: pikafish.coreFactory,
    allowSIMD: true,
    allowRelaxedSIMD: false,
  });
  let listener = null;
  engine.addMessageListener((line) => listener && listener(line));
  // The single-threaded build answers inside postMessage: wait before asking.
  const ask = (commands, done) => {
    const answer = new Promise((resolve) => {
      listener = (line) => {
        if (done(line)) {
          listener = null;
          resolve(line);
        }
      };
    });
    for (const command of commands) engine.postMessage(command);
    return answer;
  };
  await ask(["uci"], (line) => line === "uciok");
  await ask(["setoption name Hash value 128", "isready"], (line) => line === "readyok");

  /** The engine's move and its score for Red (`mate` is signed the same way). */
  const search = async (fen, moves, searchDepth) => {
    let last = "";
    const line = await ask(
      [`position fen ${fen}${moves.length ? ` moves ${moves.join(" ")}` : ""}`, `go depth ${searchDepth}`],
      (output) => {
        if (/^info .*\bscore (cp|mate) /.test(output) && !/(lower|upper)bound/.test(output)) last = output;
        return output.startsWith("bestmove");
      },
    );
    const [, kind, value] = last.match(/score (cp|mate) (-?\d+)/) || [];
    const forRed = Number(value) * (moves.length % 2 === 0 ? 1 : -1);
    const move = line.split(" ")[1];
    return { move: /^[a-i]\d[a-i]\d/.test(move) ? move : null, mate: kind === "mate" ? forRed : null, pawns: forRed / 100 };
  };
  const describe = ({ mate, pawns }) => (mate !== null ? `${mate > 0 ? "mate" : "mated"} in ${Math.abs(mate)}` : `${pawns.toFixed(2)} pawns`);

  let failures = 0;
  for (const { id, fen, goal } of endgames) {
    await ask(["ucinewgame", "isready"], (line) => line === "readyok");
    const first = await search(fen, [], depth);
    const moves = [];
    let now = first;
    let sawMate = first.mate !== null;
    while (now.move && moves.length < maxPlies) {
      moves.push(now.move);
      now = await search(fen, moves, playDepth);
      sawMate ||= now.mate !== null;
    }
    // The side to move has no move left: it is mated or stalemated, and loses either way.
    const redWon = !now.move && moves.length % 2 === 1;
    const level = (score) => score.mate === null && Math.abs(score.pawns) < DRAW_PAWNS;
    const agrees = goal === "win"
      ? redWon && (first.mate !== null ? first.mate > 0 : first.pawns >= WIN_PAWNS)
      : Boolean(now.move) && !sawMate && level(first) && level(now);
    if (!agrees) failures += 1;
    const played = now.move ? `still ${describe(now)} after ${moves.length} plies` : `${redWon ? "Red" : "Black"} won in ${Math.ceil(moves.length / 2)} moves`;
    console.log(`${agrees ? "ok  " : "FAIL"} ${id.padEnd(30)} ${goal.padEnd(5)} ${describe(first).padEnd(12)} played out: ${played}`);
  }
  await engine.terminate();
  if (failures > 0) {
    console.error(`${failures} endgame(s) did not reach their goal at depth ${depth}.`);
    process.exit(1);
  }
  console.log(`All ${endgames.length} endgames reached their goal at depth ${depth}.`);
  process.exit(0);
}

const keepAlive = setInterval(() => {}, 1000);
main().catch((error) => {
  clearInterval(keepAlive);
  console.error(error);
  process.exit(1);
});
