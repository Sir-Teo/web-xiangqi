import { describe, expect, it } from 'vitest';
import { MAX_REPORTED_CENTIPAWN_LOSS } from './review';
import { normalizeSavedGames } from './gameLibrary';

/** Averages saved before the per-move bound are on the old scale; a stored value must not exceed what a fresh review produces. */
function libraryWith(averageCentipawnLoss: number) {
    return ([{
        id: 'g1',
        name: 'Saved game',
        savedAt: 1_700_000_000_000,
        gameMode: 'PvP',
        moves: ['h2e2', 'h9g7'],
        result: 'red-wins',
        review: {
            summary: {
                totalMoves: 2,
                accuracy: 80,
                averageCentipawnLoss,
                redAverageCentipawnLoss: averageCentipawnLoss,
                bestCount: 1, goodCount: 1,
                inaccuracyCount: 0, mistakeCount: 0, blunderCount: 0,
                reviewedAt: 1_700_000_000_000,
                lineSignature: 'x',
                keyMoments: [],
            },
            annotations: [],
        },
    }]);
}

const summaryOf = (raw: unknown) => normalizeSavedGames(raw)[0]?.review?.summary;

describe('reading a stored average loss', () => {
    it('keeps an ordinary saved value exactly as it was', () => {
        expect(summaryOf(libraryWith(120))?.averageCentipawnLoss).toBe(120);
    });

    it('brings a pre-bound record onto the current scale', () => {
        // An old-scale average for a six-move review with one forced mate.
        expect(summaryOf(libraryWith(5017))?.averageCentipawnLoss)
            .toBe(MAX_REPORTED_CENTIPAWN_LOSS);
    });

    it('does the same for the per-side average', () => {
        expect(summaryOf(libraryWith(30000))?.redAverageCentipawnLoss)
            .toBe(MAX_REPORTED_CENTIPAWN_LOSS);
    });

    it('never lets a stored record beat what a fresh review could produce', () => {
        for (const stored of [0, 999, 1000, 1001, 5017, 30000, 100000]) {
            const value = summaryOf(libraryWith(stored))?.averageCentipawnLoss as number;
            expect(value).toBeLessThanOrEqual(MAX_REPORTED_CENTIPAWN_LOSS);
        }
    });
});
