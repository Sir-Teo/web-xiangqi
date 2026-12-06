import { isInCheck, kingsFacing, parseFenBoard, type Side } from './xiangqi';

/**
 * The same position with the other side to move (a null move), for showing the opponent's threat.
 * Null when the side to move is in check. The halfmove clock is kept because Pikafish adjudicates
 * from it. Send as a bare `position fen`: no move reaches it.
 */
export function passMoveFen(fen: string): string | null {
    const parts = String(fen ?? '').trim().split(/\s+/);
    if (parts.length < 2) return null;

    const sideToMove: Side = parts[1] === 'b' ? 'b' : 'w';
    if (parts[1] !== 'w' && parts[1] !== 'b') return null;

    let board;
    try {
        board = parseFenBoard(parts[0]);
    } catch {
        return null;
    }

    // The passing side must not be left in check.
    if (kingsFacing(board)) return null;
    if (isInCheck(board, sideToMove)) return null;

    const passed: Side = sideToMove === 'w' ? 'b' : 'w';
    const halfmove = parts[4] ?? '0';
    const parsedFullmove = Number(parts[5]);
    const fullmove = Number.isFinite(parsedFullmove) && parsedFullmove > 0
        ? Math.trunc(parsedFullmove)
        : 1;
    // Black passing hands the move to Red, which is a new full move.
    const nextFullmove = sideToMove === 'b' ? fullmove + 1 : fullmove;

    return `${parts[0]} ${passed} ${parts[2] ?? '-'} ${parts[3] ?? '-'} ${halfmove} ${nextFullmove}`;
}
