import { describe, expect, it } from 'vitest';
import { parseBestMoveUci, parsePvUciMoves } from '../utils/engineSession';

describe('reading a bestmove line', () => {
    it('takes the move', () => {
        expect(parseBestMoveUci('bestmove h2e2')).toBe('h2e2');
    });

    it('ignores the ponder move that usually follows it', () => {
        // Taking the ponder move would have the opponent play the reply it expected from you.
        expect(parseBestMoveUci('bestmove h2e2 ponder h9g7')).toBe('h2e2');
    });

    it('lowercases what it returns, because the rest of the app compares strings', () => {
        expect(parseBestMoveUci('bestmove H2E2')).toBe('h2e2');
    });

    it('returns nothing when the engine has no move to give', () => {
        // Mate or stalemate: the contract is an empty string.
        expect(parseBestMoveUci('bestmove (none)')).toBe('');
        expect(parseBestMoveUci('bestmove none')).toBe('');
        expect(parseBestMoveUci('bestmove 0000')).toBe('');
    });

    it('refuses a line that only mentions a move', () => {
        // Reading an `info` line as a bestmove would move on an unfinished search.
        expect(parseBestMoveUci('info depth 8 pv h2e2 h9g7')).toBe('');
        expect(parseBestMoveUci('  bestmove h2e2  ')).toBe('h2e2');
    });

    it('refuses a line that merely contains the word bestmove', () => {
        // `info string` is free-form; the pattern must be anchored to the line start.
        expect(parseBestMoveUci('info string bestmove h2e2 was refuted')).toBe('');
        expect(parseBestMoveUci('# bestmove h2e2')).toBe('');
    });

    it('refuses a coordinate that is not on this board', () => {
        // Files a-i and ranks 0-9 only.
        expect(parseBestMoveUci('bestmove j2e2')).toBe('');
        expect(parseBestMoveUci('bestmove h2e10')).toBe('');
    });

    it('survives nothing at all', () => {
        expect(parseBestMoveUci('')).toBe('');
        expect(parseBestMoveUci(undefined as never)).toBe('');
    });
});

describe('reading a pv line', () => {
    it('takes the whole continuation', () => {
        expect(parsePvUciMoves('h2e2 h9g7 h0g2')).toEqual(['h2e2', 'h9g7', 'h0g2']);
    });

    it('stops at the first thing that is not a move', () => {
        // The pv ends at the first non-move token; skipping it would splice two unrelated halves.
        expect(parsePvUciMoves('h2e2 h9g7 string h0g2')).toEqual(['h2e2', 'h9g7']);
    });

    it('lowercases every move, not only the first', () => {
        expect(parsePvUciMoves('H2E2 h9G7')).toEqual(['h2e2', 'h9g7']);
    });

    it('is unbothered by the spacing an engine actually uses', () => {
        expect(parsePvUciMoves('  h2e2\th9g7  ')).toEqual(['h2e2', 'h9g7']);
    });

    it('returns nothing for a pv that holds no moves', () => {
        expect(parsePvUciMoves('')).toEqual([]);
        expect(parsePvUciMoves('   ')).toEqual([]);
        expect(parsePvUciMoves('(none)')).toEqual([]);
    });
});
