import { humanMoveLikelihoods } from './humanMoves';
import { getMovesToNode, type MoveTreePathNode } from './moveTreePath';
import type { ReviewKeyMoment } from './review';
import { parseFenBoard, uciToSquare, type BoardState, type Side } from './xiangqi';

/** From this share on, a mistake is one the position invites. */
const TEMPTING = 0.25;

export function positionAfter(rootFen: string, moves: string[]): { board: BoardState; side: Side } {
    const board = parseFenBoard(rootFen);
    for (const move of moves) {
        const from = uciToSquare(move.slice(0, 2));
        const to = uciToSquare(move.slice(2, 4));
        if (!from || !to) break;
        board[to.rank][to.file] = board[from.rank][from.file];
        board[from.rank][from.file] = '';
    }
    const blackStarts = rootFen.trim().split(/\s+/)[1] === 'b';
    return { board, side: blackStarts === (moves.length % 2 === 0) ? 'b' : 'w' };
}

/**
 * The mistakes and blunders many casual players would have made too, by move index, with the
 * whole percentage of them the human move network expects to. Empty when it could not be loaded.
 */
export async function findTemptingMistakes(
    moments: ReviewKeyMoment[], treeNodes: Record<string, MoveTreePathNode | undefined>, rootFen: string, likelihoods = humanMoveLikelihoods,
): Promise<Map<number, number>> {
    const found = new Map<number, number>();
    for (const moment of moments) {
        if (moment.quality === 'inaccuracy') continue;
        const line = getMovesToNode(treeNodes, moment.nodeId);
        if (line.at(-1) !== moment.playedMove) continue;
        const before = line.slice(0, -1);
        const { board, side } = positionAfter(rootFen, before);
        const answer = await likelihoods(board, side, before.at(-1) ?? null, 0);
        if (!answer) break;
        const share = answer.get(moment.playedMove) ?? 0;
        if (share >= TEMPTING) found.set(moment.moveIndex, Math.round(share * 100));
    }
    return found;
}
