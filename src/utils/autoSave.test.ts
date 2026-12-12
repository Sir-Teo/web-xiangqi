import { describe, expect, it } from 'vitest';
import {
    AUTO_SAVED_GAME_KEY,
    AUTO_SAVE_MAX_BYTES,
    type AutoSaveInput,
    clearAutoSavedGame,
    isWorthAutoSaving,
    readAutoSavedGame,
    writeAutoSavedGame,
} from './autoSave';

function stubStorage(overrides: Partial<Storage> = {}) {
    const entries = new Map<string, string>();
    const storage = {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => { entries.set(key, String(value)); },
        removeItem: (key: string) => { entries.delete(key); },
        ...overrides,
    };
    return { storage, entries };
}

const GAME: AutoSaveInput = {
    gameMode: 'PvP',
    moves: ['h2e2', 'h9g7'],
    startFen: undefined,
    result: 'ongoing',
    label: 'In progress',
};

describe('deciding what is worth keeping', () => {
    it('keeps a game that has moves, a tree, or a custom start', () => {
        expect(isWorthAutoSaving(GAME)).toBe(true);
        expect(isWorthAutoSaving({ ...GAME, moves: [], moveTree: [{ uci: 'h2e2' }] })).toBe(true);
        expect(isWorthAutoSaving({ ...GAME, moves: [], startFen: '5k3/9/9/9/9/9/9/9/9/4K4 w - - 0 1' })).toBe(true);
    });

    it('does not keep an untouched board', () => {
        expect(isWorthAutoSaving({ ...GAME, moves: [], moveTree: undefined, startFen: undefined })).toBe(false);
    });
});

describe('writing and reading back', () => {
    it('retains metadata after the final note or move is removed', () => {
        const { storage } = stubStorage();
        const metadata = { redPlayer: '王 Alice', event: 'Autumn Invitational' };
        expect(writeAutoSavedGame({ ...GAME, metadata }, storage, 1)).toBe('saved');
        expect(writeAutoSavedGame({ ...GAME, moves: [], metadata }, storage, 2)).toBe('saved');
        expect(readAutoSavedGame(storage)?.game.metadata).toEqual(metadata);
        expect(readAutoSavedGame(storage)?.game.moves).toEqual([]);
        expect(writeAutoSavedGame({ ...GAME, moves: [], metadata: { event: '  ' } }, storage, 3)).toBe('empty');
        expect(readAutoSavedGame(storage)).toBeNull();
    });
    it('round-trips the game in progress', () => {
        const { storage } = stubStorage();
        expect(writeAutoSavedGame(GAME, storage, 1234)).toBe('saved');

        const restored = readAutoSavedGame(storage);
        expect(restored?.savedAt).toBe(1234);
        expect(restored?.game.moves).toEqual(['h2e2', 'h9g7']);
        expect(restored?.game.gameMode).toBe('PvP');
        expect(restored?.game.label).toBe('In progress');
    });

    it('clears the slot rather than storing an untouched board', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame(GAME, storage, 1)
        expect(writeAutoSavedGame({ ...GAME, moves: [] }, storage, 2)).toBe('empty');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(false);
    });

    it('overwrites the previous snapshot instead of accumulating', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame(GAME, storage, 1);
        writeAutoSavedGame({ ...GAME, moves: ['b2e2'] }, storage, 2);

        expect(entries.size).toBe(1);
        expect(readAutoSavedGame(storage)?.game.moves).toEqual(['b2e2']);
    });

    it('keeps the previous snapshot when the replacement is too large', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame(GAME, storage, 1);

        const huge = { ...GAME, label: 'x'.repeat(AUTO_SAVE_MAX_BYTES + 10) };
        expect(writeAutoSavedGame(huge, storage, 2)).toBe('too-large');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(true);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
    });

    it('reports a storage that refuses the write', () => {
        const { storage } = stubStorage({
            setItem: () => { throw new Error('QuotaExceededError'); },
        });
        expect(writeAutoSavedGame(GAME, storage, 1)).toBe('failed');
    });

    it('does not report success for a line the recovery reader cannot load', () => {
        const { storage, entries } = stubStorage();
        const moves = Array.from({ length: 1024 }, (_, i) => ['a0a1', 'a9a8', 'a1a0', 'a8a9'][i % 4]);
        expect(writeAutoSavedGame({ ...GAME, moves }, storage, 1)).toBe('saved');
        expect(readAutoSavedGame(storage)?.game.moves).toHaveLength(1024);
        expect(writeAutoSavedGame({ ...GAME, moves: [...moves, 'a0a1'] }, storage, 2)).toBe('too-large');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(true);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
    });

    it('counts the whole study, including branches outside the current line', () => {
        const { storage, entries } = stubStorage();
        const children = Array.from({ length: 4096 }, () => ({ uci: 'h9g7' }));
        const moveTree = [{ uci: 'h2e2', children }, { uci: 'b2e2', children }];
        writeAutoSavedGame(GAME, storage, 1);
        expect(writeAutoSavedGame({ ...GAME, moveTree }, storage, 2)).toBe('too-large');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(true);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
    });

    it('rejects a too-deep side line even when the saved cursor is short', () => {
        const { storage, entries } = stubStorage();
        let line: { uci: string; children?: unknown[] }[] = [];
        for (let i = 0; i < 1025; i++) line = [{ uci: 'h2e2', children: line }];
        writeAutoSavedGame(GAME, storage, 1);
        expect(writeAutoSavedGame({ ...GAME, moveTree: line as AutoSaveInput['moveTree'] }, storage, 2)).toBe('too-large');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(true);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
    });

    it('rejects other unreadable snapshots before claiming they were saved', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame(GAME, storage, 1);
        expect(writeAutoSavedGame({ ...GAME, moves: ['not-a-move'] }, storage, 2)).toBe('failed');
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(true);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
    });

    it('does nothing at all without storage', () => {
        expect(writeAutoSavedGame(GAME, null, 1)).toBe('failed');
        expect(readAutoSavedGame(null)).toBeNull();
        expect(() => clearAutoSavedGame(null)).not.toThrow();
    });
});

