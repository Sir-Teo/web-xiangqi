import { describe, expect, it } from 'vitest';
import { CLASSIC_ENDGAMES } from './classicEndgames';
import { describeFenProblem } from './positionSetup';
import { hasAnyLegalMove, isInCheck, parseFenBoard } from './xiangqi';

describe('classic endgames', () => {
    it('has unique ids and Red to move in every position', () => {
        const ids = CLASSIC_ENDGAMES.map((endgame) => endgame.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const endgame of CLASSIC_ENDGAMES) expect(endgame.fen.split(' ')[1], endgame.id).toBe('w');
    });

    it('starts every ending from a legal, unfinished position', () => {
        for (const endgame of CLASSIC_ENDGAMES) {
            expect(describeFenProblem(endgame.fen), endgame.id).toBeNull();
            const board = parseFenBoard(endgame.fen);
            expect(isInCheck(board, 'b'), `${endgame.id}: Black is not already in check`).toBe(false);
            expect(hasAnyLegalMove(board, 'w'), endgame.id).toBe(true);
        }
    });

    it('names each ending in both languages and says what it teaches', () => {
        for (const endgame of CLASSIC_ENDGAMES) {
            expect(endgame.chinese, endgame.id).toMatch(/^[一-鿿]+$/);
            expect(endgame.name.length, endgame.id).toBeGreaterThan(5);
            expect(endgame.lesson, endgame.id).toMatch(/\.$/);
        }
    });
});
