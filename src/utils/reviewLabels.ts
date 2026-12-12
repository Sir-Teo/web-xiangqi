import type { ReviewMoveQuality } from './review';

/**
 * Labels the review shows beside a grade. They never change accuracy; a slower mate is
 * graded Good rather than Best, and is not an error. See docs/grading.md.
 */
export type ReviewMoveLabel = 'only-move' | 'missed-win' | 'slower-mate';
export const REVIEW_MOVE_LABELS: readonly ReviewMoveLabel[] = ['only-move', 'missed-win', 'slower-mate'];

/** Every label threshold, in the mover's winning chances (0–100, the grades' curve). */
export const REVIEW_LABEL_THRESHOLDS = {
    /** Winning at or above this; a forced mate for the mover is winning at any distance. */
    winning: 90,
    /** Better at or above this, worse at or below 100 minus it, level between. */
    better: 65,
    /** Only move: the engine's second choice gives up more than this (a mistake or worse). */
    onlyMoveGap: 20,
} as const;

export type ReviewStanding = 'losing' | 'worse' | 'level' | 'better' | 'winning';

const STANDING_RANK: Record<ReviewStanding, number> = { losing: 0, worse: 1, level: 2, better: 3, winning: 4 };

/** One reading from the mover's side. */
export interface MoverReading {
    winPercent: number;
    /** A forced mate in this many moves, by whichever side. */
    mate?: { winner: 'mover' | 'opponent'; moves: number };
}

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

export function formatReviewLabel(label: ReviewMoveLabel): string {
    switch (label) {
        case 'only-move':
            return 'Only move';
        case 'missed-win':
            return 'Missed win';
        case 'slower-mate':
            return 'Slower mate';
    }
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

export function isReviewMoveLabel(value: unknown): value is ReviewMoveLabel {
    return typeof value === 'string' && (REVIEW_MOVE_LABELS as readonly string[]).includes(value);
}
