/**
 * Which phase of the game a move belongs to, split on attacking material (chariots,
 * cannons, horses) rather than move number, with a ply cap on the opening. Phase names
 * match web-katrain's and web-chess's.
 */

import type { BoardState } from './xiangqi';

/** Conventional xiangqi strength: chariot 9, cannon 5, horse 4. */
const PIECE_VALUES: Record<string, number> = { r: 9, c: 5, n: 4 };

/** Both sides, every attacking piece: 2 x (2x9 + 2x5 + 2x4). */
export const FULL_ATTACKING_MATERIAL = 72;

/** Both sides together: a chariot and cannon each (28) is an endgame; two chariots each (36) is not. */
const ENDGAME_MATERIAL = 28;

/** Through move 12, the conventional span of an opening. */
const OPENING_MAX_PLY = 24;

/** At most one pair of cannons or horses exchanged; a chariot trade ends the opening. */
const OPENING_MIN_MATERIAL = 62;

export type GamePhase = 'opening' | 'middleGame' | 'endgame';

export const GAME_PHASES: Array<{ key: GamePhase; label: string }> = [
    { key: 'opening', label: 'Opening' },
    { key: 'middleGame', label: 'Middlegame' },
    { key: 'endgame', label: 'Endgame' },
];

export function getPhaseLabel(phase: GamePhase): string {
    return GAME_PHASES.find(entry => entry.key === phase)?.label ?? 'Opening';
}

/** What one piece is worth for phase purposes. Anything else is worth nothing. */
export function attackingPieceValue(piece: string | null | undefined): number {
    if (!piece) return 0;
    return PIECE_VALUES[piece.toLowerCase()] ?? 0;
}

/** Chariots, cannons and horses left on the board, both sides. */
export function attackingMaterial(board: BoardState): number {
    let total = 0;
    for (const rank of board ?? []) {
        for (const piece of rank ?? []) {
            total += attackingPieceValue(piece);
        }
    }
    return total;
}

/** The phase of the position a move was played in: the stored after-board plus the capture. */
export function getMovePhaseForRecord(
    record: { board: BoardState; captured?: string },
    ply: number,
): GamePhase {
    const material = attackingMaterial(record.board) + attackingPieceValue(record.captured);
    if (material <= ENDGAME_MATERIAL) return 'endgame';
    if (ply <= OPENING_MAX_PLY && material >= OPENING_MIN_MATERIAL) return 'opening';
    return 'middleGame';
}

/** Plies played before the root FEN, so a mid-game root does not restart the phase clock. */
export function plyOffsetFromRootFen(rootFen: string): number {
    const parts = String(rootFen ?? '').trim().split(/\s+/);
    const sideToMove = parts[1];
    // Field 5 is the fullmove counter (as in parseRootPositionFromFen), not the last field.
    const fullmove = Number(parts[5]);
    if (!Number.isFinite(fullmove) || fullmove < 1) return 0;
    return (Math.trunc(fullmove) - 1) * 2 + (sideToMove === 'b' ? 1 : 0);
}
