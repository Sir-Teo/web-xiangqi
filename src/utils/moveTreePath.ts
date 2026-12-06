/** Moves from the root to a node; the engine needs the history to apply xiangqi repetition rules. */
export interface MoveTreePathNode {
    parentId: string | null;
    record?: { uci?: string } | null;
}

export const MOVE_TREE_ROOT_ID = 'root';

export function getMovesToNode(
    treeNodes: Record<string, MoveTreePathNode | undefined>,
    nodeId: string,
    rootId: string = MOVE_TREE_ROOT_ID
): string[] {
    const moves: string[] = [];
    const seen = new Set<string>();
    let current: string | null = nodeId;

    while (current && current !== rootId) {
        // Guard against a cyclic tree.
        if (seen.has(current)) break;
        seen.add(current);

        const node: MoveTreePathNode | undefined = treeNodes[current];
        const uci = node?.record?.uci;
        if (!uci) break;

        moves.push(uci);
        current = node.parentId;
    }

    return moves.reverse();
}

/** Store an address only when UCI moves alone would choose another sibling. */
export function distinctMoveTreePath(
    nodes: Record<string, { childrenIds: string[]; record?: { uci?: string } }>,
    rootId: string,
    nodeIds: readonly string[],
): number[] | undefined {
    const path: number[] = [];
    let parent = nodes[rootId];
    let ambiguous = false;
    for (const id of nodeIds) {
        const node = nodes[id];
        const index = parent?.childrenIds.indexOf(id) ?? -1;
        const uci = node?.record?.uci;
        if (index < 0 || !uci) return undefined;
        if (parent.childrenIds.findIndex(child => nodes[child]?.record?.uci === uci) !== index) ambiguous = true;
        path.push(index);
        parent = node;
    }
    return ambiguous ? path : undefined;
}
