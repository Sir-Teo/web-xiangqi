#!/usr/bin/env node
/**
 * Mines tactics from self-play by the shipped Pikafish (original data, no
 * third-party games). Each game opens with a few varied moves, then both sides
 * play short searches; now and then a side plays what a very shallow search
 * likes instead, the kind of slip a person makes. Positions where the side to
 * move then has one clearly best move are rebuilt as puzzle lines
 * (scripts/puzzle-tools.cjs buildLine) and appended as JSON lines.
 *
 * `--from candidates.jsonl` looks for mates in two or more only: each game starts where a mined
 * line ended, with attacks under way, and at the `--sweep` share of its plies tries every move
 * that could have been played there, not just one slip, for those that allow such a mate.
 *
 *   node scripts/mine-puzzles.cjs --seed 1 --games 50 --out candidates.jsonl
 *
 * Deterministic for a seed: the engine is single-threaded with a fresh hash per
 * search. `npm run check:puzzles` re-verifies the shipped set.
 */
const fs = require("fs");
const tools = require("./puzzle-tools.cjs");

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, index, all) => {
  if (arg.startsWith("--")) pairs.push([arg.slice(2), all[index + 1]]);
  return pairs;
}, []));
const seed = Number(args.seed || 1);
const games = Number(args.games || 10);
const firstGame = Number(args.first || 0);
const out = args.out || "puzzle-candidates.jsonl";
const playNodes = Number(args.nodes || 6000);
const buildDepth = Number(args["build-depth"] || 14);
const slipRate = Number(args.slip || 0.1);
const buildGap = Number(args.gap || 0.5);
const probeRate = Number(args.probe || 0);
// Depth range of the shallow searches that pick slips, e.g. "3-6" for subtler ones.
const [slipMin, slipMax] = String(args["slip-depth"] || "1-3").split("-").map(Number);
// Mate in one is the commonest find; a run can leave it to others.
const skipMateInOne = args["skip-mate-in-one"] === "yes";

