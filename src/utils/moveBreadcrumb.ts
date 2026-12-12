import type { MoveRecord, MoveTreeNode } from '../hooks/useXiangqi';
import { formatMoveRecordLabel } from './moveNotation';
import { describeMoveNumber } from './moveNumbering';
import { formatRecordInStyle, type XiangqiNotationStyle } from './xiangqiNotation';

export function formatBreadcrumbLabel(
    record: MoveRecord | undefined,
    rootFen: string,
    notationStyle: XiangqiNotationStyle,
    isRoot = false,
): string {
    if (isRoot) return 'Start';
    if (!record) return 'Node';
    // Same numbering as the move list; the accessible title names the ply.
    const { label } = describeMoveNumber(rootFen, record.ply);
    return `${label} ${notationStyle === 'uci' ? formatMoveRecordLabel(record) : formatRecordInStyle(record, notationStyle)}`;
}

export function nodeLabel(
    nodeId: string,
    rootNodeId: string,
    treeNodes: Record<string, Pick<MoveTreeNode, 'record'> | undefined>,
    notationStyle: XiangqiNotationStyle,
    rootFen: string
) {
    return formatBreadcrumbLabel(treeNodes[nodeId]?.record, rootFen, notationStyle, nodeId === rootNodeId);
}
