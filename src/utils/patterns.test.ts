import { describe, expect, it } from 'vitest';
import { findPatterns } from './patterns';
import type { ReviewKeyMoment, ReviewSummary } from './review';
import type { SavedGame } from './savedGameFormat';

const MOVES = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7'];
const moment = (moveIndex: number, id: string, quality = 'blunder') =>
    ({ moveIndex, quality, bestMove: 'b0c2', why: { id, params: { best: 'b0c2' } } }) as unknown as ReviewKeyMoment;
const game = (id: string, losses: number[], overrides: Partial<SavedGame> = {}, keyMoments: ReviewKeyMoment[] = []): SavedGame => ({
    id, savedAt: 1, gameMode: 'PvP', moves: MOVES, opening: 'Central Cannon', result: 'red', metadata: { yourSide: 'red' },
    review: { summary: { keyMoments } as unknown as ReviewSummary, annotations: losses.map((winPercentLoss, moveIndex) => ({ moveIndex, winPercentLoss })) },
    ...overrides,
});

describe('findPatterns', () => {
    it("counts only the reader's own moves", () => {
        const patterns = findPatterns([game('a', [0, 60, 0, 60, 0, 60]), game('b', [60, 0, 60, 0, 60, 0], { metadata: { yourSide: 'black' } })], []);
        expect(patterns).toMatchObject({ games: 2, unknownSide: 0, overall: { accuracy: 100, moves: 6, games: 2 }, sides: { red: { games: 1 }, black: { games: 1 } } });
        expect(patterns.phases).toEqual({ opening: { accuracy: 100, moves: 6, games: 2 } });
        expect(patterns.openings).toEqual([{ name: 'Central Cannon', accuracy: 100, moves: 6, games: 2, wins: 1, losses: 1, draws: 0 }]);
    });
    it('leaves out games without a review or a known side', () => {
        const patterns = findPatterns([
            game('a', [0], { metadata: undefined }), game('b', [0], { metadata: { yourSide: 'none' } }), game('c', []), game('d', [0], { review: undefined }),
        ], []);
        expect(patterns).toMatchObject({ games: 0, unknownSide: 1, overall: null, openings: [], mistakes: [] });
        expect(findPatterns([game('a', [0], { metadata: { redPlayer: 'Me' } })], ['me']).games).toBe(1);
    });
    it('groups mistakes by kind, commonest first, with the cards that practise them', () => {
        const { mistakes } = findPatterns([
            game('b', [0, 0, 40], {}, [moment(0, 'misses-mate'), moment(2, 'loses-piece'), moment(1, 'allows-mate'), moment(4, 'loses-piece', 'mistake'), moment(4, 'x', 'inaccuracy')]),
        ], []);
        expect(mistakes.map(({ kind, count }) => [kind, count])).toEqual([['misses-mate', 1], ['loses-piece', 1]]);
        expect(mistakes[1].cardIds[0]).toMatch(/ w\|b0c2$/);
    });
    it('names the weakest phase only with enough moves behind it', () => {
        expect(findPatterns([game('a', [50, 0, 50])], []).weakestPhase).toBeNull();
        const endgame = '3k5/9/9/9/9/9/9/9/4R4/4K4 w - - 0 60';
        const shuffle = Array.from({ length: 60 }, (_, i) => ['e1e2', 'd9d8', 'e2e1', 'd8d9'][i % 4]);
        const late = game('b', shuffle.map(() => 30), { startFen: endgame, moves: shuffle, opening: undefined });
        const early = Array.from({ length: 8 }, (_, i) => game(`c${i}`, MOVES.map(() => 0)));
        expect(findPatterns([late, ...early], [])).toMatchObject({ weakestPhase: 'endgame', phases: { endgame: { moves: 30, games: 1 } } });
    });
});
