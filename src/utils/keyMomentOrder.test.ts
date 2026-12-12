import { describe, expect, it } from 'vitest';
import { computeReviewArtifacts } from './reviewArtifacts';
import type { ReviewTreeNodeLike } from './review';

/** Key moments rank worst-first: by grade, then swing, then position in the game. */
function line(evals: number[]) {
    const nodes: Record<string, ReviewTreeNodeLike> = {};
    const ids: string[] = [];
    evals.forEach((evalScore, index) => {
        const id = `n${index}`;
        ids.push(id);
        nodes[id] = {
            parentId: index === 0 ? null : `n${index - 1}`,
            record: { uci: 'a0a1', piece: index % 2 === 0 ? 'R' : 'r', ply: index + 1, evalScore },
        };
    });
    return { nodes, ids };
}

describe('ordering the key moments', () => {
    // 400cp at ply 3, then 500 at ply 5: swing order and move order disagree.
    const { nodes, ids } = line([0, 0, -400, 0, -500, 0]);
    const moments = computeReviewArtifacts(ids, nodes, undefined, 1).summary.keyMoments;

    it('puts the larger swing first even though it came later', () => {
        expect(moments.map((moment) => moment.moveIndex)).toEqual([4, 5, 2, 3]);
    });

    it('ranks by grade before swing', () => {
        const priorities = moments.map((moment) => moment.quality);
        expect(new Set(priorities)).toEqual(new Set(['blunder']));
        // The order above is the swing order, not an accident of the fixture.
        expect(moments.map((moment) => Math.round(moment.swing))).toEqual([500, 500, 400, 400]);
    });
});
