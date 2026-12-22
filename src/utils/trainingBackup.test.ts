import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportLibraryBackup, GAME_LIBRARY_STORAGE_KEY, previewLibraryRestore, restoreLibraryBackup } from './gameLibrary';
import { MAX_MISTAKE_CARDS, MISTAKE_QUEUE_STORAGE_KEY, parseMistakeQueue } from './mistakeQueue';
import { addMistakes, type NewMistake } from './mistakeFiling';
import { EMPTY_PUZZLE_PROGRESS, parsePuzzleProgress, PUZZLE_PROGRESS_STORAGE_KEY, recordPuzzleOutcome, serializePuzzleProgress } from './puzzleProgress';
import { PLAYER_NAMES_STORAGE_KEY } from './playerSide';
import { addToRepertoire, lineAsNodes, REPERTOIRE_STORAGE_KEY } from './repertoire';
import { mergeMistakeCards, previewTrainingRestore, readTrainingBackup, restoreTrainingBackup, trainingFromBackup } from './trainingBackup';

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const mistake = (bestMove: string): NewMistake => ({
    fen: START, side: 'red', bestMove, playedMove: 'a3a4', quality: 'mistake', evalBefore: 20, source: 'Game of 5 Dec',
});
const store = new Map<string, string>();
const events: StorageEvent[] = [];

beforeEach(() => {
    store.clear();
    events.length = 0;
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal('window', { dispatchEvent: (event: StorageEvent) => events.push(event) });
    vi.stubGlobal('StorageEvent', class {
        key: string; newValue: string;
        constructor(_type: string, init: { key: string; newValue: string }) { this.key = init.key; this.newValue = init.newValue; }
    });
});

