import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import type { BoardState } from './xiangqi';
import '../i18n/messages/en/utilsTextStartup';

export type PieceCode = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P' | 'k' | 'a' | 'b' | 'n' | 'r' | 'c' | 'p';

/**
 * Captures are measured against the game's own start position (a FEN endgame has captured nothing);
 * the material balance is read straight off the board.
 */

const PIECE_VALUES_TENTHS: Record<PieceCode, number> = {
    K: 0, A: 20, B: 20, N: 40, R: 90, C: 45, P: 10,
    k: 0, a: 20, b: 20, n: 40, r: 90, c: 45, p: 10,
};

/** Capturable types in tray order, mirrored for both sides. */
const CAPTURABLE_TYPES = ['r', 'n', 'c', 'a', 'b', 'p'] as const satisfies readonly Lowercase<Exclude<PieceCode, 'K' | 'k'>>[];

const CAPTURED_BY_RED: PieceCode[] = [...CAPTURABLE_TYPES];
const CAPTURED_BY_BLACK: PieceCode[] = CAPTURABLE_TYPES.map((type) => type.toUpperCase() as PieceCode);

const PIECE_CODES = Object.keys(PIECE_VALUES_TENTHS) as PieceCode[];

export interface CapturedPiece {
    piece: PieceCode;
    count: number;
}

export interface MaterialSummary {
    /** Black pieces missing since the start position. */
    redCaptured: CapturedPiece[];
    blackCaptured: CapturedPiece[];
    /** Tenths of a soldier. */
    redMaterialTenths: number;
    blackMaterialTenths: number;
    /** Red's material on the board less Black's. */
    deltaTenths: number;
}

/** A piece's name with its side ("Red horse"), for accessible labels where a glyph alone is ambiguous. */
export function pieceName(piece: PieceCode, t: Translate = englishTranslate): string {
    return t(`ut.piece.${piece}`);
}

/** English piece names; prefer `pieceName(piece, t)` for text on screen. */
export const PIECE_NAMES = Object.fromEntries(
    PIECE_CODES.map((piece) => [piece, pieceName(piece)]),
) as Record<PieceCode, string>;

/** Whole numbers plain, otherwise one decimal place. */
export function formatMaterialValue(valueTenths: number) {
    const value = valueTenths / 10;
    return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);
}

/** Accessible label for a capture tray, which otherwise only shows glyphs. */
export function formatCapturedTrayLabel(
    side: 'Red' | 'Black',
    captured: Array<{ piece: PieceCode; count: number }>,
    t: Translate = englishTranslate,
) {
    const sideName = t(side === 'Red' ? 'side.red' : 'side.black');
    if (captured.length === 0) return t('ut.captured.none', { side: sideName });
    const pieces = captured.map(({ piece, count }) => (
        count > 1 ? t('ut.captured.count', { count, piece: pieceName(piece, t) }) : pieceName(piece, t)
    ));
    return t('ut.captured.list', { side: sideName, pieces: pieces.join(t('ut.list.separator')) });
}

export function isPieceCode(value: string): value is PieceCode {
    return Object.prototype.hasOwnProperty.call(PIECE_VALUES_TENTHS, value);
}

function countPieces(board: BoardState): Record<PieceCode, number> {
    const counts = PIECE_CODES.reduce((acc, code) => {
        acc[code] = 0;
        return acc;
    }, {} as Record<PieceCode, number>);
    for (const row of board) {
        for (const piece of row) {
            if (piece && isPieceCode(piece)) counts[piece] += 1;
        }
    }
    return counts;
}

/** @param startBoard the game's root position, not the standard opening set */
export function summarizeMaterial(board: BoardState, startBoard: BoardState): MaterialSummary {
    const now = countPieces(board);
    const start = countPieces(startBoard);

    const captured = (pieces: PieceCode[]): CapturedPiece[] => pieces
        // More than at the start only if the start was edited; count as none taken.
        .map((piece) => ({ piece, count: Math.max(0, start[piece] - now[piece]) }))
        .filter((item) => item.count > 0);

    const valueOf = (items: CapturedPiece[]) => items.reduce(
        (sum, item) => sum + PIECE_VALUES_TENTHS[item.piece] * item.count,
        0
    );

    const onBoard = (isRed: boolean) => PIECE_CODES.reduce(
        (sum, code) => (code === code.toUpperCase()) === isRed
            ? sum + PIECE_VALUES_TENTHS[code] * now[code]
            : sum,
        0
    );

    const redCaptured = captured(CAPTURED_BY_RED);
    const blackCaptured = captured(CAPTURED_BY_BLACK);

    return {
        redCaptured,
        blackCaptured,
        redMaterialTenths: valueOf(redCaptured),
        blackMaterialTenths: valueOf(blackCaptured),
        deltaTenths: onBoard(true) - onBoard(false),
    };
}
