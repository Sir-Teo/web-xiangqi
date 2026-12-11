/**
 * Puzzle progress in localStorage: each day's daily puzzle (for the streak) and each puzzle's
 * result (for stats and picking the next one). Dates are the reader's local calendar dates.
 */
import { dateKeyFromDayNumber, dayNumber } from './puzzles';

export const PUZZLE_PROGRESS_STORAGE_KEY = 'xiangqi:puzzles:v1';
/** Readers ignore anything longer; a full record is far smaller. */
export const MAX_PUZZLE_PROGRESS_LENGTH = 200_000;
/** About two years of days: a longer streak counts up to this many. */
export const MAX_DAILY_RECORDS = 800;
export const MAX_PUZZLE_RESULTS = 1_000;

export interface DailyRecord {
    /** Local 'YYYY-MM-DD'. */
    date: string;
    id: string;
    solved: boolean;
    /** Solved with no wrong move and no hint. */
    clean: boolean;
    /** The solution was shown before it was solved: the day does not count. */
    revealed: boolean;
}

export interface PuzzleResult {
    id: string;
    solved: boolean;
    /** The first attempt had no wrong move, hint or shown solution. */
    clean: boolean;
    at: number;
    /** The puzzle's rating, for the reader's level. */
    rating: number;
}

export interface PuzzleProgress {
    daily: DailyRecord[];
    results: PuzzleResult[];
    bestStreak: number;
}

export const EMPTY_PUZZLE_PROGRESS: PuzzleProgress = { daily: [], results: [], bestStreak: 0 };

/** What an attempt reports: a slip (wrong move or hint), a solve, or a shown solution. */
export type PuzzleOutcome = 'slip' | 'solved' | 'revealed';

export function recordPuzzleOutcome(
    progress: PuzzleProgress,
    entry: { id: string; rating: number; outcome: PuzzleOutcome; at: number; dailyDate?: string },
): PuzzleProgress {
    const { id, outcome, at } = entry;
    const existing = progress.results.find((result) => result.id === id);
    const result: PuzzleResult = existing
        ? { ...existing, solved: existing.solved || outcome === 'solved', at }
        : { id, solved: outcome === 'solved', clean: outcome === 'solved', at, rating: entry.rating };
    const results = [...progress.results.filter((other) => other.id !== id), result].sort((a, b) => a.at - b.at).slice(-MAX_PUZZLE_RESULTS);
    let daily = progress.daily;
    if (entry.dailyDate && dayNumber(entry.dailyDate) !== null) {
        const day = daily.find((record) => record.date === entry.dailyDate && record.id === id);
        const solvedBefore = day?.solved ?? false;
        const revealed = !solvedBefore && ((day?.revealed ?? false) || outcome === 'revealed');
        const next: DailyRecord = day
            ? { ...day, revealed, solved: solvedBefore || (outcome === 'solved' && !revealed) }
            : { date: entry.dailyDate, id, solved: outcome === 'solved', clean: outcome === 'solved', revealed };
        daily = sortDaily([...daily.filter((record) => record.date !== entry.dailyDate), next]);
    }
    // Measured before old days are trimmed away.
    const bestStreak = Math.max(progress.bestStreak, longestStreak(daily));
    return { daily: daily.slice(-MAX_DAILY_RECORDS), results, bestStreak };
}

