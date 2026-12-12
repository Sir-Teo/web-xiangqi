/**
 * Building a review from its searches: grades, notes, labels, reasons and key moments, and
 * the key-moment filters. Kept out of `review.ts` so it loads only when a review finishes
 * (`reviewArtifactsModule`) or its panel opens.
 */
import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import type { GamePhase } from './gamePhase';
import { MIN_WEIGHT, aggregateAccuracy, volatilityWeights } from './accuracyAggregate';
import { bestLineForMove } from './engineBestLine';
import { type MoverReading, type ReviewMoveLabel } from './reviewLabels';
import { classifyReviewLabel, qualityWithLabel } from './reviewLabelRules';
import { buildReviewWhy } from './reviewWhy';
import type { MessageKey } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/review';
import '../i18n/messages/en/reviewStartup';
import {
    MAX_REPORTED_CENTIPAWN_LOSS,
    classifyMoveQualityForEval,
    getEvalForReviewSide,
    getEvalLossForMove,
    getEvalOverride,
    getMoveAccuracyForWinPercentLoss,
    getReviewQualityPriority,
    getReviewSideForRecord,
    getWinPercentLossForMove,
    getWinningChancePercent,
    hasDecisiveAdvantageAfterMove,
    isCriticalReviewQuality,
    makeReviewLineSignature,
    reportedCentipawnLoss,
    type EvalOverrides,
    type ReviewAnnotation,
    type ReviewCriticalQuality,
    type ReviewEngineSummary,
    type ReviewKeyMoment,
    type ReviewMoveQuality,
    type ReviewSide,
    type ReviewSummary,
    type ReviewTreeNodeLike,
} from './review';

export function buildReviewNote({
    quality,
    bestMove,
    playedMove,
    swing,
    retainedDecisiveAdvantage,
    label,
}: {
    quality: ReviewMoveQuality;
    bestMove?: string;
    playedMove: string;
    swing: number;
    retainedDecisiveAdvantage?: boolean;
    label?: ReviewMoveLabel;
}): string {
    // "+" marks a capped value; a non-finite swing is reported as 0 without it.
    const bounded = reportedCentipawnLoss(swing);
    const reachedTheCap = Number.isFinite(swing) && swing > MAX_REPORTED_CENTIPAWN_LOSS;
    const cpSwing = `${Math.round(bounded)}${reachedTheCap ? '+' : ''}cp`;
    // Stored in English with the review; `reviewNoteText` shows it in the reader's language.
    const say = (key: MessageKey) => englishTranslate(key, { loss: cpSwing });
    if (label === 'only-move') return say('review.note.onlyMove');
    if (label === 'slower-mate') return say('review.note.slowerMate');
    if (quality === 'best') return say('review.note.best');
    if (quality === 'good') return say('review.note.good');
    if (bestMove && bestMove !== playedMove) {
        if (retainedDecisiveAdvantage && isCriticalReviewQuality(quality)) return say('review.note.stillWinningLine');
        return say(quality === 'blunder'
            ? 'review.note.blunderBetter'
            : quality === 'mistake'
                ? 'review.note.mistakeBetter'
                : 'review.note.inaccuracyBetter');
    }
    if (quality === 'blunder') return say('review.note.blunderSwing');
    if (retainedDecisiveAdvantage && isCriticalReviewQuality(quality)) return say('review.note.stillWinningDrop');
    if (quality === 'mistake') return say('review.note.mistakeDrop');
    return say('review.note.slip');
}

/** How the key-moment list is narrowed. 'all' for each dimension leaves it alone. */
export interface KeyMomentFilters {
    side: ReviewSide | 'all';
    quality: ReviewCriticalQuality | 'all';
    phase: GamePhase | 'all';
}

/** Phase is looked up per move, not stored, so restored reviews filter like fresh ones. */
export function filterKeyMoments(
    moments: ReviewKeyMoment[],
    filters: KeyMomentFilters,
    phaseByMoveIndex: Array<GamePhase | null> = []
): ReviewKeyMoment[] {
    return moments.filter((moment) => {
        if (filters.side !== 'all' && moment.side !== filters.side) return false;
        if (filters.quality !== 'all' && moment.quality !== filters.quality) return false;
        if (filters.phase !== 'all' && phaseByMoveIndex[moment.moveIndex] !== filters.phase) return false;
        return true;
    });
}

/** What a review's searches found besides each position's score. */
export interface ReviewSearchExtras {
    /**
     * By move node: the engine's best move other than the one played, from the position
     * before it, at the same depth. Red-positive. Searched only when the move played was
     * the engine's first choice.
     */
    alternatives?: ReadonlyMap<string, { score: number; kind?: EvaluationScoreKind }>;
    /** By node: the engine's line from the position after the move. */
    replies?: ReadonlyMap<string, readonly string[]>;
    /** Nodes whose search the safety cap stopped before the depth. */
    capped?: ReadonlySet<string>;
}

