import { normalizeLibrarySource, type LibrarySource } from './librarySource';
import { type KeyValueStorage, getLocalStorage, removeStorage, writeStorage } from './storage';

/**
 * One auto-save slot for the game in progress, surviving reloads and crashes; separate
 * from the library. Stored as a SavedGame so normalizeSavedGame validates it on read.
 */

import { MAX_SAVED_MOVES, MAX_SAVED_TREE_NODES, type SavedGame, normalizeSavedGame } from './savedGameFormat';
import { AUTO_SAVED_GAME_KEY, readVersionedStorage } from './storageKeys';
import { normalizeGameMetadata } from './gameMetadata';

export { AUTO_SAVED_GAME_KEY };
export const AUTO_SAVE_MAX_BYTES = 2 * 1024 * 1024;
/** Fixed, because there is only ever one auto-save. */
export const AUTO_SAVE_ID = 'auto-save';

/**
 * `clock` is a timed game's clock (`savedClock.ts`). It stays in the recovery copy, never
 * reaches the library, and is checked only when it is resumed, which keeps the check off the
 * startup path: a damaged clock then costs only the clock.
 */
export type AutoSaveInput = Omit<SavedGame, 'id' | 'savedAt'> & { sourceLibrary?: LibrarySource; clock?: unknown };
export type AutoSavedGame = { version: 1; savedAt: number; game: SavedGame; sourceLibrary?: LibrarySource; clock?: object };
export type AutoSaveWriteResult = 'saved' | 'too-large' | 'empty' | 'failed';

type AutoSaveStorage = KeyValueStorage;
const savedSnapshots = new WeakMap<AutoSaveStorage, { content: string; raw: string }>();

export function exceedsRecoveryMoveLimit(game: AutoSaveInput): boolean {
    if (game.moves.length > MAX_SAVED_MOVES) return true;
    const pending = [{ siblings: game.moveTree ?? [], depth: 1 }];
    let nodes = 0;
    while (pending.length) {
        const { siblings, depth } = pending.pop()!;
        if (siblings.length && depth > MAX_SAVED_MOVES) return true;
        nodes += siblings.length;
        if (nodes > MAX_SAVED_TREE_NODES) return true;
        for (const node of siblings) if (node.children?.length) pending.push({ siblings: node.children, depth: depth + 1 });
    }
    return false;
}

function getSerializedByteLength(value: string): number {
    try {
        if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).byteLength;
    } catch {
        // Fall back to the UTF-16 length when TextEncoder is blocked.
    }
    return value.length;
}

/** A fresh board is not worth restoring, and offering to would only annoy. */
export function isWorthAutoSaving(game: AutoSaveInput): boolean {
    if (game.moves.length > 0) return true;
    if (game.moveTree?.length) return true;
    return Boolean(game.startFen || game.rootComment?.trim() || game.rootResult || normalizeGameMetadata(game.metadata));
}

export function readAutoSavedGame(
    storage: AutoSaveStorage | null = getLocalStorage()
): AutoSavedGame | null {
    if (!storage) return null;
    const raw = readVersionedStorage(AUTO_SAVED_GAME_KEY, storage);
    return raw ? parseAutoSaveEnvelope(raw).snapshot : null;
}

/** Parse the snapshot and its tab owner together so mirrors need no second JSON read. */
export function parseAutoSaveEnvelope(raw: string): { snapshot: AutoSavedGame | null; draftId?: string } {
    try {
        const parsed = JSON.parse(raw) as (Partial<AutoSavedGame> & { draftId?: unknown }) | null;
        if (!parsed || parsed.version !== 1) return { snapshot: null };
        if (typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt)) return { snapshot: null };

        const game = normalizeSavedGame(parsed.game);
        if (!game) return { snapshot: null };
        const sourceLibrary = normalizeLibrarySource(parsed.sourceLibrary);
        const clock = parsed.clock && typeof parsed.clock === 'object' ? parsed.clock : null;
        return { snapshot: { version: 1, savedAt: parsed.savedAt, game, ...(sourceLibrary ? { sourceLibrary } : {}), ...(clock ? { clock } : {}) },
            ...(typeof parsed.draftId === 'string' && parsed.draftId ? { draftId: parsed.draftId } : {}) };
    } catch {
        return { snapshot: null };
    }
}

export function writeAutoSavedGame(
    game: AutoSaveInput,
    storage: AutoSaveStorage | null = getLocalStorage(),
    savedAt = Date.now()
): AutoSaveWriteResult {
    if (!storage) return 'failed';
    if (!isWorthAutoSaving(game)) { clearAutoSavedGame(storage); return 'empty'; }
    try {
        // Verify the slot itself, not timestamps: deletion or external replacement must be repaired.
        const content = JSON.stringify(game);
        const previous = savedSnapshots.get(storage);
        if (previous?.content === content && storage.getItem(AUTO_SAVED_GAME_KEY) === previous.raw) return 'saved';
        return commitPreparedAutoSave(prepareAutoSavedGame(game, savedAt, content), storage);
    } catch { return 'failed'; }
}

export type PreparedAutoSave = { result: 'ready'; content: string; serialized: string }
    | { result: 'failed' | 'too-large' | 'empty' };

/** Pure preparation also runs in the background worker. Writes stay on the owning tab. */
export function prepareAutoSavedGame(game: AutoSaveInput, savedAt = Date.now(), content?: string): PreparedAutoSave {
    if (!isWorthAutoSaving(game)) return { result: 'empty' };
    try {
        content ??= JSON.stringify(game);
        // Under the byte ceiling a study can still exceed the reader's move cap.
        if (exceedsRecoveryMoveLimit(game)) {
            return { result: 'too-large' };
        }
        const { sourceLibrary, clock, ...gameData } = game;
        const snapshot: AutoSavedGame = {
            version: 1,
            savedAt,
            game: { ...gameData, id: AUTO_SAVE_ID, savedAt },
            sourceLibrary: normalizeLibrarySource(sourceLibrary),
            ...(clock && typeof clock === 'object' ? { clock } : {}),
        };
        const serialized = JSON.stringify(snapshot);
        if (getSerializedByteLength(serialized) > AUTO_SAVE_MAX_BYTES) {
            // Keep the last recoverable snapshot until a newer write succeeds.
            return { result: 'too-large' };
        }
        if (!normalizeSavedGame(snapshot.game)) {
            return { result: 'failed' };
        }
        return { result: 'ready', content, serialized };
    } catch { return { result: 'failed' }; }
}

export function commitPreparedAutoSave(prepared: PreparedAutoSave, storage: AutoSaveStorage | null = getLocalStorage()): AutoSaveWriteResult {
    if (!storage) return 'failed';
    if (prepared.result === 'empty') { clearAutoSavedGame(storage); return 'empty'; }
    if (prepared.result !== 'ready') return prepared.result;
    try {
        const previous = savedSnapshots.get(storage);
        if (previous?.content === prepared.content && storage.getItem(AUTO_SAVED_GAME_KEY) === previous.raw) return 'saved';
        if (!writeStorage(AUTO_SAVED_GAME_KEY, prepared.serialized, storage)) return 'failed';
        const raw = storage.getItem(AUTO_SAVED_GAME_KEY);
        if (raw !== null) savedSnapshots.set(storage, { content: prepared.content, raw });
        return 'saved';
    } catch {
        return 'failed';
    }
}

export function clearAutoSavedGame(storage: AutoSaveStorage | null = getLocalStorage()): void {
    if (storage) savedSnapshots.delete(storage);
    removeStorage(AUTO_SAVED_GAME_KEY, storage);
}
