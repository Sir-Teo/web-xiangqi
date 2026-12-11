/**
 * The Train tab's records in the library backup: saved mistakes (utils/mistakeQueue) and
 * puzzle progress (utils/puzzleProgress), as optional `mistakes` and `puzzles` fields beside
 * `games`. Older backups have neither and restore as before; older apps ignore both.
 * Restoring merges: nothing already in this browser is replaced or lost.
 */
import { MAX_MISTAKE_CARDS, MISTAKE_QUEUE_STORAGE_KEY, parseMistakeQueue, type MistakeCard } from './mistakeQueue';
import {
    countPuzzleProgressChanges, mergePuzzleProgress, normalizePuzzleProgress, parsePuzzleProgress,
    PUZZLE_PROGRESS_STORAGE_KEY, serializePuzzleProgress, type PuzzleProgress,
} from './puzzleProgress';
import { readStorage, writeStorage } from './storage';

export interface TrainingBackup {
    mistakes: MistakeCard[];
    puzzles: PuzzleProgress;
}

export interface TrainingRestoreCounts {
    /** Saved mistakes the backup would add. */
    mistakes: number;
    /** Puzzle and daily records the backup would add or mark solved. */
    puzzles: number;
}

/** This browser's records, for the backup file. */
export function readTrainingBackup(): TrainingBackup {
    return {
        mistakes: parseMistakeQueue(readStorage(MISTAKE_QUEUE_STORAGE_KEY)),
        puzzles: parsePuzzleProgress(readStorage(PUZZLE_PROGRESS_STORAGE_KEY)),
    };
}

/** The records a parsed backup carries, validated; empty when it has none. Never throws. */
export function trainingFromBackup(parsed: unknown): TrainingBackup {
    const backup = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    let mistakes: MistakeCard[] = [];
    if (Array.isArray(backup.mistakes)) {
        try {
            mistakes = parseMistakeQueue(JSON.stringify(backup.mistakes));
        } catch {
            mistakes = [];
        }
    }
    return { mistakes, puzzles: normalizePuzzleProgress(backup.puzzles) };
}

/** Cards not already saved here, as many as the queue has room for, soonest due first. */
export function mergeMistakeCards(current: readonly MistakeCard[], incoming: readonly MistakeCard[]): MistakeCard[] {
    const ids = new Set(current.map((card) => card.id));
    const room = Math.max(0, MAX_MISTAKE_CARDS - current.length);
    const additions = incoming
        .filter((card) => !ids.has(card.id))
        .sort((a, b) => a.dueAt - b.dueAt || a.addedAt - b.addedAt)
        .slice(0, room);
    return additions.length ? [...current, ...additions] : [...current];
}

export function previewTrainingRestore(parsed: unknown, current: TrainingBackup = readTrainingBackup()): TrainingRestoreCounts {
    const incoming = trainingFromBackup(parsed);
    return {
        mistakes: mergeMistakeCards(current.mistakes, incoming.mistakes).length - current.mistakes.length,
        puzzles: countPuzzleProgressChanges(current.puzzles, incoming.puzzles),
    };
}

/** Announces a write to this tab's readers, which otherwise hear only other tabs. */
function announce(key: string, newValue: string) {
    if (typeof window === 'undefined' || typeof StorageEvent !== 'function') return;
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
}

/** Merges a parsed backup's records into this browser's. */
export function restoreTrainingBackup(parsed: unknown): TrainingRestoreCounts & { error: string | null } {
    const current = readTrainingBackup();
    const incoming = trainingFromBackup(parsed);
    const counts = previewTrainingRestore(parsed, current);
    const result = { mistakes: 0, puzzles: 0, error: null as string | null };
    if (counts.mistakes > 0) {
        const text = JSON.stringify(mergeMistakeCards(current.mistakes, incoming.mistakes));
        if (writeStorage(MISTAKE_QUEUE_STORAGE_KEY, text)) {
            result.mistakes = counts.mistakes;
            announce(MISTAKE_QUEUE_STORAGE_KEY, text);
        } else result.error = 'Browser storage refused the saved mistakes in this backup.';
    }
    if (counts.puzzles > 0) {
        const text = serializePuzzleProgress(mergePuzzleProgress(current.puzzles, incoming.puzzles));
        if (writeStorage(PUZZLE_PROGRESS_STORAGE_KEY, text)) {
            result.puzzles = counts.puzzles;
            announce(PUZZLE_PROGRESS_STORAGE_KEY, text);
        } else result.error = 'Browser storage refused the puzzle progress in this backup.';
    }
    return result;
}