function sortDaily(daily: DailyRecord[]): DailyRecord[] {
    return daily.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function solvedDays(daily: readonly DailyRecord[]): Set<number> {
    const days = new Set<number>();
    for (const record of daily) {
        if (!record.solved) continue;
        const day = dayNumber(record.date);
        if (day !== null) days.add(day);
    }
    return days;
}

/**
 * Consecutive days with the daily solved, up to today. Until today's is solved, a streak that
 * reached yesterday still stands; a missed day ends it.
 */
export function currentStreak(daily: readonly DailyRecord[], todayKey: string): number {
    const today = dayNumber(todayKey);
    if (today === null) return 0;
    const days = solvedDays(daily);
    let day = days.has(today) ? today : today - 1;
    let streak = 0;
    while (days.has(day)) {
        streak += 1;
        day -= 1;
    }
    return streak;
}

export function longestStreak(daily: readonly DailyRecord[]): number {
    const days = [...solvedDays(daily)].sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    for (let i = 0; i < days.length; i++) {
        run = i > 0 && days[i] === days[i - 1] + 1 ? run + 1 : 1;
        best = Math.max(best, run);
    }
    return best;
}

export interface PuzzleStats {
    attempted: number;
    solved: number;
    clean: number;
    streak: number;
    bestStreak: number;
    dailySolvedToday: boolean;
    /** The mean rating of the last ten solves, or null before any. */
    level: number | null;
}

export function puzzleStats(progress: PuzzleProgress, todayKey: string): PuzzleStats {
    const streak = currentStreak(progress.daily, todayKey);
    const solved = progress.results.filter((result) => result.solved);
    const recent = [...solved].sort((a, b) => a.at - b.at).slice(-10);
    return {
        attempted: progress.results.length,
        solved: solved.length,
        clean: progress.results.filter((result) => result.clean).length,
        streak,
        bestStreak: Math.max(progress.bestStreak, longestStreak(progress.daily), streak),
        dailySolvedToday: progress.daily.some((record) => record.date === todayKey && record.solved),
        level: recent.length ? Math.round(recent.reduce((sum, result) => sum + result.rating, 0) / recent.length) : null,
    };
}

export function dailyRecordFor(progress: PuzzleProgress, dateKey: string): DailyRecord | null {
    return progress.daily.find((record) => record.date === dateKey) ?? null;
}

/** Two records of the same progress (a backup and this browser) combined: nothing solved is lost. */
export function mergePuzzleProgress(current: PuzzleProgress, incoming: PuzzleProgress): PuzzleProgress {
    const byId = new Map(current.results.map((result) => [result.id, result]));
    for (const result of incoming.results) {
        const mine = byId.get(result.id);
        byId.set(result.id, mine
            ? { ...mine, solved: mine.solved || result.solved, clean: mine.at <= result.at ? mine.clean : result.clean, at: Math.max(mine.at, result.at) }
            : result);
    }
    const byDate = new Map(current.daily.map((record) => [record.date, record]));
    for (const record of incoming.daily) {
        const mine = byDate.get(record.date);
        if (!mine) byDate.set(record.date, record);
        else if (mine.id === record.id) {
            const solved = mine.solved || record.solved;
            byDate.set(record.date, { ...mine, solved, clean: mine.clean || record.clean, revealed: !solved && (mine.revealed || record.revealed) });
        } else if (!mine.solved && record.solved) byDate.set(record.date, record);
    }
    const daily = sortDaily([...byDate.values()]);
    const results = [...byId.values()].sort((a, b) => a.at - b.at).slice(-MAX_PUZZLE_RESULTS);
    return { daily: daily.slice(-MAX_DAILY_RECORDS), results, bestStreak: Math.max(current.bestStreak, incoming.bestStreak, longestStreak(daily)) };
}

/** How many records `incoming` would add or improve. */
export function countPuzzleProgressChanges(current: PuzzleProgress, incoming: PuzzleProgress): number {
    const merged = mergePuzzleProgress(current, incoming);
    const before = new Map(current.results.map((result) => [result.id, result.solved]));
    const days = new Map(current.daily.map((record) => [record.date, record.solved]));
    return merged.results.filter((result) => before.get(result.id) !== result.solved).length
        + merged.daily.filter((record) => days.get(record.date) !== record.solved).length;
}

const ID = /^[\w-]{1,40}$/;

function finite(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** Normalizes a parsed value; never throws. */
export function normalizePuzzleProgress(raw: unknown): PuzzleProgress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PUZZLE_PROGRESS;
    const value = raw as Partial<Record<keyof PuzzleProgress, unknown>>;
    const daily: DailyRecord[] = [];
    const dates = new Set<string>();
    for (const item of Array.isArray(value.daily) ? value.daily.slice(-MAX_DAILY_RECORDS * 2) : []) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Partial<DailyRecord>;
        if (typeof record.date !== 'string' || dayNumber(record.date) === null || dates.has(record.date)) continue;
        if (typeof record.id !== 'string' || !ID.test(record.id)) continue;
        dates.add(record.date);
        const solved = record.solved === true;
        const revealed = !solved && record.revealed === true;
        daily.push({ date: record.date, id: record.id, solved, clean: solved && record.clean === true, revealed });
    }
    const results: PuzzleResult[] = [];
    const ids = new Set<string>();
    for (const item of Array.isArray(value.results) ? value.results.slice(-MAX_PUZZLE_RESULTS * 2) : []) {
        if (!item || typeof item !== 'object') continue;
        const result = item as Partial<PuzzleResult>;
        if (typeof result.id !== 'string' || !ID.test(result.id) || ids.has(result.id)) continue;
        if (!finite(result.at)) continue;
        ids.add(result.id);
        const solved = result.solved === true;
        results.push({
            id: result.id,
            solved,
            clean: solved && result.clean === true,
            at: result.at,
            rating: finite(result.rating) ? Math.max(0, Math.min(4000, Math.round(result.rating))) : 1500,
        });
    }
    const bestStreak = finite(value.bestStreak) ? Math.max(0, Math.min(100_000, Math.trunc(value.bestStreak))) : 0;
    const sortedDaily = sortDaily(daily).slice(-MAX_DAILY_RECORDS);
    return {
        daily: sortedDaily,
        results: results.sort((a, b) => a.at - b.at).slice(-MAX_PUZZLE_RESULTS),
        bestStreak: Math.max(bestStreak, longestStreak(sortedDaily)),
    };
}

/** Reads stored progress; never throws, and ignores oversized or malformed text. */
export function parsePuzzleProgress(text: string | null | undefined): PuzzleProgress {
    if (typeof text !== 'string' || !text || text.length > MAX_PUZZLE_PROGRESS_LENGTH) return EMPTY_PUZZLE_PROGRESS;
    try {
        return normalizePuzzleProgress(JSON.parse(text));
    } catch {
        return EMPTY_PUZZLE_PROGRESS;
    }
}

export function serializePuzzleProgress(progress: PuzzleProgress): string {
    return JSON.stringify(progress);
}

/** The day before a date key, for tests and the streak copy. */
export function previousDateKey(key: string): string | null {
    const day = dayNumber(key);
    return day === null ? null : dateKeyFromDayNumber(day - 1);
}
