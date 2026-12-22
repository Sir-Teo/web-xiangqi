import { boardToFen, cloneBoardState, isInCheck, kingsFacing, otherSide, parseFenBoard, pieceSide, type Side } from './xiangqi';

/**
 * What each piece is worth to its owner in this position, by the engine's own network: the
 * evaluation with the piece on the board, less the evaluation with it gone. No search runs, so
 * a value says how the network rates the piece where it stands, not what a tactic would win.
 */
export interface PieceValue {
    file: number;
    rank: number;
    piece: string;
    /** Pawns, positive when the piece helps its owner; null where the engine cannot say. */
    value: number | null;
    /** Compared with other pieces of its kind (`USUAL_PIECE_VALUES`). */
    standing: 'strong' | 'usual' | 'weak' | null;
}

/** One position to evaluate: the piece taken off, and the `position` command, or null when that position is illegal. */
export interface PieceRemoval { file: number; rank: number; piece: string; command: string | null }

/**
 * The middle 80% of each piece's values over 474 positions from master games. A piece above
 * its range is worth more than nine in ten of its kind, one below it less than nine in ten.
 */
export const USUAL_PIECE_VALUES: Readonly<Record<string, readonly [low: number, high: number]>> = {
    r: [4.7, 7.1], c: [3, 5.1], n: [2.5, 4.7], b: [0.3, 2.6], a: [0.1, 1.9], p: [0, 1.2],
};

/**
 * The commands to send: the position itself, and it without each piece but the kings. Null when
 * the side to move is in check, which the engine does not evaluate. The engine exits on a
 * position whose king can be captured, so taking off a piece that shields one is left out.
 */
export function pieceValueCommands(fen: string): { base: string; removals: PieceRemoval[] } | null {
    const [placement, turn] = String(fen ?? '').trim().split(/\s+/);
    if (turn !== 'w' && turn !== 'b') return null;
    const side: Side = turn;
    let board;
    try { board = parseFenBoard(placement); } catch { return null; }
    if (kingsFacing(board) || isInCheck(board, side) || isInCheck(board, otherSide(side))) return null;
    const removals: PieceRemoval[] = [];
    for (let rank = 0; rank < board.length; rank++) {
        for (let file = 0; file < board[rank].length; file++) {
            const piece = board[rank][file];
            if (!piece || piece.toLowerCase() === 'k') continue;
            const without = cloneBoardState(board);
            without[rank][file] = '';
            const legal = !kingsFacing(without) && !isInCheck(without, side) && !isInCheck(without, otherSide(side));
            removals.push({ file, rank, piece, command: legal ? `position fen ${boardToFen(without, side)}` : null });
        }
    }
    return { base: `position fen ${boardToFen(board, side)}`, removals };
}

/** Red-positive pawns from the engine's "Final evaluation" line; null in check or unreadable. */
export function parseStaticEval(line: string | null): number | null {
    const match = String(line ?? '').match(/^Final evaluation\s+([+-]?\d+(?:\.\d+)?)\s+\(white side\)/);
    return match ? Number(match[1]) : null;
}

export function pieceValueOf(removal: PieceRemoval, base: number, without: number | null): PieceValue {
    const { file, rank, piece } = removal;
    if (without === null) return { file, rank, piece, value: null, standing: null };
    const forRed = base - without;
    const value = Math.round((pieceSide(piece) === 'w' ? forRed : -forRed) * 10) / 10;
    const [low, high] = USUAL_PIECE_VALUES[piece.toLowerCase()];
    return { file, rank, piece, value, standing: value > high ? 'strong' : value < low ? 'weak' : 'usual' };
}

/** Every piece's value, or null when the engine cannot evaluate the position (check, or no engine). */
export async function readPieceValues(fen: string, evaluate: (command: string) => Promise<string | null>): Promise<PieceValue[] | null> {
    const commands = pieceValueCommands(fen);
    if (!commands) return null;
    const [baseLine, ...lines] = await Promise.all([commands.base, ...commands.removals.map(({ command }) => command)]
        .map((command) => command ? evaluate(command) : Promise.resolve(null)));
    const base = parseStaticEval(baseLine);
    return base === null ? null : commands.removals.map((removal, index) => pieceValueOf(removal, base, parseStaticEval(lines[index])));
}
