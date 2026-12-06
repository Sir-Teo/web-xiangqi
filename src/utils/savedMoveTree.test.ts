import { describe, expect, it } from 'vitest';
import { serializeSavedMoveTree } from './savedMoveTree';
import type { MoveTreeNode } from '../hooks/useXiangqi';

/** A tree of `id -> children`, with each node's move named after its id. */
function tree(shape: Record<string, string[]>, rootId = 'root'): Record<string, MoveTreeNode> {
    const nodes: Record<string, MoveTreeNode> = {};
    for (const [id, childrenIds] of Object.entries(shape)) {
        nodes[id] = {
            id,
            parentId: null,
            childrenIds,
            record: id === rootId ? undefined : ({ uci: id } as MoveTreeNode['record']),
        };
    }
    return nodes;
}

describe('writing a study out', () => {
    it('writes a straight line as a chain', () => {
        const nodes = tree({ root: ['a'], a: ['b'], b: ['c'], c: [] });
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([
            { uci: 'a', children: [{ uci: 'b', children: [{ uci: 'c' }] }] },
        ]);
    });

    it('leaves the children key off a move with none', () => {
        // The reader treats a missing key as empty, and share links should stay short.
        expect(serializeSavedMoveTree(tree({ root: ['a'], a: [] }), 'root')).toEqual([{ uci: 'a' }]);
    });

    it('keeps every branch, in the order they were explored', () => {
        const nodes = tree({ root: ['a', 'b'], a: ['a1', 'a2'], a1: [], a2: [], b: [] });
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([
            { uci: 'a', children: [{ uci: 'a1' }, { uci: 'a2' }] },
            { uci: 'b' },
        ]);
    });

    it('writes an empty tree as nothing rather than failing', () => {
        expect(serializeSavedMoveTree(tree({ root: [] }), 'root')).toEqual([]);
        expect(serializeSavedMoveTree({}, 'root')).toEqual([]);
        expect(serializeSavedMoveTree(tree({ root: ['a'] }), 'missing')).toEqual([]);
    });

    it('skips a child that is missing or carries no move', () => {
        const nodes = tree({ root: ['a', 'ghost', 'b'], a: [], b: [] });
        delete nodes.ghost;
        nodes.root.childrenIds = ['a', 'ghost', 'b', 'blank'];
        nodes.blank = { id: 'blank', parentId: 'root', childrenIds: [] };
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([{ uci: 'a' }, { uci: 'b' }]);
    });
});

describe('the cycle guard', () => {
    it('terminates on a node that points back at itself', () => {
        // Unguarded, a cycle recurses forever during a save. The guard fires on the second visit,
        // so the repeat is written once without its children.
        const nodes = tree({ root: ['a'], a: ['a'] });
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([
            { uci: 'a', children: [{ uci: 'a' }] },
        ]);
    });

    it('terminates on a longer loop', () => {
        const nodes = tree({ root: ['a'], a: ['b'], b: ['c'], c: ['a'] });
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([
            { uci: 'a', children: [{ uci: 'b', children: [{ uci: 'c', children: [{ uci: 'a' }] }] }] },
        ]);
    });

    it('writes a shared subtree under both branches that reach it', () => {
        // `seen` is per branch: a shared set would drop a transposition's second subtree.
        const nodes = tree({ root: ['a', 'b'], a: ['shared'], b: ['shared'], shared: ['end'], end: [] });
        expect(serializeSavedMoveTree(nodes, 'root')).toEqual([
            { uci: 'a', children: [{ uci: 'shared', children: [{ uci: 'end' }] }] },
            { uci: 'b', children: [{ uci: 'shared', children: [{ uci: 'end' }] }] },
        ]);
    });

    it('survives a deep chain without blowing the stack', () => {
        const shape: Record<string, string[]> = { root: ['n0'] };
        const length = 10_000;
        for (let i = 0; i < length; i += 1) shape[`n${i}`] = i === length - 1 ? [] : [`n${i + 1}`];
        let children = serializeSavedMoveTree(tree(shape), 'root');
        let count = 0;
        while (children.length) {
            expect(children.length).toBe(1);
            expect(children[0].uci).toBe(`n${count++}`);
            children = children[0].children ?? [];
        }
        expect(count).toBe(length);
    });

    it('preserves the supplied ancestry guard and normalizes notes without changing the source', () => {
        const nodes = tree({ root: ['a', 'b'], a: ['shared'], b: ['shared'], shared: ['end'], end: [] });
        nodes.a.record!.comment = '  中炮\n {注释} 🐎  ';
        const seen = new Set(['shared']);
        const before = JSON.stringify(nodes);
        expect(serializeSavedMoveTree(nodes, 'root', seen)).toEqual([
            { uci: 'a', comment: '中炮 注释 🐎', children: [{ uci: 'shared' }] },
            { uci: 'b', children: [{ uci: 'shared' }] },
        ]);
        expect([...seen]).toEqual(['shared']);
        expect(JSON.stringify(nodes)).toBe(before);
    });
});
