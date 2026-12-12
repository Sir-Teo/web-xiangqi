import { describe, expect, it } from 'vitest';
import { phoneMoveStripEntries } from './phoneMoveStrip';
import { START_POSITION_FEN, cloneBoardState, parseFenBoard, parseMove, type BoardState } from './xiangqi';

function line(moves: string[], fen = START_POSITION_FEN) {
    let board: BoardState = parseFenBoard(fen);
    return moves.map((uci, index) => {
        const move = parseMove(uci)!;
        const next = cloneBoardState(board);
        const piece = next[move.fromRank][move.fromFile];
        const captured = next[move.toRank][move.toFile];
        next[move.toRank][move.toFile] = piece;
        next[move.fromRank][move.fromFile] = '';
        board = next;
        return { uci, piece, captured, board: next, ply: index + 1 };
    });
}

const OPENING = line(['h2e2', 'h9g7', 'h0g2', 'i9h9']);

describe('the phone move strip', () => {
    it('numbers Red moves like a score sheet', () => {
        const entries = phoneMoveStripEntries(OPENING, START_POSITION_FEN, 'wxf', 0);
        expect(entries.map(entry => entry.kind === 'move' ? [entry.number, entry.text] : 'gap')).toEqual([
            ['1.', 'C2=5'], [null, 'H8+7'], ['2.', 'H2+3'], [null, 'R9=8'],
        ]);
        // The accessible name always carries the number.
        expect(entries[1]).toMatchObject({ fullNumber: '1...', index: 1 });
    });

    it('follows the notation setting', () => {
        const entries = phoneMoveStripEntries(OPENING.slice(0, 1), START_POSITION_FEN, 'chinese', 0);
        expect(entries[0]).toMatchObject({ text: '炮二平五' });
    });

    it('numbers a line that starts with Black', () => {
        const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 0 1';
        const entries = phoneMoveStripEntries(line(['h9g7'], fen), fen, 'wxf', 0);
        expect(entries[0]).toMatchObject({ number: '1...', text: 'H8+7' });
    });

    it('is empty with no moves', () => {
        expect(phoneMoveStripEntries([], START_POSITION_FEN, 'wxf', -1)).toEqual([]);
    });

    it('windows a long line around the focus and keeps both ends', () => {
        const shuffle = ['h0g2', 'h9g7', 'g2h0', 'g7h9'];
        const long = line(Array.from({ length: 40 }, (_, index) => shuffle[index % 4]));
        const entries = phoneMoveStripEntries(long, START_POSITION_FEN, 'wxf', 20, 10);
        const moves = entries.filter(entry => entry.kind === 'move').map(entry => entry.index);
        expect(moves[0]).toBe(0);
        expect(moves.at(-1)).toBe(39);
        expect(moves).toContain(20);
        expect(moves.length).toBeLessThanOrEqual(12);
        const gaps = entries.filter(entry => entry.kind === 'gap');
        expect(gaps).toHaveLength(2);
        // The earlier gap reveals backwards, the later one forwards, and a move after a gap is numbered.
        const [earlier, later] = gaps;
        expect(earlier).toMatchObject({ reveal: moves[1] - 1 });
        expect(later).toMatchObject({ reveal: moves.at(-2)! + 1 });
        const afterGap = entries[entries.indexOf(earlier) + 1];
        expect(afterGap.kind === 'move' && afterGap.number).toBeTruthy();
    });

    it('clamps a focus before the first move', () => {
        const long = line(['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7']);
        expect(phoneMoveStripEntries(long, START_POSITION_FEN, 'wxf', -1, 2))
            .toEqual(phoneMoveStripEntries(long, START_POSITION_FEN, 'wxf', 0, 2));
        expect(phoneMoveStripEntries(long, START_POSITION_FEN, 'wxf', 99, 2))
            .toEqual(phoneMoveStripEntries(long, START_POSITION_FEN, 'wxf', 5, 2));
    });
});
