import { describe, expect, it } from 'vitest';
import type { PvLine } from '../hooks/useEngine';
import { makeAnalysisTag } from './engineTags';
import { makeThreatTag } from './engineTagParsers';
import { ENGINE_STRIP_MAX_LINES, readEngineStripLines, sameEngineStripLines } from './engineLineStrip';

const KEY = 'position startpos::mode:stable';
const line = (score: number, moves: string[], extra: Partial<PvLine> = {}): PvLine => ({
    depth: '14',
    score,
    scoreStr: String(score),
    moves,
    searchTag: makeAnalysisTag('primary', KEY),
    ...extra,
});

describe('readEngineStripLines', () => {
    it('reads only the current request, best first', () => {
        const lines = [
            line(40, ['h2e2', 'h9g7']),
            line(10, ['b2e2'], { searchTag: makeAnalysisTag('primary', 'an older position') }),
            line(25, ['b0c2'], { searchTag: makeThreatTag(KEY) }),
            line(20, ['c3c4', 'c6c5']),
        ];
        const read = readEngineStripLines(lines, KEY, 'w');
        expect(read.map((item) => item.moves[0])).toEqual(['h2e2', 'c3c4']);
        expect(read.map((item) => item.rank)).toEqual([0, 1]);
        expect(read.map((item) => item.standing)).toEqual(['Best', '0.2 behind']);
    });

    it('scores from Red’s side in the usual format', () => {
        const [red] = readEngineStripLines([line(35, ['h2e2'])], KEY, 'w');
        expect(red).toMatchObject({ scoreText: '+0.3', tone: 'positive', depth: 14 });
        // Black to move and better: Red's view is negative.
        const [black] = readEngineStripLines([line(120, ['h7e7'])], KEY, 'b');
        expect(black).toMatchObject({ scoreText: '-1.2', tone: 'negative' });
        const [level] = readEngineStripLines([line(0, ['h2e2'])], KEY, 'w');
        expect(level.tone).toBe('even');
    });

    it('writes mates as mates', () => {
        // Black to move mates in 3: Red is the side mated.
        const [mate] = readEngineStripLines([line(29990, ['h7h0'], { scoreStr: '+M3' })], KEY, 'b');
        expect(mate).toMatchObject({ scoreText: '-M3', tone: 'negative' });
    });

    it('caps the number of lines and handles a missing depth', () => {
        const many = Array.from({ length: 5 }, (_, index) => line(50 - index, ['h2e2'], { depth: index === 0 ? '' : '9' }));
        const read = readEngineStripLines(many, KEY, 'w');
        expect(read).toHaveLength(ENGINE_STRIP_MAX_LINES);
        expect(read[0].depth).toBeNull();
        expect(readEngineStripLines(many, KEY, 'w', 1)).toHaveLength(1);
        expect(readEngineStripLines([], KEY, 'w')).toEqual([]);
    });

    it('says when a line is only a bound', () => {
        const [bounded] = readEngineStripLines([line(30, ['h2e2'], { bounded: true })], KEY, 'w');
        expect(bounded.standing).toBe('Not exact');
    });
});

describe('sameEngineStripLines', () => {
    it('compares what the strip shows', () => {
        const a = readEngineStripLines([line(30, ['h2e2', 'h9g7'])], KEY, 'w');
        const b = readEngineStripLines([line(30, ['h2e2', 'h9g7'])], KEY, 'w');
        expect(sameEngineStripLines(a, b)).toBe(true);
        expect(sameEngineStripLines(a, readEngineStripLines([line(30, ['h2e2', 'b9c7'])], KEY, 'w'))).toBe(false);
        expect(sameEngineStripLines(a, readEngineStripLines([line(31, ['h2e2', 'h9g7'], { depth: '15' })], KEY, 'w'))).toBe(false);
        expect(sameEngineStripLines(a, [])).toBe(false);
    });
});
