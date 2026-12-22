/**
 * Shared by scripts/mine-puzzles.cjs and scripts/check-puzzles.cjs: the shipped
 * Pikafish in Node with MultiPV, the app's own move rules (src/utils/xiangqi.ts,
 * transpiled), and the rules a puzzle line must meet.
 *
 * A solver move counts as unique when the engine's best move beats the second
 * best by `gap` in win chance (scores mapped to -1..1 with tanh(cp / 500), mate
 * = ±1) — the margin lichess-puzzler uses. A final mate in one is exempt: the
 * app accepts any move that mates.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const ts = require("typescript");
const { loadPikafishNode } = require("./load-pikafish-node.cjs");

const root = path.join(__dirname, "..");

function loadRules() {
  const sourcePath = path.join(root, "src", "utils", "xiangqi.ts");
  const output = ts.transpileModule(fs.readFileSync(sourcePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: sourcePath,
  });
  const target = path.join(os.tmpdir(), `xiangqi-rules-${process.pid}.cjs`);
  fs.writeFileSync(target, output.outputText);
  return require(target);
}

const rules = loadRules();

/** A position: board (rank 0 = Red's back rank) and side to move. */
function parseFen(fen) {
  const side = fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
  return { board: rules.parseFenBoard(fen), side };
}

function toFen(position) {
  return rules.boardToFen(position.board, position.side, 1, 0);
}

function legalMoves(position) {
  const moves = [];
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = position.board[rank][file];
      if (!piece || rules.pieceSide(piece) !== position.side) continue;
      for (const target of rules.legalMovesFrom(position.board, file, rank, position.side)) {
        moves.push(rules.squareToUci(file, rank) + rules.squareToUci(target.file, target.rank));
      }
    }
  }
  return moves;
}

/** Plays a legal move; returns null for an illegal one. */
function play(position, uci) {
  const result = rules.validateMoveStr(uci, position.board, position.side);
  if (!result.ok) return null;
  const { mv } = result;
  const board = rules.cloneBoardState(position.board);
  board[mv.toRank][mv.toFile] = board[mv.fromRank][mv.fromFile];
  board[mv.fromRank][mv.fromFile] = "";
  return { board, side: position.side === "w" ? "b" : "w", captured: result.captured || "" };
}

function inCheck(position) {
  return rules.isInCheck(position.board, position.side);
}

function hasMove(position) {
  return rules.hasAnyLegalMove(position.board, position.side);
}

const VALUES = { R: 9, N: 4, C: 4.5, A: 2, B: 2, P: 1, K: 0 };

/** Material for `side`, minus the other side's. A pawn over the river counts double. */
function materialBalance(position, side) {
  let total = 0;
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = position.board[rank][file];
      if (!piece) continue;
      const owner = rules.pieceSide(piece);
      const type = piece.toUpperCase();
      let value = VALUES[type] || 0;
      if (type === "P" && rules.hasCrossedRiver(owner, rank)) value = 2;
      total += owner === side ? value : -value;
    }
  }
  return total;
}

/** Chariots, horses and cannons on the board, both sides, in material points. */
function heavyMaterial(position) {
  let total = 0;
  for (const row of position.board) {
    for (const piece of row) {
      const type = piece && piece.toUpperCase();
      if (type === "R" || type === "N" || type === "C") total += VALUES[type];
    }
  }
  return total;
}

/** -1..1 for the side to move. */
function winChance(score) {
  if (!score) return 0;
  if (score.kind === "mate") return score.value > 0 ? 1 : -1;
  return Math.tanh(score.value / 500);
}

function formatScore(score) {
  if (!score) return "none";
  return score.kind === "mate" ? `#${score.value}` : `${score.value}cp`;
}

