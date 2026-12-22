/**
 * Boards and position keys for the master games file, shared by its builder
 * (scripts/build-master-openings.mjs) and its reader. No imports, so Node can run it as it is.
 *
 * A board is 90 numbers, square = rank * 9 + file with rank 0 Red's home: 0 empty, 1-7 Red's
 * R N B A K C P, 8-14 Black's. A position and its mirror image are one entry.
 */
export type OpeningBoard = Uint8Array;

export const OPENING_PIECES = '.RNBAKCPrnbakcp';
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';

export function openingBoard(placement = START): OpeningBoard {
    const board = new Uint8Array(90);
    placement.split('/').forEach((row, index) => {
        let file = 0;
        for (const char of row) {
            if (char >= '1' && char <= '9') file += Number(char);
            else board[(9 - index) * 9 + file++] = OPENING_PIECES.indexOf(char);
        }
    });
    return board;
}

export const mirrorSquare = (square: number): number => square + 8 - 2 * (square % 9);

export function mirrorBoard(board: OpeningBoard): OpeningBoard {
    return board.map((_, square) => board[mirrorSquare(square)]);
}

export function playOnBoard(board: OpeningBoard, from: number, to: number): OpeningBoard {
    const next = board.slice();
    next[to] = next[from];
    next[from] = 0;
    return next;
}

/** Two 26-bit random numbers per piece and square, from a fixed seed: the file depends on them. */
const [HIGH, LOW] = (() => {
    let state = 0x2f6e2b1;
    const next = () => {
        state = (state + 0x6d2b79f5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return (mixed ^ (mixed >>> 14)) >>> 6;
    };
    const table = () => Int32Array.from({ length: 15 * 90 }, next);
    return [table(), table()];
})();

/** The four halves of a position's key and its mirror image's; `toggle` puts a piece on a square or takes it off. */
export interface OpeningKeys { high: number; low: number; mirrorHigh: number; mirrorLow: number }

export function togglePiece(keys: OpeningKeys, piece: number, square: number): void {
    const at = piece * 90 + square;
    const mirrored = piece * 90 + mirrorSquare(square);
    keys.high ^= HIGH[at];
    keys.low ^= LOW[at];
    keys.mirrorHigh ^= HIGH[mirrored];
    keys.mirrorLow ^= LOW[mirrored];
}

export function boardKeys(board: OpeningBoard): OpeningKeys {
    const keys = { high: 0, low: 0, mirrorHigh: 0, mirrorLow: 0 };
    board.forEach((piece, square) => { if (piece) togglePiece(keys, piece, square); });
    return keys;
}

/** The entry's key, and whether the board has to be mirrored to match it. `side` is 0 for Red to move. */
export function entryKey(keys: OpeningKeys, side: number): { key: number; mirrored: boolean; symmetric: boolean } {
    const plain = keys.high * 2 ** 26 + keys.low;
    const mirror = keys.mirrorHigh * 2 ** 26 + keys.mirrorLow;
    // Negative for Black to move; a key is never 0.
    return { key: Math.min(plain, mirror) * (side ? -1 : 1), mirrored: mirror < plain, symmetric: mirror === plain };
}

export const canonicalKey = (board: OpeningBoard, side: number) => entryKey(boardKeys(board), side);
