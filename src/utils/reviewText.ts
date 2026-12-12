import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { type ReviewMoveLabel, type ReviewStanding } from './reviewLabels';
import { REVIEW_LABEL_THRESHOLDS } from './reviewLabelRules';
import type { ReviewWhy, ReviewWhyId, ReviewWhyPiece } from './reviewWhy';
import {
    clampWinPercentLoss,
    type ReviewSide,
} from './review';
import '../i18n/messages/en/review';

export { REVIEW_NOTE_KEYS, reviewEngineDetailText, reviewNoteText, reviewQualityCountText } from './reviewSummaryText';
export { reviewEngineSummaryText } from './reviewEngineText';

/**
 * The words for review labels, reasons, notes and figures, in the reader's language. Only
 * the review panel needs them, so they load with it rather than with the app. Every helper
 * takes the `t` from `useI18n()` and defaults to English. See docs/grading.md.
 */

/** A `{param}` template per reason, in `messages/<locale>/review.ts`. */
export const REVIEW_WHY_TEMPLATES: Record<ReviewWhyId, MessageKey> = {
    'misses-mate': 'review.why.missesMate',
    'allows-mate': 'review.why.allowsMate',
    'loses-piece': 'review.why.losesPiece',
    'drops-standing': 'review.why.dropsStanding',
    'gives-up-chances': 'review.why.givesUpChances',
};

export const REVIEW_WHY_PIECE_WORDS: Record<ReviewWhyPiece, MessageKey> = {
    r: 'review.why.piece.r',
    n: 'review.why.piece.n',
    c: 'review.why.piece.c',
    a: 'review.why.piece.a',
    b: 'review.why.piece.b',
    p: 'review.why.piece.p',
};

export const REVIEW_WHY_STANDING_WORDS: Record<ReviewStanding, MessageKey> = {
    winning: 'review.why.standing.winning',
    better: 'review.why.standing.better',
    level: 'review.why.standing.level',
    worse: 'review.why.standing.worse',
    losing: 'review.why.standing.losing',
};

/** The sentence, with moves written by `formatMove` (the engine's move from the position before). */
export function renderReviewWhy(
    why: ReviewWhy,
    formatMove: (uci: string) => string = (uci) => uci,
    t: Translate = englishTranslate,
): string {
    const { params } = why;
    return t(REVIEW_WHY_TEMPLATES[why.id], {
        best: formatMove(params.best),
        ...(typeof params.mate === 'number' ? { mate: params.mate } : {}),
        ...(params.piece ? { piece: t(REVIEW_WHY_PIECE_WORDS[params.piece]) } : {}),
        ...(params.from ? { from: t(REVIEW_WHY_STANDING_WORDS[params.from]) } : {}),
        ...(params.to ? { to: t(REVIEW_WHY_STANDING_WORDS[params.to]) } : {}),
        ...(typeof params.points === 'number' ? { points: params.points } : {}),
    });
}

export function describeReviewLabel(label: ReviewMoveLabel, t: Translate = englishTranslate): string {
    switch (label) {
        case 'only-move':
            return t('review.labelInfo.onlyMove', { gap: REVIEW_LABEL_THRESHOLDS.onlyMoveGap });
        case 'missed-win':
            return t('review.labelInfo.missedWin', { winning: REVIEW_LABEL_THRESHOLDS.winning });
        case 'slower-mate':
            return t('review.labelInfo.slowerMate');
    }
}


/** `formatReviewProgressDetail` in the reader's language: "N of M positions"; null without a total. */
export function reviewProgressDetailText(completed: number, total: number, t: Translate = englishTranslate): string | null {
    if (!Number.isFinite(total) || total <= 0) return null;
    const cap = Math.floor(total);
    const done = Math.min(cap, Math.max(0, Math.floor(Number.isFinite(completed) ? completed : 0)));
    return t(cap === 1 ? 'review.positionsOne' : 'review.positionsMany', { done, total: cap });
}

/** `formatWinPercentLossLabel` in the reader's language. */
export function reviewChanceDropText(loss: number, side: ReviewSide, t: Translate = englishTranslate): string {
    const normalized = clampWinPercentLoss(loss);
    const precision = normalized < 10 ? 1 : 0;
    return t('review.chanceDrop', {
        side: t(side === 'red' ? 'side.red' : 'side.black'),
        points: Number(normalized.toFixed(precision)),
    });
}