async function createEngine({ hash = 64, label = "puzzles" } = {}) {
  const dir = path.join(root, "public");
  const pikafish = loadPikafishNode(dir, "single-simd", label);
  const engine = await pikafish.createPikafish({
    basePath: dir,
    nnuePath: path.join(dir, "pikafish.nnue"),
    variant: pikafish.variant,
    coreFactory: pikafish.coreFactory,
    allowSIMD: true,
  });
  let listener = null;
  engine.addMessageListener((line) => listener && listener(line));
  // The single-threaded build answers inside postMessage: listen before asking.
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
  await ask([`setoption name Hash value ${hash}`, "isready"], (line) => line === "readyok");
  let multipv = 1;

  /**
   * Searches `fen` (side to move's point of view). Returns the final lines in
   * MultiPV order and, for each completed depth, the best move then.
   */
  async function search(fen, { depth, nodes, lines = 1, fresh = true }) {
    if (lines !== multipv) {
      await ask([`setoption name MultiPV value ${lines}`, "isready"], (line) => line === "readyok");
      multipv = lines;
    }
    const byDepth = new Map();
    const commands = [];
    if (fresh) commands.push("ucinewgame");
    commands.push(`position fen ${fen}`, nodes ? `go nodes ${nodes}` : `go depth ${depth}`);
    const bestmove = await ask(commands, (line) => {
      if (line.startsWith("info ") && / pv /.test(line) && !/ (upper|lower)bound /.test(line)) {
        const d = Number((line.match(/ depth (\d+)/) || [])[1]);
        const index = Number((line.match(/ multipv (\d+)/) || [])[1] || 1);
        const [, kind, value] = line.match(/ score (cp|mate) (-?\d+)/) || [];
        const pv = line.split(" pv ")[1].trim().split(/\s+/);
        if (!kind || !Number.isFinite(d)) return false;
        if (!byDepth.has(d)) byDepth.set(d, []);
        byDepth.get(d)[index - 1] = { score: { kind, value: Number(value) }, pv, move: pv[0] };
      }
      return line.startsWith("bestmove");
    });
    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    // The deepest depth whose first line arrived; later lines may still be missing.
    const last = depths.length ? byDepth.get(depths[depths.length - 1]) : [];
    const finalLines = [];
    for (let i = 0; i < lines; i++) {
      for (let d = depths.length - 1; d >= 0; d--) {
        const line = byDepth.get(depths[d])[i];
        if (line) {
          finalLines.push(line);
          break;
        }
      }
    }
    const firstBestByDepth = depths.map((d) => ({ depth: d, move: byDepth.get(d)[0] && byDepth.get(d)[0].move }));
    const move = (bestmove.split(/\s+/)[1] || "").trim();
    return { lines: finalLines, bestmove: move === "(none)" ? null : move, history: firstBestByDepth, complete: last.length === lines };
  }

  return { search, terminate: () => engine.terminate() };
}

/** The shallowest depth from which the engine kept `move` as best to the end. */
function foundDepth(history, move) {
  let found = null;
  for (const entry of history) {
    if (entry.move === move) {
      if (found === null) found = entry.depth;
    } else {
      found = null;
    }
  }
  return found;
}

/** Whether `second` mates too, less than two moves after `best` does. */
function matesAboutAsFast(best, second) {
  return second.kind === "mate" && second.value > 0 && second.value < best.value + 2;
}

/**
 * Judges the solver's position: the best move must be clearly better than the
 * second. Returns { ok, best, second, reason }. The reader is told how fast the mate is, so
 * a slower win is no second answer: only a mate less than two moves slower is.
 */
async function judgeSolverMove(engine, position, { depth, gap }) {
  const fen = toFen(position);
  const legal = legalMoves(position);
  if (legal.length === 0) return { ok: false, reason: "no legal move" };
  const result = await engine.search(fen, { depth, lines: Math.min(2, legal.length) });
  const [best, second] = result.lines;
  if (!best) return { ok: false, reason: "no search result" };
  const finalMateInOne = best.score.kind === "mate" && best.score.value === 1;
  if (finalMateInOne) return { ok: true, best, second, history: result.history, mateInOne: true };
  if (!second) return { ok: true, best, second: null, history: result.history, forced: true };
  const margin = winChance(best.score) - winChance(second.score);
  if (best.score.kind === "mate" && best.score.value > 0) {
    if (matesAboutAsFast(best.score, second.score)) return { ok: false, best, second, reason: `second also mates (${formatScore(second.score)})` };
    return { ok: true, best, second, margin, history: result.history };
  }
  if (margin < gap) return { ok: false, best, second, reason: `margin ${margin.toFixed(2)} < ${gap}` };
  return { ok: true, best, second, margin, history: result.history };
}

