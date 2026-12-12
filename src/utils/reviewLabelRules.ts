import type { ReviewMoveQuality } from './review';
import type { MoverReading, ReviewStanding, ReviewLabelFacts, ReviewMoveLabel } from './reviewLabels';

/**
 * How a review decides its labels and standings. Only the review's own code grades, so these
 * stay out of reviewLabels.ts, whose label names first paint shows.
 */

/** Every label threshold, in the mover's winning chances (0–100, the grades' curve). */
export const REVIEW_LABEL_THRESHOLDS = {
    /** Winning at or above this; a forced mate for the mover is winning at any distance. */
    winning: 90,
    /** Better at or above this, worse at or below 100 minus it, level between. */
    better: 65,
    /** Only move: the engine's second choice gives up more than this (a mistake or worse). */
    onlyMoveGap: 20,
} as const;

const STANDING_RANK: Record<ReviewStanding, number> = { losing: 0, worse: 1, level: 2, better: 3, winning: 4 };

export function reviewStanding(reading: MoverReading): ReviewStanding {
    if (reading.mate) return reading.mate.winner === 'mover' ? 'winning' : 'losing';
    const win = reading.winPercent;
    if (win >= REVIEW_LABEL_THRESHOLDS.winning) return 'winning';
    if (win >= REVIEW_LABEL_THRESHOLDS.better) return 'better';
    if (win > 100 - REVIEW_LABEL_THRESHOLDS.better) return 'level';
    if (win > 100 - REVIEW_LABEL_THRESHOLDS.winning) return 'worse';
    return 'losing';
}

/** How many steps `after` is below `before` on losing < worse < level < better < winning. */
export function standingDrop(before: ReviewStanding, after: ReviewStanding): number {
    return STANDING_RANK[before] - STANDING_RANK[after];
}

export function classifyReviewLabel(facts: ReviewLabelFacts): ReviewMoveLabel | undefined {
    const { before, after, quality } = facts;
    if ((quality === 'mistake' || quality === 'blunder')
        && reviewStanding(before) === 'winning' && reviewStanding(after) !== 'winning') {
        return 'missed-win';
    }
    // Best play shortens a mate by one move; the engine's own move is never called slower.
    if (!facts.playedBest && before.mate?.winner === 'mover' && after.mate?.winner === 'mover'
        && after.mate.moves > before.mate.moves - 1) {
        return 'slower-mate';
    }
    if (facts.playedBest && facts.alternative && (quality === 'best' || quality === 'good')
        && standingDrop(reviewStanding(before), reviewStanding(facts.alternative)) > 0
        && before.winPercent - facts.alternative.winPercent > REVIEW_LABEL_THRESHOLDS.onlyMoveGap) {
        return 'only-move';
    }
    return undefined;
}

/** The grade shown with a label: a slower mate is not the best move, nor an error. */
export function qualityWithLabel(quality: ReviewMoveQuality, label: ReviewMoveLabel | undefined): ReviewMoveQuality {
    return label === 'slower-mate' && quality === 'best' ? 'good' : quality;
}
