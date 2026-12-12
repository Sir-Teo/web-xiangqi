import type { ReviewPolicy } from './analysisProfile';
import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import { normalizeEvalForFen } from './engineScore';
import type { ReviewPhase } from './engineTags';
import { getWinningChancePercent, type ReviewEngineSummary } from './review';
import { REVIEW_LABEL_THRESHOLDS } from './reviewLabels';
import { legalMovesFrom, parseFenBoard, pieceSide, squareToUci, type Side } from './xiangqi';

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
    currentNodeId: string | null;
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
    };
}

/** A controller that searches `nodeIds` in order (the root first). */
export function startReviewController(nodeIds: string[]): ReviewController {
    return { ...createReviewController(), active: true, baseQueue: [...nodeIds], total: nodeIds.length };
}

/** Every legal move in a FEN position, as UCI. */
export function legalMovesForFen(fen: string): string[] {
    const board = parseFenBoard(fen);
    const side: Side = fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const moves: string[] = [];
    for (let rank = 0; rank < 10; rank++) {
        for (let file = 0; file < 9; file++) {
            if (pieceSide(board[rank][file]) !== side) continue;
            for (const target of legalMovesFrom(board, file, rank, side)) {
                moves.push(`${squareToUci(file, rank)}${squareToUci(target.file, target.rank)}`);
            }
        }
    }
    return moves;
}

/**
 * The next search, marked current, or null when the review is complete. An alternative
 * search runs straight after the position's own search.
 */
export function takeNextReviewSearch(
    controller: ReviewController,
    policy: Pick<ReviewPolicy, 'base' | 'alternative'>,
): { nodeId: string; phase: ReviewPhase; goCmd: string } | null {
    const alternative = controller.alternativeQueue.shift();
    if (alternative) {
        controller.phase = 'alternative';
        controller.currentNodeId = alternative.nodeId;
        // `searchmoves` takes the rest of the line, so it goes last.
        return { nodeId: alternative.nodeId, phase: 'alternative', goCmd: `${policy.alternative.goCmd} searchmoves ${alternative.searchMoves.join(' ')}` };
    }
    const nodeId = controller.baseQueue.shift();
    if (!nodeId) return null;
    controller.phase = 'base';
    controller.currentNodeId = nodeId;
    return { nodeId, phase: 'base', goCmd: policy.base.goCmd };
}

type ReviewSearchLine = { moves: string[]; depth: string; bounded?: boolean; multipv?: number };

/** Whether the safety cap ended a search before `depth`: its last exact line is shallower. */
export function reviewSearchWasCapped(lines: readonly ReviewSearchLine[], depth: number, score: number, kind?: EvaluationScoreKind): boolean {
    if (mateDistanceFromScore(score, kind) !== null) return false;
    const first = lines.find((line) => (line.multipv ?? 0) === 0 && !line.bounded);
    return Boolean(first) && Number(first!.depth) < depth;
}

export interface ReviewSearchResult {
    phase: ReviewPhase;
    nodeId: string;
    /** The searched position, which sets the score's sign. */
    fen: string;
    /** The move played from this position on the reviewed line. */
    child?: { nodeId: string; uci: string };
    bestMove: string;
    /** From the side to move, as the engine reports it. */
    score: number;
    scoreKind?: EvaluationScoreKind;
    lines: readonly ReviewSearchLine[];
}

/** Folds one finished search into the controller. */
export function recordReviewSearch(
    controller: ReviewController,
    result: ReviewSearchResult,
    policy: Pick<ReviewPolicy, 'base' | 'alternative'>,
): void {
    controller.currentNodeId = null;
    controller.completed += 1;
    const score = normalizeEvalForFen(result.score, result.fen);
    const depth = result.phase === 'alternative' ? policy.alternative.depth : policy.base.depth;
    if (reviewSearchWasCapped(result.lines, depth, result.score, result.scoreKind)) controller.capped.add(result.nodeId);

    if (result.phase === 'alternative') {
        if (result.child) controller.alternatives.set(result.child.nodeId, { score, ...(result.scoreKind ? { kind: result.scoreKind } : {}) });
        return;
    }

    controller.provisionalEvals.set(result.nodeId, score);
    controller.provisionalKinds.set(result.nodeId, result.scoreKind);
    const line = result.lines.find((candidate) => (candidate.multipv ?? 0) === 0)?.moves;
    if (line?.length) controller.replies.set(result.nodeId, line);
    if (!result.child || !result.bestMove) return;
    controller.recommendations.set(result.child.nodeId, { bestMove: result.bestMove, bestLine: line });
    if (result.bestMove !== result.child.uci) return;
    // Without it an only move loses more than the gap; a mover with no more than that left has none.
    if (getWinningChancePercent(result.score, 'red') <= REVIEW_LABEL_THRESHOLDS.onlyMoveGap) return;
    const played = result.child.uci;
    const searchMoves = legalMovesForFen(result.fen).filter((move) => move !== played);
    if (searchMoves.length === 0) return;
    controller.alternativeQueue.push({ nodeId: result.nodeId, searchMoves });
    controller.total += 1;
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
