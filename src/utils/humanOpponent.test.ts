import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeHumanNet, humanMoveProbabilities } from './humanNet';
import { chooseHumanMove, HUMAN_LEVELS, humanMoveIndex, humanPosition, legalUciMoves } from './humanOpponent';
import { parseFenBoard, START_POSITION_FEN, validateMoveStr } from './xiangqi';

const net = decodeHumanNet(new Uint8Array(readFileSync(join(process.cwd(), 'src/data/humanNet.bin'))));
const start = parseFenBoard(START_POSITION_FEN);

function likelihoods(fen: string, last: string | null, master: number) {
    const board = parseFenBoard(fen);
    const side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const moves = legalUciMoves(board, side);
    const values = humanMoveProbabilities(net, humanPosition(board, side, last, master), moves.map((move) => humanMoveIndex(move, side)));
    return new Map(moves.map((move, index) => [move, values[index]]));
}
const top = (values: Map<string, number>, count: number) => [...values].sort((a, b) => b[1] - a[1]).slice(0, count).map(([move]) => move);

describe('the human move network', () => {
    it('opens as people do', () => {
        for (const master of [0, 1]) {
            const values = likelihoods(START_POSITION_FEN, null, master);
            expect(values.size).toBe(44);
            expect([...values.values()].reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 5);
            expect(['h2e2', 'b2e2']).toContain(top(values, 1)[0]);
        }
    });

    it('answers the central cannon with a knight, seen from Black\'s side', () => {
        const values = likelihoods('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 0 1', 'h2e2', 1);
        expect(['h9g7', 'b9c7']).toContain(top(values, 1)[0]);
        for (const move of values.keys()) expect(validateMoveStr(move, parseFenBoard('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 0 1'), 'b').ok).toBe(true);
    });

    it('refuses a damaged file', () => {
        expect(() => decodeHumanNet(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow('Not a human move network');
    });
});

describe('choosing a human move', () => {
    const fallback = { move: 'a0a1', score: 5, source: 'bestmove' as const };
    const line = (move: string, score: number, searchTag = 'tag') => ({ score, moves: [move], searchTag });

    it('finds every legal move', () => {
        expect(legalUciMoves(start, 'w')).toHaveLength(44);
        expect(legalUciMoves(start, 'b')).toHaveLength(44);
    });

    it('draws from the likelihoods alone at the first level', () => {
        const values = new Map([['h2e2', 0.75], ['h0g2', 0.25]]);
        const at = (value: number) => chooseHumanMove({ level: HUMAN_LEVELS[1], likelihoods: values, pvLines: [], searchTag: 'tag', fallback, random: () => value }).move;
        expect([at(0), at(0.7), at(0.8), at(0.999)]).toEqual(['h2e2', 'h2e2', 'h0g2', 'h0g2']);
    });

    it('weighs what the engine says a move loses, and ignores another search\'s lines', () => {
        const values = new Map([['h2e2', 0.5], ['h0g2', 0.5], ['a0a1', 0]]);
        const share = (level: 2 | 5) => {
            let kept = 0;
            for (let index = 0; index < 1000; index++) kept += Number(chooseHumanMove({
                level: HUMAN_LEVELS[level], likelihoods: values, searchTag: 'tag', fallback, random: () => (index + 0.5) / 1000,
                pvLines: [line('h2e2', 0), line('h0g2', -200), line('a0a1', 900, 'other')],
            }).move === 'h2e2');
            return kept / 1000;
        };
        expect(share(2)).toBeGreaterThan(0.5);
        expect(share(2)).toBeLessThan(0.75);
        expect(share(5)).toBeGreaterThan(0.95);
    });

    it('takes the engine\'s move when it has nothing to go on', () => {
        expect(chooseHumanMove({ level: HUMAN_LEVELS[3], likelihoods: new Map([['h2e2', 1]]), pvLines: [], searchTag: 'tag', fallback })).toBe(fallback);
        expect(chooseHumanMove({ level: HUMAN_LEVELS[1], likelihoods: new Map(), pvLines: [], searchTag: 'tag', fallback })).toBe(fallback);
    });
});
