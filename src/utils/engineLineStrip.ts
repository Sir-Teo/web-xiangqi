import type { PvLine } from '../hooks/useEngine';
import { parseAnalysisTag } from './engineTags';
import { formatRedPovEngineScore, normalizeEvalForSide } from './engineScore';
import { describePvStanding } from './pvStanding';
import type { Side } from './xiangqi';

/** Lines the Moves tab shows above the move list; the Engine tab has the rest. */
export const ENGINE_STRIP_MAX_LINES = 3;
/** Moves per line before the "+n" tail: about one row of a 320px column. */
export const ENGINE_STRIP_MOVES = 6;

export interface EngineStripLine {
    /** The line's place in the engine's order, from 0. */
    rank: number;
    /** Red's view, one decimal, as everywhere else ("+0.3", "#-4"). */
    scoreText: string;
    tone: 'positive' | 'negative' | 'even';
    /** `describePvStanding`'s English reading; word it with Coach or Pro wording. */
    standing: string;
    depth: number | null;
    moves: string[];
}

/**
 * The live analysis lines for the position on the board, best first, as the Engine tab reads
 * them: only replies to the current request count, so a slower reply for the previous position
 * never shows.
 */
export function readEngineStripLines(
    lines: readonly PvLine[],
    requestKey: string,
    sideToMove: Side,
    maxLines = ENGINE_STRIP_MAX_LINES,
): EngineStripLine[] {
    const current = lines.filter((pv) => parseAnalysisTag(pv.searchTag)?.requestKey === requestKey);
    const best = current[0];
    if (!best) return [];
    return current.slice(0, Math.max(0, maxLines)).map((pv, rank) => {
        const redPov = normalizeEvalForSide(pv.score, sideToMove);
        const depth = Number.parseInt(pv.depth, 10);
        return {
            rank,
            scoreText: formatRedPovEngineScore(pv, sideToMove, 1),
            tone: redPov > 0 ? 'positive' : redPov < 0 ? 'negative' : 'even',
            standing: describePvStanding(best, pv, rank),
            depth: Number.isFinite(depth) && depth > 0 ? depth : null,
            moves: pv.moves,
        };
    });
}

/** Cheap equality for the store selector, so unrelated engine output does not re-render the strip. */
export function sameEngineStripLines(left: readonly EngineStripLine[], right: readonly EngineStripLine[]): boolean {
    return left.length === right.length && left.every((line, index) => {
        const other = right[index];
        return line.scoreText === other.scoreText && line.tone === other.tone && line.standing === other.standing
            && line.depth === other.depth && line.moves.length === other.moves.length
            && line.moves.every((move, moveIndex) => move === other.moves[moveIndex]);
    });
}
