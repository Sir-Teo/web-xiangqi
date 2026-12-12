import { validateMoveStr, type BoardState, type Side } from './xiangqi';
import { reviewStanding, standingDrop, type MoverReading, type ReviewStanding } from './reviewLabels';

/**
 * One sentence on why a mistake was one, built from the review's engine facts only: the
 * readings before and after the move, the engine's better move and its reply line. A
 * reason is a stable id with parameters; its wording is a `{param}` template in
 * `reviewText.ts`, so it can be translated. Moves are kept as UCI and written in the
 * reader's notation when shown.
 */
export type ReviewWhyId = 'misses-mate' | 'allows-mate' | 'loses-piece' | 'drops-standing' | 'gives-up-chances';
export const REVIEW_WHY_IDS: readonly ReviewWhyId[] = ['misses-mate', 'allows-mate', 'loses-piece', 'drops-standing', 'gives-up-chances'];

export type ReviewWhyPiece = 'r' | 'n' | 'c' | 'a' | 'b' | 'p';
export const REVIEW_WHY_PIECES: readonly ReviewWhyPiece[] = ['r', 'n', 'c', 'a', 'b', 'p'];

export interface ReviewWhyParams {
    /** The engine's move from the position before, as UCI. */
    best: string;
    mate?: number;
    piece?: ReviewWhyPiece;
    from?: ReviewStanding;
    to?: ReviewStanding;
    /** Winning chances given up, rounded. */
    points?: number;
}

export interface ReviewWhy {
    id: ReviewWhyId;
    params: ReviewWhyParams;
}

/** Material the reply line must win, net, before a piece is named: more than an advisor. */
export const LOSES_PIECE_MIN_TENTHS = 30;
/** Plies of the reply line read: the reply, the mover's answer, and one more exchange. */
export const LOSES_PIECE_HORIZON_PLIES = 4;

const PIECE_TENTHS: Record<ReviewWhyPiece, number> = { r: 90, n: 40, c: 45, a: 20, b: 20, p: 10 };

export interface ReviewWhyFacts {
    /** The move played and the engine's choice, as UCI. */
    played: string;
    best?: string;
    before: MoverReading;
    after: MoverReading;
    /** Winning chances the move gave up. */
    winPercentLoss: number;
    /** The board after the move, with the opponent to move, and the engine's line from there. */
    boardAfter?: BoardState;
    opponent?: Side;
    reply?: readonly string[];
}

/** The first template whose facts all hold, or null when the engine's move is not known. */
export function buildReviewWhy(facts: ReviewWhyFacts): ReviewWhy | null {
    const best = facts.best;
    if (!best || best === facts.played) return null;
    const { before, after } = facts;
    if (before.mate?.winner === 'mover' && after.mate?.winner !== 'mover') {
        return { id: 'misses-mate', params: { best, mate: before.mate.moves } };
    }
    if (after.mate?.winner === 'opponent' && before.mate?.winner !== 'opponent') {
        return { id: 'allows-mate', params: { best, mate: after.mate.moves } };
    }
    const piece = facts.boardAfter && facts.opponent && facts.reply
        ? pieceLostAlongLine(facts.boardAfter, facts.opponent, facts.reply)
        : null;
    if (piece) return { id: 'loses-piece', params: { best, piece } };
    const from = reviewStanding(before);
    const to = reviewStanding(after);
    if (standingDrop(from, to) > 0) return { id: 'drops-standing', params: { best, from, to } };
    return { id: 'gives-up-chances', params: { best, points: Math.max(1, Math.round(facts.winPercentLoss)) } };
}

/**
 * The mover's most valuable piece the opponent wins along `line` (which starts with the
 * opponent's move), when the opponent comes out at least `LOSES_PIECE_MIN_TENTHS` ahead.
 * Stops at the first move that is not legal.
 */
export function pieceLostAlongLine(board: BoardState, opponent: Side, line: readonly string[]): ReviewWhyPiece | null {
    let state = board.map((row) => [...row]);
    let side = opponent;
    let net = 0;
    let biggest: ReviewWhyPiece | null = null;
    for (const uci of line.slice(0, LOSES_PIECE_HORIZON_PLIES)) {
        const checked = validateMoveStr(uci, state, side);
        if (!checked.ok || !checked.mv) break;
        const { fromRank, fromFile, toRank, toFile } = checked.mv;
        const taken = state[toRank][toFile];
        if (taken) {
            const kind = taken.toLowerCase() as ReviewWhyPiece;
            const value = PIECE_TENTHS[kind] ?? 0;
            if (side === opponent) {
                net += value;
                if (!biggest || value > PIECE_TENTHS[biggest]) biggest = kind;
            } else {
                net -= value;
            }
        }
        state = state.map((row) => [...row]);
        state[toRank][toFile] = state[fromRank][fromFile];
        state[fromRank][fromFile] = '';
        side = side === 'w' ? 'b' : 'w';
    }
    return net >= LOSES_PIECE_MIN_TENTHS ? biggest : null;
}
