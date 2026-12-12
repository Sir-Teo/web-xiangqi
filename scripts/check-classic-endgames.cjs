#!/usr/bin/env node
/**
 * Print the engine's verdict on every classic endgame in
 * src/utils/classicEndgames.ts, and fail if one disagrees with its `goal`.
 *
 *   node scripts/check-classic-endgames.cjs [depth=20]
 *
 * A win needs a forced mate or at least +3 pawns for Red; a draw needs the
 * evaluation within one pawn of level. Uses the single-threaded SIMD build
 * from public/, so it runs anywhere Node does.
 */
const fs = require("fs");
const path = require("path");
const { loadPikafishNode } = require("./load-pikafish-node.cjs");

const depth = Number(process.argv[2] || 20);
const source = fs.readFileSync(path.join(__dirname, "..", "src", "utils", "classicEndgames.ts"), "utf8");
const endgames = [...source.matchAll(/id: '([^']+)'[\s\S]*?fen: '([^']+)'[\s\S]*?goal: '(win|draw)'/g)]
  .map(([, id, fen, goal]) => ({ id, fen, goal }));
if (endgames.length === 0) throw new Error("No endgames found in classicEndgames.ts");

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

  let failures = 0;
  for (const endgame of endgames) {
    let last = "";
    const bestmove = await ask(
      ["ucinewgame", `position fen ${endgame.fen}`, `go depth ${depth}`],
      (line) => {
        if (/^info .* score /.test(line) && / pv /.test(line)) last = line;
        return line.startsWith("bestmove");
      },
    );
    const [, kind, value] = last.match(/score (cp|mate) (-?\d+)/) || [];
    const score = Number(value);
    const verdict = kind === "mate" ? (score > 0 ? `mate in ${score}` : `mated in ${-score}`) : `${(score / 100).toFixed(2)} pawns`;
    const agrees = endgame.goal === "win"
      ? (kind === "mate" && score > 0) || (kind === "cp" && score >= 300)
      : kind === "cp" && Math.abs(score) < 100;
    if (!agrees) failures += 1;
    console.log(`${agrees ? "ok  " : "FAIL"} ${endgame.id.padEnd(24)} ${endgame.goal.padEnd(5)} ${verdict.padEnd(14)} ${bestmove}`);
  }
  await engine.terminate();
  if (failures > 0) {
    console.error(`${failures} endgame(s) disagree with the engine at depth ${depth}.`);
    process.exit(1);
  }
  console.log(`All ${endgames.length} endgames agree with the engine at depth ${depth}.`);
  process.exit(0);
}

const keepAlive = setInterval(() => {}, 1000);
main().catch((error) => {
  clearInterval(keepAlive);
  console.error(error);
  process.exit(1);
});
