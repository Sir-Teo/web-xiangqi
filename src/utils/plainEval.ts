import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import { createTranslator, type Translate } from '../i18n/core';

const englishTranslate: Translate = createTranslator({});

/** Band thresholds in centipawns (Red's view) for Coach-mode wording, following usual GUI conventions. */
export const PLAIN_EVAL_LEVEL_CP = 35;
export const PLAIN_EVAL_BETTER_CP = 100;
export const PLAIN_EVAL_CLEAR_CP = 200;
export const PLAIN_EVAL_WINNING_CP = 400;

/** E.g. "Red is slightly better". */
export function describeAdvantage(score: number | null | undefined, kind?: EvaluationScoreKind, t: Translate = englishTranslate): string | null {
    if (typeof score !== 'number' || !Number.isFinite(score)) return null;
    const redAhead = score >= 0;
    const side = t(redAhead ? 'side.red' : 'side.black');
    const mate = mateDistanceFromScore(score, kind);
    if (mate !== null) {
        const distance = Math.abs(mate);
        return distance === 0
            ? t('panels.advantage.isMated', { side: t(redAhead ? 'side.black' : 'side.red') })
            : t('panels.advantage.matesIn', { side, n: distance });
    }
    const size = Math.abs(score);
    if (size < PLAIN_EVAL_LEVEL_CP) return t('panels.advantage.level');
    if (size < PLAIN_EVAL_BETTER_CP) return t('panels.advantage.slightlyBetter', { side });
    if (size < PLAIN_EVAL_CLEAR_CP) return t('panels.advantage.better', { side });
    if (size < PLAIN_EVAL_WINNING_CP) return t('panels.advantage.clearlyBetter', { side });
    return t('panels.advantage.winning', { side });
}

/**
 * Coach-mode wording for the engine panel's per-line standing. Takes the English standing
 * from `describePvStanding` (called without a translator), which it reads.
 */
export function describeStandingPlain(standing: string, t: Translate = englishTranslate): string {
    if (standing === 'Best') return t('panels.plain.best');
    // A bound, not an exact score.
    if (standing === 'Not exact') return t('panels.plain.approximate');
    if (standing === 'Equal') return t('panels.plain.asGood');
    if (standing === 'Gets mated') return t('panels.plain.loses');
    if (standing === 'No mate shown') return t('panels.plain.weaker');
    const behind = /^(\d+(?:\.\d+)?) behind$/.exec(standing);
    if (behind) {
        const pawns = Number(behind[1]);
        return t(pawns < 0.5 ? 'panels.plain.nearlyAsGood' : pawns < 1.5 ? 'panels.plain.weaker' : 'panels.plain.muchWeaker');
    }
    if (/ ahead$/.test(standing)) return t('panels.plain.better');
    const mate = /^Mate in (\d+)$/.exec(standing);
    if (mate) return t('panels.standing.mateIn', { n: mate[1] });
    return standing;
}