describe('training records in library backups', () => {
    it('exports the mistake deck and puzzle progress beside the games', () => {
        store.set(GAME_LIBRARY_STORAGE_KEY, '[]');
        const cards = addMistakes([], [mistake('h2e2'), mistake('b2e2')], 1000);
        store.set(MISTAKE_QUEUE_STORAGE_KEY, JSON.stringify(cards));
        const progress = recordPuzzleOutcome(EMPTY_PUZZLE_PROGRESS, { id: 'p1', rating: 1200, outcome: 'solved', at: 5, dailyDate: '2026-12-11' });
        store.set(PUZZLE_PROGRESS_STORAGE_KEY, serializePuzzleProgress(progress));
        const backup = JSON.parse(exportLibraryBackup({ ...readTrainingBackup() })!);
        expect(backup).toMatchObject({ format: 'web-xiangqi-library', version: 1, games: [] });
        expect(backup.mistakes).toEqual(cards);
        expect(backup.puzzles).toEqual(progress);
    });

    it('restores them into an empty browser and announces the change to this tab', () => {
        const cards = addMistakes([], [mistake('h2e2')], 1000);
        const progress = recordPuzzleOutcome(EMPTY_PUZZLE_PROGRESS, { id: 'p1', rating: 1200, outcome: 'solved', at: 5, dailyDate: '2026-12-11' });
        const backup = { format: 'web-xiangqi-library', version: 1, games: [], mistakes: cards, puzzles: progress };
        expect(previewTrainingRestore(backup)).toEqual({ mistakes: 1, puzzles: 2, openings: 0 });
        expect(restoreTrainingBackup(backup)).toEqual({ mistakes: 1, puzzles: 2, openings: 0, error: null });
        expect(parseMistakeQueue(store.get(MISTAKE_QUEUE_STORAGE_KEY)!)).toEqual(cards);
        expect(parsePuzzleProgress(store.get(PUZZLE_PROGRESS_STORAGE_KEY)!)).toEqual(progress);
        expect(events.map((event) => event.key)).toEqual([MISTAKE_QUEUE_STORAGE_KEY, PUZZLE_PROGRESS_STORAGE_KEY]);
        // A second restore has nothing to add and writes nothing.
        expect(restoreTrainingBackup(backup)).toEqual({ mistakes: 0, puzzles: 0, openings: 0, error: null });
        expect(events).toHaveLength(2);
    });

    it('merges without replacing what this browser already has', () => {
        const mine = addMistakes([], [mistake('h2e2')], 1000).map((card) => ({ ...card, box: 4 }));
        store.set(MISTAKE_QUEUE_STORAGE_KEY, JSON.stringify(mine));
        const theirs = addMistakes([], [mistake('h2e2'), mistake('b2e2')], 2000);
        const result = restoreTrainingBackup({ mistakes: theirs });
        expect(result).toEqual({ mistakes: 1, puzzles: 0, openings: 0, error: null });
        const saved = parseMistakeQueue(store.get(MISTAKE_QUEUE_STORAGE_KEY)!);
        expect(saved.map((card) => [card.bestMove, card.box])).toEqual([['h2e2', 4], ['b2e2', 1]]);
    });

    it('adds no more cards than the queue holds', () => {
        const full = Array.from({ length: MAX_MISTAKE_CARDS }, (_, index) => ({ ...addMistakes([], [mistake('h2e2')], index)[0], id: `card-${index}` }));
        expect(mergeMistakeCards(full, addMistakes([], [mistake('b2e2')], 1))).toHaveLength(MAX_MISTAKE_CARDS);
    });

    it('reads old backups, and junk, as having no training records', () => {
        for (const value of [null, 3, 'x', [], {}, { format: 'web-xiangqi-library', version: 1, games: [] }, { mistakes: 'no', puzzles: [] }, { mistakes: [{}], puzzles: { daily: 'x' } }]) {
            expect(() => trainingFromBackup(value)).not.toThrow();
            expect(trainingFromBackup(value)).toEqual({ mistakes: [], puzzles: EMPTY_PUZZLE_PROGRESS, openings: [], playerNames: [] });
        }
        expect(restoreTrainingBackup({ format: 'web-xiangqi-library', version: 1, games: [] })).toEqual({ mistakes: 0, puzzles: 0, openings: 0, error: null });
        expect(store.size).toBe(0);
    });

    it('still restores games from a backup with training records, and an old app ignores them', () => {
        const text = JSON.stringify({
            format: 'web-xiangqi-library', version: 1,
            games: [{ id: 'study', savedAt: 1700000000000, gameMode: 'PvP', moves: ['h2e2'], result: 'ongoing' }],
            mistakes: addMistakes([], [mistake('h2e2')], 1000),
            puzzles: EMPTY_PUZZLE_PROGRESS,
        });
        expect(previewLibraryRestore(text)).toEqual({ added: 1, duplicates: 0, error: null });
        expect(restoreLibraryBackup(text).added).toBe(1);
    });

    it('reports a refused write', () => {
        vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Quota'); }, removeItem: () => {} });
        expect(restoreTrainingBackup({ mistakes: addMistakes([], [mistake('h2e2')], 1000) })).toEqual({
            mistakes: 0, puzzles: 0, openings: 0, error: 'Browser storage refused the saved mistakes in this backup.',
        });
    });

    it('carries the repertoire and the names the reader plays under', () => {
        const openings = addToRepertoire([], 'red', lineAsNodes(['h2e2', 'h9g7', 'h0g2']), 5).cards;
        store.set(REPERTOIRE_STORAGE_KEY, JSON.stringify(openings));
        store.set(PLAYER_NAMES_STORAGE_KEY, '["Me"]');
        const backup = JSON.parse(JSON.stringify(readTrainingBackup()));
        expect(previewTrainingRestore(backup)).toEqual({ mistakes: 0, puzzles: 0, openings: 0 });
        store.clear();
        expect(restoreTrainingBackup(backup)).toEqual({ mistakes: 0, puzzles: 0, openings: 2, error: null });
        expect(readTrainingBackup()).toMatchObject({ openings, playerNames: ['Me'] });
    });
});
