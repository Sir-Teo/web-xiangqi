import { describe, expect, it } from 'vitest';
import {
    cloneBoardState,
    legalMovesFrom,
    otherSide,
    parseFenBoard,
    pieceSide,
    type BoardState,
    type Side,
} from './xiangqi';

/**
 * Perft counts for the app's move rules, against Pikafish's `go perft`.
 * Collected one position per engine instance: a busy instance ignores a new
 * `position` and repeats the previous counts.
 */

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';

function perft(state: BoardState, side: Side, depth: number): number {
    if (depth === 0) return 1;
    let total = 0;
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            const piece = state[rank][file];
            if (!piece || pieceSide(piece) !== side) continue;
            const targets = legalMovesFrom(state, file, rank, side);
            if (depth === 1) {
                total += targets.length;
                continue;
            }
            for (const target of targets) {
                const next = cloneBoardState(state);
                next[target.rank][target.file] = piece;
                next[rank][file] = '';
                total += perft(next, otherSide(side), depth - 1);
            }
        }
    }
    return total;
}

const CASES: { name: string; fen: string; side: Side; expected: [number, number, number] }[] = [
    {
        name: 'the starting position',
        fen: START,
        side: 'w',
        expected: [44, 1920, 79666],
    },
    {
        name: 'the mirrored start, Black to move',
        fen: START,
        side: 'b',
        expected: [44, 1920, 79666],
    },
    {
        name: 'after 1. C2=5 H8+7 2. H2+3 R9=8',
        // startpos moves h2e2 h9g7 b0c2 b9c7
        fen: 'r1bakab1r/9/1cn3nc1/p1p1p1p1p/9/9/P1P1P1P1P/1CN1C4/9/R1BAKABNR',
        side: 'w',
        expected: [33, 1248, 42642],
    },
    {
        name: 'a middlegame with cannons and a blocked horse',
        fen: 'r1ba1a3/4kn3/2n1b4/pNp1p1p1p/4c4/6P2/P1P2P2P/1CN1B4/9/2BAKA1R1',
        side: 'w',
        expected: [6, 163, 5158],
    },
    {
        // The only position here that exercises the flying-general rule.
        name: 'one piece between the generals on the e-file',
        fen: '4k4/9/9/9/4P4/9/9/9/9/4K4',
        side: 'w',
        expected: [4, 10, 51],
    },
    {
        // Exactly one screen to capture, none to move.
        name: 'cannons with and without a screen',
        fen: '3ak4/4a4/9/9/2C1c4/9/2P1p4/9/4A4/3AK4',
        side: 'w',
        expected: [10, 157, 2164],
    },
    {
        name: 'an endgame of generals, advisors and elephants',
        fen: '3ak4/4a4/9/9/9/9/9/4B4/4A4/3AK1B2',
        side: 'w',
        expected: [8, 31, 193],
    },
];

describe('the move rules, counted against the engine', () => {
    for (const testCase of CASES) {
        for (const depth of [1, 2, 3] as const) {
            it(`${testCase.name}: perft ${depth}`, () => {
                const board = parseFenBoard(testCase.fen);
                expect(perft(board, testCase.side, depth)).toBe(testCase.expected[depth - 1]);
            });
        }
    }
});
