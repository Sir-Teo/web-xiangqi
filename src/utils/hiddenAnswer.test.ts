import { describe, expect, it } from 'vitest';
import type { MoveRecord } from '../hooks/useXiangqi';
import { hideNodeAnswer } from './hiddenAnswer';

const record = (uci: string, more: Partial<MoveRecord> = {}) => ({ uci, ply: 1, ...more }) as MoveRecord;

describe('hideNodeAnswer', () => {
    it('takes the engine\'s move and note off the asked node, in the tree and the line', () => {
        const asked = record('h2e2', { bestMove: 'b2e2', reviewNote: 'Better was b2e2', quality: 'mistake' });
        const other = record('h9g7', { bestMove: 'b9c7' });
        const nodes = { a: { record: asked }, b: { record: other } };
        const shown = hideNodeAnswer(nodes, [asked, other], 'a');
        expect(shown.nodes.a.record).toMatchObject({ uci: 'h2e2', quality: 'mistake', bestMove: undefined, reviewNote: undefined });
        expect(shown.history[0]).toBe(shown.nodes.a.record);
        expect(shown.nodes.b).toBe(nodes.b);
        expect(shown.history[1]).toBe(other);
        expect(asked.bestMove).toBe('b2e2');
    });
    it('gives back the same objects when nothing is asked or there is nothing to hide', () => {
        const nodes = { a: { record: record('h2e2') } };
        const history = [nodes.a.record];
        expect(hideNodeAnswer(nodes, history, undefined)).toEqual({ nodes, history });
        expect(hideNodeAnswer(nodes, history, 'a').nodes).toBe(nodes);
        expect(hideNodeAnswer(nodes, history, 'missing').history).toBe(history);
    });
});
