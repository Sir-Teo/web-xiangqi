import type { SavedMoveTreeNode } from './savedGameFormat';
import { MAX_STUDY_LINE_MOVES } from './studyLimits';
import { normalizeSavedTreePath } from './savedTreePath';

/**
 * Reading a saved line from a share link, for the shared-link plan.
 */

export function decodeSavedTreePathParam(raw: string | null, nodes: SavedMoveTreeNode[] | undefined, moves: readonly string[]): number[] | undefined {
    if (!raw || raw.length > MAX_STUDY_LINE_MOVES * 5) return undefined;
    const parts = raw.split('.');
    if (parts.some(part => !/^\d{1,4}$/.test(part))) return undefined;
    return normalizeSavedTreePath(parts.map(Number), nodes, moves);
}
