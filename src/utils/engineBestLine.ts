/**
 * The engine's PV kept with the review's best move, at no extra search cost. Bounded
 * because one is stored per critical moment; 12 plies is past where a tail is trustworthy.
 */
export const MAX_BEST_LINE_PLIES = 12;

const UCI_MOVE = /^[a-i][0-9][a-i][0-9]$/i;

/**
 * The line as stored: lower case, bounded, UCI moves only; undefined (never []) when empty.
 * Applied on read too, since older saves may lack or mangle the field.
 */
export function normalizeBestLine(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const moves: string[] = [];
    for (const entry of value) {
        if (typeof entry !== 'string') break;
        const move = entry.trim().toLowerCase();
        if (!UCI_MOVE.test(move)) break;
        moves.push(move);
        if (moves.length >= MAX_BEST_LINE_PLIES) break;
    }
    return moves.length > 0 ? moves : undefined;
}

/**
 * The line for `bestMove`, or undefined when its first move differs (the two came from
 * different searches).
 */
export function bestLineForMove(bestMove: string | undefined, line: unknown): string[] | undefined {
    const normalized = normalizeBestLine(line);
    if (!normalized || !bestMove) return undefined;
    return normalized[0] === bestMove.trim().toLowerCase() ? normalized : undefined;
}

/** A one-move line only repeats the "Try C2+7" note above it. */
export function isBestLineWorthShowing(line: string[] | undefined): line is string[] {
    return Array.isArray(line) && line.length > 1;
}
