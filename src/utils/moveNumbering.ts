import { plyOffsetFromRootFen } from './gamePhase';
import type { Side } from './xiangqi';

/**
 * Move number and side for a 1-based line ply, offset by the root FEN's fullmove counter (a study
 * starting at move 20 numbers its first move 20).
 */
export interface MoveNumbering {
    moveNumber: number;
    side: Side;
    /** `20.` for Red, `20...` for Black. */
    label: string;
}

export function describeMoveNumber(rootFen: string, ply: number): MoveNumbering {
    const linePly = Math.max(1, Math.trunc(Number(ply) || 1));
    const absolutePly = plyOffsetFromRootFen(rootFen) + linePly;
    const side: Side = absolutePly % 2 === 1 ? 'w' : 'b';
    const moveNumber = Math.floor((absolutePly - 1) / 2) + 1;
    return {
        moveNumber,
        side,
        label: side === 'w' ? `${moveNumber}.` : `${moveNumber}...`,
    };
}
