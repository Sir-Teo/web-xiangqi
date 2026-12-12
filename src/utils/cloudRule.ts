
/**
 * chessdb.cn's `queryrule` ruling on each move from a line's final position: `ban` repeats
 * a forbidden perpetual check/chase (the mover loses), `draw` repeats to a draw.
 * Sent only with the cloud book on. API: https://www.chessdb.cn/cloudbook_api_en.html
 */

export type CloudRuleVerdict = 'none' | 'draw' | 'ban';

export interface CloudRuleMove {
    uci: string;
    rule: CloudRuleVerdict;
}

export type CloudRuleReading =
    | { status: 'ok'; moves: CloudRuleMove[] }
    /** The service answered with no ruling: cacheable, and distinct from no answer. */
    | { status: 'unknown' }
    /** The service refused the board or the moves. */
    | { status: 'invalid' }
    /** The game is over here: checkmate or stalemate. */
    | { status: 'terminal' }
    | { status: 'unreadable' };

/** The service wants the history it adjudicates from to be at least this long. */
export const CLOUD_RULE_MIN_MOVES = 4;

export interface CloudRuleState {
    /** `unknown` is "asked, and chessdb has no ruling"; `error` is "never got an answer". */
    status: 'off' | 'loading' | 'ok' | 'unknown' | 'error';
    /** Moves the rules forbid here: the side to move loses by playing one. */
    banned: string[];
    /** Moves that would make the repetition a draw. */
    drawing: string[];
    /** The line the answer is for, so a stale one is never drawn. */
    key: string;
}


/** Hide a previous line's verdict during the render before the request effect. */
export function currentCloudRuleState(state: CloudRuleState, key: string, requested: boolean): CloudRuleState {
    if (!requested) return { status: 'off', key, banned: [], drawing: [] };
    if (state.key !== key) return { status: 'loading', key, banned: [], drawing: [] };
    return state;
}
