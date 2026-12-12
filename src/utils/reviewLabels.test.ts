import { describe, expect, it } from 'vitest';
import { type ReviewTreeNodeLike } from './review';
import { computeReviewArtifacts } from './reviewArtifacts';
import { formatReviewLabel, isReviewMoveLabel, type MoverReading } from './reviewLabels';
import {
    REVIEW_LABEL_THRESHOLDS,
    classifyReviewLabel,
    qualityWithLabel,
    reviewStanding,
    standingDrop,
} from './reviewLabelRules';
import { describeReviewLabel } from './reviewText';

const reading = (winPercent: number): MoverReading => ({ winPercent });
const mateFor = (winner: 'mover' | 'opponent', moves: number): MoverReading => ({
    winPercent: winner === 'mover' ? 100 : 0,
    mate: { winner, moves },
});

describe('standing', () => {
    it('cuts the winning chances at the documented thresholds', () => {
        const { winning, better } = REVIEW_LABEL_THRESHOLDS;
        expect(reviewStanding(reading(winning))).toBe('winning');
        expect(reviewStanding(reading(winning - 0.1))).toBe('better');
        expect(reviewStanding(reading(better))).toBe('better');
        expect(reviewStanding(reading(better - 0.1))).toBe('level');
        expect(reviewStanding(reading(50))).toBe('level');
        expect(reviewStanding(reading(100 - better))).toBe('worse');
        expect(reviewStanding(reading(100 - winning))).toBe('losing');
    });

    it('reads a forced mate by its winner, at any distance', () => {
        expect(reviewStanding({ winPercent: 60, mate: { winner: 'mover', moves: 12 } })).toBe('winning');
        expect(reviewStanding({ winPercent: 40, mate: { winner: 'opponent', moves: 12 } })).toBe('losing');
    });

    it('counts the steps a reading fell', () => {
        expect(standingDrop('winning', 'level')).toBe(2);
        expect(standingDrop('level', 'level')).toBe(0);
        expect(standingDrop('worse', 'better')).toBe(-2);
    });
});

describe('only move', () => {
    const facts = {
        quality: 'best' as const,
        before: reading(55),
        after: reading(54),
        playedBest: true,
    };

    it('marks the engine move when every other move drops a standing and the gap', () => {
        expect(classifyReviewLabel({ ...facts, alternative: reading(20) })).toBe('only-move');
    });

    it('needs both the standing and the gap', () => {
        // Level to worse, but only 15 points apart.
        expect(classifyReviewLabel({ ...facts, before: reading(40), after: reading(40), alternative: reading(25) })).toBeUndefined();
        // 25 points apart, but winning either way.
        expect(classifyReviewLabel({ ...facts, before: reading(99), after: reading(99), alternative: reading(91) })).toBeUndefined();
        // Exactly the gap is not more than it.
        const gap = REVIEW_LABEL_THRESHOLDS.onlyMoveGap;
        expect(classifyReviewLabel({ ...facts, alternative: reading(55 - gap) })).toBeUndefined();
    });

    it('is only for the engine move, graded well, with an alternative searched', () => {
        expect(classifyReviewLabel({ ...facts })).toBeUndefined();
        expect(classifyReviewLabel({ ...facts, playedBest: false, alternative: reading(20) })).toBeUndefined();
        expect(classifyReviewLabel({ ...facts, quality: 'inaccuracy', alternative: reading(20) })).toBeUndefined();
    });

    it('counts walking into a mate as dropping to lost', () => {
        expect(classifyReviewLabel({ ...facts, alternative: mateFor('opponent', 6) })).toBe('only-move');
    });
});

describe('missed win', () => {
    it('marks a mistake or blunder that lets a winning position go', () => {
        expect(classifyReviewLabel({ quality: 'blunder', before: reading(95), after: reading(60), playedBest: false })).toBe('missed-win');
        expect(classifyReviewLabel({ quality: 'mistake', before: mateFor('mover', 4), after: reading(85), playedBest: false })).toBe('missed-win');
    });

    it('is not a missed win while the position stays winning or was never won', () => {
        expect(classifyReviewLabel({ quality: 'mistake', before: mateFor('mover', 4), after: reading(92), playedBest: false })).toBeUndefined();
        expect(classifyReviewLabel({ quality: 'blunder', before: reading(80), after: reading(20), playedBest: false })).toBeUndefined();
    });

    it('needs a real error, not an inaccuracy', () => {
        expect(classifyReviewLabel({ quality: 'inaccuracy', before: reading(91), after: reading(88), playedBest: false })).toBeUndefined();
    });
});