describe('refusing to restore something unusable', () => {
    it('reads nothing when the slot is empty or corrupt', () => {
        const { storage } = stubStorage();
        expect(readAutoSavedGame(storage)).toBeNull();

        storage.setItem(AUTO_SAVED_GAME_KEY, '{not json');
        expect(readAutoSavedGame(storage)).toBeNull();
    });

    it('rejects a snapshot from a version it does not know', () => {
        // The inner game must be restorable on its own, so only the version check can reject it.
        const { storage } = stubStorage();
        const restorable = { ...GAME, id: 'x', savedAt: 1_700_000_000_000 };
        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({ version: 1, savedAt: 1, game: restorable }));
        expect(readAutoSavedGame(storage), 'the fixture must be restorable at version 1').not.toBeNull();

        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({ version: 2, savedAt: 1, game: restorable }));
        expect(readAutoSavedGame(storage)).toBeNull();

        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({ savedAt: 1, game: restorable }));
        expect(readAutoSavedGame(storage), 'a snapshot with no version at all').toBeNull();
    });

    it('rejects a snapshot whose game does not survive validation', () => {
        const { storage } = stubStorage();
        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({ version: 1, savedAt: 1, game: { nonsense: true } }));
        expect(readAutoSavedGame(storage)).toBeNull();

        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({
            version: 1,
            savedAt: 1,
            game: { ...GAME, id: 'auto-save', savedAt: 1, gameMode: 'NotAMode' },
        }));
        expect(readAutoSavedGame(storage)).toBeNull();
    });

    it('rejects a snapshot with no usable timestamp', () => {
        const { storage } = stubStorage();
        storage.setItem(AUTO_SAVED_GAME_KEY, JSON.stringify({
            version: 1,
            savedAt: 'yesterday',
            game: { ...GAME, id: 'auto-save', savedAt: 1 },
        }));
        expect(readAutoSavedGame(storage)).toBeNull();
    });

    it('clears the slot on request', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame(GAME, storage, 1);
        clearAutoSavedGame(storage);
        expect(entries.has(AUTO_SAVED_GAME_KEY)).toBe(false);
        expect(readAutoSavedGame(storage)).toBeNull();
    });
});

