/**
 * Shared by the Train tab's puzzle section and the board's puzzle runner (both lazy): the
 * puzzle set, loaded once, and the reader's progress, kept in localStorage and in step with
 * other tabs and with a restored backup (which announces itself with a `storage` event).
 */
import { useSyncExternalStore } from 'react';
import { nextPuzzle, parsePuzzleSet, type Puzzle, type PuzzleFilter, type PuzzleSet } from '../../utils/puzzles';
import {
    EMPTY_PUZZLE_PROGRESS, parsePuzzleProgress, PUZZLE_PROGRESS_STORAGE_KEY, recordPuzzleOutcome,
    serializePuzzleProgress, type PuzzleOutcome, type PuzzleProgress,
} from '../../utils/puzzleProgress';
import { readStorage, writeStorage } from '../../utils/storage';
import { PUZZLE_LEVEL_STORAGE_KEY } from '../../utils/storageKeys';

/** A puzzle as started: `daily` is the local date it is the daily puzzle for. */
export type PuzzleStart = Puzzle & { daily?: string };

let setPromise: Promise<PuzzleSet> | null = null;

/** The set, as a separate build chunk fetched on first use. */
export function loadPuzzleSet(): Promise<PuzzleSet> {
    setPromise ??= import('../../data/puzzles.json')
        .then((module) => parsePuzzleSet(module.default))
        .catch((error: unknown) => {
            setPromise = null;
            throw error;
        });
    return setPromise;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let progress: PuzzleProgress | null = null;
let filter: PuzzleFilter = 'all';

export const PUZZLE_LEVELS = ['easier', 'mine', 'harder'] as const;
export type PuzzleLevel = typeof PUZZLE_LEVELS[number];
/** How far from the reader's own level to look. */
const LEVEL_STEP: Record<PuzzleLevel, number> = { easier: -300, mine: 0, harder: 300 };
let level: PuzzleLevel = PUZZLE_LEVELS.find((name) => name === readStorage(PUZZLE_LEVEL_STORAGE_KEY)) ?? 'mine';

function emit() {
    for (const listener of listeners) listener();
}

let storedText: string | null | undefined;

/** The stored progress, parsed again only when its text changed. */
function readProgress(): PuzzleProgress {
    const text = readStorage(PUZZLE_PROGRESS_STORAGE_KEY);
    if (progress === null || text !== storedText) {
        storedText = text;
        progress = parsePuzzleProgress(text);
    }
    return progress;
}

function onStorage(event: StorageEvent) {
    if (event.key !== PUZZLE_PROGRESS_STORAGE_KEY && event.key !== null) return;
    readProgress();
    emit();
}

function subscribe(listener: Listener) {
    if (listeners.size === 0 && typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
}

export function getPuzzleProgress(): PuzzleProgress {
    // While nothing listens a change could go unseen, so look again.
    return listeners.size > 0 && progress !== null ? progress : readProgress();
}

/** Records an outcome; the write can fail (private mode, quota) and memory still moves on. */
export function recordOutcome(puzzle: PuzzleStart, outcome: PuzzleOutcome, at = Date.now()): PuzzleProgress {
    const next = recordPuzzleOutcome(getPuzzleProgress(), { id: puzzle.id, rating: puzzle.rating, outcome, at, dailyDate: puzzle.daily });
    const text = serializePuzzleProgress(next);
    if (writeStorage(PUZZLE_PROGRESS_STORAGE_KEY, text)) storedText = text;
    progress = next;
    emit();
    return next;
}

export function usePuzzleProgress(): PuzzleProgress {
    return useSyncExternalStore(subscribe, getPuzzleProgress, () => EMPTY_PUZZLE_PROGRESS);
}

export function getPuzzleFilter(): PuzzleFilter {
    return filter;
}

export function setPuzzleFilter(next: PuzzleFilter) {
    filter = next;
    emit();
}

export function usePuzzleFilter(): PuzzleFilter {
    return useSyncExternalStore(subscribe, getPuzzleFilter, getPuzzleFilter);
}

export function setPuzzleLevel(next: PuzzleLevel) {
    level = next;
    writeStorage(PUZZLE_LEVEL_STORAGE_KEY, next);
    emit();
}

export function usePuzzleLevel(): PuzzleLevel {
    return useSyncExternalStore(subscribe, () => level, () => level);
}

/** The mean rating of the last ten solves, where practice starts from; 1200 for a newcomer. */
function practiceLevel(progress: PuzzleProgress): number {
    const recent = progress.results.filter((result) => result.solved).slice(-10);
    return recent.length ? recent.reduce((sum, result) => sum + result.rating, 0) / recent.length : 1200;
}

/** The next puzzle to practise: of the theme if it has one, else of any. */
export async function choosePuzzle(theme: PuzzleFilter, exclude?: string): Promise<Puzzle | null> {
    const { puzzles } = await loadPuzzleSet();
    const progress = getPuzzleProgress();
    const options = {
        solved: new Set(progress.results.filter((result) => result.solved).map((result) => result.id)),
        level: practiceLevel(progress) + LEVEL_STEP[level], exclude, seed: Date.now() % 1_000_003,
    };
    return nextPuzzle(puzzles, { ...options, filter: theme }) ?? nextPuzzle(puzzles, { ...options, filter: 'all' });
}
