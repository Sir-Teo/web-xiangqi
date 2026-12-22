import { afterEach, describe, expect, it } from 'vitest';
import rawSet from '../data/puzzles.json';
import { hasAnyLegalMove } from './xiangqi';
import {
    dailyPuzzle,
    dateKeyFromDayNumber,
    dayNumber,
    judgePuzzleMove,
    localDateKey,
    mateLength,
    matchesFilter,
    nextPuzzle,
    parsePuzzleSet,
    positionAfter,
    readPuzzleLine,
    solverMoveCount,
    type Puzzle,
} from './puzzles';

// The general on d-file and Red's general holding the e-file leave Black one square, d8:
// either chariot mates by taking the d-file or rank 8.
const BACK_RANK: Puzzle = {
    id: 'test-back-rank',
    fen: '3k5/9/9/9/9/9/9/8R/7R1/4K4 w - - 0 1',
    side: 'red',
    moves: ['h1d1'],
    themes: ['mateIn1', 'mate'],
    rating: 700,
    source: 'test',
};

// Two chariots: the first checks on rank 9, the general must step to e8, the second mates
// on rank 8 (the pawn covers e7).
const TWO_ROOKS: Puzzle = {
    id: 'test-two-rooks',
    fen: '4k4/9/9/4P4/9/9/9/9/R8/1R2K4 w - - 0 1',
    side: 'red',
    moves: ['a1a9', 'e9e8', 'b0b8'],
    themes: ['mateIn2', 'mate'],
    rating: 900,
    source: 'test',
};

describe('puzzle set', () => {
    const set = parsePuzzleSet(rawSet);

    it('ships at least 1,500 puzzles, every one well formed and replayable', () => {
        expect((rawSet as { puzzles: unknown[] }).puzzles.length).toBe(set.puzzles.length);
        expect(set.puzzles.length).toBeGreaterThanOrEqual(1500);
        expect(new Set(set.puzzles.map((puzzle) => puzzle.id)).size).toBe(set.puzzles.length);
    });

    it('asks for more than one move in at least half of them', () => {
        const longer = set.puzzles.filter((puzzle) => solverMoveCount(puzzle) > 1);
        expect(longer.length * 2).toBeGreaterThanOrEqual(set.puzzles.length);
    });

    it('names a source with a licence for every puzzle', () => {
        const sources = new Map(set.sources.map((source) => [source.id, source]));
        for (const puzzle of set.puzzles) {
            expect(sources.get(puzzle.source)?.licence, puzzle.id).toBeTruthy();
            expect(puzzle.origin, puzzle.id).toBeTruthy();
        }
    });

    it('tags mate puzzles with their length, and their lines end in mate', () => {
        for (const puzzle of set.puzzles) {
            const mate = mateLength(puzzle);
            const end = positionAfter(puzzle.fen, puzzle.moves)!;
            if (mate !== null) {
                expect(mate, puzzle.id).toBe(solverMoveCount(puzzle));
                expect(puzzle.themes, puzzle.id).toContain('mate');
                expect(hasAnyLegalMove(end.board, end.side), puzzle.id).toBe(false);
            } else {
                expect(puzzle.themes, puzzle.id).toContain('winMaterial');
                expect(hasAnyLegalMove(end.board, end.side), puzzle.id).toBe(true);
            }
            expect(puzzle.rating).toBeGreaterThanOrEqual(600);
            expect(puzzle.rating).toBeLessThanOrEqual(2400);
        }
    });

    it('has a fair number of puzzles for every practice filter', () => {
        for (const filter of ['mateInOne', 'longerMate', 'winMaterial', 'endgame'] as const) {
            expect(set.puzzles.filter((puzzle) => matchesFilter(puzzle, filter)).length, filter).toBeGreaterThanOrEqual(20);
        }
    });
});

