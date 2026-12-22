import type { ReviewPolicy } from './analysisProfile';
import type { ReviewController } from './reviewController';
import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import { normalizeEvalForFen } from './engineScore';
import type { ReviewPhase } from './engineTags';
import { getWinningChancePercent } from './review';
import { REVIEW_LABEL_THRESHOLDS } from './reviewLabelRules';
import { legalMovesFrom, parseFenBoard, pieceSide, squareToUci, type Side } from './xiangqi';

/** The controller itself stays in startup; this module, the searching, loads when a review starts. */
export { createReviewController, reviewEngineSummaryForPolicy, startReviewController, type ReviewController } from './reviewController';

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

export type QueuedReviewSearch = { nodeId: string; phase: ReviewPhase; goCmd: string; searchMoves?: string[] };

/**
 * Takes the next search off the queue, or null when none is waiting. An alternative
 * search runs straight after the position's own search.
 */
export function takeQueuedReviewSearch(
    controller: ReviewController,
    policy: Pick<ReviewPolicy, 'base' | 'alternative'>,
): QueuedReviewSearch | null {
    const alternative = controller.alternativeQueue.shift();
    if (alternative) {
        const { nodeId, searchMoves } = alternative;
        // `searchmoves` takes the rest of the line, so it goes last.
        return { nodeId, phase: 'alternative', goCmd: `${policy.alternative.goCmd} searchmoves ${searchMoves.join(' ')}`, searchMoves };
    }
    const nodeId = controller.baseQueue.shift();
    return nodeId ? { nodeId, phase: 'base', goCmd: policy.base.goCmd } : null;
}

/** Puts a search nobody finished back at the front of its queue. */
export function returnReviewSearch(controller: ReviewController, search: QueuedReviewSearch): void {
    if (search.phase === 'alternative') controller.alternativeQueue.unshift({ nodeId: search.nodeId, searchMoves: search.searchMoves ?? [] });
    else controller.baseQueue.unshift(search.nodeId);
}

/** The main engine's next search, marked current, or null when none is waiting. */
export function takeNextReviewSearch(
    controller: ReviewController,
    policy: Pick<ReviewPolicy, 'base' | 'alternative'>,
): { nodeId: string; phase: ReviewPhase; goCmd: string } | null {
    const next = takeQueuedReviewSearch(controller, policy);
    if (!next) return null;
    const { nodeId, phase, goCmd } = next;
    controller.phase = phase;
    controller.currentNodeId = nodeId;
    return { nodeId, phase, goCmd };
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

/** Folds one finished search into the controller, whichever engine ran it. */
export function recordReviewSearch(
    controller: ReviewController,
    result: ReviewSearchResult,
    policy: Pick<ReviewPolicy, 'base' | 'alternative'>,
): void {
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
