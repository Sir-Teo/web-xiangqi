import { describe, expect, it } from 'vitest';
import {
    countPuzzleProgressChanges,
    currentStreak,
    EMPTY_PUZZLE_PROGRESS,
    longestStreak,
    MAX_DAILY_RECORDS,
    MAX_PUZZLE_PROGRESS_LENGTH,
    mergePuzzleProgress,
    parsePuzzleProgress,
    previousDateKey,
    puzzleStats,
    recordPuzzleOutcome,
    serializePuzzleProgress,
    type DailyRecord,
    type PuzzleOutcome,
    type PuzzleProgress,
} from './puzzleProgress';
import { dateKeyFromDayNumber, dayNumber } from './puzzles';

const solvedOn = (...dates: string[]): DailyRecord[] =>
    dates.map((date) => ({ date, id: `p-${date}`, solved: true, clean: true, revealed: false }));

function play(progress: PuzzleProgress, id: string, outcomes: PuzzleOutcome[], dailyDate?: string, at = 1000): PuzzleProgress {
    return outcomes.reduce((value, outcome, index) => recordPuzzleOutcome(value, { id, rating: 1200, outcome, at: at + index, dailyDate }), progress);
}

describe('recording puzzle outcomes', () => {
    it('counts a first-time solve as clean', () => {
        const progress = play(EMPTY_PUZZLE_PROGRESS, 'a', ['solved']);
        expect(progress.results).toEqual([{ id: 'a', solved: true, clean: true, at: 1000, rating: 1200 }]);
    });

    it('remembers a slip even after a later solve, or a later attempt', () => {
        const slipped = play(EMPTY_PUZZLE_PROGRESS, 'a', ['slip', 'slip', 'solved']);
        expect(slipped.results[0]).toMatchObject({ solved: true, clean: false });
        // Starting over does not make the first attempt clean.
        expect(play(slipped, 'a', ['solved']).results[0]).toMatchObject({ solved: true, clean: false });
    });

    it('does not count a daily puzzle whose solution was shown first', () => {
        const progress = play(EMPTY_PUZZLE_PROGRESS, 'a', ['revealed', 'solved'], '2026-12-11');
        expect(progress.daily).toEqual([{ date: '2026-12-11', id: 'a', solved: false, clean: false, revealed: true }]);
        expect(progress.results[0]).toMatchObject({ solved: true, clean: false });
    });

    it('keeps a solved daily solved', () => {
        const progress = play(EMPTY_PUZZLE_PROGRESS, 'a', ['slip', 'solved', 'revealed'], '2026-12-11');
        expect(progress.daily[0]).toMatchObject({ solved: true, clean: false, revealed: false });
    });

    it('ignores a malformed daily date', () => {
        expect(play(EMPTY_PUZZLE_PROGRESS, 'a', ['solved'], 'today').daily).toEqual([]);
    });
});

describe('streaks', () => {
    it('counts consecutive solved days up to today', () => {
        expect(currentStreak(solvedOn('2026-12-09', '2026-12-10', '2026-12-11'), '2026-12-11')).toBe(3);
    });

    it("keeps yesterday's streak alive until today's daily is solved", () => {
        expect(currentStreak(solvedOn('2026-12-09', '2026-12-10'), '2026-12-11')).toBe(2);
    });

    it('ends the streak after a missed day', () => {
        expect(currentStreak(solvedOn('2026-12-08', '2026-12-09'), '2026-12-11')).toBe(0);
        expect(currentStreak(solvedOn('2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11'), '2026-12-11')).toBe(2);
    });

    it('does not count days attempted but not solved', () => {
        const daily = [...solvedOn('2026-12-09'), { date: '2026-12-10', id: 'x', solved: false, clean: false, revealed: true }, ...solvedOn('2026-12-11')];
        expect(currentStreak(daily, '2026-12-11')).toBe(1);
    });

    it('runs across month, year and daylight-saving boundaries', () => {
        expect(currentStreak(solvedOn('2026-12-30', '2026-12-31', '2027-01-01'), '2027-01-01')).toBe(3);
        expect(currentStreak(solvedOn('2026-02-28', '2026-03-01'), '2026-03-01')).toBe(2);
        expect(currentStreak(solvedOn('2026-03-07', '2026-03-08', '2026-03-09'), '2026-03-09')).toBe(3);
        expect(currentStreak(solvedOn('2026-10-24', '2026-10-25', '2026-10-26'), '2026-10-26')).toBe(3);
    });

    it('is zero for a bad date and does not count the future', () => {
        expect(currentStreak(solvedOn('2026-12-11'), 'not a date')).toBe(0);
        expect(currentStreak(solvedOn('2026-12-12'), '2026-12-11')).toBe(0);
    });

    it('finds the longest run anywhere in the history', () => {
        expect(longestStreak(solvedOn('2026-01-01', '2026-01-02', '2026-01-03', '2026-02-01', '2026-02-02'))).toBe(3);
        expect(longestStreak([])).toBe(0);
    });

    it('keeps the best streak when its days are trimmed away', () => {
        const start = dayNumber('2024-01-01')!;
        let progress = EMPTY_PUZZLE_PROGRESS;
        for (let day = 0; day < 10; day++) progress = play(progress, 'early', ['solved'], dateKeyFromDayNumber(start + day), day);
        // Then every other day, long enough to push the early run out of the history.
        for (let day = 20; day < 20 + 2 * MAX_DAILY_RECORDS + 2; day += 2) progress = play(progress, 'later', ['solved'], dateKeyFromDayNumber(start + day), day);
        expect(progress.daily).toHaveLength(MAX_DAILY_RECORDS);
        expect(progress.daily[0].id).toBe('later');
        expect(longestStreak(progress.daily)).toBe(1);
        expect(progress.bestStreak).toBe(10);
        const stats = puzzleStats(parsePuzzleProgress(serializePuzzleProgress(progress)), progress.daily[progress.daily.length - 1].date);
        expect(stats).toMatchObject({ bestStreak: 10, streak: 1, dailySolvedToday: true });
    });

    it('stays well under the size cap when full', () => {
        let progress = EMPTY_PUZZLE_PROGRESS;
        const start = dayNumber('2024-01-01')!;
        for (let day = 0; day < MAX_DAILY_RECORDS; day++) {
            progress = play(progress, `p${String(day).padStart(7, '0')}`, ['slip', 'solved'], dateKeyFromDayNumber(start + day), 1_765_000_000_000 + day * 3);
        }
        for (let n = 0; n < 1_000; n++) progress = play(progress, `q${String(n).padStart(7, '0')}`, ['revealed'], undefined, 1_766_000_000_000 + n);
        const text = serializePuzzleProgress(progress);
        expect(text.length).toBeLessThan(MAX_PUZZLE_PROGRESS_LENGTH);
        expect(parsePuzzleProgress(text).results).toHaveLength(1_000);
    });
});

