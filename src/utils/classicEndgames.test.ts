import { describe, expect, it } from 'vitest';
import { CLASSIC_ENDGAMES, ENDGAME_LEVELS } from './classicEndgames';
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

    it('lists the levels in order, each with wins and draws', () => {
        const order = CLASSIC_ENDGAMES.map((endgame) => ENDGAME_LEVELS.indexOf(endgame.level));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        for (const level of ENDGAME_LEVELS) {
            const goals = CLASSIC_ENDGAMES.filter((endgame) => endgame.level === level).map((endgame) => endgame.goal);
            expect(new Set(goals), level).toEqual(new Set(['win', 'draw']));
        }
    });

    it('shows each position and each name once', () => {
        for (const field of ['fen', 'name', 'chinese'] as const) {
            expect(new Set(CLASSIC_ENDGAMES.map((endgame) => endgame[field])).size, field).toBe(CLASSIC_ENDGAMES.length);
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
