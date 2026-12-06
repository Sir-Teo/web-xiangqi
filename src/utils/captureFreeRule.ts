/**
 * Reports the 60-move capture-free counter (FEN field 5). Pikafish draws at `rule60 >= 120`
 * and scales every eval by `v -= v * rule60 / 253`, so a won ending drifts towards level.
 * Report only: the app never adjudicates, since the ruleset is the tournament's call.
 */

/** `position.cpp`: `if (st->rule60 >= 120)` is a draw, in plies. */
export const CAPTURE_FREE_DRAW_PLIES = 120;

/** Where the notice starts: half the budget, early enough to act, late enough not to be noise. */
export const CAPTURE_FREE_REPORT_PLIES = 60;

export interface CaptureFreeReport {
    /** Counted plies since the last capture, discounting extended checking sequences. */
    plies: number;
    /** The same in full moves, which is the unit the rule is named for. */
    moves: number;
    /** Additional counted full moves before the limit; extended checks can delay it. */
    movesLeft: number;
    /** Whether the counter reached the limit; mate/repetition rulings can take precedence. */
    reached: boolean;
}

/** The fifth field of a FEN, or null when it is missing or not a count. */
export function readCaptureFreePlies(fen: string | null | undefined): number | null {
    if (typeof fen !== 'string') return null;
    const field = fen.trim().split(/\s+/)[4];
    if (!field || !/^\d+$/.test(field)) return null;
    const plies = Number(field);
    return Number.isFinite(plies) ? plies : null;
}

export function describeCaptureFree(plies: number | null): CaptureFreeReport | null {
    if (plies === null || !Number.isFinite(plies) || plies < CAPTURE_FREE_REPORT_PLIES) return null;
    const bounded = Math.trunc(plies);
    return {
        plies: bounded,
        moves: Math.floor(bounded / 2),
        movesLeft: Math.max(0, Math.ceil((CAPTURE_FREE_DRAW_PLIES - bounded) / 2)),
        reached: bounded >= CAPTURE_FREE_DRAW_PLIES,
    };
}

export function formatCaptureFreeHeadline(report: CaptureFreeReport): string {
    return `${report.moves} counted moves without a capture`;
}

export function formatCaptureFreeRule(report: CaptureFreeReport): string {
    if (report.reached) {
        return 'The 60-move counter has reached its limit. The engine can score a draw here; ' +
            'mate and repetition rulings take precedence. ' +
            'Play is not stopped here: which ruleset applies is the tournament\'s to decide.';
    }
    const remaining = report.movesLeft === 1 ? '1 move left' : `${report.movesLeft} moves left`;
    return `The engine can draw at 60 counted moves and shades its evaluation towards level ` +
        `as the counter rises. ${remaining}. Extended checking sequences can delay the limit.`;
}
