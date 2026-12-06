type ClockNode = {
    parentId: string | null;
    record?: { captured?: unknown; inCheck?: boolean; sideToMove?: 'w' | 'b' } | null;
};

/**
 * Pikafish's rule-60 counter: a capture resets it (a soldier move does not), and only each side's
 * first ten checks and their replies count.
 */
export function halfmoveClockAtNode(
    tree: Record<string, ClockNode | undefined>,
    nodeId: string,
    rootId: string,
    rootClock: number
): number {
    let clock = 0;
    let base = rootClock;
    const checks = [0, 0];
    let cursor: string | null = nodeId;
    while (cursor && cursor !== rootId) {
        const node: ClockNode | undefined = tree[cursor];
        if (!node) break;
        const record: ClockNode['record'] = node.record;
        if (record?.captured) { base = 0; break; }
        if (record) {
            clock++;
            if (record.inCheck) checks[record.sideToMove === 'b' ? 0 : 1]++;
        }
        cursor = node.parentId;
    }
    // Deduct plies past either side's tenth check (and their replies), each ply once.
    cursor = nodeId;
    while (cursor && cursor !== rootId && (checks[0] > 10 || checks[1] > 10)) {
        const node: ClockNode | undefined = tree[cursor];
        if (!node || node.record?.captured) break;
        const record: ClockNode['record'] = node.record;
        if (record) {
            const mover = record.sideToMove === 'b' ? 0 : 1;
            const previous = node.parentId ? tree[node.parentId]?.record : undefined;
            if ((record.inCheck && checks[mover] > 10)
                || (previous?.inCheck && checks[1 - mover] > 10)) clock--;
            if (record.inCheck) checks[mover]--;
        }
        cursor = node.parentId;
    }
    return base + clock;
}
