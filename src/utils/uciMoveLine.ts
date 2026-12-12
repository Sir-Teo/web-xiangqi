/**
 * A plain line of coordinate moves read out of text (tags, comments and variations left
 * out). Kept apart from `moveImport.ts` so startup can count a shared link's moves without
 * carrying the full importer.
 */
import { firstPgnGame as firstGameOnly, pgnMetadataSpans } from './pgnText';
import { MAX_STUDY_LINE_MOVES } from './studyLimits';

export const MAX_MOVE_IMPORT_UCI_MOVES = MAX_STUDY_LINE_MOVES;

export function stripParentheticalVariations(text: string): string {
    if (!text.includes('(')) return text;
    let depth = 0;
    let start = 0;
    let result = '';
    // Copy unchanged ranges rather than visiting every character.
    for (const match of text.matchAll(/[()]/g)) {
        if (match[0] === '(') {
            if (depth === 0) result += text.slice(start, match.index);
            depth += 1;
            result += ' ';
        } else if (depth > 0) {
            depth -= 1;
            result += ' ';
            if (depth === 0) start = match.index + 1;
        }
    }
    return depth === 0 ? result + text.slice(start) : result;
}

/** Removes tags, comments and remarks so only moves remain; the notation importer uses it too. */
export function stripRecordMetadata(text: string): string {
    return stripPgnMetadata(text);
}

export function stripPgnMetadata(text: string): string {
    const source = firstGameOnly(text).text;
    let out = '';
    let cursor = 0;
    for (const span of pgnMetadataSpans(source)) {
        out += source.slice(cursor, span.start) + ' ';
        cursor = span.end;
    }
    return cursor === 0 ? source : out + source.slice(cursor);
}

export const UCI_SQUARE_PATTERN = /[a-i][0-9]/i;
export const UCI_MOVE_PATTERN = /\b([a-i][0-9])([a-i][0-9])\b|\b([a-i][0-9])\s*(?:->|=>|[-x:→–—])\s*([a-i][0-9])\b/gi;
export function extractUciMoveLine(text: string): string[] {
    if (!UCI_SQUARE_PATTERN.test(text)) return [];
    const cleaned = stripParentheticalVariations(stripPgnMetadata(text));
    const moves: string[] = [];
    for (const match of cleaned.matchAll(UCI_MOVE_PATTERN)) {
        // Before the push, so the result never exceeds the cap.
        if (moves.length >= MAX_MOVE_IMPORT_UCI_MOVES) break;
        const from = match[1] ?? match[3];
        const to = match[2] ?? match[4];
        moves.push(`${from}${to}`.toLowerCase());
    }
    return moves;
}
