import {
    boardToFen,
    findKing,
    parseFenBoard,
    inPalace,
    isInCheck,
    kingsFacing,
    otherSide,
    pieceSide,
    type BoardState,
    type Side,
} from './xiangqi';
import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

/** The most of each piece a side can have; a set-up position may have fewer. */
const PIECE_LIMITS: Record<string, number> = { K: 1, A: 2, B: 2, N: 2, R: 2, C: 2, P: 5 };


/** Ranks measured from a side's own back rank, so the two sides share one rule. */
function ownRank(side: Side, rank: number) {
    return side === 'w' ? rank : 9 - rank;
}

function advisorPointOk(side: Side, file: number, rank: number) {
    const r = ownRank(side, rank);
    return (r === 1 && file === 4) || ((r === 0 || r === 2) && (file === 3 || file === 5));
}

function elephantPointOk(side: Side, file: number, rank: number) {
    const r = ownRank(side, rank);
    if (r === 0) return file === 2 || file === 6;
    if (r === 2) return file === 0 || file === 4 || file === 8;
    if (r === 4) return file === 2 || file === 6;
    return false;
}

function soldierPointOk(side: Side, file: number, rank: number) {
    const r = ownRank(side, rank);
    if (r < 3) return false;
    // A soldier cannot step sideways before crossing the river, so on its own
    // side it can only stand on the file it started on.
    if (r <= 4) return file % 2 === 0;
    return true;
}

/**
 * Why a position cannot be set up or loaded, as data: the import worker finds it and the page
 * words it in the reader's language (`describeSetupProblem`, `describeFenProblem`). `piece` is a
 * FEN letter, so it carries its side.
 */
export type SetupProblem =
    | { code: 'advisorPoint' | 'elephantPoint' | 'generalPalace' | 'soldierBehind' | 'soldierFile'; piece: string }
    | { code: 'soldiersOneFile' | 'oneGeneral'; side: Side }
    | { code: 'tooMany'; side: Side; type: string; limit: number }
    | { code: 'generalsMissing' | 'generalsFacing' }
    | { code: 'waitingInCheck'; side: Side }
    | { code: 'fenShape' | 'fenLayout' }
    | { code: 'fenSide'; seen: string }
    | { code: 'fenCounter'; counter: 'halfmove' | 'fullmove'; minimum: number };

/** The first reason a set-up position is impossible, or null. */
export function findSetupProblem(board: BoardState, sideToMove: Side): SetupProblem | null {
    const counts: Record<string, number> = {};
    // A soldier cannot leave its file before it crosses, so each file holds one uncrossed soldier a side.
    const uncrossedSoldierFiles = new Set<string>();
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            const piece = board[rank]?.[file];
            if (!piece) continue;
            const side = pieceSide(piece);
            const type = piece.toUpperCase();
            if (!side || !(type in PIECE_LIMITS)) continue;
            const key = `${side}${type}`;
            counts[key] = (counts[key] ?? 0) + 1;
            if (type === 'A' && !advisorPointOk(side, file, rank)) return { code: 'advisorPoint', piece };
            if (type === 'B' && !elephantPointOk(side, file, rank)) return { code: 'elephantPoint', piece };
            if (type === 'K' && !inPalace(side, file, rank)) return { code: 'generalPalace', piece };
            if (type === 'P' && !soldierPointOk(side, file, rank)) {
                return { code: ownRank(side, rank) < 3 ? 'soldierBehind' : 'soldierFile', piece };
            }
            if (type === 'P' && ownRank(side, rank) <= 4) {
                const key = `${side}${file}`;
                if (uncrossedSoldierFiles.has(key)) return { code: 'soldiersOneFile', side };
                uncrossedSoldierFiles.add(key);
            }
        }
    }
    for (const side of ['w', 'b'] as const) {
        if ((counts[`${side}K`] ?? 0) !== 1) return { code: 'oneGeneral', side };
        for (const [type, limit] of Object.entries(PIECE_LIMITS)) {
            if ((counts[`${side}${type}`] ?? 0) > limit) return { code: 'tooMany', side, type, limit };
        }
    }
    if (!findKing(board, 'w') || !findKing(board, 'b')) return { code: 'generalsMissing' };
    if (kingsFacing(board)) return { code: 'generalsFacing' };
    const waiting = otherSide(sideToMove);
    if (isInCheck(board, waiting)) return { code: 'waitingInCheck', side: waiting };
    return null;
}

