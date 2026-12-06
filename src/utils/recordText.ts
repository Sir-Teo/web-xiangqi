import { describeMoveNumber } from './moveNumbering';
import { formatRecordInStyle, type XiangqiNotationStyle } from './xiangqiNotation';
import type { BoardState } from './xiangqi';

type RecordLike = { uci: string; piece: string; captured?: string; board: BoardState; ply: number };

/** Plain numbered record in the reader's notation, one move pair per line; a Black-first line gets `1...`. */
export function formatRecordText(
    records: RecordLike[],
    rootFen: string,
    style: XiangqiNotationStyle
): string {
    const lines: string[] = [];
    let pending: string | null = null;
    for (const record of records) {
        const { moveNumber, side } = describeMoveNumber(rootFen, record.ply);
        const text = formatRecordInStyle(record, style);
        if (side === 'w') {
            if (pending !== null) lines.push(pending);
            pending = `${moveNumber}. ${text}`;
        } else if (pending !== null) {
            lines.push(`${pending} ${text}`);
            pending = null;
        } else {
            lines.push(`${moveNumber}. ... ${text}`);
        }
    }
    if (pending !== null) lines.push(pending);
    return lines.join('\n');
}
