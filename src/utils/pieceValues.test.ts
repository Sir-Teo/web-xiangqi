import { describe, expect, it } from 'vitest';
import { parseStaticEval, pieceValueCommands, pieceValueOf, readPieceValues, USUAL_PIECE_VALUES } from './pieceValues';
import { START_POSITION_FEN } from './xiangqi';

const line = (score: string) => `Final evaluation       ${score} (white side) [with scaled NNUE, ...]`;

describe('what the engine is asked for piece values', () => {
    it('is the position and one more for each piece but the kings', () => {
        const commands = pieceValueCommands(START_POSITION_FEN)!;
        expect(commands.base).toBe('position fen rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1');
        expect(commands.removals).toHaveLength(30);
        expect(commands.removals.find(({ file, rank }) => file === 7 && rank === 2)).toEqual({ file: 7, rank: 2, piece: 'C',
            command: 'position fen rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C7/9/RNBAKABNR w - - 0 1' });
    });

    it('never holds a position with a king open to capture, on which the engine exits', () => {
        // The e3 pawn alone keeps the kings apart; the e8 advisor blocks nothing.
        const commands = pieceValueCommands('4k4/3a5/9/9/9/9/4P4/9/9/4K4 b - - 0 1')!;
        expect(commands.removals.map(({ piece, command }) => [piece, command !== null])).toEqual([['P', false], ['a', true]]);
        // Black to move, and the pawn on e5 stands between Black's rook and Red's king.
        const pinned = pieceValueCommands('3k5/9/4r4/9/4P4/9/9/9/9/4K4 b - - 0 1')!;
        expect(pinned.removals.find(({ piece }) => piece === 'P')?.command).toBeNull();
    });

    it('is nothing in check, with the kings facing, or for text that is no position', () => {
        expect(pieceValueCommands('4k4/9/4R4/9/9/9/9/9/9/3K5 b - - 0 1')).toBeNull();
        expect(pieceValueCommands('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1')).toBeNull();
        expect(pieceValueCommands('')).toBeNull();
        expect(pieceValueCommands('nonsense w')).toBeNull();
    });
});

describe('reading the answers', () => {
    it('takes Red-positive pawns, and nothing in check', () => {
        expect(parseStaticEval(line('+0.35'))).toBe(0.35);
        expect(parseStaticEval(line('-12.50'))).toBe(-12.5);
        expect(parseStaticEval('Final evaluation: none (in check)')).toBeNull();
        expect(parseStaticEval(null)).toBeNull();
    });

    it('is what the owner would lose, for either side', () => {
        const removal = { file: 0, rank: 0, command: 'x' };
        expect(pieceValueOf({ ...removal, piece: 'R' }, 0.5, -5.3)).toMatchObject({ value: 5.8, standing: 'usual' });
        expect(pieceValueOf({ ...removal, piece: 'r' }, 0.5, 8.1)).toMatchObject({ value: 7.6, standing: 'strong' });
        expect(pieceValueOf({ ...removal, piece: 'N' }, 0, -1)).toMatchObject({ value: 1, standing: 'weak' });
        expect(pieceValueOf({ ...removal, piece: 'P' }, 1, 1.4)).toMatchObject({ value: -0.4, standing: 'weak' });
        expect(pieceValueOf({ ...removal, piece: 'N' }, 0, null)).toMatchObject({ value: null, standing: null });
        for (const [low, high] of Object.values(USUAL_PIECE_VALUES)) expect(low).toBeLessThan(high);
    });

    it('gives up without a reading of the position itself', async () => {
        await expect(readPieceValues(START_POSITION_FEN, async () => null)).resolves.toBeNull();
        const asked: string[] = [];
        const values = await readPieceValues(START_POSITION_FEN, async (command) => { asked.push(command); return line('+0.20'); });
        expect(asked).toHaveLength(31);
        expect(values?.every(({ value }) => value === 0)).toBe(true);
    });
});
