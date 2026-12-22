import type { ReviewPolicy } from './analysisProfile';
import type { EvaluationScoreKind } from './engineEvalReading';
import type { ReviewPhase } from './engineTags';
import type { ReviewEngineSummary } from './review';

/**
 * The state of a running review: which positions are left to search and what the searches
 * found. Every position is searched once ('base'); when the move played from it was the
 * engine's first choice, it is searched again without that move ('alternative'), a little
 * shallower, to tell an only move from one of several good ones.
 */
export type ReviewController = {
    active: boolean;
    phase: ReviewPhase;
    baseQueue: string[];
    alternativeQueue: Array<{ nodeId: string; searchMoves: string[] }>;
    provisionalEvals: Map<string, number>;
    provisionalKinds: Map<string, EvaluationScoreKind | undefined>;
    /** By move node: the engine's move and line from the position before it. */
    recommendations: Map<string, { bestMove?: string; bestLine?: string[] }>;
    /** By move node: the best reading without that move, Red-positive. */
    alternatives: Map<string, { score: number; kind?: EvaluationScoreKind }>;
    /** By node: the engine's line from the position. */
    replies: Map<string, string[]>;
    /** Nodes whose search the safety cap stopped. */
    capped: Set<string>;
    completed: number;
    total: number;
    /** The node the main engine is searching. */
    currentNodeId: string | null;
    /** Searches running on helper engines (`utils/reviewHelpers.ts`); the review is not over before they are. */
    helping: number;
    stopHelpers?: () => void;
    /** Offers the queue to idle helpers after a search adds to it. */
    wakeHelpers?: () => void;
};

export function createReviewController(): ReviewController {
    return {
        active: false,
        phase: 'base',
        baseQueue: [],
        alternativeQueue: [],
        provisionalEvals: new Map(),
        provisionalKinds: new Map(),
        recommendations: new Map(),
        alternatives: new Map(),
        replies: new Map(),
        capped: new Set(),
        completed: 0,
        total: 0,
        currentNodeId: null,
        helping: 0,
    };
}

/** A controller that searches `nodeIds` in order (the root first). */
export function startReviewController(nodeIds: string[]): ReviewController {
    return { ...createReviewController(), active: true, baseQueue: [...nodeIds], total: nodeIds.length };
}

export function reviewEngineSummaryForPolicy(policy: ReviewPolicy): ReviewEngineSummary {
    return {
        tier: policy.tier,
        baseDepth: policy.base.depth,
        baseMoveTimeMs: policy.base.moveTimeMs,
        reproducible: true,
        threads: policy.threads,
        hashMB: policy.hashMB,
    };
}
