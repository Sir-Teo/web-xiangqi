import type { BoardState } from './xiangqi';

/**
 * Stable piece ids so DOM nodes animate across moves. Ids carry over only when the boards differ
 * by one move, forward or backward (so undo slides too); any other jump rebuilds every id under a
 * new generation.
 */
export interface PieceIdentityState {
    /** Kept so the same board returns the same state, making render-time calls idempotent. */
    board: BoardState;
    /** `''` where the square is empty. */
    ids: string[][];
    movedTo: { file: number; rank: number } | null;
    /** Bumped whenever ids are rebuilt, so a stale key cannot be reused. */
    generation: number;
    serial: number;
}

function emptyIds(): string[][] {
    return Array.from({ length: 10 }, () => Array<string>(9).fill(''));
}

function buildFresh(board: BoardState, generation: number): PieceIdentityState {
    const ids = emptyIds();
    let serial = 0;
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            if (!board[rank]?.[file]) continue;
            ids[rank][file] = `g${generation}p${serial}`;
            serial += 1;
        }
    }
    return { board, ids, movedTo: null, generation, serial };
}

interface ChangedSquare {
    file: number;
    rank: number;
    before: string;
    after: string;
}

function changedSquares(previous: BoardState, next: BoardState, limit: number): ChangedSquare[] | null {
    const changed: ChangedSquare[] = [];
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            const before = previous[rank]?.[file] ?? '';
            const after = next[rank]?.[file] ?? '';
            if (before === after) continue;
            if (changed.length === limit) return null;
            changed.push({ file, rank, before, after });
        }
    }
    return changed;
}

/** Pairs the two changed squares as one move in either direction, or null. */
function readSingleMove(
    changed: ChangedSquare[]
): { departure: ChangedSquare; arrival: ChangedSquare } | null {
    const [first, second] = changed;
    const forward = second.after !== '' && first.before === second.after;
    const backward = first.after !== '' && second.before === first.after;
    // Both directions valid means two pieces swapped, which no single move does.
    if (forward === backward) return null;
    return forward
        ? { departure: first, arrival: second }
        : { departure: second, arrival: first };
}

/** Pure, and returns `previous` for the same board, so it is safe to call during render. */
export function nextPieceIdentityState(
    previous: PieceIdentityState | null,
    board: BoardState
): PieceIdentityState {
    if (!previous) return buildFresh(board, 0);
    if (previous.board === board) return previous;

    const changed = changedSquares(previous.board, board, 2);

    // Same position in a different array: keep the ids.
    if (changed && changed.length === 0) {
        return { ...previous, board, movedTo: null };
    }

    const move = changed?.length === 2 ? readSingleMove(changed) : null;
    if (!move) return buildFresh(board, previous.generation + 1);

    const { departure, arrival } = move;
    const ids = previous.ids.map((row) => row.slice());
    ids[arrival.rank][arrival.file] = previous.ids[departure.rank][departure.file];
    // Undoing a capture restores a piece on the departure square; it needs a fresh id.
    let serial = previous.serial;
    if (departure.after === '') {
        ids[departure.rank][departure.file] = '';
    } else {
        ids[departure.rank][departure.file] = `g${previous.generation}p${serial}`;
        serial += 1;
    }

    return {
        board,
        ids,
        movedTo: { file: arrival.file, rank: arrival.rank },
        generation: previous.generation,
        serial,
    };
}
