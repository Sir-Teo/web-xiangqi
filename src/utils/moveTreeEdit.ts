import type { MoveTreeNode } from '../hooks/useXiangqi';

/** `nodeId` and its descendants, unordered; iterative because lines can be long. */
export function collectSubtreeIds(treeNodes: Record<string, MoveTreeNode>, nodeId: string): string[] {
    if (!treeNodes[nodeId]) return [];
    const ids: string[] = [];
    const stack = [nodeId];
    while (stack.length > 0) {
        const id = stack.pop()!;
        ids.push(id);
        for (const childId of treeNodes[id]?.childrenIds ?? []) stack.push(childId);
    }
    return ids;
}

/** Returns the same object when nothing changes (root or unknown id); untouched nodes are shared. */
export function removeSubtree(
    treeNodes: Record<string, MoveTreeNode>,
    rootNodeId: string,
    nodeId: string
): { tree: Record<string, MoveTreeNode>; removedIds: string[] } {
    const node = treeNodes[nodeId];
    if (!node || nodeId === rootNodeId || !node.parentId) {
        return { tree: treeNodes, removedIds: [] };
    }
    const removedIds = collectSubtreeIds(treeNodes, nodeId);
    const removed = new Set(removedIds);
    const tree: Record<string, MoveTreeNode> = {};
    for (const [id, entry] of Object.entries(treeNodes)) {
        if (removed.has(id)) continue;
        tree[id] = entry;
    }
    const parent = treeNodes[node.parentId];
    if (parent) {
        tree[node.parentId] = {
            ...parent,
            childrenIds: parent.childrenIds.filter((childId) => childId !== nodeId),
        };
    }
    return { tree, removedIds };
}