describe('parsePuzzleSet', () => {
    it('keeps good puzzles and drops malformed, illegal or mismatched ones', () => {
        const set = parsePuzzleSet({
            version: 1,
            sources: [{ id: 'test', title: 'Test', licence: 'CC0-1.0', description: 'Fixtures' }, { id: 3 }],
            puzzles: [
                BACK_RANK,
                BACK_RANK,
                { ...TWO_ROOKS, side: 'black' },
                { ...TWO_ROOKS, id: 'even', moves: ['a1a9', 'e9e8'] },
                { ...TWO_ROOKS, id: 'illegal', moves: ['a1a9', 'e9e7', 'b0b8'] },
                { ...TWO_ROOKS, id: 'bad-fen', fen: 'nonsense' },
                { ...TWO_ROOKS, id: 'odd-themes', themes: ['mateIn2', 'mate', 'invented'], rating: Number.NaN },
                null,
                'puzzle',
            ],
        });
        expect(set.sources.map((source) => source.id)).toEqual(['test']);
        expect(set.puzzles.map((puzzle) => puzzle.id)).toEqual(['test-back-rank', 'odd-themes']);
        expect(set.puzzles[1].themes).toEqual(['mateIn2', 'mate']);
        expect(set.puzzles[1].rating).toBe(1500);
    });

    it('never throws on junk', () => {
        for (const junk of [null, undefined, 1, 'x', [], {}, { puzzles: 'no' }, { puzzles: [{}] }]) {
            expect(() => parsePuzzleSet(junk)).not.toThrow();
            expect(parsePuzzleSet(junk).puzzles).toEqual([]);
        }
    });
});

describe('judging moves', () => {
    it('accepts the solution move and refuses others', () => {
        expect(judgePuzzleMove(TWO_ROOKS, 0, 'a1a9')).toEqual({ kind: 'correct', solved: false });
        expect(judgePuzzleMove(TWO_ROOKS, 0, 'b0b9')).toEqual({ kind: 'wrong' });
        expect(judgePuzzleMove(TWO_ROOKS, 2, 'b0b8')).toEqual({ kind: 'correct', solved: true });
    });

    it('accepts any mate on the last move of a mate puzzle', () => {
        for (const mate of ['i2d2', 'h1h8', 'i2i8']) expect(judgePuzzleMove(BACK_RANK, 0, mate)).toEqual({ kind: 'correct', solved: true });
        expect(judgePuzzleMove(BACK_RANK, 0, 'h1h9')).toEqual({ kind: 'wrong' });
        expect(judgePuzzleMove(TWO_ROOKS, 2, 'a9a8')).toEqual({ kind: 'wrong' });
        // Not for a material puzzle.
        expect(judgePuzzleMove({ ...BACK_RANK, themes: ['winMaterial'] }, 0, 'i2d2')).toEqual({ kind: 'wrong' });
    });

    it('reads the line played from the start', () => {
        expect(readPuzzleLine(TWO_ROOKS, [])).toEqual({ kind: 'on-track', step: 0 });
        expect(readPuzzleLine(TWO_ROOKS, ['a1a9'])).toEqual({ kind: 'on-track', step: 1 });
        expect(readPuzzleLine(TWO_ROOKS, ['a1a9', 'e9e8'])).toEqual({ kind: 'on-track', step: 2 });
        expect(readPuzzleLine(TWO_ROOKS, ['b0b9'])).toEqual({ kind: 'wrong', step: 0, move: 'b0b9' });
        expect(readPuzzleLine(TWO_ROOKS, ['a1a9', 'e9e8', 'a9b9'])).toEqual({ kind: 'wrong', step: 2, move: 'a9b9' });
        expect(readPuzzleLine(TWO_ROOKS, ['a1a9', 'e9e8', 'b0b8'])).toEqual({ kind: 'solved', step: 3 });
        // A reply the defender did not choose, or moves past a wrong one, leave the puzzle.
        expect(readPuzzleLine(TWO_ROOKS, ['a1a9', 'e9f9'])).toEqual({ kind: 'off-line' });
        expect(readPuzzleLine(TWO_ROOKS, ['b0b9', 'e9e8'])).toEqual({ kind: 'off-line' });
    });

    it('judges a one-move puzzle', () => {
        expect(readPuzzleLine(BACK_RANK, ['h1d1'])).toEqual({ kind: 'solved', step: 1 });
        expect(readPuzzleLine(BACK_RANK, ['i2d2'])).toEqual({ kind: 'solved', step: 1 });
        expect(readPuzzleLine(BACK_RANK, ['h1h9'])).toEqual({ kind: 'wrong', step: 0, move: 'h1h9' });
    });
});