export const MAX_FEN_COUNTER = 1_000_000;

/** Why a FEN cannot be loaded, or null. */
export function findFenProblem(fen: string): SetupProblem | null {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 2 || !parts[0]) return { code: 'fenShape' };
    let board: BoardState;
    try {
        board = parseFenBoard(parts[0]);
    } catch {
        return { code: 'fenLayout' };
    }
    if (parts[1] !== 'w' && parts[1] !== 'b') {
        // Clipped: a bad paste can be a whole file.
        return { code: 'fenSide', seen: parts[1].length > 12 ? `${parts[1].slice(0, 12)}…` : parts[1] };
    }
    for (const [index, minimum, counter] of [[4, 0, 'halfmove'], [5, 1, 'fullmove']] as const) {
        const token = parts[index];
        if (token === undefined) continue;
        const value = Number(token);
        if (!/^\d+$/.test(token) || !Number.isSafeInteger(value) || value < minimum || value > MAX_FEN_COUNTER) {
            return { code: 'fenCounter', counter, minimum };
        }
    }
    return findSetupProblem(board, parts[1]);
}

const SIMPLE_PROBLEM_KEYS: Record<string, MessageKey> = {
    generalsMissing: 'ut.setup.generalsMissing',
    generalsFacing: 'ut.setup.generalsFacing',
    fenShape: 'ut.fen.shape',
    fenLayout: 'ut.fen.layout',
};

/** A setup problem as one sentence in the reader's language. */
export function setupProblemText(problem: SetupProblem, t: Translate = englishTranslate, locale = 'en'): string {
    const side = (value: Side) => t(value === 'w' ? 'side.red' : 'side.black');
    switch (problem.code) {
        case 'advisorPoint':
        case 'elephantPoint':
        case 'generalPalace':
        case 'soldierBehind':
        case 'soldierFile':
            return t(`ut.setup.${problem.code}`, { piece: t(`ut.piece.${problem.piece}` as MessageKey) });
        case 'soldiersOneFile':
        case 'oneGeneral':
        case 'waitingInCheck':
            return problem.code === 'waitingInCheck'
                ? t('ut.setup.waitingInCheck', { waiting: side(problem.side), mover: side(otherSide(problem.side)) })
                : t(`ut.setup.${problem.code}`, { side: side(problem.side) });
        case 'tooMany':
            return t(`ut.setup.tooMany.${problem.type}` as MessageKey, { side: side(problem.side), limit: problem.limit });
        case 'fenSide':
            return t('ut.fen.side', { seen: problem.seen });
        case 'fenCounter':
            return t(problem.counter === 'halfmove' ? 'ut.fen.halfmove' : 'ut.fen.fullmove', {
                min: problem.minimum,
                max: MAX_FEN_COUNTER.toLocaleString(locale === 'en' ? 'en-US' : locale),
            });
        default:
            return t(SIMPLE_PROBLEM_KEYS[problem.code]);
    }
}

/** The first reason a set-up position is impossible, as one sentence, or null. */
export function describeSetupProblem(board: BoardState, sideToMove: Side, t: Translate = englishTranslate, locale = 'en'): string | null {
    const problem = findSetupProblem(board, sideToMove);
    return problem ? setupProblemText(problem, t, locale) : null;
}

/** Why a FEN cannot be loaded, as one reader-facing sentence, or null. */
export function describeFenProblem(fen: string, t: Translate = englishTranslate, locale = 'en'): string | null {
    const problem = findFenProblem(fen);
    return problem ? setupProblemText(problem, t, locale) : null;
}

/** The board a FEN draws even if illegal, so the editor can fix it; side defaults to Red. */
export function readFenBoard(fen: string): { board: BoardState; sideToMove: Side } | null {
    const parts = fen.trim().split(/\s+/);
    try {
        return { board: parseFenBoard(parts[0]), sideToMove: parts[1] === 'b' ? 'b' : 'w' };
    } catch {
        return null;
    }
}

/** The FEN for a set-up position: fresh clocks, since no game led to it. */
export function setupFen(board: BoardState, sideToMove: Side): string {
    return boardToFen(board, sideToMove, 1, 0);
}

export function emptyBoard(): BoardState {
    return Array.from({ length: 10 }, () => Array(9).fill(''));
}
