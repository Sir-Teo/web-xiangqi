import type { PvLine } from '../hooks/useEngine';

/** The last lines read, so a restarted search of the same position has something to show at once. */
let kept: { position: string; lines: readonly PvLine[] } = { position: '', lines: [] };

/** A request key starts with the position it searches (see `analysisRequestKey` in App). */
const positionOf = (requestKey: string) => requestKey.split('::', 1)[0];

export function keepLines(requestKey: string, lines: readonly PvLine[]): void {
    if (lines.length && lines !== kept.lines) kept = { position: positionOf(requestKey), lines };
}

/** The previous search's lines of the same position; empty after a move. */
export function keptLinesFor(requestKey: string): readonly PvLine[] {
    return kept.position === positionOf(requestKey) ? kept.lines : [];
}