describe('dates', () => {
    const originalTz = process.env.TZ;
    afterEach(() => {
        process.env.TZ = originalTz;
    });

    it('numbers calendar days without time zones or daylight saving', () => {
        expect(dayNumber('1970-01-01')).toBe(0);
        expect(dayNumber('2026-12-11')! - dayNumber('2026-12-10')!).toBe(1);
        // US and EU daylight-saving changes.
        expect(dayNumber('2026-03-09')! - dayNumber('2026-03-08')!).toBe(1);
        expect(dayNumber('2026-03-30')! - dayNumber('2026-03-29')!).toBe(1);
        expect(dayNumber('2027-01-01')! - dayNumber('2026-12-31')!).toBe(1);
        expect(dayNumber('2028-03-01')! - dayNumber('2028-02-28')!).toBe(2);
        expect(dateKeyFromDayNumber(dayNumber('2026-12-11')!)).toBe('2026-12-11');
        for (const bad of ['2026-02-30', '2026-13-01', '26-12-11', '', '2026-12-11T00:00']) expect(dayNumber(bad)).toBeNull();
    });

    it('takes the date from the local calendar', () => {
        expect(localDateKey(new Date(2026, 11, 11, 23, 59, 59))).toBe('2026-12-11');
        expect(localDateKey(new Date(2026, 11, 12, 0, 0, 1))).toBe('2026-12-12');
        expect(localDateKey(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
    });

    it('gives the same instant different dates in different zones', () => {
        const instant = Date.UTC(2026, 11, 12, 3, 0);
        process.env.TZ = 'America/Los_Angeles';
        expect(localDateKey(new Date(instant))).toBe('2026-12-11');
        process.env.TZ = 'Asia/Tokyo';
        expect(localDateKey(new Date(instant))).toBe('2026-12-12');
    });
});

describe('daily puzzle', () => {
    const set = parsePuzzleSet(rawSet).puzzles;

    it('is the same for a date whatever the order of the set', () => {
        const a = dailyPuzzle(set, '2026-12-11');
        expect(a).not.toBeNull();
        expect(dailyPuzzle([...set].reverse(), '2026-12-11')?.id).toBe(a!.id);
        expect(dailyPuzzle(set, '2026-12-11')?.id).toBe(a!.id);
    });

    it('gives every puzzle of more than one move a day before any repeats', () => {
        const longer = set.filter((puzzle) => puzzle.moves.length > 1);
        const start = dayNumber('2026-12-11')!;
        const cycleStart = start - (start % longer.length);
        const ids = new Set<string>();
        for (let day = cycleStart; day < cycleStart + longer.length; day++) ids.add(dailyPuzzle(set, dateKeyFromDayNumber(day))!.id);
        expect([...ids].sort()).toEqual(longer.map((puzzle) => puzzle.id).sort());
        const single = set.find((puzzle) => puzzle.moves.length === 1)!;
        expect(dailyPuzzle([single], '2026-12-11')).toBe(single);
    });

    it('changes from one day to the next', () => {
        expect(dailyPuzzle(set, '2026-12-12')?.id).not.toBe(dailyPuzzle(set, '2026-12-11')?.id);
    });

    it('is absent for a bad date or an empty set', () => {
        expect(dailyPuzzle(set, 'soon')).toBeNull();
        expect(dailyPuzzle([], '2026-12-11')).toBeNull();
    });
});

describe('next puzzle', () => {
    const set = parsePuzzleSet(rawSet).puzzles;

    it('prefers unsolved puzzles near the level, in the chosen theme', () => {
        const solved = new Set(set.filter((puzzle) => puzzle.themes.includes('winMaterial')).slice(0, 5).map((puzzle) => puzzle.id));
        for (let seed = 0; seed < 20; seed++) {
            const next = nextPuzzle(set, { solved, filter: 'winMaterial', level: 1200, seed })!;
            expect(next.themes).toContain('winMaterial');
            expect(solved.has(next.id)).toBe(false);
        }
    });

    it('skips the puzzle just played and falls back to solved ones', () => {
        const one = [BACK_RANK, TWO_ROOKS];
        const solved = new Set(one.map((puzzle) => puzzle.id));
        expect(nextPuzzle(one, { solved, filter: 'all', level: 1200, exclude: BACK_RANK.id, seed: 1 })?.id).toBe(TWO_ROOKS.id);
        expect(nextPuzzle(one, { solved, filter: 'winMaterial', level: 1200, seed: 1 })).toBeNull();
    });
});
