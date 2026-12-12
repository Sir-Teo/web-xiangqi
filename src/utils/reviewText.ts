import { REVIEW_LABEL_THRESHOLDS, type ReviewMoveLabel, type ReviewStanding } from './reviewLabels';
import type { ReviewWhy, ReviewWhyId, ReviewWhyPiece } from './reviewWhy';

/**
 * The words for review labels and reasons. Only the review panel needs them, so they load
 * with it rather than with the app. See docs/grading.md.
 */

export const REVIEW_WHY_TEMPLATES: Record<ReviewWhyId, string> = {
    'misses-mate': 'Misses mate in {mate}: {best} forces it.',
    'allows-mate': 'Allows mate in {mate}; {best} was the move.',
    'loses-piece': 'Loses {piece}; {best} was the move.',
    'drops-standing': 'Goes from {from} to {to}; {best} was the move.',
    'gives-up-chances': 'Gives up {points} points of winning chances; {best} was the move.',
};

export const REVIEW_WHY_PIECE_WORDS: Record<ReviewWhyPiece, string> = {
    r: 'a chariot',
    n: 'a horse',
    c: 'a cannon',
    a: 'an advisor',
    b: 'an elephant',
    p: 'a soldier',
};

export const REVIEW_WHY_STANDING_WORDS: Record<ReviewStanding, string> = {
    winning: 'winning',
    better: 'better',
    level: 'level',
    worse: 'worse',
    losing: 'lost',
};

/** The sentence, with moves written by `formatMove` (the engine's move from the position before). */
export function renderReviewWhy(why: ReviewWhy, formatMove: (uci: string) => string = (uci) => uci): string {
    const { params } = why;
    const values: Record<string, string> = {
        best: formatMove(params.best),
        ...(typeof params.mate === 'number' ? { mate: String(params.mate) } : {}),
        ...(params.piece ? { piece: REVIEW_WHY_PIECE_WORDS[params.piece] } : {}),
        ...(params.from ? { from: REVIEW_WHY_STANDING_WORDS[params.from] } : {}),
        ...(params.to ? { to: REVIEW_WHY_STANDING_WORDS[params.to] } : {}),
        ...(typeof params.points === 'number' ? { points: String(params.points) } : {}),
    };
    return REVIEW_WHY_TEMPLATES[why.id].replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}

export function describeReviewLabel(label: ReviewMoveLabel): string {
    switch (label) {
        case 'only-move':
            return 'Only move: every other move would have lost a whole standing and more than '
                + `${REVIEW_LABEL_THRESHOLDS.onlyMoveGap} points of winning chances`;
        case 'missed-win':
            return `Missed win: a winning position (a forced mate or at least ${REVIEW_LABEL_THRESHOLDS.winning}% winning chances) let go`;
        case 'slower-mate':
            return 'Slower mate: the mate is still forced, only longer. Not an error';
    }
}
