import { MAX_CLOUD_RESPONSE_BYTES } from './cloudResponse';
import { CLOUD_BOOK_ENDPOINT } from './cloudBook';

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

export function buildCloudRuleUrl(rootFen: string, moves: string[]): string {
    const url = new URL(CLOUD_BOOK_ENDPOINT);
    url.searchParams.set('action', 'queryrule');
    url.searchParams.set('board', rootFen.trim());
    url.searchParams.set('movelist', moves.join('|'));
    return url.toString();
}

const UCI_MOVE = /^[a-i][0-9][a-i][0-9]$/;

/** `move:f0f1,rule:none|move:e0d0,rule:ban|...` */
export function parseCloudRuleResponse(text: string): CloudRuleReading {
    const raw = String(text ?? '');
    // Bound direct parser calls too, before allocating.
    if (raw.length > MAX_CLOUD_RESPONSE_BYTES) return { status: 'unreadable' };
    const body = raw.trim();
    if (!body) return { status: 'unreadable' };
    const lowered = body.toLowerCase();
    // "unknown" is an answer, not a broken reply that should be retried.
    if (lowered === 'unknown' || lowered === 'nobestmove') return { status: 'unknown' };
    if (lowered.startsWith('invalid')) return { status: 'invalid' };
    if (lowered === 'checkmate' || lowered === 'stalemate') return { status: 'terminal' };
    if (!lowered.startsWith('move:')) return { status: 'unreadable' };

    const moves: CloudRuleMove[] = [];
    for (const entry of body.split('|')) {
        const match = entry.trim().match(/^move:([a-i][0-9][a-i][0-9]),rule:(none|draw|ban)$/i);
        if (!match) continue;
        const uci = match[1].toLowerCase();
        if (!UCI_MOVE.test(uci)) continue;
        moves.push({ uci, rule: match[2].toLowerCase() as CloudRuleVerdict });
    }
    if (moves.length === 0) return { status: 'unreadable' };
    return { status: 'ok', moves };
}

/** The moves the reader needs to know about, in the order the service gave them. */
export function summarizeCloudRule(moves: CloudRuleMove[]): { banned: string[]; drawing: string[] } {
    return {
        banned: moves.filter((move) => move.rule === 'ban').map((move) => move.uci),
        drawing: moves.filter((move) => move.rule === 'draw').map((move) => move.uci),
    };
}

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
