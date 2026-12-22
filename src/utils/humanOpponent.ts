import type { HumanPosition } from './humanNet';
import type { AiCandidateLine, AiMoveChoice, AiSearchConfig, AiStrength } from './aiOpponent';
import { legalMovesFrom, pieceSide, squareToUci, uciToSquare, type BoardState, type Side } from './xiangqi';

/**
 * The computer playing like a person: moves drawn from what the human move network
 * (humanNet.ts) expects of one, less likely the more the engine's quick look says they lose.
 */
export interface HumanLevel extends AiSearchConfig {
    /** 0 imitates casual online players, 1 masters. */
    master: number;
    /** Centipawns that make a move e times less likely; null trusts the network alone. */
    tolerance: number | null;
}

/**
 * The 60 lines are for every legal move, so that a blunder keeps its small chance; 12 lines left
 * them all out. In matches of 12 to 20 games each level scored 70% to 90% or so against the one
 * before, and each was easier than the engine at the same level. The engine still searches at the
 * first level, but only so there is a move if the network has none.
 */
export const HUMAN_LEVELS: Record<Exclude<AiStrength, 6>, HumanLevel> = {
    1: { master: 0, tolerance: null, depth: 1, multiPv: 1, moveTimeMs: 250 },
    2: { master: 0, tolerance: 1500, depth: 2, multiPv: 60, moveTimeMs: 500 },
    3: { master: 0, tolerance: 400, depth: 3, multiPv: 60, moveTimeMs: 900 },
    4: { master: 0.5, tolerance: 280, depth: 4, multiPv: 60, moveTimeMs: 1500 },
    5: { master: 1, tolerance: 110, depth: 5, multiPv: 60, moveTimeMs: 2500 },
};

const PIECES = '.RNBAKCPrnbakcp';

/** A square from the mover's own side of the board. */
const ownSquare = (file: number, rank: number, side: Side) => side === 'w' ? rank * 9 + file : 89 - rank * 9 - file;

const ownSquareOf = (uci: string, side: Side) => {
    const square = uciToSquare(uci);
    return square ? ownSquare(square.file, square.rank, side) : -1;
};

export function humanPosition(board: BoardState, side: Side, lastMove: string | null, master: number): HumanPosition {
    const pieces = new Array<number>(90).fill(0);
    board.forEach((row, rank) => row.forEach((piece, file) => {
        if (!piece) return;
        const index = PIECES.indexOf(piece);
        pieces[ownSquare(file, rank, side)] = side === 'w' ? index : index > 7 ? index - 7 : index + 7;
    }));
    const last = lastMove ? [ownSquareOf(lastMove.slice(0, 2), side), ownSquareOf(lastMove.slice(2, 4), side)] as const : null;
    return { pieces, last: last && last[0] >= 0 && last[1] >= 0 ? last : null, master };
}

export const humanMoveIndex = (uci: string, side: Side) => ownSquareOf(uci.slice(0, 2), side) * 90 + ownSquareOf(uci.slice(2, 4), side);

export function legalUciMoves(board: BoardState, side: Side): string[] {
    return board.flatMap((row, rank) => row.flatMap((piece, file) => pieceSide(piece) !== side ? []
        : legalMovesFrom(board, file, rank, side).map((to) => squareToUci(file, rank) + squareToUci(to.file, to.rank))));
}

/** A likelihood under this is noise; the floor keeps a forced best move possible. */
const FLOOR = 1e-4;

export function chooseHumanMove({ level, likelihoods, pvLines, searchTag, fallback, random = Math.random }: {
    level: HumanLevel;
    /** Each legal move's likelihood, from the human move network. */
    likelihoods: ReadonlyMap<string, number>;
    pvLines: AiCandidateLine[];
    searchTag: string | null;
    fallback: AiMoveChoice;
    random?: () => number;
}): AiMoveChoice {
    let options: { move: string; weight: number; score: number }[];
    if (level.tolerance === null) {
        options = [...likelihoods].map(([move, weight]) => ({ move, weight, score: fallback.score }));
    } else {
        const lines = pvLines.filter((line) => (!searchTag || line.searchTag === searchTag) && likelihoods.has(line.moves[0]));
        const best = Math.max(...lines.map((line) => line.score));
        options = lines.map((line) => ({
            move: line.moves[0], score: line.score,
            weight: (likelihoods.get(line.moves[0])! + FLOOR) * Math.exp((line.score - best) / level.tolerance!),
        }));
    }
    const total = options.reduce((sum, option) => sum + option.weight, 0);
    if (!(total > 0)) return fallback;
    let left = random() * total;
    const chosen = options.find((option) => (left -= option.weight) <= 0) ?? options[options.length - 1];
    return { move: chosen.move, score: chosen.score, source: 'pv' };
}
