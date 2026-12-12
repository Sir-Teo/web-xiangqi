import { describeMoveNumber } from './moveNumbering';
import { breadcrumbWindow } from './virtualRows';
import { formatRecordInStyle, type XiangqiNotationStyle } from './xiangqiNotation';
import type { BoardState } from './xiangqi';

/** Moves rendered at once; the rest of a long line folds into gaps that open on demand. */
export const PHONE_MOVE_STRIP_WINDOW = 48;

type StripRecord = { uci: string; piece: string; captured?: string; board: BoardState; ply: number };

export type PhoneMoveStripEntry =
    | {
        kind: 'move';
        /** Index into the line, as jumpToMove takes it. */
        index: number;
        /** "12." before Red's moves and the first shown move; null before Black's otherwise. */
        number: string | null;
        /** Always numbered, for the accessible name. */
        fullNumber: string;
        text: string;
    }
    | { kind: 'gap'; hidden: number; /** The move a tap on the gap brings into the window. */ reveal: number };

/**
 * The phone's move strip: every move of the active line, numbered like a score sheet ("1. C2=5
 * H8+7 2. ..."), windowed around `focus` so a long line renders a bounded number of buttons.
 */
export function phoneMoveStripEntries(
    records: readonly StripRecord[],
    rootFen: string,
    notationStyle: XiangqiNotationStyle,
    focus: number,
    windowSize = PHONE_MOVE_STRIP_WINDOW,
): PhoneMoveStripEntry[] {
    const count = records.length;
    if (count === 0) return [];
    const indices = breadcrumbWindow(count, Math.max(0, Math.min(count - 1, focus)), windowSize);
    const entries: PhoneMoveStripEntry[] = [];
    indices.forEach((index, position) => {
        const previous = indices[position - 1];
        if (previous !== undefined && index - previous > 1) {
            // A gap before the last move reveals forward, one after the first reveals back.
            const reveal = index === count - 1 ? previous + 1 : index - 1;
            entries.push({ kind: 'gap', hidden: index - previous - 1, reveal });
        }
        const record = records[index];
        const { side, label } = describeMoveNumber(rootFen, record.ply);
        const afterGap = previous !== undefined && index - previous > 1;
        entries.push({
            kind: 'move',
            index,
            number: side === 'w' || position === 0 || afterGap ? label : null,
            fullNumber: label,
            text: formatRecordInStyle(record, notationStyle),
        });
    });
    return entries;
}
