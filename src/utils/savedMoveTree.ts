import { normalizeRecordedResult } from './recordedResult';
import { normalizeStudyAnalysis } from './studyAnalysis';
import { normalizeMoveEvaluation } from './moveEvaluation';
import { normalizeMoveGlyphs } from './moveGlyphs';
import type { MoveTreeNode } from '../hooks/useXiangqi';
import type { SavedMoveTreeNode } from './savedGameFormat';
import { normalizeMoveComment } from './moveComment';

/** The stored projection excludes automatic scores and runtime board state. */
function sameStoredNode(left: MoveTreeNode | undefined, right: MoveTreeNode): boolean {
    if (left === right) return true;
    if (!left || (left.childrenIds !== right.childrenIds
        && (left.childrenIds.length !== right.childrenIds.length || left.childrenIds.some((id, index) => id !== right.childrenIds[index])))) return false;
    const a = left.record, b = right.record;
    if (!a || !b) return a === b;
    if (a.uci !== b.uci || a.comment !== b.comment || a.nags !== b.nags
        || a.recordedResult !== b.recordedResult || a.analysis !== b.analysis
        || Boolean(a.persistEvaluation) !== Boolean(b.persistEvaluation)) return false;
    return !a.persistEvaluation || (a.evalScore === b.evalScore && a.evalDepth === b.evalDepth
        && a.evalScoreKind === b.evalScoreKind && a.quality === b.quality);
}

/**
 * Memoized serializer: reuses the last snapshot when only non-persisted fields (automatic scores)
 * changed. Inputs and outputs are immutable.
 */
export function createSavedMoveTreeSerializer() {
    let previous: { tree: Record<string, MoveTreeNode>; root: string; size: number; saved: SavedMoveTreeNode[] } | undefined;
    const serialize = (tree: Record<string, MoveTreeNode>, root: string): SavedMoveTreeNode[] => {
        const cached = previous;
        if (cached?.tree === tree && cached.root === root) return cached.saved;
        const keys = Object.keys(tree);
        if (cached && cached.root === root && keys.length === cached.size
            && keys.every(id => sameStoredNode(cached.tree[id], tree[id]))) {
            cached.tree = tree;
            return cached.saved;
        }
        const saved = serializeSavedMoveTree(tree, root);
        previous = { tree, root, size: keys.length, saved };
        return saved;
    };
    return Object.assign(serialize, { clear: () => { previous = undefined; } });
}

/**
 * The move tree as written to storage and share links. Only ancestors on the current path are
 * tracked, which breaks cycles without dropping shared subtrees. Empty `children` and `comment`
 * are omitted to keep share links short.
 */
export function serializeSavedMoveTree(
    treeNodes: Record<string, MoveTreeNode>,
    parentId: string,
    seen = new Set<string>()
): SavedMoveTreeNode[] {
    const parent = treeNodes[parentId];
    if (!parent || seen.has(parentId)) return [];

    const output: SavedMoveTreeNode[] = [];
    const ancestors = new Set(seen);
    ancestors.add(parentId);
    const stack: Array<{ id: string; index: number; output: SavedMoveTreeNode[]; owner?: SavedMoveTreeNode }> = [
        { id: parentId, index: 0, output },
    ];
    while (stack.length) {
        const frame = stack[stack.length - 1];
        const childrenIds = treeNodes[frame.id].childrenIds;
        if (frame.index === childrenIds.length) {
            if (frame.owner && frame.output.length) frame.owner.children = frame.output;
            ancestors.delete(frame.id);
            stack.pop();
            continue;
        }
        const childId = childrenIds[frame.index++];
        const child = treeNodes[childId];
        const uci = child?.record?.uci;
        if (!uci) continue;
        const comment = normalizeMoveComment(child.record?.comment);
        const analysis = normalizeStudyAnalysis(child.record?.analysis, undefined, uci);
        const nags = normalizeMoveGlyphs(child.record?.nags);
        const saved: SavedMoveTreeNode = { uci, ...(nags ? { nags } : {}), ...(normalizeRecordedResult(child.record?.recordedResult) ? { recordedResult: normalizeRecordedResult(child.record?.recordedResult) } : {}), ...(comment ? { comment } : {}), ...(analysis ? { analysis } : {}), ...(child.record?.persistEvaluation ? normalizeMoveEvaluation(child.record) : {}) };
        frame.output.push(saved);
        // Keep a repeated move but don't descend into it again on this path.
        if (ancestors.has(childId) || child.childrenIds.length === 0) continue;
        ancestors.add(childId);
        stack.push({ id: childId, index: 0, output: [], owner: saved });
    }
    return output;
}
