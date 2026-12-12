import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import { localizePvStanding } from './pvStanding';
import '../i18n/messages/en/utilsText';

/** Band thresholds in centipawns (Red's view) for Coach-mode wording, following usual GUI conventions. */
export const PLAIN_EVAL_LEVEL_CP = 35;
export const PLAIN_EVAL_BETTER_CP = 100;
export const PLAIN_EVAL_CLEAR_CP = 200;
export const PLAIN_EVAL_WINNING_CP = 400;

/** E.g. "Red is slightly better". */
export function describeAdvantage(score: number | null | undefined, kind?: EvaluationScoreKind, t: Translate = englishTranslate): string | null {
    if (typeof score !== 'number' || !Number.isFinite(score)) return null;
    const blackAhead = score < 0;
    const side = t(blackAhead ? 'side.black' : 'side.red');
    const mate = mateDistanceFromScore(score, kind);
    if (mate !== null) {
        const distance = Math.abs(mate);
        return distance === 0
            ? t('ut.advantage.mated', { side: t(blackAhead ? 'side.red' : 'side.black') })
            : t('ut.advantage.mates', { side, moves: distance });
    }
    const size = Math.abs(score);
    if (size < PLAIN_EVAL_LEVEL_CP) return t('ut.advantage.level');
    if (size < PLAIN_EVAL_BETTER_CP) return t('ut.advantage.slight', { side });
    if (size < PLAIN_EVAL_CLEAR_CP) return t('ut.advantage.better', { side });
    if (size < PLAIN_EVAL_WINNING_CP) return t('ut.advantage.clear', { side });
    return t('ut.advantage.winning', { side });
}

/**
 * Coach-mode wording for the engine panel's per-line standing. `standing` is
 * `describePvStanding`'s English reading; the result is in the reader's language.
 */
export function describeStandingPlain(standing: string, t: Translate = englishTranslate): string {
    if (standing === 'Best') return t('ut.standing.best');
    // A bound, not an exact score.
    if (standing === 'Not exact') return t('ut.standingPlain.approximate');
    if (standing === 'Equal') return t('ut.standingPlain.asGood');
    if (standing === 'Gets mated') return t('ut.standingPlain.loses');
    if (standing === 'No mate shown') return t('ut.standingPlain.weaker');
    const behind = /^(\d+(?:\.\d+)?) behind$/.exec(standing);
    if (behind) {
        const pawns = Number(behind[1]);
        return t(pawns < 0.5 ? 'ut.standingPlain.nearlyAsGood' : pawns < 1.5 ? 'ut.standingPlain.weaker' : 'ut.standingPlain.muchWeaker');
    }
    if (/ ahead$/.test(standing)) return t('ut.standingPlain.better');
    return localizePvStanding(standing, t);
}