/** One reading from the mover's side, with a forced mate named by its winner. */
export function moverReading(score: number, kind: EvaluationScoreKind | undefined, side: ReviewSide): MoverReading {
    const winPercent = getWinningChancePercent(score, side);
    const distance = mateDistanceFromScore(score, kind);
    if (distance === null) return { winPercent };
    const moverScore = getEvalForReviewSide(score, side);
    return { winPercent, mate: { winner: moverScore > 0 ? 'mover' : 'opponent', moves: Math.abs(distance) } };
}

export function computeReviewArtifacts(
    activeLineNodeIds: string[],
    treeNodes: Record<string, ReviewTreeNodeLike>,
    evalOverrides?: EvalOverrides,
    reviewedAt = Date.now(),
    engine?: ReviewEngineSummary,
    kindOverrides?: ReadonlyMap<string, EvaluationScoreKind | undefined>,
    extras?: ReviewSearchExtras,
): { summary: ReviewSummary; annotations: ReviewAnnotation[] } {
    const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    const labelCounts: Partial<Record<ReviewMoveLabel, number>> = {};
    let rootEval: number | undefined;
    const annotations: ReviewAnnotation[] = [];
    const keyMoments: ReviewKeyMoment[] = [];
    let evaluated = 0;
    let accuracySum = 0;
    let centipawnLossSum = 0;
    const sideAccuracy = {
        red: { sum: 0, lossSum: 0, count: 0 },
        black: { sum: 0, lossSum: 0, count: 0 },
    };
    // Per-move accuracies and the win-chance series, for volatility weighting.
    const moveAccuracies: number[] = [];
    const sideMoveAccuracies: Record<ReviewSide, number[]> = { red: [], black: [] };
    const sideWeightIndices: Record<ReviewSide, number[]> = { red: [], black: [] };
    const winPercentSeries: number[] = [];

    for (const [moveIndex, nodeId] of activeLineNodeIds.entries()) {
        const node = treeNodes[nodeId];
        const record = node?.record;
        if (!record) continue;

        const overrideEval = getEvalOverride(nodeId, evalOverrides);
        const currentEval = typeof overrideEval === 'number' ? overrideEval : record.evalScore;
        const currentKind = kindOverrides?.has(nodeId) ? kindOverrides.get(nodeId) : record.evalScoreKind;
        const parentKind = node.parentId
            ? (kindOverrides?.has(node.parentId) ? kindOverrides.get(node.parentId) : treeNodes[node.parentId]?.record?.evalScoreKind)
            : undefined;
        /** The root is searched first, so the first move's parent eval comes from its override. */
        const parentOverride = node.parentId ? getEvalOverride(node.parentId, evalOverrides) : undefined;
        const parentEval = node.parentId
            ? (typeof parentOverride === 'number' ? parentOverride : treeNodes[node.parentId]?.record?.evalScore)
            : 0;

        if (typeof currentEval !== 'number' || typeof parentEval !== 'number') continue;

        evaluated += 1;
        const side = getReviewSideForRecord(record, moveIndex);
        const swing = getEvalLossForMove(parentEval, currentEval, side);
        const winPercentLoss = getWinPercentLossForMove(parentEval, currentEval, side);
        const retainedDecisiveAdvantage = hasDecisiveAdvantageAfterMove(currentEval, side);
        const before = moverReading(parentEval, parentKind, side);
        const after = moverReading(currentEval, currentKind, side);
        const alternative = extras?.alternatives?.get(nodeId);
        const gradedQuality = classifyMoveQualityForEval(swing, parentEval, currentEval, side);
        const label = classifyReviewLabel({
            quality: gradedQuality,
            before,
            after,
            playedBest: Boolean(record.bestMove) && record.bestMove === record.uci,
            ...(alternative ? { alternative: moverReading(alternative.score, alternative.kind, side) } : {}),
        });
        const quality = qualityWithLabel(gradedQuality, label);
        if (label) labelCounts[label] = (labelCounts[label] ?? 0) + 1;
        const moveAccuracy = getMoveAccuracyForWinPercentLoss(winPercentLoss);
        accuracySum += moveAccuracy;
        if (winPercentSeries.length === 0) {
            rootEval = parentEval;
            winPercentSeries.push(getWinningChancePercent(parentEval, 'red'));
        }
        winPercentSeries.push(getWinningChancePercent(currentEval, 'red'));
        sideWeightIndices[side].push(moveAccuracies.length);
        moveAccuracies.push(moveAccuracy);
        sideMoveAccuracies[side].push(moveAccuracy);
        const reportedLoss = reportedCentipawnLoss(swing);
        centipawnLossSum += reportedLoss;
        sideAccuracy[side].sum += moveAccuracy;
        sideAccuracy[side].lossSum += reportedLoss;
        sideAccuracy[side].count += 1;
        const note = buildReviewNote({
            quality,
            bestMove: record.bestMove,
            playedMove: record.uci,
            swing,
            retainedDecisiveAdvantage,
            label,
        });

        counts[quality] += 1;
        annotations.push({
            nodeId,
            moveIndex,
            evalScore: currentEval,
            ...(currentKind ? { evalScoreKind: currentKind } : {}),
            bestMove: record.bestMove,
            bestLine: bestLineForMove(record.bestMove, record.bestLine),
            quality,
            swing,
            winPercentLoss,
            reviewNote: note,
            ...(label ? { reviewLabel: label } : {}),
        });

        if (isCriticalReviewQuality(quality)) {
            const why = quality === 'mistake' || quality === 'blunder'
                ? buildReviewWhy({
                    played: record.uci,
                    best: record.bestMove,
                    before,
                    after,
                    winPercentLoss,
                    boardAfter: record.board,
                    opponent: side === 'red' ? 'b' : 'w',
                    reply: extras?.replies?.get(nodeId),
                })
                : null;
            keyMoments.push({
                nodeId,
                moveIndex,
                jumpTarget: moveIndex,
                ply: record.ply,
                side,
                quality,
                swing,
                winPercentLoss,
                evalBefore: parentEval,
                ...(parentKind ? { evalBeforeKind: parentKind } : {}),
                evalAfter: currentEval,
                ...(currentKind ? { evalAfterKind: currentKind } : {}),
                bestMove: record.bestMove,
                bestLine: bestLineForMove(record.bestMove, record.bestLine),
                playedMove: record.uci,
                note,
                ...(label ? { label } : {}),
                ...(why ? { why } : {}),
            });
        }
    }

    // Volatility-weighted harmonic mean: a flat mean dilutes one blunder across many quiet moves.
    const weights = volatilityWeights(winPercentSeries);
    const sideWeights = (side: ReviewSide) => sideWeightIndices[side].map((index) => weights[index] ?? MIN_WEIGHT);
    const accuracy = evaluated > 0
        ? Math.round(aggregateAccuracy(moveAccuracies, weights) ?? accuracySum / evaluated)
        : 0;
    const averageCentipawnLoss = evaluated > 0
        ? Math.round(centipawnLossSum / evaluated)
        : undefined;
    const redAccuracy = sideAccuracy.red.count > 0
        ? Math.round(aggregateAccuracy(sideMoveAccuracies.red, sideWeights('red')) ?? sideAccuracy.red.sum / sideAccuracy.red.count)
        : undefined;
    const blackAccuracy = sideAccuracy.black.count > 0
        ? Math.round(aggregateAccuracy(sideMoveAccuracies.black, sideWeights('black')) ?? sideAccuracy.black.sum / sideAccuracy.black.count)
        : undefined;
    const redAverageCentipawnLoss = sideAccuracy.red.count > 0
        ? Math.round(sideAccuracy.red.lossSum / sideAccuracy.red.count)
        : undefined;
    const blackAverageCentipawnLoss = sideAccuracy.black.count > 0
        ? Math.round(sideAccuracy.black.lossSum / sideAccuracy.black.count)
        : undefined;

    keyMoments.sort((left, right) =>
        getReviewQualityPriority(right.quality) - getReviewQualityPriority(left.quality) ||
        right.swing - left.swing ||
        left.moveIndex - right.moveIndex
    );

    return {
        summary: {
            totalMoves: evaluated,
            accuracy,
            averageCentipawnLoss,
            redAccuracy,
            blackAccuracy,
            redAverageCentipawnLoss,
            blackAverageCentipawnLoss,
            bestCount: counts.best,
            goodCount: counts.good,
            inaccuracyCount: counts.inaccuracy,
            mistakeCount: counts.mistake,
            blunderCount: counts.blunder,
            reviewedAt,
            lineSignature: makeReviewLineSignature(activeLineNodeIds, treeNodes),
            engine: engine && extras?.capped?.size ? { ...engine, cappedPositions: extras.capped.size } : engine,
            keyMoments,
            ...(typeof rootEval === 'number' ? { rootEval } : {}),
            ...(Object.keys(labelCounts).length ? { labelCounts } : {}),
        },
        annotations,
    };
}