/** True when `position` (after the solver's move) is checkmate or stalemate for the defender. */
function isMated(position) {
  return !hasMove(position);
}

/**
 * Builds a puzzle line from `fen` (solver to move): the solver's moves must be
 * unique at every step; replies are the engine's best. Mate lines run to mate;
 * material lines stop once the solver is `minGain` points up after the
 * defender's best reply, with a winning evaluation.
 */
async function buildLine(engine, fen, { depth = 14, gap = 0.6, maxSolverMoves = 5, minGain = 2, minWin = 0.45 } = {}) {
  let position = parseFen(fen);
  const solver = position.side;
  const startBalance = materialBalance(position, solver);
  const moves = [];
  const details = [];
  let lowestGain = 0;
  const first = await judgeSolverMove(engine, position, { depth, gap });
  if (!first.ok) return { ok: false, reason: `first move: ${first.reason}` };
  const mateLine = first.best.score.kind === "mate" && first.best.score.value > 0;
  if (mateLine && first.best.score.value > maxSolverMoves) return { ok: false, reason: `mate in ${first.best.score.value} is too long` };
  let judged = first;
  for (let step = 0; step < maxSolverMoves; step++) {
    if (step > 0) {
      judged = await judgeSolverMove(engine, position, { depth, gap });
      if (!judged.ok) return { ok: false, reason: `solver move ${step + 1}: ${judged.reason}` };
      if (mateLine && !(judged.best.score.kind === "mate" && judged.best.score.value > 0)) {
        return { ok: false, reason: `mate lost at solver move ${step + 1}` };
      }
    }
    const solverMove = judged.best.move;
    details.push({
      move: solverMove,
      best: formatScore(judged.best.score),
      second: judged.second ? formatScore(judged.second.score) : null,
      foundDepth: foundDepth(judged.history || [], solverMove),
      check: false,
      capture: false,
    });
    const afterSolver = play(position, solverMove);
    if (!afterSolver) return { ok: false, reason: `engine move ${solverMove} rejected by the rules` };
    details[details.length - 1].capture = Boolean(afterSolver.captured);
    details[details.length - 1].check = inCheck(afterSolver);
    moves.push(solverMove);
    if (isMated(afterSolver)) {
      if (!mateLine) return { ok: false, reason: "unexpected mate in a material line" };
      return finish({ kind: "mate" });
    }
    if (mateLine && judged.mateInOne) return { ok: false, reason: "mate in one did not mate" };
    const reply = await engine.search(toFen(afterSolver), { depth, lines: 1 });
    const replyLine = reply.lines[0];
    if (!replyLine || !reply.bestmove) return { ok: false, reason: "no reply" };
    const afterReply = play(afterSolver, replyLine.move);
    if (!afterReply) return { ok: false, reason: `reply ${replyLine.move} rejected by the rules` };
    const gain = materialBalance(afterReply, solver) - startBalance;
    lowestGain = Math.min(lowestGain, gain);
    if (!mateLine) {
      const solverChance = -winChance(replyLine.score);
      if (gain >= minGain && solverChance >= minWin) return finish({ kind: "material", gain, replyScore: replyLine.score });
    }
    moves.push(replyLine.move);
    position = afterReply;
  }
  return { ok: false, reason: mateLine ? "mate not reached" : "no material won" };

  function finish(goal) {
    const solverMoves = details.length;
    return {
      ok: true,
      moves,
      goal: goal.kind === "mate" ? { kind: "mate", mateIn: solverMoves } : { kind: "material", gain: goal.gain },
      details,
      sacrifice: lowestGain <= -2,
      solverMoves,
    };
  }
}

