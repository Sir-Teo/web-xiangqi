import { getWinningChancePercent } from './review';
import { createTranslator, type Translate } from '../i18n/core';

const englishTranslate: Translate = createTranslator({});

/** Red's share of a normalized advantage indicator, using the review's sigmoid.
 * This centipawn transform is a heuristic, not calibrated Xiangqi win probability.
 */
export const EVAL_BAR_NEUTRAL_SHARE = 0.5;

export interface EvalBarReading {
    /** Red's share of the bar, 0 to 1. */
    redShare: number;
    /** False when nothing has been evaluated and the bar is showing its default. */
    measured: boolean;
}

export function readEvalBar(evalScore: number | null | undefined): EvalBarReading {
    if (typeof evalScore !== 'number' || !Number.isFinite(evalScore)) {
        return { redShare: EVAL_BAR_NEUTRAL_SHARE, measured: false };
    }
    const percent = getWinningChancePercent(evalScore, 'red');
    // Defensive clamp on engine-derived input.
    return { redShare: Math.max(0, Math.min(1, percent / 100)), measured: true };
}

/** Screen-reader text: whose evaluation, its value, and which way it leans. */
export function describeEvalBar(
    evalScore: number | null | undefined,
    evalText: string | null,
    boundText?: string,
    t: Translate = englishTranslate,
): string {
    const { redShare, measured } = readEvalBar(evalScore);
    if (!measured || !evalText) return t('panels.evalBar.unavailable');
    if (boundText) return t('panels.evalBar.bounded', { eval: evalText, bound: boundText });
    const redPercent = Math.round(redShare * 100);
    return t('panels.evalBar.reading', { eval: evalText, percent: redPercent });
}
