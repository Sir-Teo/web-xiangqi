import type { PvLine } from '../hooks/useEngine';
import { parseMateScoreText } from './engineScore';
import { createTranslator, type Translate } from '../i18n/core';

const englishTranslate: Translate = createTranslator({});

type Reading = Pick<PvLine, 'score' | 'scoreStr' | 'bounded'>;

/** Below a twentieth of a pawn, a numeric gap rounds to an unhelpful 0.0. */
export const PV_STANDING_EQUAL_THRESHOLD_CP = 5;

/**
 * Compare readings from the same side to move. The UCI score kind survives in
 * scoreStr; inferring it from a numeric range mistakes large cp values for mate.
 * A losing mate in zero has distance -0, whose sign a plain `< 0` test loses.
 */
export function describePvStanding(best: Reading, line: Reading, lineIndex: number, t: Translate = englishTranslate): string {
    if (lineIndex === 0) return t(line.bounded ? 'panels.standing.notExact' : 'panels.standing.best');
    if (best.bounded || line.bounded) return t('panels.standing.notExact');
    const bestMate = parseMateScoreText(best.scoreStr);
    const lineMate = parseMateScoreText(line.scoreStr);
    if (lineMate !== null) {
        if (lineMate < 0 || Object.is(lineMate, -0)) return t('panels.standing.getsMated');
        if (bestMate !== null && Object.is(bestMate, lineMate)) return t('panels.standing.equal');
        return t('panels.standing.mateIn', { n: lineMate });
    }
    if (bestMate !== null) {
        // A numeric difference against a mate sentinel has no pawn meaning.
        return t('panels.standing.noMateShown');
    }
    const gap = best.score - line.score;
    if (Math.abs(gap) < PV_STANDING_EQUAL_THRESHOLD_CP) return t('panels.standing.equal');
    return t(gap < 0 ? 'panels.standing.ahead' : 'panels.standing.behind', { pawns: (Math.abs(gap) / 100).toFixed(1) });
}
