import { describe, expect, it } from 'vitest';
import { fileReviewMistakes } from './mistakeFiling';
import type { ReviewKeyMoment } from './review';

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';
const moment = (nodeId: string, side: 'red' | 'black', bestMove: string | undefined, quality: ReviewKeyMoment['quality'] = 'blunder') =>
    ({ nodeId, side, bestMove, playedMove: 'a0a1', quality, evalBefore: 0, ply: 3 }) as ReviewKeyMoment;
const summary = { keyMoments: [
    moment('w', 'red', 'h2e2'), moment('b', 'black', 'h7e7'), moment('w', 'red', 'b2e2', 'inaccuracy'),
    moment('w', 'red', undefined), moment('gone', 'red', 'h0g2'),
] };
const fenBefore = (nodeId: string) => nodeId === 'gone' ? null : `${START} ${nodeId}`;
const file = (cards: Parameters<typeof fileReviewMistakes>[0], side: 'red' | 'black' | 'none') =>
    fileReviewMistakes(cards, summary, side, fenBefore, (ply) => `ply ${ply}`, 100);

describe('fileReviewMistakes', () => {
    it("saves only the reader's own mistakes and blunders", () => {
        expect(file([], 'red')).toMatchObject([{ side: 'red', bestMove: 'h2e2', source: 'ply 3', box: 1, dueAt: 100 }]);
        expect(file([], 'black')).toMatchObject([{ side: 'black', bestMove: 'h7e7' }]);
        expect(file([], 'none')).toEqual([]);
    });
    it('takes the other side back out when the answer changes, unless practised', () => {
        const red = file([], 'red');
        expect(file(red, 'black').map((card) => card.side)).toEqual(['black']);
        expect(file([{ ...red[0], reps: 1 }], 'black').map((card) => card.side)).toEqual(['red', 'black']);
    });
});
