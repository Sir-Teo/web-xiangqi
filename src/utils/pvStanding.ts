import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import type { PvLine } from '../hooks/useEngine';
import { parseMateScoreText } from './engineScore';
import '../i18n/messages/en/utilsText';

type Reading = Pick<PvLine, 'score' | 'scoreStr' | 'bounded'>;

/** Below a twentieth of a pawn, a numeric gap rounds to an unhelpful 0.0. */
export const PV_STANDING_EQUAL_THRESHOLD_CP = 5;

/**
 * Compare readings from the same side to move. The UCI score kind survives in
 * scoreStr; inferring it from a numeric range mistakes large cp values for mate.
 * A losing mate in zero has distance -0, whose sign a plain `< 0` test loses.
 * The reading is English, since styling and Coach wording key off it; show it with
 * `localizePvStanding`.
 */
export function describePvStanding(best: Reading, line: Reading, lineIndex: number): string {
    if (lineIndex === 0) return line.bounded ? 'Not exact' : 'Best';
    if (best.bounded || line.bounded) return 'Not exact';
    const bestMate = parseMateScoreText(best.scoreStr);
    const lineMate = parseMateScoreText(line.scoreStr);
    if (lineMate !== null) {
        if (lineMate < 0 || Object.is(lineMate, -0)) return 'Gets mated';
        if (bestMate !== null && Object.is(bestMate, lineMate)) return 'Equal';
        return `Mate in ${lineMate}`;
    }
    if (bestMate !== null) {
        // A numeric difference against a mate sentinel has no pawn meaning.
        return 'No mate shown';
    }
    const gap = best.score - line.score;
    if (Math.abs(gap) < PV_STANDING_EQUAL_THRESHOLD_CP) return 'Equal';
    return `${(Math.abs(gap) / 100).toFixed(1)} ${gap < 0 ? 'ahead' : 'behind'}`;
}

/** `describePvStanding`'s reading in the reader's language. */
export function localizePvStanding(standing: string, t: Translate = englishTranslate): string {
    switch (standing) {
        case 'Best': return t('ut.standing.best');
        case 'Not exact': return t('ut.standing.notExact');
        case 'Gets mated': return t('ut.standing.getsMated');
        case 'Equal': return t('ut.standing.equal');
        case 'No mate shown': return t('ut.standing.noMate');
    }
    const mate = /^Mate in (\d+)$/.exec(standing);
    if (mate) return t('ut.standing.mateIn', { moves: mate[1] });
    const gap = /^(\d+(?:\.\d+)?) (ahead|behind)$/.exec(standing);
    if (gap) return t(gap[2] === 'ahead' ? 'ut.standing.ahead' : 'ut.standing.behind', { pawns: gap[1] });
    return standing;
}
