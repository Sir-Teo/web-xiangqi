import { describe, expect, it } from 'vitest';
import { resolveReviewPolicy } from './analysisProfile';
import {
    legalMovesForFen,
    recordReviewSearch,
    reviewEngineSummaryForPolicy,
    reviewSearchWasCapped,
    startReviewController,
    takeNextReviewSearch,
} from './reviewRun';
import { START_POSITION_FEN } from './xiangqi';

const policy = resolveReviewPolicy({ tier: 'mid' });
const AFTER_CENTRAL_CANNON = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 1 1';
const line = (moves: string[], depth = policy.base.depth) => [{ moves, depth: String(depth), multipv: 0 }];

describe('the order a review searches in', () => {
    it('starts at the root and counts one search per position', () => {
        const controller = startReviewController(['root', 'n1', 'n2']);
        expect(controller.total).toBe(3);
        expect(takeNextReviewSearch(controller, policy)).toEqual({ nodeId: 'root', phase: 'base', goCmd: policy.base.goCmd });
        expect(controller.currentNodeId).toBe('root');
    });

    it('searches again without the engine move when it was the move played', () => {
        const controller = startReviewController(['root', 'n1']);
        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'base', nodeId: 'root', fen: START_POSITION_FEN, child: { nodeId: 'n1', uci: 'h2e2' },
            bestMove: 'h2e2', score: 30, lines: line(['h2e2', 'h9g7']),
        }, policy);
        expect(controller.total).toBe(3);

        const next = takeNextReviewSearch(controller, policy);
        expect(next?.nodeId).toBe('root');
        expect(next?.phase).toBe('alternative');
        const [goCmd, searchMoves] = next!.goCmd.split(' searchmoves ');
        expect(goCmd).toBe(policy.alternative.goCmd);
        expect(searchMoves.split(' ')).toHaveLength(43);
        expect(searchMoves.split(' ')).not.toContain('h2e2');
        expect(takeNextReviewSearch(controller, policy)?.nodeId).toBe('n1');
    });

    it('does not search again when the move played was not the engine move', () => {
        const controller = startReviewController(['root', 'n1']);
        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'base', nodeId: 'root', fen: START_POSITION_FEN, child: { nodeId: 'n1', uci: 'b2e2' },
            bestMove: 'h2e2', score: 30, lines: line(['h2e2', 'h9g7']),
        }, policy);
        expect(controller.total).toBe(2);
        expect(controller.recommendations.get('n1')).toEqual({ bestMove: 'h2e2', bestLine: ['h2e2', 'h9g7'] });
        expect(takeNextReviewSearch(controller, policy)).toMatchObject({ nodeId: 'n1', phase: 'base' });
    });

    it('does not search again for a mover with too little left to lose for an only move', () => {
        const controller = startReviewController(['root', 'n1']);
        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'base', nodeId: 'root', fen: START_POSITION_FEN, child: { nodeId: 'n1', uci: 'h2e2' },
            bestMove: 'h2e2', score: -400, lines: line(['h2e2']),
        }, policy);
        expect(controller.total).toBe(2);
        expect(takeNextReviewSearch(controller, policy)).toMatchObject({ nodeId: 'n1', phase: 'base' });
    });

    it('stores readings Red-positive, the alternative under the move it stands in for', () => {
        const controller = startReviewController(['n1']);
        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'base', nodeId: 'n1', fen: AFTER_CENTRAL_CANNON, child: { nodeId: 'n2', uci: 'h9g7' },
            bestMove: 'h9g7', score: 25, lines: line(['h9g7']),
        }, policy);
        expect(controller.provisionalEvals.get('n1')).toBe(-25);
        expect(controller.replies.get('n1')).toEqual(['h9g7']);

        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'alternative', nodeId: 'n1', fen: AFTER_CENTRAL_CANNON, child: { nodeId: 'n2', uci: 'h9g7' },
            bestMove: 'b9c7', score: -300, lines: line(['b9c7']),
        }, policy);
        expect(controller.alternatives.get('n2')).toEqual({ score: 300 });
        // The alternative leaves the position's own reading alone.
        expect(controller.provisionalEvals.get('n1')).toBe(-25);
        expect(controller.completed).toBe(2);
        expect(takeNextReviewSearch(controller, policy)).toBeNull();
    });
});

describe('a search the safety cap stopped', () => {
    it('is one whose final exact line falls short of the depth', () => {
        expect(reviewSearchWasCapped(line(['h2e2'], 11), 14, 30)).toBe(true);
        expect(reviewSearchWasCapped(line(['h2e2'], 14), 14, 30)).toBe(false);
    });

    it('ignores bounded lines and other lines, and never counts a mate', () => {
        expect(reviewSearchWasCapped([{ moves: ['h2e2'], depth: '9', bounded: true, multipv: 0 }], 14, 30)).toBe(false);
        expect(reviewSearchWasCapped([{ moves: ['h2e2'], depth: '9', multipv: 1 }], 14, 30)).toBe(false);
        expect(reviewSearchWasCapped(line(['h2e2'], 6), 14, 30000 - 2, 'mate')).toBe(false);
    });

    it('is counted on the controller', () => {
        const controller = startReviewController(['root']);
        takeNextReviewSearch(controller, policy);
        recordReviewSearch(controller, {
            phase: 'base', nodeId: 'root', fen: START_POSITION_FEN, bestMove: 'h2e2', score: 30,
            lines: line(['h2e2'], 12),
        }, policy);
        expect([...controller.capped]).toEqual(['root']);
    });
});

describe('legal moves for the alternative search', () => {
    it('lists every move from the start position', () => {
        const moves = legalMovesForFen(START_POSITION_FEN);
        expect(moves).toHaveLength(44);
        expect(moves).toContain('h2e2');
        expect(moves).toContain('b0c2');
    });

    it('lists the side to move', () => {
        const moves = legalMovesForFen(AFTER_CENTRAL_CANNON);
        expect(moves).toContain('h9g7');
        expect(moves).not.toContain('b0c2');
    });
});

describe('what a review reports about its engine', () => {
    it('is the same on every tier but the tier', () => {
        const summaries = (['low', 'mid', 'high'] as const).map((tier) => {
            const { tier: _tier, ...rest } = reviewEngineSummaryForPolicy(resolveReviewPolicy({ tier }));
            return rest;
        });
        expect(summaries[1]).toEqual(summaries[0]);
        expect(summaries[2]).toEqual(summaries[0]);
        expect(summaries[0]).toMatchObject({ reproducible: true, threads: 1, hashMB: 16, baseDepth: policy.base.depth });
    });
});
