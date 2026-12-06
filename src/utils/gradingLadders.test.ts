import { describe, expect, it } from 'vitest';
import {
    REVIEW_THRESHOLDS,
    REVIEW_WIN_PERCENT_LOSS_THRESHOLDS,
    classifyMoveQuality,
    classifyMoveQualityForEval,
    getWinPercentLossForMove,
} from './review';

/**
 * `classifyMoveQualityForEval` keeps the milder of the centipawn and win-percent grades.
 * The two ladders are independent constants that cross; these pin where.
 */

/** Red to move from a level position, giving up `loss` centipawns. */
const gradeAtEquality = (loss: number) =>
    classifyMoveQualityForEval(loss, 0, -loss, 'red');

describe('what each centipawn boundary really costs in winning chances', () => {
    // Measured at equality; the win-percent ladder is set independently of these.
    const cases: Array<[keyof typeof REVIEW_THRESHOLDS, number]> = [
        ['best', 3.68],
        ['good', 8.21],
        ['inaccuracy', 15.99],
        ['mistake', 26.46],
    ];

    for (const [name, expected] of cases) {
        it(`${name}: ${REVIEW_THRESHOLDS[name]}cp costs about ${expected} win%`, () => {
            const cp = REVIEW_THRESHOLDS[name];
            expect(getWinPercentLossForMove(0, -cp, 'red')).toBeCloseTo(expected, 1);
        });
    }

    it('is stricter than the win-percent ladder at the top and looser below it', () => {
        // 40cp costs 3.68 win% against a "best" bound of 2; 180cp costs 15.99 against an "inaccuracy" bound of 20.
        expect(getWinPercentLossForMove(0, -REVIEW_THRESHOLDS.best, 'red'))
            .toBeGreaterThan(REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.best);
        expect(getWinPercentLossForMove(0, -REVIEW_THRESHOLDS.inaccuracy, 'red'))
            .toBeLessThan(REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.inaccuracy);
    });
});

describe('the centipawn ladder is inclusive at every step', () => {
    /** Only exact boundary values can tell `<=` from `<`. */
    it('puts a delta equal to a threshold in the milder band', () => {
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.best)).toBe('best');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.good)).toBe('good');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.inaccuracy)).toBe('inaccuracy');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.mistake)).toBe('mistake');
    });

    it('puts one past a threshold in the next band up', () => {
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.best + 1)).toBe('good');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.good + 1)).toBe('inaccuracy');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.inaccuracy + 1)).toBe('mistake');
        expect(classifyMoveQuality(REVIEW_THRESHOLDS.mistake + 1)).toBe('blunder');
    });
});

describe('where the disagreement changes a grade', () => {
    it('grades a 190cp loss at equality below its own centipawn ladder', () => {
        // Past 180cp is a centipawn mistake, but the milder win-percent grade wins.
        expect(classifyMoveQuality(190)).toBe('mistake');
        expect(gradeAtEquality(190)).toBe('inaccuracy');
    });

    it('does the same at 200cp', () => {
        expect(classifyMoveQuality(200)).toBe('mistake');
        expect(gradeAtEquality(200)).toBe('inaccuracy');
    });

    it('leaves the top of the ladder alone, where centipawns are the milder read', () => {
        // Here the win-percent ladder is the stricter one, so it never bites.
        expect(gradeAtEquality(30)).toBe('best');
        expect(gradeAtEquality(80)).toBe('good');
    });

    it('still agrees at the extremes', () => {
        expect(gradeAtEquality(0)).toBe('best');
        expect(gradeAtEquality(2000)).toBe('blunder');
    });
});
