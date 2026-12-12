import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { MAX_CLOUD_RESPONSE_BYTES } from './cloudResponse';
import { BoundedLruCache } from './boundedCache';
import '../i18n/messages/en/utilsTextStartup';
/**
 * Reads the chessdb.cn xiangqi cloud book (象棋云库) for a position. Only the FEN is
 * sent, and only when the reader has turned the lookup on (`App.tsx` owns that switch).
 * API: https://www.chessdb.cn/cloudbook_api_en.html
 */

export const CLOUD_BOOK_ENDPOINT = 'https://www.chessdb.cn/chessdb.php';
export const CLOUD_BOOK_SITE_NAME = 'chessdb.cn';

export interface CloudBookMove {
    uci: string;
    /** Centipawns from the side to move, the convention the service uses. */
    score: number;
    /** 2 is a best move, 1 a good one, 0 a known but worse one. */
    rank: number;
    /** The service's own annotation, e.g. "! (44-02)"; kept verbatim. */
    note: string;
    /** Percent, side to move, when the service reports one. */
    winrate: number | null;
}

export type CloudBookReading =
    | { status: 'ok'; moves: CloudBookMove[] }
    /** The position is not in the book. Common past the opening. */
    | { status: 'unknown' }
    /** The service refused the FEN. */
    | { status: 'invalid' }
    /** The game is over here: checkmate or stalemate. */
    | { status: 'terminal' }
    /** Something the parser did not recognise; treated as no reading. */
    | { status: 'unreadable' };

export function buildCloudBookUrl(fen: string): string {
    const url = new URL(CLOUD_BOOK_ENDPOINT);
    url.searchParams.set('action', 'queryall');
    url.searchParams.set('board', fen.trim());
    return url.toString();
}

const UCI_MOVE = /^[a-i][0-9][a-i][0-9]$/;

/**
 * `move:c3c4,score:1,rank:2,note:! (44-02),winrate:50.08|move:...`
 *
 * Fields split only on commas that start a known key, so free-text notes survive.
 * Non-move-list replies ("unknown", "invalid board", "checkmate", ...) map to a status.
 */
export function parseCloudBookResponse(text: string): CloudBookReading {
    const raw = String(text ?? '');
    // Bound direct parser calls too, before allocating.
    if (raw.length > MAX_CLOUD_RESPONSE_BYTES) return { status: 'unreadable' };
    const body = raw.trim();
    if (!body) return { status: 'unreadable' };
    const lowered = body.toLowerCase();
    if (lowered === 'unknown' || lowered === 'nobestmove') return { status: 'unknown' };
    if (lowered.startsWith('invalid')) return { status: 'invalid' };
    if (lowered === 'checkmate' || lowered === 'stalemate') return { status: 'terminal' };
    if (!lowered.startsWith('move:')) return { status: 'unreadable' };

    const moves: CloudBookMove[] = [];
    for (const entry of body.split('|')) {
        const fields = new Map<string, string>();
        for (const part of entry.split(/,(?=(?:move|score|rank|note|winrate):)/)) {
            const colon = part.indexOf(':');
            if (colon < 0) continue;
            fields.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
        }
        const uci = (fields.get('move') ?? '').toLowerCase();
        if (!UCI_MOVE.test(uci)) continue;
        const scoreRaw = fields.get('score') ?? '';
        const rankRaw = fields.get('rank') ?? '';
        const score = Number(scoreRaw);
        const rank = Number(rankRaw);
        if (!/^-?\d+$/.test(scoreRaw) || !Number.isSafeInteger(score)
            || !/^[012]$/.test(rankRaw)) continue;
        const winrateRaw = fields.get('winrate');
        const winrate = winrateRaw === undefined || winrateRaw === '' ? Number.NaN : Number(winrateRaw);
        moves.push({
            uci,
            score,
            rank,
            note: fields.get('note') ?? '',
            winrate: Number.isFinite(winrate) && winrate >= 0 && winrate <= 100 ? winrate : null,
        });
    }
    if (moves.length === 0) return { status: 'unreadable' };
    // The service orders by score already; sort anyway so a worse move is never first.
    moves.sort((a, b) => b.score - a.score);
    return { status: 'ok', moves };
}

/**
 * A proved result. chessdb scores forced mate as 30000 minus plies, and marks tablebase
 * positions with notes like "! (W-M-0009)" (win, distance-to-mate, 9 plies); other
 * metrics carry no mate distance, so `moves` is null.
 */
export interface CloudForcedResult {
    /** For the side to move. */
    result: 'win' | 'draw' | 'loss';
    /** Moves the winning side needs to mate; null when unknown or drawn. */
    moves: number | null;
    tablebase: boolean;
}

const TABLEBASE_NOTE = /\(([WDL])-([A-Z])-(\d{1,5})\)/;

export function readCloudForcedResult(score: number, note = ''): CloudForcedResult | null {
    const solved = TABLEBASE_NOTE.exec(note);
    if (solved) {
        const result = solved[1] === 'W' ? 'win' : solved[1] === 'L' ? 'loss' : 'draw';
        const moves = result === 'draw' || solved[2] !== 'M' ? null : Math.max(1, Math.ceil(Number(solved[3]) / 2));
        return { result, moves, tablebase: true };
    }
    const plies = 30000 - Math.abs(score);
    if (plies < 0 || plies > 1000) return null;
    return { result: score > 0 ? 'win' : 'loss', moves: Math.max(1, Math.ceil(plies / 2)), tablebase: false };
}

/** "Tablebase: Red mates in 5", "Tablebase: draw", "Black mates in 3". */
export function describeCloudForcedResult(forced: CloudForcedResult, sideToMove: 'w' | 'b', t: Translate = englishTranslate): string {
    let result: string;
    if (forced.result === 'draw') {
        result = t('ut.cloud.draw');
    } else {
        const side = t((forced.result === 'win') === (sideToMove === 'w') ? 'side.red' : 'side.black');
        result = forced.moves === null ? t('ut.cloud.wins', { side }) : t('ut.cloud.matesIn', { side, moves: forced.moves });
    }
    return forced.tablebase ? t('ut.cloud.tablebase', { result }) : result;
}

/** Red-positive pawns to one decimal, or "+M5" for a proved mate. */
export function formatCloudBookScore(score: number, sideToMove: 'w' | 'b', note = ''): string {
    const forced = readCloudForcedResult(score, note);
    if (forced && forced.result !== 'draw' && forced.moves !== null) {
        const redWins = (forced.result === 'win') === (sideToMove === 'w');
        return `${redWins ? '+' : '-'}M${forced.moves}`;
    }
    const redPov = sideToMove === 'b' ? -score : score;
    const pawns = redPov / 100;
    // '+0.0' reads as a sign error.
    const text = pawns.toFixed(1);
    if (text === '0.0' || text === '-0.0') return '0.0';
    return `${pawns > 0 ? '+' : ''}${text}`;
}

/** A bounded LRU cache keyed on the FEN as sent. */
export class CloudBookCache extends BoundedLruCache<CloudBookReading> {}
