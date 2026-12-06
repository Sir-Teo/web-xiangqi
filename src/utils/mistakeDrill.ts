/** Grading for the mistake drill, on the same scale as the review so the two never disagree. */
import {
    type ReviewKeyMoment,
    type ReviewMoveQuality,
    classifyMoveQualityForEval,
    getEvalLossForMove,
    getWinPercentLossForMove,
} from './review';

export type DrillMoment = Pick<ReviewKeyMoment, 'nodeId' | 'moveIndex' | 'ply' | 'side' | 'quality' | 'bestMove' | 'playedMove' | 'evalBefore'>;

export type DrillVerdict =
    /** The engine's own move. */
    | { kind: 'best' }
    /** Not the engine's move, but one the review would grade best or good. */
    | { kind: 'good'; winPercentLoss: number; quality: ReviewMoveQuality }
    | { kind: 'wrong'; winPercentLoss: number; quality: ReviewMoveQuality }
    /** The move played in the game. */
    | { kind: 'repeat' }
    /** A finished search could not support a grade. */
    | { kind: 'unavailable'; reason: 'bound' | 'missing' }
    | { kind: 'shown' };

/** Moments with a better move, in game order (the review lists them worst-first). */
export function orderDrillMoments<T extends DrillMoment>(moments: readonly T[]): T[] {
    return moments
        .filter((moment) => Boolean(moment.bestMove) && moment.bestMove !== moment.playedMove)
        .sort((left, right) => left.moveIndex - right.moveIndex);
}

/** Null until `evalAfter` (Red-positive) is known for a move that is neither the engine's nor the game's. */
export function judgeDrillAttempt(
    moment: DrillMoment,
    attemptUci: string,
    evalAfter: number | null
): DrillVerdict | null {
    const attempt = attemptUci.trim().toLowerCase();
    if (attempt === (moment.bestMove ?? '').toLowerCase()) return { kind: 'best' };
    if (attempt === moment.playedMove.toLowerCase()) return { kind: 'repeat' };
    if (evalAfter === null || !Number.isFinite(evalAfter)) return null;

    const swing = getEvalLossForMove(moment.evalBefore, evalAfter, moment.side);
    const quality = classifyMoveQualityForEval(swing, moment.evalBefore, evalAfter, moment.side);
    const winPercentLoss = getWinPercentLossForMove(moment.evalBefore, evalAfter, moment.side);
    if (quality === 'best' || quality === 'good') return { kind: 'good', winPercentLoss, quality };
    return { kind: 'wrong', winPercentLoss, quality };
}

/** A completed search must not turn a bound into a grade or wait forever for a missing score. */
export function judgeCompletedDrillAttempt(
    moment: DrillMoment,
    attemptUci: string,
    evalAfter: number | null,
    hasExactEvaluation: boolean,
): DrillVerdict {
    const finite = evalAfter !== null && Number.isFinite(evalAfter);
    return judgeDrillAttempt(moment, attemptUci, hasExactEvaluation && finite ? evalAfter : null)
        ?? { kind: 'unavailable', reason: finite ? 'bound' : 'missing' };
}

export function isDrillSuccess(verdict: DrillVerdict | null): boolean {
    return verdict?.kind === 'best' || verdict?.kind === 'good';
}
