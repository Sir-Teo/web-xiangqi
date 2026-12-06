import { describe, expect, it } from 'vitest';
import { formatMoveInStyle, parseMoveInNotation } from './xiangqiNotation';
import {
    START_FEN,
    cloneBoardState,
    legalMovesFrom,
    otherSide,
    parseFenBoard,
    pieceSide,
    squareToUci,
    validateMoveStr,
    type BoardState,
    type Side,
} from './xiangqi';

/**
 * Notation round trip and distinctness over positions reached by random play.
 * Both only catch collisions; injective-but-wrong output (front/rear swapped, an
 * unneeded file number) needs the expected-string tests in xiangqiNotation.test.ts.
 */
function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function everyLegalMove(board: BoardState, side: Side): string[] {
    const moves: string[] = [];
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            if (pieceSide(board[rank][file]) !== side) continue;
            for (const target of legalMovesFrom(board, file, rank, side)) {
                moves.push(squareToUci(file, rank) + squareToUci(target.file, target.rank));
            }
        }
    }
    return moves;
}

/** Some walks start from rare shapes (two stacked files) that random play from the opening does not reach. */
const STARTS: Array<[string, string]> = [
    ['the opening', START_FEN],
    ['stacked chariots and cannons', '3ak4/4a4/9/9/9/9/R3C4/R3C4/9/3AKA3'],
    ['soldiers three deep on two files', '3ak4/4a4/9/P3P4/P3P4/P3P4/9/9/9/3AKA3'],
    // Same piece exactly two deep on two files: the only shape that exercises the file-number-beside-a-marker rule.
    ['soldiers two deep on two files', '4k4/9/9/9/9/9/P3P4/9/9/P3P3K'],
    // Decides whether a second stack, or merely a second piece, forces the file number.
    ['a stack beside a lone soldier', '4k4/9/9/9/9/4P2P1/4P4/9/9/4K4'],
];

function playOut(seed: number, plies: number, fen = START_FEN): { board: BoardState; side: Side } {
    const random = mulberry32(seed);
    let board = parseFenBoard(fen);
    let side: Side = 'w';
    for (let ply = 0; ply < plies; ply += 1) {
        const legal = everyLegalMove(board, side);
        if (!legal.length) break;
        const uci = legal[Math.floor(random() * legal.length)];
        const checked = validateMoveStr(uci, board, side);
        if (!checked.ok || !checked.mv) break;
        const next = cloneBoardState(board);
        const { fromFile, fromRank, toFile, toRank } = checked.mv;
        next[toRank][toFile] = next[fromRank][fromFile];
        next[fromRank][fromFile] = '';
        board = next;
        side = otherSide(side);
    }
    return { board, side };
}

const POSITIONS = STARTS.flatMap(([from, fen]) =>
    (fen === START_FEN ? [4, 11, 25, 40, 60, 90, 140] : [0, 2, 5, 9, 14]).flatMap(
        (plies) => [1, 2, 3].map((seed) => ({ from, fen, plies, seed })),
    ),
);

describe('notation over positions reached by playing', () => {
    it.each(POSITIONS)('names every legal move exactly once: $from, $plies plies, seed $seed', ({ fen, plies, seed }) => {
        const { board, side } = playOut(seed, plies, fen);
        const moves = everyLegalMove(board, side);
        expect(moves.length).toBeGreaterThan(0);

        for (const style of ['wxf', 'chinese'] as const) {
            const seen = new Map<string, string>();
            for (const uci of moves) {
                const text = formatMoveInStyle(board, uci, style);
                expect(text, `${style} produced nothing for ${uci}`).toBeTruthy();
                const clash = seen.get(text);
                expect(clash, `${style}: ${clash} and ${uci} both write ${text}`).toBeUndefined();
                seen.set(text, uci);
            }
        }
    });

    it.each(POSITIONS)('reads back everything it writes: $from, $plies plies, seed $seed', ({ fen, plies, seed }) => {
        const { board, side } = playOut(seed, plies, fen);
        for (const uci of everyLegalMove(board, side)) {
            for (const style of ['wxf', 'chinese'] as const) {
                const text = formatMoveInStyle(board, uci, style);
                expect(parseMoveInNotation(board, side, text), `${style} ${text}`).toBe(uci);
            }
        }
    });
});
