import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeMasterOpenings } from './masterOpenings';
import { boardToFen, parseFenBoard, START_POSITION_FEN, validateMoveStr, type BoardState, type Side } from './xiangqi';

const bytes = new Uint8Array(gunzipSync(readFileSync(join(process.cwd(), 'src/data/masterOpenings.bin.gz'))));
const book = decodeMasterOpenings(bytes);

function after(moves: string[]): { board: BoardState; side: Side } {
    let board = parseFenBoard(START_POSITION_FEN);
    let side: Side = 'w';
    for (const uci of moves) {
        const { mv } = validateMoveStr(uci, board, side);
        if (!mv) throw new Error(`illegal ${uci}`);
        const next = board.map((row) => [...row]);
        next[mv.toRank][mv.toFile] = board[mv.fromRank][mv.fromFile];
        next[mv.fromRank][mv.fromFile] = '';
        board = next;
        side = side === 'w' ? 'b' : 'w';
    }
    return { board, side };
}
const at = (moves: string[]) => { const { board, side } = after(moves); return book.lookup(board, side); };

describe('the master openings file', () => {
    it('starts with every game and the usual first moves', () => {
        const start = at([])!;
        expect(start.games).toBe(book.games);
        expect(book.games).toBeGreaterThan(100_000);
        expect([book.firstYear, book.lastYear]).toEqual([1905, 2026]);
        // The central cannon, from either side as one move.
        expect(start.moves[0].uci).toBe('h2e2');
        expect(start.moves.some(({ uci }) => uci === 'b2e2')).toBe(false);
        expect(start.moves.reduce((sum, { games }) => sum + games, 0)).toBeLessThanOrEqual(start.games);
    });

    it('gives a mirrored position the mirrored moves', () => {
        const right = at(['h2e2', 'h9g7'])!;
        const left = at(['b2e2', 'b9c7'])!;
        const mirror = (uci: string) => uci.replace(/[a-i]/g, (file) => 'ihgfedcba'['abcdefghi'.indexOf(file)]);
        expect(left.games).toBe(right.games);
        expect(left.moves.map(({ uci, ...rest }) => ({ uci: mirror(uci), ...rest }))).toEqual(right.moves);
    });

    it('finds a position by any move order, and nothing for one it does not have', () => {
        const one = at(['h2e2', 'h9g7', 'c3c4', 'i9h9'])!;
        expect(at(['c3c4', 'h9g7', 'h2e2', 'i9h9'])).toEqual(one);
        expect(at(['a0a1', 'a9a8', 'a1a0', 'a8a9', 'a0a2'])).toBeNull();
        expect(book.lookup(after([]).board, 'b')).toBeNull();
    });

    it('holds only legal moves with counts that add up', () => {
        let checked = 0;
        const queue = [after([])];
        const seen = new Set<string>();
        for (const { board, side } of queue) {
            const position = book.lookup(board, side);
            if (!position) continue;
            for (const move of position.moves) {
                const { ok, mv } = validateMoveStr(move.uci, board, side);
                expect(ok, `${boardToFen(board, side)} ${move.uci}`).toBe(true);
                expect(Math.min(move.games, move.red, move.draw, move.black)).toBeGreaterThanOrEqual(0);
                expect(move.games).toBeLessThanOrEqual(position.games);
                checked++;
                const next = board.map((row) => [...row]);
                next[mv!.toRank][mv!.toFile] = board[mv!.fromRank][mv!.fromFile];
                next[mv!.fromRank][mv!.fromFile] = '';
                const key = boardToFen(next, side === 'w' ? 'b' : 'w');
                if (queue.length < 1500 && !seen.has(key)) { seen.add(key); queue.push({ board: next, side: side === 'w' ? 'b' : 'w' }); }
            }
        }
        expect(checked).toBeGreaterThan(3000);
    });

    it('refuses a damaged file', () => {
        expect(() => decodeMasterOpenings(bytes.subarray(0, bytes.length - 9))).toThrow();
        expect(() => decodeMasterOpenings(new Uint8Array([1, 2, 3, 4, 5, 6]))).toThrow('Not a master openings file');
    });
});
