import { memo, type KeyboardEvent } from 'react';
import type { MoveRecord } from '../../hooks/useXiangqi';
import { formatBreadcrumbLabel } from '../../utils/moveBreadcrumb';
import { describeMoveWithCheck } from '../../utils/moveNotation';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/studyStartup';

type Props = {
    nodeId: string;
    index: number;
    record?: MoveRecord;
    rootFen: string;
    notationStyle: XiangqiNotationStyle;
    isRoot: boolean;
    isCurrent: boolean;
    isTabStop: boolean;
    hasNext: boolean;
    onFocusIndex: (index: number) => void;
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
};

export const BreadcrumbChip = memo(function BreadcrumbChip({ nodeId, index, record, rootFen, notationStyle, isRoot,
    isCurrent, isTabStop, hasNext, onFocusIndex, onKeyDown }: Props) {
    const { t } = useI18n();
    const label = formatBreadcrumbLabel(record, rootFen, notationStyle, isRoot, t);
    const title = isRoot ? t('studyUi.startPosition') : record
        ? t('studyUi.breadcrumb.plyTitle', { ply: record.ply, move: describeMoveWithCheck(record) }) : t('studyUi.breadcrumb.moveNode');
    return <button
        type="button"
        className={`tree-breadcrumb-chip ${isCurrent ? 'tree-breadcrumb-chip-active' : ''}`}
        onFocus={() => onFocusIndex(index)}
        onKeyDown={event => onKeyDown(event, index)}
        tabIndex={isTabStop ? 0 : -1}
        data-breadcrumb-index={index}
        data-breadcrumb-node-id={nodeId}
        title={title}
        aria-label={isRoot ? title : t('studyUi.breadcrumb.chipLabel', { label, title })}
        aria-current={isCurrent ? 'true' : undefined}
    >
        {label}
        {hasNext ? <span className="tree-breadcrumb-sep" aria-hidden="true">/</span> : null}
    </button>;
});

BreadcrumbChip.displayName = 'BreadcrumbChip';