it('preserves a reviewed line independently of its selected cursor', () => {
    const { storage } = stubStorage();
    for (const cursorPly of [0, 1, 2]) {
        writeAutoSavedGame({ ...GAME, cursorPly }, storage, 1);
        expect(readAutoSavedGame(storage)?.game.cursorPly).toBe(cursorPly);
        expect(readAutoSavedGame(storage)?.game.moves).toEqual(GAME.moves);
    }
    for (const cursorPly of [-1, 3, 0.5, NaN]) {
        writeAutoSavedGame({ ...GAME, cursorPly }, storage, 1);
        expect(readAutoSavedGame(storage)?.game.cursorPly).toBeUndefined();
    }
});

describe('unchanged autosave flushes', () => {
    it('keeps its timestamp and skips storage writes until content changes', () => {
        const { storage } = stubStorage();
        let writes = 0;
        const write = storage.setItem;
        storage.setItem = (key, value) => { writes++; write(key, value); };
        expect(writeAutoSavedGame(GAME, storage, 1)).toBe('saved');
        expect(writeAutoSavedGame({ ...GAME }, storage, 2)).toBe('saved');
        expect(writes).toBe(1);
        expect(readAutoSavedGame(storage)?.savedAt).toBe(1);
        expect(writeAutoSavedGame({ ...GAME, rootComment: 'New note' }, storage, 3)).toBe('saved');
        expect(writes).toBe(2);
        storage.removeItem(AUTO_SAVED_GAME_KEY);
        expect(writeAutoSavedGame({ ...GAME, rootComment: 'New note' }, storage, 4)).toBe('saved');
        expect(writes).toBe(3);
    });
    it('retries failed content instead of caching a false success', () => {
        const { storage } = stubStorage();
        const write = storage.setItem;
        storage.setItem = () => { throw Error('Quota'); };
        expect(writeAutoSavedGame(GAME, storage, 1)).toBe('failed');
        storage.setItem = write;
        expect(writeAutoSavedGame(GAME, storage, 2)).toBe('saved');
        expect(readAutoSavedGame(storage)?.savedAt).toBe(2);
    });
});

describe('a timed game\'s clock', () => {
    const clock = { control: { initialMs: 300_000, incrementMs: 3_000 }, remaining: { w: 251_000, b: 288_500 }, started: true, flagged: null };

    it('is kept beside the game, never inside it', () => {
        const { storage, entries } = stubStorage();
        expect(writeAutoSavedGame({ ...GAME, clock }, storage, 10)).toBe('saved');
        const restored = readAutoSavedGame(storage);
        expect(restored?.clock).toEqual(clock);
        expect(restored?.game).not.toHaveProperty('clock');
        expect(JSON.parse(entries.get(AUTO_SAVED_GAME_KEY)!).game).not.toHaveProperty('clock');
    });

    it('is rewritten when only the time changed', () => {
        const { storage } = stubStorage();
        writeAutoSavedGame({ ...GAME, clock }, storage, 10);
        writeAutoSavedGame({ ...GAME, clock: { ...clock, remaining: { w: 250_000, b: 288_500 } } }, storage, 11);
        expect(readAutoSavedGame(storage)?.clock).toMatchObject({ remaining: { w: 250_000 } });
    });

    it('is left out for an untimed game; anything but an object is dropped on reading', () => {
        const { storage, entries } = stubStorage();
        writeAutoSavedGame({ ...GAME, clock: null }, storage, 10);
        expect(readAutoSavedGame(storage)).not.toHaveProperty('clock');
        const raw = JSON.parse(entries.get(AUTO_SAVED_GAME_KEY)!);
        for (const damaged of ['5+3', 42, true]) {
            entries.set(AUTO_SAVED_GAME_KEY, JSON.stringify({ ...raw, clock: damaged }));
            const restored = readAutoSavedGame(storage);
            expect(restored?.game.moves).toEqual(GAME.moves);
            expect(restored).not.toHaveProperty('clock');
        }
        // An object is checked when the clock resumes (normalizeSavedClock), not at startup.
        entries.set(AUTO_SAVED_GAME_KEY, JSON.stringify({ ...raw, clock: { remaining: -5 } }));
        expect(readAutoSavedGame(storage)?.clock).toEqual({ remaining: -5 });
    });
});
