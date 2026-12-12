import { mateDistanceFromScore, evaluationKindOverride, type EvaluationScoreKind, type EvalReading } from './engineEvalReading';

/**
 * Comparing and keeping evaluation readings, for the engine session and the graph.
 */

/** Compare finite, Red-positive readings: losing mate < cp < winning mate. */
export function compareEvaluationScores(left: number, right: number, leftKind?: EvaluationScoreKind, rightKind?: EvaluationScoreKind): number {
    const leftClass = mateDistanceFromScore(left, leftKind) === null ? 0 : Math.sign(left);
    const rightClass = mateDistanceFromScore(right, rightKind) === null ? 0 : Math.sign(right);
    // Within a mate class the raw number already orders distances (faster mates are more extreme).
    return leftClass - rightClass || Math.sign(left - right);
}

export function emptyEvalReading(): EvalReading {
    return { score: null, exact: false };
}

/** Fold one `score cp`/`score mate` reading in. Returns `current` itself when nothing changes. */
export function takeEvalReading(current: EvalReading, score: number, isBounded: boolean, scoreKind?: EvaluationScoreKind): EvalReading {
    if (isBounded && current.exact) return current;
    const kind = evaluationKindOverride(score, scoreKind);
    if (current.score === score && current.exact === !isBounded && current.kind === kind) return current;
    return { score, exact: !isBounded, ...(kind ? { kind } : {}) };
}
