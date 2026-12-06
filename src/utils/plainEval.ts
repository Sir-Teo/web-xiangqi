import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';

/**
 * Where the bands start, in centipawns from Red's side. A pawn is 100.
 *
 * The review called out `Red POV −0.41` as a readout only an engine user can
 * read; Coach mode says what it means instead. The cut points follow the usual
 * convention in engine GUIs (a third of a pawn is noise, a pawn is a real edge,
 * three pawns is usually decisive), so the words agree with what a strong
 * player would say looking at the same number.
 */
export const PLAIN_EVAL_LEVEL_CP = 35;
export const PLAIN_EVAL_BETTER_CP = 100;
export const PLAIN_EVAL_CLEAR_CP = 200;
export const PLAIN_EVAL_WINNING_CP = 400;

/** Red-perspective centipawns in a sentence: "Red is slightly better". */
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

/**
 * The engine panel's per-line standing ("1.1 behind", "Not exact") for Coach
 * mode. The numbers stay in Pro, where they are what you want.
 */
export function describeStandingPlain(standing: string): string {
    if (standing === 'Best') return 'Best';
    // A bound, not an exact score: true whether or not the search is still running.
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
