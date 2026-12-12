import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { isPieceCode, pieceName } from './material';
import '../i18n/messages/en/utilsTextStartup';

const PIECE_LABELS: Record<string, string> = {
    K: '帥',
    A: '仕',
    B: '相',
    N: '傌',
    R: '俥',
    C: '炮',
    P: '兵',
    k: '將',
    a: '士',
    b: '象',
    n: '馬',
    r: '車',
    c: '砲',
    p: '卒',
};

export interface MoveNotationRecord {
    uci: string;
    piece: string;
    captured?: string;
    /** Whether this move left the opponent in check; see `describeMoveWithCheck`. */
    inCheck?: boolean;
}

function splitUciMove(uci: string) {
    const normalized = String(uci || '').trim();
    if (!/^[a-i][0-9][a-i][0-9]$/i.test(normalized)) {
        return null;
    }
    return {
        from: normalized.slice(0, 2),
        to: normalized.slice(2, 4),
    };
}

export function formatUciMove(uci: string, separator = '→'): string {
    const parts = splitUciMove(uci);
    if (!parts) return String(uci || '').toUpperCase();
    return `${parts.from.toUpperCase()}${separator}${parts.to.toUpperCase()}`;
}

export function formatUciLine(moves: string[], maxMoves = 7): string {
    const visibleMoves = moves.slice(0, maxMoves).map((move) => formatUciMove(move)).join(' ');
    const remainingMoves = moves.length - maxMoves;
    return remainingMoves > 0 ? `${visibleMoves} +${remainingMoves}` : visibleMoves;
}

export function formatMoveRecordLabel(record: MoveNotationRecord): string {
    const piece = PIECE_LABELS[record.piece] ?? record.piece.toUpperCase();
    return `${piece} ${formatUciMove(record.uci, record.captured ? '×' : '→')}`;
}

function namePiece(piece: string | undefined, t: Translate): string | undefined {
    return piece && isPieceCode(piece) ? pieceName(piece, t) : undefined;
}

export function formatMoveRecordTitle(record: MoveNotationRecord, t: Translate = englishTranslate): string {
    const piece = namePiece(record.piece, t) ?? record.piece.toUpperCase();
    const parts = splitUciMove(record.uci);
    if (!parts) return `${piece} ${record.uci.toUpperCase()}`;

    const from = parts.from.toUpperCase();
    const to = parts.to.toUpperCase();
    if (!record.captured) return t('ut.move.moves', { piece, from, to });

    const captured = namePiece(record.captured, t);
    return captured
        ? t('ut.move.captures', { piece, from, captured, to })
        : t('ut.move.capturesOn', { piece, from, to });
}

/**
 * The description plus a spoken check: WXF's `+` already means "advance", so check is said in
 * words. Separate from `formatMoveRecordTitle` because the live region adds its own `Check.`.
 */
export function describeMoveWithCheck(record: MoveNotationRecord, t: Translate = englishTranslate): string {
    const title = formatMoveRecordTitle(record, t);
    return record.inCheck ? t('ut.move.givingCheck', { move: title }) : title;
}
