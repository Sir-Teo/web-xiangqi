/** Reading an exercise off the move tree, for the runners beside the board (puzzles, openings). */
import type { MoveTreeNode } from '../hooks/useXiangqi';

export const samePosition = (a: string, b: string) => a.split(' ').slice(0, 2).join(' ') === b.split(' ').slice(0, 2).join(' ');

/** The moves from the root to `nodeId`, with their node ids. */
export function linePath(treeNodes: Record<string, MoveTreeNode>, nodeId: string) {
    const ids: string[] = [];
    const moves: string[] = [];
    let id: string | null = nodeId;
    while (id && treeNodes[id]?.record && ids.length < 4_000) {
        ids.push(id);
        moves.push(treeNodes[id].record!.uci);
        id = treeNodes[id].parentId;
    }
    return { ids: ids.reverse(), moves: moves.reverse(), rootId: id ?? nodeId };
}
