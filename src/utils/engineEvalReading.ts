/** Legacy numeric mate encoding, retained for existing saved games. */
export const MATE_SCORE_BASE = 30000;
export type EvaluationScoreKind = 'cp' | 'mate';

/** Marks an explicit centipawn reading that falls in the mate range; nothing else needs storing. */
export function evaluationKindOverride(score: number, kind: unknown): EvaluationScoreKind | undefined {
    return kind === 'cp' && mateDistanceFromScore(score) !== null ? 'cp' : undefined;
}

/** Mate distance in moves for a sentinel score, or null. Signed like the score (+ Red). */
export function mateDistanceFromScore(score: number, kind?: EvaluationScoreKind): number | null {
    if (!Number.isFinite(score) || kind === 'cp') return null;
    const distance = MATE_SCORE_BASE - Math.abs(score);
    if (distance < 0 || distance > MATE_SCORE_BASE / 2) return null;
    return score >= 0 ? distance : -distance;
}

/**
 * The eval-bar reading for the running search and whether it is exact. A bound
 * (`lowerbound`/`upperbound`) shows until an exact score arrives but never replaces one.
 * Score and flag share one value so they are always reset together.
 */
export interface EvalReading {
    /** The evaluation to show, or null when this search has said nothing yet. */
    score: number | null;
    /** Whether `score` came from an exact reading rather than a bound. */
    exact: boolean;
    kind?: EvaluationScoreKind;
}

/**
 * Pawns to `decimals` places, or `+M3`/`-M3` for a mate sentinel; null if non-finite.
 * The sign comes from the score because a black mate-in-0 has distance `-0`.
 */
export function formatEvaluationText(score: number, decimals = 2, kind?: EvaluationScoreKind): string | null {
    if (!Number.isFinite(score)) return null;
    const mateDistance = mateDistanceFromScore(score, kind);
    if (mateDistance !== null) {
        return `${score < 0 ? '-' : '+'}M${Math.abs(mateDistance)}`;
    }
    return `${score > 0 ? '+' : ''}${(score / 100).toFixed(decimals)}`;
}
