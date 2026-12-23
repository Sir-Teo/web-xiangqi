import type { MoveRecord } from '../hooks/useXiangqi';

/** A reviewed move as shown while the reader is asked to better it: without what the engine preferred. */
export function withoutAnswer(record: MoveRecord): MoveRecord {
    return { ...record, bestMove: undefined, reviewNote: undefined, analysis: undefined };
}

/** The tree and the line with one node's answer taken out; the same objects when it holds none. */
export function hideNodeAnswer<Node extends { record?: MoveRecord | null }>(
    nodes: Record<string, Node>, history: MoveRecord[], nodeId: string | undefined,
): { nodes: Record<string, Node>; history: MoveRecord[] } {
    const node = nodeId ? nodes[nodeId] : undefined;
    const record = node?.record;
    if (!node || !record || (!record.bestMove && !record.reviewNote && !record.analysis)) return { nodes, history };
    const hidden = withoutAnswer(record);
    return {
        nodes: { ...nodes, [nodeId!]: { ...node, record: hidden } },
        history: history.map((entry) => entry === record ? hidden : entry),
    };
}