/**
 * Re-checks a stored puzzle: every solver move is still the engine's best with
 * `gap`, every reply is legal and no worse than the engine's best by more than
 * `replySlack` in win chance, and the line ends in mate or with material won.
 */
async function verifyPuzzle(engine, puzzle, { depth = 16, gap = 0.4, replySlack = 0.25 } = {}) {
  const problems = [];
  let position = parseFen(puzzle.fen);
  const solver = position.side;
  if ((solver === "w" ? "red" : "black") !== puzzle.side) problems.push(`side ${puzzle.side} does not match the FEN`);
  const startBalance = materialBalance(position, solver);
  const mate = puzzle.themes.some((theme) => /^mateIn\d$/.test(theme));
  for (let i = 0; i < puzzle.moves.length; i++) {
    const move = puzzle.moves[i];
    const solverTurn = i % 2 === 0;
    const last = i === puzzle.moves.length - 1;
    if (solverTurn) {
      const judged = await judgeSolverMove(engine, position, { depth, gap });
      const after = play(position, move);
      if (!after) {
        problems.push(`move ${i + 1} ${move} is illegal`);
        break;
      }
      const mates = isMated(after);
      if (last && mate) {
        if (!mates) problems.push(`final move ${move} does not mate`);
      } else if (!judged.ok) {
        problems.push(`move ${i + 1} ${move}: ${judged.reason}`);
      } else if (judged.best.move !== move) {
        problems.push(`move ${i + 1}: engine prefers ${judged.best.move} (${formatScore(judged.best.score)}) to ${move}`);
      }
      position = after;
      if (mates && !last) {
        problems.push(`move ${i + 1} mates before the line ends`);
        break;
      }
    } else {
      const fen = toFen(position);
      const legal = legalMoves(position);
      if (!legal.includes(move)) {
        problems.push(`reply ${i + 1} ${move} is illegal`);
        break;
      }
      // Two lines: wider MultiPV can take minutes at this depth in sharp positions.
      const result = await engine.search(fen, { depth, lines: Math.min(legal.length, 2) });
      const best = result.lines[0];
      const own = result.lines.find((line) => line.move === move);
      if (best && best.move !== move) {
        if (!own) {
          // Not among the top two: score it on its own.
          const after = play(position, move);
          const answer = await engine.search(toFen(after), { depth: depth - 1, lines: 1 });
          const score = answer.lines[0] ? { kind: answer.lines[0].score.kind, value: -answer.lines[0].score.value } : null;
          if (winChance(best.score) - winChance(score) > replySlack) problems.push(`reply ${i + 1} ${move} (${formatScore(score)}) is worse than ${best.move} (${formatScore(best.score)})`);
        } else if (winChance(best.score) - winChance(own.score) > replySlack) {
          problems.push(`reply ${i + 1} ${move} (${formatScore(own.score)}) is worse than ${best.move} (${formatScore(best.score)})`);
        }
      }
      position = play(position, move);
    }
  }
  if (problems.length === 0 && !mate) {
    // The material won must survive the defender's best answer.
    const answer = await engine.search(toFen(position), { depth, lines: 1 });
    const replyMove = answer.lines[0] && answer.lines[0].move;
    const after = replyMove ? play(position, replyMove) : null;
    const gain = after ? materialBalance(after, solver) - startBalance : 0;
    if (gain < 2) problems.push(`material gain after the best answer is only ${gain}`);
    if (answer.lines[0] && -winChance(answer.lines[0].score) < 0.3) problems.push(`final position is not clearly winning (${formatScore(answer.lines[0].score)} for the defender)`);
  }
  return problems;
}

module.exports = {
  rules,
  parseFen,
  toFen,
  legalMoves,
  play,
  inCheck,
  isMated,
  materialBalance,
  heavyMaterial,
  winChance,
  matesAboutAsFast,
  formatScore,
  createEngine,
  buildLine,
  verifyPuzzle,
  foundDepth,
};
