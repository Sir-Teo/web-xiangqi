import { describe, expect, it } from 'vitest';
import { rebuildSummaryFromAnnotations, reviewSideFromStartFen } from './review';
import { computeReviewArtifacts } from './reviewArtifacts';
import type { ReviewAnnotation, ReviewSummary, ReviewTreeNodeLike } from './review';

/** A stored review summary must be rebuildable from the per-move annotations saved beside it. */
function line(evals: number[], firstMover: 'red' | 'black' = 'red') {
    const nodes: Record<string, ReviewTreeNodeLike> = {};
    const ids: string[] = [];
    evals.forEach((evalScore, index) => {
        const id = `n${index}`;
        ids.push(id);
        const redMoves = (index % 2 === 0) === (firstMover === 'red');
        nodes[id] = {
            parentId: index === 0 ? null : `n${index - 1}`,
            record: { uci: 'a0a1', piece: redMoves ? 'R' : 'r', ply: index + 1, evalScore },
        };
    });
    return { nodes, ids };
}

/** Calls the same rebuild the app runs when loading a saved game. */
function rebuildFromAnnotations(annotations: ReviewAnnotation[], stored: ReviewSummary) {
    return rebuildSummaryFromAnnotations(annotations, stored);
}

describe('rebuilding a review summary from its annotations', () => {
    const cases: Array<[string, number[]]> = [
        ['an ordinary game', [0, -30, -10, -45, -20, -60]],
        ['a one-sided game', [0, -200, -180, -400, -350, -900]],
        ['a game ending in mate', [-50, -60, -40, -70, -55, 30000 - 3]],
        ['a short game', [0, -25]],
    ];

    for (const [name, evals] of cases) {
        it(`recovers the reported figures for ${name}`, () => {
            const { nodes, ids } = line(evals);
            const { summary, annotations } = computeReviewArtifacts(ids, nodes, undefined, 1);
            const rebuilt = rebuildFromAnnotations(annotations, summary);

            expect(rebuilt.totalMoves).toBe(summary.totalMoves);
            expect(rebuilt.accuracy).toBe(summary.accuracy);
            expect(rebuilt.averageCentipawnLoss).toBe(summary.averageCentipawnLoss);
            expect(rebuilt.redAccuracy).toBe(summary.redAccuracy);
            expect(rebuilt.blackAccuracy).toBe(summary.blackAccuracy);
            expect(rebuilt.bestCount).toBe(summary.bestCount);
            expect(rebuilt.blunderCount).toBe(summary.blunderCount);
        });
    }

    it('cannot recover the fields that are not derived, which must stay stored', () => {
        // reviewedAt and the engine description are facts about the run, so storing them is correct.
        const { nodes, ids } = line([0, -30, -10]);
        const { summary } = computeReviewArtifacts(ids, nodes, undefined, 1, {
            tier: 'mid', baseDepth: 12, baseMoveTimeMs: 200,
        });
        expect(summary.reviewedAt).toBe(1);
        expect(summary.engine?.tier).toBe('mid');
        expect(summary.engine?.baseDepth).toBe(12);
    });
});

