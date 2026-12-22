import { describe, expect, it, vi } from 'vitest';
import type { ReviewKeyMoment } from './review';
import { findTemptingMistakes, positionAfter } from './temptingMistakes';
import { boardToFen, START_POSITION_FEN } from './xiangqi';

const nodes = {
    root: { parentId: null },
    a: { parentId: 'root', record: { uci: 'h2e2' } },
    b: { parentId: 'a', record: { uci: 'h9g7' } },
    c: { parentId: 'b', record: { uci: 'e2e6' } },
};
const moment = (extra: Partial<ReviewKeyMoment>): ReviewKeyMoment => ({
    nodeId: 'c', moveIndex: 2, jumpTarget: 2, ply: 3, side: 'red', quality: 'blunder', swing: 700,
    evalBefore: 0, evalAfter: -700, playedMove: 'e2e6', note: '', ...extra,
});

describe('tempting mistakes', () => {
    it('replays a line, whichever side starts', () => {
        const after = positionAfter(START_POSITION_FEN, ['h2e2', 'h9g7']);
        expect(after.side).toBe('w');
        expect(boardToFen(after.board, after.side).split(' ')[0]).toBe('rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR');
        expect(positionAfter(START_POSITION_FEN.replace(' w ', ' b '), ['h9g7']).side).toBe('w');
    });

    it('names the mistakes many players would make, asked about the position before the move', async () => {
        const ask = vi.fn(async () => new Map([['e2e6', 0.314], ['h0g2', 0.6]]));
        expect(await findTemptingMistakes([moment({})], nodes, START_POSITION_FEN, ask)).toEqual(new Map([[2, 31]]));
        expect(ask).toHaveBeenCalledWith(positionAfter(START_POSITION_FEN, ['h2e2', 'h9g7']).board, 'w', 'h9g7', 0);
    });

    it('leaves out rare mistakes, inaccuracies and moves no longer in the tree', async () => {
        const ask = vi.fn(async () => new Map([['e2e6', 0.1]]));
        expect((await findTemptingMistakes([moment({}), moment({ quality: 'inaccuracy' }), moment({ nodeId: 'gone' })], nodes, START_POSITION_FEN, ask)).size).toBe(0);
        expect(ask).toHaveBeenCalledTimes(1);
    });

    it('says nothing without the network', async () => {
        expect((await findTemptingMistakes([moment({}), moment({})], nodes, START_POSITION_FEN, async () => null)).size).toBe(0);
    });
});
