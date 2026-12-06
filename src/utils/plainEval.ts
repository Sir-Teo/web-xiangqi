import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';

/** Band thresholds in centipawns (Red's view) for Coach-mode wording, following usual GUI conventions. */
export const PLAIN_EVAL_LEVEL_CP = 35;
export const PLAIN_EVAL_BETTER_CP = 100;
export const PLAIN_EVAL_CLEAR_CP = 200;
export const PLAIN_EVAL_WINNING_CP = 400;

/** E.g. "Red is slightly better". */
export function describeAdvantage(score: number | null | undefined, kind?: EvaluationScoreKind): string | null {
    if (typeof score !== 'number' || !Number.isFinite(score)) return null;
    const side = score < 0 ? 'Black' : 'Red';
    const mate = mateDistanceFromScore(score, kind);
    if (mate !== null) {
        const distance = Math.abs(mate);
        return distance === 0 ? `${side === 'Red' ? 'Black' : 'Red'} is mated` : `${side} mates in ${distance}`;
    }
    const size = Math.abs(score);
    if (size < PLAIN_EVAL_LEVEL_CP) return 'Level';
    if (size < PLAIN_EVAL_BETTER_CP) return `${side} is slightly better`;
    if (size < PLAIN_EVAL_CLEAR_CP) return `${side} is better`;
    if (size < PLAIN_EVAL_WINNING_CP) return `${side} is clearly better`;
    return `${side} is winning`;
}

/** Coach-mode wording for the engine panel's per-line standing. */
export function describeStandingPlain(standing: string): string {
    if (standing === 'Best') return 'Best';
    // A bound, not an exact score.
    if (standing === 'Not exact') return 'Approximate';
    if (standing === 'Equal') return 'As good';
    if (standing === 'Gets mated') return 'Loses';
    if (standing === 'No mate shown') return 'Weaker';
    const behind = /^(\d+(?:\.\d+)?) behind$/.exec(standing);
    if (behind) {
        const pawns = Number(behind[1]);
        return pawns < 0.5 ? 'Nearly as good' : pawns < 1.5 ? 'Weaker' : 'Much weaker';
    }
    if (/ ahead$/.test(standing)) return 'Better';
    return standing;
}