describe('stats', () => {
    it('counts attempted, solved and first-try puzzles and the level', () => {
        let progress = play(EMPTY_PUZZLE_PROGRESS, 'a', ['solved']);
        progress = play(progress, 'b', ['slip', 'solved']);
        progress = play(progress, 'c', ['revealed']);
        expect(puzzleStats(progress, '2026-12-11')).toEqual({
            attempted: 3, solved: 2, clean: 1, streak: 0, bestStreak: 0, dailySolvedToday: false, level: 1200,
        });
        expect(puzzleStats(EMPTY_PUZZLE_PROGRESS, '2026-12-11').level).toBeNull();
    });
});

describe('reading stored progress', () => {
    it('round-trips', () => {
        const progress = play(play(EMPTY_PUZZLE_PROGRESS, 'a', ['slip', 'solved'], '2026-12-10'), 'b', ['solved'], '2026-12-11');
        expect(parsePuzzleProgress(serializePuzzleProgress(progress))).toEqual(progress);
    });

    it('returns empty progress for junk and never throws', () => {
        for (const junk of [null, undefined, '', 'nope', '{', 'null', '[]', '42', '"text"', '{"daily":"x","results":{}}', 'x'.repeat(MAX_PUZZLE_PROGRESS_LENGTH + 1)]) {
            expect(() => parsePuzzleProgress(junk)).not.toThrow();
            expect(parsePuzzleProgress(junk)).toEqual(EMPTY_PUZZLE_PROGRESS);
        }
    });

    it('drops bad records and duplicates and keeps the rest', () => {
        const text = JSON.stringify({
            daily: [
                { date: '2026-12-11', id: 'a', solved: true, clean: true, revealed: false },
                { date: '2026-12-11', id: 'b', solved: true },
                { date: '2026-02-30', id: 'c', solved: true },
                { date: '2026-12-10', id: 'bad id!', solved: true },
                { date: '2026-12-09', id: 'd', solved: 'yes', revealed: true },
                null,
            ],
            results: [
                { id: 'a', solved: true, clean: true, at: 5, rating: 99_999 },
                { id: 'a', solved: false, at: 6 },
                { id: 'e', solved: false, clean: true, at: 2 },
                { id: 'f', solved: true, at: 'soon' },
                { id: 7, at: 1 },
            ],
            bestStreak: -4,
        });
        expect(parsePuzzleProgress(text)).toEqual({
            daily: [
                { date: '2026-12-09', id: 'd', solved: false, clean: false, revealed: true },
                { date: '2026-12-11', id: 'a', solved: true, clean: true, revealed: false },
            ],
            results: [
                { id: 'e', solved: false, clean: false, at: 2, rating: 1500 },
                { id: 'a', solved: true, clean: true, at: 5, rating: 4000 },
            ],
            bestStreak: 1,
        });
    });
});

describe('merging a backup', () => {
    it('keeps everything solved on either side', () => {
        const mine = play(EMPTY_PUZZLE_PROGRESS, 'a', ['slip'], '2026-12-10');
        const theirs = play(play(EMPTY_PUZZLE_PROGRESS, 'a', ['solved'], '2026-12-10', 500), 'b', ['solved'], '2026-12-11', 600);
        const merged = mergePuzzleProgress(mine, theirs);
        expect(merged.results.find((result) => result.id === 'a')).toMatchObject({ solved: true, clean: true });
        expect(merged.daily.map((record) => [record.date, record.solved])).toEqual([['2026-12-10', true], ['2026-12-11', true]]);
        expect(merged.bestStreak).toBe(2);
        // a solved, b new, and both days.
        expect(countPuzzleProgressChanges(mine, theirs)).toBe(4);
        expect(countPuzzleProgressChanges(merged, theirs)).toBe(0);
        expect(countPuzzleProgressChanges(theirs, mine)).toBe(0);
    });
});

describe('date helpers', () => {
    it('steps back a day', () => {
        expect(previousDateKey('2027-01-01')).toBe('2026-12-31');
        expect(previousDateKey('nope')).toBeNull();
    });
});
