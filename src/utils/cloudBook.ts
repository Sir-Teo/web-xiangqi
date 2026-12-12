import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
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
