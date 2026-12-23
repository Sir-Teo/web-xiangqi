import { describe, expect, it } from 'vitest';
import { MAX_REPORTED_CENTIPAWN_LOSS, formatReviewNoteForDisplay } from './review';
import { buildReviewNote } from './reviewArtifacts';

const note = (over: Partial<Parameters<typeof buildReviewNote>[0]> = {}) =>
    buildReviewNote({ quality: 'good', playedMove: 'h2e2', swing: 40, ...over });

/** A priority chain: whether the move was best, has a better alternative, or keeps a win changes what is said. */
describe('the note under a reviewed move', () => {
    it('says nothing about a number when the move was best', () => {
        expect(note({ quality: 'best' })).toBe('Engine-approved move.');
    });

    it('quantifies a good move without naming an alternative', () => {
        expect(note({ quality: 'good', swing: 25 })).toBe('Solid choice. Only 25cp off the best line.');
    });

    it('keeps the stronger move in the notation-aware suggestion beside the note', () => {
        const text = note({ quality: 'mistake', swing: 240, bestMove: 'b0c2' });
        expect(text).toMatch(/^Missed a stronger continuation\./);
        expect(text).toMatch(/240cp/);
        expect(text).not.toMatch(/B0|b0/);
    });

    it('scales its language with the severity', () => {
        expect(note({ quality: 'blunder', swing: 600, bestMove: 'b0c2' })).toMatch(/^Big miss\./);
        expect(note({ quality: 'mistake', swing: 240, bestMove: 'b0c2' })).toMatch(/^Missed a stronger/);
        expect(note({ quality: 'inaccuracy', swing: 90, bestMove: 'b0c2' })).toMatch(/^Not the best move\./);
    });

    it('does not name a move that is the one just played', () => {
        const text = note({ quality: 'mistake', swing: 240, bestMove: 'h2e2', playedMove: 'h2e2' });
        expect(text).toBe('Noticeable drop of 240cp.');
    });

    /** A player who threw away half a winning position has not lost, and the note should not read as if they had. */
    it('says so when the position is still won', () => {
        const named = note({
            quality: 'blunder', swing: 500, bestMove: 'b0c2', retainedDecisiveAdvantage: true,
        });
        expect(named).toMatch(/^Still winning, but/);

        const unnamed = note({ quality: 'mistake', swing: 300, retainedDecisiveAdvantage: true });
        expect(unnamed).toBe('Still winning, but evaluation dropped by 300cp.');
    });

    it('ignores that softening for a move that was not critical', () => {
        // "good" is not a critical quality, so it takes the good-move branch.
        expect(note({ quality: 'good', swing: 30, retainedDecisiveAdvantage: true }))
            .toMatch(/^Solid choice\./);
    });

    it('falls through to a plain reading when nothing else applies', () => {
        expect(note({ quality: 'inaccuracy', swing: 90 })).toBe('Evaluation slipped by 90cp.');
        expect(note({ quality: 'blunder', swing: 900 })).toBe('Major evaluation swing: 900cp.');
    });

    /** Mate is off the scale: the swing is bounded, and "+" marks the figure as a bound. */
    it('marks a bounded swing as a bound, not as a measurement', () => {
        const mate = note({ quality: 'blunder', swing: 30_000, bestMove: 'b0c2' });
        expect(mate).toMatch(new RegExp(`${MAX_REPORTED_CENTIPAWN_LOSS}\\+cp`));
        expect(mate).not.toMatch(/30000/);
    });

    it('leaves an unbounded swing unmarked', () => {
        expect(note({ quality: 'mistake', swing: 240, bestMove: 'b0c2' })).not.toMatch(/\+cp/);
    });

    it('leaves the note alone when the best move is not a coordinate', () => {
        // Only four coordinate characters may reach `new RegExp`: `(` would throw and `+` would match something else.
        const note = 'Big miss. B0→C2 was stronger by 520cp.';
        for (const bestMove of ['C2(', 'b0c2+', 'not a move', 'b0c', 'b0c2b0c2']) {
            expect(formatReviewNoteForDisplay(note, bestMove)).toBe(note);
        }
        // Control: the valid spelling of the same move still rewrites it.
        expect(formatReviewNoteForDisplay(note, 'b0c2')).not.toBe(note);
    });

    it('normalizes coordinate prose from saved reviews', () => {
        expect(formatReviewNoteForDisplay(
            'Big miss. B0→C2 was stronger by 520cp.',
            'b0c2',
        )).toBe('Big miss. The engine move was stronger by 520cp.');
        expect(formatReviewNoteForDisplay(
            'Still winning, but H0->G2 kept more of the advantage (350cp).',
            'h0g2',
        )).toBe('Still winning, but the engine line kept more of the advantage (350cp).');
    });

    it('never puts a non-number in front of the reader', () => {
        // A NaN must not reach the string as "NaNcp".
        expect(note({ quality: 'mistake', swing: Number.NaN })).toBe('Noticeable drop of 0cp.');
        expect(note({ quality: 'good', swing: Number.POSITIVE_INFINITY }))
            .toBe('Solid choice. Only 0cp off the best line.');
    });

    it('rounds rather than printing a fraction at the reader', () => {
        expect(note({ quality: 'good', swing: 24.6 })).toBe('Solid choice. Only 25cp off the best line.');
    });
});

describe('the note under a labelled move', () => {
    it('says an only move was one', () => {
        expect(note({ quality: 'best', label: 'only-move' })).toMatch(/^Only move:/);
    });

    it('says a slower mate still mates and is not an error', () => {
        expect(note({ quality: 'good', swing: 0, label: 'slower-mate' })).toMatch(/Not an error/);
    });
});
