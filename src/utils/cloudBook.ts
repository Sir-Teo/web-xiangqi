import { BoundedLruCache } from './boundedCache';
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

/** A bounded LRU cache keyed on the FEN as sent. */
export class CloudBookCache extends BoundedLruCache<CloudBookReading> {}
