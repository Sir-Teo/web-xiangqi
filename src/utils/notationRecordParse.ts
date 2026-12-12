import { START_FEN, parseFenBoard, type BoardState, type Side } from './xiangqi';
import { parseMoveLineInNotation, type ParsedNotationLine } from './xiangqiNotation';

/**
 * Reading a whole notation record into moves, for imports.
 */

/** An unreadable `startFen` falls back to the start position so the moves still import. */
export function parseNotationRecord(
    startFen: string | undefined,
    text: string,
    maxMoves = 1024
): ParsedNotationLine {
    let board: BoardState;
    let side: Side = 'w';
    try {
        const parts = String(startFen ?? '').trim().split(/\s+/);
        board = parts[0] ? parseFenBoard(parts[0]) : parseFenBoard(START_FEN);
        if (parts[1] === 'b') side = 'b';
    } catch {
        board = parseFenBoard(START_FEN);
        side = 'w';
    }
    return parseMoveLineInNotation(board, side, text, maxMoves);
}