describe('slower mate', () => {
    it('marks a move that keeps the mate but does not bring it closer', () => {
        expect(classifyReviewLabel({ quality: 'best', before: mateFor('mover', 3), after: mateFor('mover', 3), playedBest: false })).toBe('slower-mate');
        expect(classifyReviewLabel({ quality: 'best', before: mateFor('mover', 3), after: mateFor('mover', 5), playedBest: false })).toBe('slower-mate');
    });

    it('is not slower when the mate comes one move closer, or when it is the engine move', () => {
        expect(classifyReviewLabel({ quality: 'best', before: mateFor('mover', 3), after: mateFor('mover', 2), playedBest: false })).toBeUndefined();
        expect(classifyReviewLabel({ quality: 'best', before: mateFor('mover', 3), after: mateFor('mover', 3), playedBest: true })).toBeUndefined();
    });

    it('is graded good, never an error', () => {
        expect(qualityWithLabel('best', 'slower-mate')).toBe('good');
        expect(qualityWithLabel('good', 'slower-mate')).toBe('good');
        expect(qualityWithLabel('best', 'only-move')).toBe('best');
        expect(qualityWithLabel('blunder', 'missed-win')).toBe('blunder');
    });
});

describe('label text', () => {
    it('names each label and says what it means', () => {
        expect(formatReviewLabel('only-move')).toBe('Only move');
        expect(formatReviewLabel('missed-win')).toBe('Missed win');
        expect(formatReviewLabel('slower-mate')).toBe('Slower mate');
        expect(describeReviewLabel('slower-mate')).toMatch(/Not an error/);
        expect(describeReviewLabel('only-move')).toContain(String(REVIEW_LABEL_THRESHOLDS.onlyMoveGap));
    });

    it('recognises only the labels it knows', () => {
        expect(isReviewMoveLabel('only-move')).toBe(true);
        expect(isReviewMoveLabel('brilliant')).toBe(false);
        expect(isReviewMoveLabel(7)).toBe(false);
    });
});

describe('labels in a review', () => {
    /** Red then Black from `root`, each record carrying its own eval and the engine move. */
    function line(moves: Array<{ uci: string; best: string; evalScore: number; kind?: 'mate' }>) {
        const nodes: Record<string, ReviewTreeNodeLike> = { root: { parentId: null } };
        const ids: string[] = [];
        moves.forEach((move, index) => {
            const id = `n${index}`;
            ids.push(id);
            nodes[id] = {
                parentId: index === 0 ? 'root' : `n${index - 1}`,
                record: {
                    uci: move.uci,
                    piece: index % 2 === 0 ? 'R' : 'r',
                    ply: index + 1,
                    evalScore: move.evalScore,
                    bestMove: move.best,
                    ...(move.kind ? { evalScoreKind: move.kind } : {}),
                },
            };
        });
        return { nodes, ids };
    }

    it('labels the only move from the alternative search and counts it', () => {
        const { nodes, ids } = line([
            { uci: 'h2e2', best: 'h2e2', evalScore: 40 },
            { uci: 'h9g7', best: 'h9g7', evalScore: 35 },
        ]);
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, { root: 50 }, 1, undefined, undefined, {
            alternatives: new Map([['n0', { score: -400 }], ['n1', { score: 30 }]]),
        });
        expect(annotations[0].reviewLabel).toBe('only-move');
        expect(annotations[0].quality).toBe('best');
        expect(annotations[0].reviewNote).toMatch(/^Only move/);
        expect(annotations[1].reviewLabel).toBeUndefined();
        expect(summary.labelCounts).toEqual({ 'only-move': 1 });
    });

    it('marks a missed win on the key moment', () => {
        const { nodes, ids } = line([{ uci: 'h2e2', best: 'b2e2', evalScore: 100 }]);
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, { root: 800 }, 1);
        expect(annotations[0].quality).toBe('blunder');
        expect(annotations[0].reviewLabel).toBe('missed-win');
        expect(summary.keyMoments[0].label).toBe('missed-win');
    });

    it('grades a slower mate good and keeps it out of the key moments', () => {
        const { nodes, ids } = line([{ uci: 'h2e2', best: 'b2e2', evalScore: 30000 - 3, kind: 'mate' }]);
        const { summary, annotations } = computeReviewArtifacts(
            ids, nodes, { root: 30000 - 3 }, 1, undefined, new Map([['root', 'mate']]),
        );
        expect(annotations[0].reviewLabel).toBe('slower-mate');
        expect(annotations[0].quality).toBe('good');
        expect(annotations[0].reviewNote).toMatch(/Not an error/);
        expect(summary.keyMoments).toHaveLength(0);
        expect(summary.goodCount).toBe(1);
    });
});
