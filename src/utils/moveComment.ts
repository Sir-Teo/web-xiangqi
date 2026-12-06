import { truncateText } from './truncateText';

/** A user's note on a move, kept separate from `reviewNote`, which the review overwrites. */

/** Applied on input and when reading storage; sized so a long study still fits a share link. */
export const MAX_MOVE_COMMENT_LENGTH = 500;

/**
 * One line, no braces (`}` would end a PGN comment), capped length; undefined when empty so
 * cleared and never-written are the same state.
 */
export function normalizeMoveComment(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const folded = value
        .replace(/[{}]/g, '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!folded) return undefined;
    return truncateText(folded, MAX_MOVE_COMMENT_LENGTH);
}

export function isSameMoveComment(current: string | undefined, next: string | undefined): boolean {
    return (current ?? '') === (next ?? '');
}

/** Short form for a move-list row, cut at a word boundary where possible. */
export function summarizeMoveComment(comment: string, maxLength = 48): string {
    const normalized = normalizeMoveComment(comment) ?? '';
    if (normalized.length <= maxLength) return normalized;
    const cut = truncateText(normalized, maxLength);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
