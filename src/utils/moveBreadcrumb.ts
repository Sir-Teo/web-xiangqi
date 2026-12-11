import type { MoveRecord } from '../hooks/useXiangqi';
import { createTranslator, type Translate } from '../i18n/core';
import { formatMoveRecordLabel } from './moveNotation';
import { describeMoveNumber } from './moveNumbering';
import { formatRecordInStyle, type XiangqiNotationStyle } from './xiangqiNotation';

const englishTranslate: Translate = /* @__PURE__ */ createTranslator({});

export function formatBreadcrumbLabel(
    record: MoveRecord | undefined,
    rootFen: string,
    notationStyle: XiangqiNotationStyle,
    isRoot = false,
    t: Translate = englishTranslate,
): string {
    if (isRoot) return t('studyUi.breadcrumb.start');
    if (!record) return t('studyUi.breadcrumb.node');
    // Same numbering as the move list; the accessible title names the ply.
    const { label } = describeMoveNumber(rootFen, record.ply);
    return `${label} ${notationStyle === 'uci' ? formatMoveRecordLabel(record) : formatRecordInStyle(record, notationStyle)}`;
}
