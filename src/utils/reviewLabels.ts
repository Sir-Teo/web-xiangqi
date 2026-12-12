import type { ReviewMoveQuality } from './review';
import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Labels the review shows beside a grade. They never change accuracy; a slower mate is
 * graded Good rather than Best, and is not an error. See docs/grading.md.
 */
export type ReviewMoveLabel = 'only-move' | 'missed-win' | 'slower-mate';
export const REVIEW_MOVE_LABELS: readonly ReviewMoveLabel[] = ['only-move', 'missed-win', 'slower-mate'];

export type ReviewStanding = 'losing' | 'worse' | 'level' | 'better' | 'winning';

/** One reading from the mover's side. */
export interface MoverReading {
    winPercent: number;
    /** A forced mate in this many moves, by whichever side. */
    mate?: { winner: 'mover' | 'opponent'; moves: number };
}

export interface ReviewLabelFacts {
    quality: ReviewMoveQuality;
    /** The engine's first line from the position before the move. */
    before: MoverReading;
    /** The search of the position after the move. */
    after: MoverReading;
    /** Whether the move played is the engine's first choice. */
    playedBest: boolean;
    /** The engine's best move other than the one played, from the same position and depth. */
    alternative?: MoverReading;
}

export function formatReviewLabel(label: ReviewMoveLabel, t: Translate = englishTranslate): string {
    switch (label) {
        case 'only-move':
            return t('ut.reviewLabel.onlyMove');
        case 'missed-win':
            return t('ut.reviewLabel.missedWin');
        case 'slower-mate':
            return t('ut.reviewLabel.slowerMate');
    }
}

export function isReviewMoveLabel(value: unknown): value is ReviewMoveLabel {
    return typeof value === 'string' && (REVIEW_MOVE_LABELS as readonly string[]).includes(value);
}