// Lines to play on from, in place of the starting position.
const bases = args.from ? fs.readFileSync(args.from, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : null;
const sweepRate = bases ? Number(args.sweep || 0.5) : 0;
// Two mates from one such game are at least this far apart, so they do not look alike.
const minPlyGap = bases ? 12 : 4;
// The attack a mined line leaves has mostly died down after this many plies.
const maxPlies = bases ? 50 : 220;

const START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

function rng(state) {
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function key(position) {
  return tools.toFen(position).split(" ").slice(0, 2).join(" ");
}

// What the side to move can win here, if anything: a short mate, or a swing
// that one clearly best move creates.
function chance(best, second, before) {
  if (!best || !second) return null;
  if (best.score.kind === "mate" && best.score.value > 0 && best.score.value <= 5) return "mate";
  const now = tools.winChance(best.score);
  return now >= 0.35 && now - tools.winChance(second.score) >= 0.4 && before <= 0.6 ? "material" : null;
}

// A move a very shallow search likes, other than the best one.
async function shallowMove(engine, fen, legal, bestMove, random) {
  const depth = slipMin + Math.floor(random() * (slipMax - slipMin + 1));
  const shallow = await engine.search(fen, { depth, lines: Math.min(4, legal.length), fresh: false });
  const options = shallow.lines.filter((line) => line.move !== bestMove);
  return options.length ? options[Math.floor(random() * options.length)].move : null;
}

// The moves that let the other side force mate in 2 to 4 in one way.
async function sweepSlips(engine, position, legal, bestMove) {
  const found = [];
  for (const slip of legal) {
    if (slip === bestMove) continue;
    const after = tools.play(position, slip);
    if (!after || tools.legalMoves(after).length < 2) continue;
    const fen = tools.toFen(after);
    const { lines: [best, second] } = await engine.search(fen, { depth: 6, lines: 2, fresh: false });
    if (best?.score.kind !== "mate" || best.score.value < 2 || best.score.value > 4 || !second) continue;
    if (tools.matesAboutAsFast(best.score, second.score)) continue;
    found.push({ fen, mateIn: best.score.value });
  }
  // Longest first; many turn out to have a second way on a later move, so a few are tried.
  return found.sort((a, b) => b.mateIn - a.mateIn).slice(0, 4).map((slip) => slip.fen);
}

async function playGame(engine, random, gameIndex) {
  const base = bases?.[gameIndex % bases.length];
  let position = tools.parseFen(base?.fen ?? START);
  for (const move of base?.moves ?? []) position = tools.play(position, move);
  const firstPly = base ? base.ply + base.moves.length : 0;
  const seen = new Map();
  const candidates = [];
  let previousScore = null; // last search's score, from the side that moved
  const openingPlies = base ? 0 : 6 + Math.floor(random() * 8);
  for (let ply = firstPly; ply < firstPly + maxPlies; ply++) {
    const legal = tools.legalMoves(position);
    if (legal.length === 0) break;
    const positionKey = key(position);
    seen.set(positionKey, (seen.get(positionKey) || 0) + 1);
    if (seen.get(positionKey) >= 3) break;
    const fen = tools.toFen(position);
    let move;
    if (ply < openingPlies) {
      const result = await engine.search(fen, { nodes: 3000, lines: Math.min(5, legal.length), fresh: false });
      const best = result.lines[0];
      const close = result.lines.filter((line) => line.score.kind === "cp" && best.score.kind === "cp" && best.score.value - line.score.value <= 45);
      move = (close.length ? close : [best])[Math.floor(random() * (close.length || 1))].move;
      previousScore = best.score;
    } else {
      const result = await engine.search(fen, { nodes: playNodes, lines: Math.min(2, legal.length), fresh: false });
      const [best, second] = result.lines;
      if (!best) break;
      // A chance for the side to move that the last move created.
      const before = previousScore ? -tools.winChance(previousScore) : 0;
      const now = tools.winChance(best.score);
      const kind = chance(best, second, before);
      if (kind) candidates.push({ fen, ply, kind, before });
      // Against a side already being mated every move allows a mate.
      if (sweepRate > 0 && now > -0.95 && random() < sweepRate) {
        const slips = await sweepSlips(engine, position, legal, best.move);
        for (const slip of slips) candidates.push({ fen: slip, ply: ply + 1, kind: "mate", before: -now, probe: true });
      }
      move = best.move;
      if (random() < slipRate) {
        const slip = await shallowMove(engine, fen, legal, best.move, random);
        if (slip) move = slip;
      }
      if (probeRate > 0 && random() < probeRate) {
        const slip = await shallowMove(engine, fen, legal, best.move, random);
        const after = slip && tools.play(position, slip);
        if (after && tools.legalMoves(after).length > 1) {
          const probeFen = tools.toFen(after);
          const probe = await engine.search(probeFen, { nodes: playNodes, lines: 2, fresh: false });
          const probeKind = chance(probe.lines[0], probe.lines[1], -now);
          if (probeKind) candidates.push({ fen: probeFen, ply: ply + 1, kind: probeKind, before: -now, probe: true });
        }
      }
      previousScore = best.score;
      if (!base && Math.abs(now) > 0.995 && ply > 60 && random() < 0.15) break;
    }
    const next = tools.play(position, move);
    if (!next) throw new Error(`game ${gameIndex}: illegal move ${move} in ${fen}`);
    position = next;
  }
  return candidates;
}

async function main() {
  const engine = await tools.createEngine({ hash: 32, label: `mine-${seed}` });
  // A run made to find mates in two or more keeps nothing else.
  const wanted = (line) => (bases ? line.goal.kind === "mate" && line.solverMoves > 1 : !(skipMateInOne && line.goal.kind === "mate" && line.solverMoves === 1));
  const seenFens = new Set();
  if (fs.existsSync(out)) {
    for (const line of fs.readFileSync(out, "utf8").split("\n")) {
      if (line.trim()) seenFens.add(JSON.parse(line).fen);
    }
  }
  let found = 0;
  for (let game = firstGame; game < firstGame + games; game++) {
    const random = rng(seed * 100_003 + game * 7919);
    const started = Date.now();
    const candidates = await playGame(engine, random, game);
    // A mating attack shows up at several plies in a row: try its longest mate
    // first and fall back to shorter ones. Material chances are tried each.
    const tries = [];
    for (const candidate of candidates) {
      const group = tries[tries.length - 1];
      const last = group && group[group.length - 1];
      if (candidate.kind === "mate" && !candidate.probe && last && last.kind === "mate" && !last.probe && candidate.ply - last.ply === 2) group.push(candidate);
      else tries.push([candidate]);
    }
    let kept = 0;
    let tried = 0;
    let lastKeptPly = -100;
    for (const group of tries) {
      if (kept >= (bases ? 2 : 4)) break;
      for (const candidate of group) {
        if (seenFens.has(candidate.fen) || candidate.ply - lastKeptPly < minPlyGap) continue;
        tried += 1;
        const line = await tools.buildLine(engine, candidate.fen, { depth: buildDepth, gap: buildGap });
        if (line.ok && !wanted(line)) continue;
        if (!line.ok) {
          if (process.env.MINE_VERBOSE) console.log(`  ply ${candidate.ply} ${candidate.kind}: ${line.reason}`);
          continue;
        }
        seenFens.add(candidate.fen);
        kept += 1;
        found += 1;
        lastKeptPly = candidate.ply;
        fs.appendFileSync(out, JSON.stringify({
          fen: candidate.fen,
          seed,
          game,
          ply: candidate.ply,
          moves: line.moves,
          goal: line.goal,
          details: line.details,
          sacrifice: line.sacrifice,
          heavy: tools.heavyMaterial(tools.parseFen(candidate.fen)),
          buildDepth,
        }) + "\n");
        break;
      }
    }
    console.log(`seed ${seed} game ${game}: ${candidates.length} candidates, ${tried} tried, ${kept} kept (${found} total) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  await engine.terminate();
  process.exit(0);
}

const keepAlive = setInterval(() => {}, 1000);
main().catch((error) => {
  clearInterval(keepAlive);
  console.error(error);
  process.exit(1);
});
