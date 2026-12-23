import type { MoveRecord, MoveTreeNode } from '../hooks/useXiangqi';
import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { formatMoveRecordLabel } from './moveNotation';
import { describeMoveNumber } from './moveNumbering';
import { formatRecordInStyle, type XiangqiNotationStyle } from './xiangqiNotation';
import '../i18n/messages/en/studyStartup';


export function formatBreadcrumbLabel(
    record: MoveRecord | undefined,
    rootFen: string,
    notationStyle: XiangqiNotationStyle,
    isRoot = false,
    t: Translate = englishTranslate,
): string {
    if (isRoot) return t('studyUi.breadcrumb.start');
    if (!record) return t('studyUi.breadcrumb.node');
    // Same numbering as the move list; the title names the piece and squares.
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
