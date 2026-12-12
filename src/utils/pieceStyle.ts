import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

/** Pieces drawn as traditional characters or as WXF letters (matching the move list). */
export type PieceStyle = 'traditional' | 'letters';

export const PIECE_STYLES: PieceStyle[] = ['traditional', 'letters'];

export function isPieceStyle(value: unknown): value is PieceStyle {
    return value === 'traditional' || value === 'letters';
}

export const PIECE_STYLE_LABELS: Record<PieceStyle, string> = {
    traditional: '帥 將',
    letters: 'K A E',
};

/** What each style looks like, in the reader's language. */
export function pieceStyleDescription(style: PieceStyle, t: Translate = englishTranslate): string {
    return t(style === 'letters' ? 'ut.pieceStyle.letters' : 'ut.pieceStyle.traditional');
}

/** English descriptions; prefer `pieceStyleDescription(style, t)` for text on screen. */
export const PIECE_STYLE_DESCRIPTIONS: Record<PieceStyle, string> = {
    traditional: pieceStyleDescription('traditional'),
    letters: pieceStyleDescription('letters'),
};

const TRADITIONAL: Record<string, string> = {
    K: '帥', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵',
    k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒',
};

/** Named because 帥 (Red) and 將 (Black) are easy to swap by eye. */
export const RED_GENERAL_GLYPH = TRADITIONAL.K;
export const BLACK_GENERAL_GLYPH = TRADITIONAL.k;

/** WXF: E for elephant and H for horse, matching `xiangqiNotation`. */
const LETTERS: Record<string, string> = {
    K: 'K', A: 'A', B: 'E', N: 'H', R: 'R', C: 'C', P: 'P',
};

/** Falls back to the piece code for anything unknown. */
export function pieceLabel(piece: string, style: PieceStyle): string {
    if (style === 'letters') return LETTERS[piece.toUpperCase()] ?? piece;
    return TRADITIONAL[piece] ?? piece;
}