describe('a stored summary computed on an older scale', () => {
    /** A summary saved before a scoring change is replaced, so it does not sort beside current ones. */
    it('is replaced by one the current code would produce', () => {
        const { nodes, ids } = line([0, -30, -10, -45, -20, -60]);
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, undefined, 1);

        const stale: ReviewSummary = { ...summary, accuracy: 42, redAccuracy: 41, blackAccuracy: 43 };
        const rebuilt = rebuildSummaryFromAnnotations(annotations, stale);

        expect(rebuilt.accuracy).toBe(summary.accuracy);
        expect(rebuilt.redAccuracy).toBe(summary.redAccuracy);
        expect(rebuilt.blackAccuracy).toBe(summary.blackAccuracy);
    });

    it('keeps the facts about the run, which are not derivable', () => {
        const { nodes, ids } = line([0, -30, -10]);
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, undefined, 4242, {
            tier: 'high', baseDepth: 16, baseMoveTimeMs: 500,
        });

        const rebuilt = rebuildSummaryFromAnnotations(annotations, summary);
        expect(rebuilt.reviewedAt).toBe(4242);
        expect(rebuilt.engine?.baseDepth).toBe(16);
        expect(rebuilt.lineSignature).toBe(summary.lineSignature);
    });

    /** Annotations carry no piece, so the rebuild must be told who moved first. */
    it('attributes each side its own moves in a game Black began', () => {
        const evals = [0, -30, -10, -180, -20, -60];
        const { nodes, ids } = line(evals, 'black');
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, undefined, 1);
        // The fixture only means something if the two sides differ.
        expect(summary.redAccuracy).not.toBe(summary.blackAccuracy);

        const rebuilt = rebuildSummaryFromAnnotations(annotations, summary, 'black');
        expect(rebuilt.redAccuracy).toBe(summary.redAccuracy);
        expect(rebuilt.blackAccuracy).toBe(summary.blackAccuracy);
        expect(rebuilt.redAverageCentipawnLoss).toBe(summary.redAverageCentipawnLoss);
        expect(rebuilt.blackAverageCentipawnLoss).toBe(summary.blackAverageCentipawnLoss);

        // Assuming Red moved first swaps the figures.
        const assumedRed = rebuildSummaryFromAnnotations(annotations, summary);
        expect(assumedRed.redAccuracy).toBe(summary.blackAccuracy);
        expect(assumedRed.blackAccuracy).toBe(summary.redAccuracy);
    });

    it('reads the first mover off the start position', () => {
        expect(reviewSideFromStartFen(undefined)).toBe('red');
        expect(reviewSideFromStartFen('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1')).toBe('red');
        expect(reviewSideFromStartFen('4k4/9/9/9/9/9/9/9/9/4K4 b - - 0 12')).toBe('black');
    });

    it('leaves a summary alone when an annotation is missing its evidence', () => {
        const { nodes, ids } = line([0, -30, -10]);
        const { summary, annotations } = computeReviewArtifacts(ids, nodes, undefined, 1);

        const incomplete = annotations.map((annotation, index) =>
            index === 1 ? { ...annotation, winPercentLoss: undefined } : annotation);
        expect(rebuildSummaryFromAnnotations(incomplete, summary)).toBe(summary);
    });
});

describe('a game that does not start level', () => {
    /** A game from a set-up position: the root has no move, so its reading arrives as an override. */
    function fromSetup(rootEval: number, evals: number[], firstMover: 'red' | 'black') {
        const nodes: Record<string, ReviewTreeNodeLike> = { root: { parentId: null } };
        const ids: string[] = [];
        evals.forEach((evalScore, index) => {
            const id = `n${index}`;
            ids.push(id);
            const redMoves = (index % 2 === 0) === (firstMover === 'red');
            nodes[id] = {
                parentId: index === 0 ? 'root' : `n${index - 1}`,
                record: { uci: 'a0a1', piece: redMoves ? 'R' : 'r', ply: index + 1, evalScore },
            };
        });
        return computeReviewArtifacts(ids, nodes, { root: rootEval }, 1);
    }

    // Black to move and far ahead; Black throws much of it away, then steadies.
    const ROOT = -900;
    const EVALS = [-300, -290, -310, -305, -350, -340, -370, -350];

    it('keeps the start position reading with the summary', () => {
        expect(fromSetup(ROOT, EVALS, 'black').summary.rootEval).toBe(ROOT);
    });

    it('rebuilds to the same accuracy it was reviewed at', () => {
        const { summary, annotations } = fromSetup(ROOT, EVALS, 'black');
        const rebuilt = rebuildSummaryFromAnnotations(annotations, summary, 'black');
        expect(rebuilt.accuracy).toBe(summary.accuracy);
        expect(rebuilt.redAccuracy).toBe(summary.redAccuracy);
        expect(rebuilt.blackAccuracy).toBe(summary.blackAccuracy);
    });

    it('drifted when the rebuild assumed the game started level', () => {
        // What the rebuild did before the root reading was stored: start the series at 0.
        const { summary, annotations } = fromSetup(ROOT, EVALS, 'black');
        const { rootEval: _rootEval, ...unseeded } = summary;
        const drifted = rebuildSummaryFromAnnotations(annotations, { ...unseeded, keyMoments: [] }, 'black');
        expect(drifted.accuracy).not.toBe(summary.accuracy);
    });

    it('reads an older snapshot’s start off a key moment on the first move', () => {
        const { summary, annotations } = fromSetup(ROOT, EVALS, 'black');
        expect(summary.keyMoments.some((moment) => moment.moveIndex === 0)).toBe(true);
        const { rootEval: _rootEval, ...older } = summary;
        const rebuilt = rebuildSummaryFromAnnotations(annotations, older, 'black');
        expect(rebuilt.accuracy).toBe(summary.accuracy);
        expect(rebuilt.blackAccuracy).toBe(summary.blackAccuracy);
    });
});
