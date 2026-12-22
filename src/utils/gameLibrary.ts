import { GAME_LIBRARY_STORAGE_KEY, LEGACY_STORAGE_KEYS, readVersionedStorage } from './storageKeys';
import { createSavedGameId } from './savedGameId';
import {
    asBoundedString,
    isRecord,
    MAX_LIBRARY_JSON_LENGTH,
    MAX_SAVED_GAMES,
    MAX_SAVED_LABEL_LENGTH,
    normalizeSavedGame,
    normalizeSavedGames,
    type SavedGame,
} from './savedGameFormat';

export * from './savedGameFormat';
export { GAME_LIBRARY_STORAGE_KEY };

export interface LibraryState {
    games: SavedGame[];
    mutationBlocked: boolean;
    raw: string | null;
}

// Saved records are immutable; keep their identity (and downstream caches) across
// unrelated writes. Storage is re-read under the mutation lock, so other tabs invalidate this.
const libraryCache = new WeakMap<Storage, LibraryState>();
const serializedGames = new WeakMap<SavedGame, string>();
function serializeGame(game: SavedGame): string {
    let text = serializedGames.get(game);
    if (text === undefined) {
        text = JSON.stringify(game);
        serializedGames.set(game, text);
    }
    return text;
}

function readLibraryRaw(): string | null {
    let raw = localStorage.getItem(GAME_LIBRARY_STORAGE_KEY);
    if (raw === null) {
        raw = localStorage.getItem(LEGACY_STORAGE_KEYS[GAME_LIBRARY_STORAGE_KEY]);
        if (raw !== null) readVersionedStorage(GAME_LIBRARY_STORAGE_KEY);
    }
    return raw;
}

/** Shared validation for the synchronous mutation path and background startup. */
export function parseLibraryState(raw: string | null, previousGames: SavedGame[] = []): LibraryState {
    try {
        if (raw === null) return { games: [], mutationBlocked: false, raw };
        if (raw.length > MAX_LIBRARY_JSON_LENGTH) return { games: [], mutationBlocked: true, raw };
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { games: [], mutationBlocked: true, raw };
        const previous = new Map(previousGames.map(game => [game.id, game]));
        const games = parsed.flatMap((record: unknown) => {
            const existing = isRecord(record) && typeof record.id === 'string' ? previous.get(record.id) : undefined;
            const game = existing && serializeGame(existing) === JSON.stringify(record) ? existing : normalizeSavedGame(record);
            return game ? [game] : [];
        }).sort((a, b) => a.savedAt - b.savedAt).slice(-MAX_SAVED_GAMES);
        const duplicateIds = new Set(games.map(game => game.id)).size !== games.length;
        return { games, mutationBlocked: games.length !== parsed.length || duplicateIds, raw };
    } catch { return { games: [], mutationBlocked: true, raw }; }
}

export function initialLibraryState(): { state: LibraryState; pendingRaw?: string } {
    try {
        const raw = readLibraryRaw();
        const cached = libraryCache.get(localStorage);
        if (cached?.raw === raw) return { state: cached };
        if (raw && raw.length > 64 * 1024 && raw.length <= MAX_LIBRARY_JSON_LENGTH) {
            return { state: { games: [], mutationBlocked: true, raw: null }, pendingRaw: raw };
        }
    } catch { /* The synchronous reader reports inaccessible storage safely. */ }
    return { state: loadLibraryState() };
}

/** Never publish a worker result over newer bytes from a mutation or another tab. */
export function adoptLibraryState(raw: string, result: Pick<LibraryState, 'games' | 'mutationBlocked'>): LibraryState {
    try {
        if (readLibraryRaw() !== raw) return loadLibraryState();
        const cached = libraryCache.get(localStorage);
        if (cached?.raw === raw) return cached;
        const state = { ...result, raw };
        libraryCache.set(localStorage, state);
        return state;
    } catch { return loadLibraryState(); }
}

export function loadLibraryState(): LibraryState {
    let raw: string | null = null;
    try {
        // Read directly first: the general preference reader deliberately treats
        // inaccessible storage as absent, which is unsafe for library writes.
        raw = readLibraryRaw();
        const cached = libraryCache.get(localStorage);
        if (cached?.raw === raw) return cached;
        const state = parseLibraryState(raw, cached?.games);
        libraryCache.set(localStorage, state);
        return state;
    } catch {
        return { games: [], mutationBlocked: true, raw };
    }
}

const readAllResult = loadLibraryState;

function readAll(): SavedGame[] {
    return readAllResult().games;
}

function writeAll(games: SavedGame[]): boolean {
    try {
        const serialized = `[${games.map(serializeGame).join(',')}]`;
        // Never report success for data the next read would refuse.
        if (serialized.length > MAX_LIBRARY_JSON_LENGTH) return false;
        localStorage.setItem(GAME_LIBRARY_STORAGE_KEY, serialized);
        libraryCache.set(localStorage, { games: [...games].sort((a, b) => a.savedAt - b.savedAt), mutationBlocked: false, raw: serialized });
        return true;
    } catch {
        return false;
    }
}

export { createSavedGameId } from './savedGameId';

/** Newest first, as a convenience; no caller depends on the order. */
export function loadAllGames(): SavedGame[] {
    return [...readAll()].sort((a, b) => (b.modifiedAt ?? b.savedAt) - (a.modifiedAt ?? a.savedAt));
}

export type SaveGameResult =
    | { game: SavedGame; error: null }
    | { game: null; error: string };

export function saveGameWithResult(game: Omit<SavedGame, 'id' | 'savedAt'>): SaveGameResult {
    const saved = normalizeSavedGame({ ...game, id: createSavedGameId(), savedAt: Date.now(), modifiedAt: undefined });
    if (!saved) return { game: null, error: 'This game could not be saved because its data is invalid.' };
    const { games, mutationBlocked } = readAllResult();
    if (mutationBlocked) {
        return { game: null, error: 'Your saved library could not be read. It has been preserved; export the current game as PGN to keep it separately.' };
    }
    if (games.length >= MAX_SAVED_GAMES) {
        return { game: null, error: `Your library is full (${MAX_SAVED_GAMES} games). Export a saved game before removing it to make room. Your existing games have been kept.` };
    }
    return writeAll([...games, saved])
        ? { game: saved, error: null }
        : { game: null, error: 'Could not save: browser storage is full, blocked, or the library is too large. Export this game as PGN to keep a copy.' };
}

/** Compatibility for callers that only need success/failure. */
export function saveGame(game: Omit<SavedGame, 'id' | 'savedAt'>): SavedGame | null {
    return saveGameWithResult(game).game;
}

/** Replace an explicitly selected study, checking the source again at the write. */
export function updateSavedGameWithResult(source: SavedGame, replacement: Omit<SavedGame, 'id' | 'savedAt'>): SaveGameResult {
    const fail = (error: string): SaveGameResult => ({ game: null, error });
    const state = loadLibraryState();
    if (state.mutationBlocked) return fail('Your saved library could not be read. Update was cancelled; the original data has been kept.');
    const index = state.games.findIndex(game => game.id === source.id);
    if (index < 0) return fail('This study is no longer in the library. Use Save to keep a new copy.');
    const current = state.games[index];
    // The label is edited independently in the library. Preserve its newest
    // value; a rename does not invalidate the board's source content.
    const content = (game: SavedGame) => JSON.stringify({ ...game, label: undefined, modifiedAt: undefined });
    const expected = normalizeSavedGame(source);
    if (!expected || content(current) !== content(expected)) {
        return fail('This saved study changed since it was opened. Update was cancelled. Reload that version, or use Save to keep your board as a separate copy.');
    }
    const updated = normalizeSavedGame({ ...replacement, id: current.id, savedAt: current.savedAt, modifiedAt: Math.max(current.savedAt, Date.now()), label: current.label });
    if (!updated) return fail('This study could not be updated because its data is invalid. The saved version has been kept.');
    const games = [...state.games]; games[index] = updated;
    return writeAll(games) ? { game: updated, error: null }
        : fail('Could not update: browser storage is full, blocked, or the study is too large. The saved version has been kept.');
}

export function deleteGame(id: string): boolean {
    const { games, mutationBlocked } = readAllResult();
    if (mutationBlocked) {
        return false;
    }
    return writeAll(games.filter((g) => g.id !== id));
}

/**
 * Undo a delete, keeping the original `id` and `savedAt` (unlike `saveGame`). True when
 * the game is in the library afterwards, including when it already was.
 */
export function restoreGame(game: SavedGame): boolean {
    const { games, mutationBlocked } = readAllResult();
    if (mutationBlocked) return false;
    if (games.some((existing) => existing.id === game.id)) return true;
    if (games.length >= MAX_SAVED_GAMES) return false;
    // Normalized like any save, so an undo cannot restore a record that could not be saved.
    const normalized = normalizeSavedGame(game);
    if (!normalized) return false;
    return writeAll([...games, normalized]);
}

export function renameGame(id: string, label: string): boolean {
    const normalizedLabel = asBoundedString(label, MAX_SAVED_LABEL_LENGTH) ?? '';
    const { games, mutationBlocked } = readAllResult();
    if (mutationBlocked) {
        return false;
    }
    const renamed = games.map((g) => g.id === id ? { ...g, label: normalizedLabel, modifiedAt: Math.max(g.savedAt, Date.now()) } : g);
    return writeAll(renamed);
}

/** Room in a backup for fields beside `games` (the Train tab's records: utils/trainingBackup). */
export const MAX_BACKUP_EXTRAS_LENGTH = 1_000_000;

/** Versioned, portable backup. Recovery downloads use LibraryState.raw instead. */
export function exportLibraryBackup(extras: Record<string, unknown> = {}): string | null {
    const state = loadLibraryState();
    if (state.mutationBlocked) return null;
    return JSON.stringify({ format: 'web-xiangqi-library', version: 1, games: state.games, ...extras });
}

export type LibraryRestoreChoices = Record<string, { choice: 'keep' | 'replace' | 'copy'; expected: string }>;
export type LibraryRestoreConflict = { id: string; current: SavedGame; incoming: SavedGame };
export type LibraryRestorePreview = {
    conflicts?: LibraryRestoreConflict[];
    replaced?: number;
    kept?: number;
    added: number;
    duplicates: number;
    error: string | null;
};

function prepareLibraryRestore(text: string, choices: LibraryRestoreChoices = {}, committing = false): LibraryRestorePreview & { games: SavedGame[] } {
    const failure = (error: string) => ({ games: [], added: 0, duplicates: 0, error });
    // Leave room for the versioned envelope around a maximum-size library.
    if (text.length > MAX_LIBRARY_JSON_LENGTH + 1024 + MAX_BACKUP_EXTRAS_LENGTH) return failure('This backup is too large.');
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { return failure('This file is not valid JSON.'); }
    if (!isRecord(parsed) || parsed.format !== 'web-xiangqi-library' || parsed.version !== 1 || !Array.isArray(parsed.games)) {
        return failure('Choose a version 1 Web Xiangqi library backup.');
    }
    if (parsed.games.length > MAX_SAVED_GAMES) return failure(`A library can hold at most ${MAX_SAVED_GAMES} games.`);
    const incoming = normalizeSavedGames(parsed.games);
    if (incoming.length !== parsed.games.length || new Set(incoming.map(game => game.id)).size !== incoming.length) {
        return failure('This backup contains invalid games or duplicate game IDs. Nothing was restored.');
    }
    const current = loadLibraryState();
    if (current.mutationBlocked) return failure('Your existing library could not be read. Download its recovery file before repairing browser storage.');
    const byId = new Map(current.games.map(game => [game.id, game]));
    const additions: SavedGame[] = [];
    const replacements = new Map<string, SavedGame>();
    const conflicts: LibraryRestoreConflict[] = [];
    let duplicates = 0, kept = 0;
    for (const game of incoming) {
        const existing = byId.get(game.id);
        const resolution = Object.hasOwn(choices, game.id) ? choices[game.id] : undefined;
        if (resolution && resolution.choice !== 'keep' && resolution.expected !== JSON.stringify(existing)) {
            return failure('A conflicting study changed since preview. Choose the backup again to review its current version.');
        }
        if (!existing) additions.push(game);
        else if (JSON.stringify(existing) === JSON.stringify(game)) duplicates += 1;
        else {
            conflicts.push({ id: game.id, current: existing, incoming: game });
            if (committing && !resolution) return failure('This backup has conflicts. Choose keep, replace or import a copy for each study.');
            if (resolution?.choice === 'replace') replacements.set(game.id, game);
            else if (resolution?.choice === 'copy') additions.push({ ...game, id: createSavedGameId() });
            else kept++;
        }
    }
    const games = [...current.games.map(game => replacements.get(game.id) ?? game), ...additions];
    if (games.length > MAX_SAVED_GAMES) return failure(`Restoring these games would exceed the ${MAX_SAVED_GAMES}-game limit.`);
    if (JSON.stringify(games).length > MAX_LIBRARY_JSON_LENGTH) return failure('The combined library would be too large. Nothing was restored.');
    return { games, added: additions.length, duplicates, error: null,
        ...(conflicts.length ? { conflicts, kept, replaced: replacements.size } : {}) };
}

export function previewLibraryRestore(text: string, choices: LibraryRestoreChoices = {}): LibraryRestorePreview {
    const result = prepareLibraryRestore(text, choices);
    return { added: result.added, duplicates: result.duplicates, error: result.error,
        ...(result.conflicts ? { conflicts: result.conflicts, kept: result.kept, replaced: result.replaced } : {}) };
}

export function restoreLibraryBackup(text: string, choices: LibraryRestoreChoices = {}): LibraryRestorePreview {
    // Re-read under the mutation lock, including every selected replacement.
    const { games, ...preview } = prepareLibraryRestore(text, choices, true);
    if (preview.error) return preview;
    if ((preview.added || preview.replaced) && !writeAll(games)) return { added: 0, duplicates: preview.duplicates, error: 'Browser storage refused the restore. Your existing library has been kept.' };
    return preview;
}

type CollectionInput = Omit<SavedGame, 'id' | 'savedAt'>;
const collectionIdentities = new WeakMap<object, string>();
const normalizedCollectionGames = new WeakMap<object, SavedGame | null>();
function collectionIdentity(game: SavedGame): string {
    const cached = collectionIdentities.get(game);
    if (cached !== undefined) return cached;
    const rows: unknown[] = [];
    if (game.moveTree?.length) {
        const stack = game.moveTree.slice().reverse().map(node => ({ node, depth: 0 }));
        while (stack.length) {
            const { node, depth } = stack.pop()!;
            rows.push({ depth, ...node, children: undefined });
            for (let i = (node.children?.length ?? 0) - 1; i >= 0; i--) stack.push({ node: node.children![i], depth: depth + 1 });
        }
    } else game.moves.forEach((uci, depth) => rows.push({ depth, uci }));
    const identity = JSON.stringify([game.startFen, game.metadata, game.rootComment, game.rootResult, game.result, game.mainLinePinned, rows, game.review]);
    collectionIdentities.set(game, identity);
    return identity;
}
function prepareGameCollection(incoming: CollectionInput[], current: LibraryState, includeDuplicates: boolean) {
    const fail = (error: string) => ({ additions: [] as SavedGame[], added: 0, duplicates: 0, error });
    if (!incoming.length || incoming.length > MAX_SAVED_GAMES) return fail(`Choose between 1 and ${MAX_SAVED_GAMES} games.`);
    if (current.mutationBlocked) return fail('Your existing library could not be read. Download its recovery file before importing.');
    const seen = new Set(current.games.map(collectionIdentity));
    const additions: SavedGame[] = [];
    let duplicates = 0;
    for (const input of incoming) {
        let game = normalizedCollectionGames.get(input);
        if (game === undefined) {
            game = normalizeSavedGame({ ...input, id: 'collection-preview', savedAt: 1, modifiedAt: undefined });
            normalizedCollectionGames.set(input, game);
        }
        if (!game) return fail('The collection contains invalid game data. Nothing was imported.');
        const identity = collectionIdentity(game);
        if (!includeDuplicates && seen.has(identity)) { duplicates++; continue; }
        seen.add(identity); additions.push(game);
    }
    if (current.games.length + additions.length > MAX_SAVED_GAMES) return fail(`These games would exceed the ${MAX_SAVED_GAMES}-game library limit. Nothing was imported.`);
    return { additions, added: additions.length, duplicates, error: null };
}

export function previewGameCollection(incoming: CollectionInput[], current: LibraryState, includeDuplicates = false) {
    const { added, duplicates, error } = prepareGameCollection(incoming, current, includeDuplicates);
    return { added, duplicates, error };
}

/** Deduplicate before capacity checks; re-read under the library mutation lock. */
export function saveGameCollection(incoming: CollectionInput[], includeDuplicates = false): { added: number; duplicates?: number; error: string | null } {
    const current = loadLibraryState();
    const result = prepareGameCollection(incoming, current, includeDuplicates);
    if (result.error) return { added: 0, error: result.error };
    const savedAt = Date.now();
    const additions = result.additions.map(game => ({ ...game, id: createSavedGameId(), savedAt }));
    if (additions.length && !writeAll([...current.games, ...additions])) return { added: 0, error: 'Browser storage is full, blocked, or the combined library is too large. Nothing was imported.' };
    return { added: additions.length, error: null, ...(result.duplicates ? { duplicates: result.duplicates } : {}) };
}

const LIBRARY_RECOVERY_PREFIX = 'xiangqi:library-recovery:v1:';
export function previewLibrarySalvage(raw: string | null): { games: SavedGame[]; skipped: number; copies: number; error: string | null } {
    const fail = (error: string) => ({ games: [], skipped: 0, copies: 0, error });
    if (raw === null || raw.length > MAX_LIBRARY_JSON_LENGTH) return fail('Download the original file for manual recovery; it is unavailable or exceeds the repair limit.');
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return fail('The JSON structure is damaged. Download the original file for manual recovery.'); }
    if (!Array.isArray(parsed)) return fail('The file is not a list of studies. Download the original file for manual recovery.');
    const games: SavedGame[] = [];
    const ids = new Map<string, SavedGame>();
    let skipped = 0, copies = 0;
    for (const record of parsed) {
        let game = normalizeSavedGame(record);
        if (!game) { skipped++; continue; }
        const duplicate = ids.get(game.id);
        if (duplicate) {
            if (JSON.stringify(duplicate) === JSON.stringify(game)) { skipped++; continue; }
            game = { ...game, id: createSavedGameId() }; copies++;
        }
        ids.set(game.id, game); games.push(game);
    }
    if (!games.length) return fail('No readable studies were found. Keep the original file for manual recovery.');
    if (games.length > MAX_SAVED_GAMES || JSON.stringify(games).length > MAX_LIBRARY_JSON_LENGTH) return fail('The readable studies exceed library capacity. Download the original file to split it into smaller libraries.');
    return { games, skipped, copies, error: null };
}

/** Called under the origin mutation lock. Preserve exact bytes before any replacement. */
export function salvageLibrary(expectedRaw: string): { restored: number; error: string | null } {
    const current = loadLibraryState();
    if (!current.mutationBlocked || current.raw !== expectedRaw) return { restored: 0, error: 'The library changed. Review its current recovery preview before repairing.' };
    const preview = previewLibrarySalvage(current.raw);
    if (preview.error) return { restored: 0, error: preview.error };
    try {
        localStorage.setItem(`${LIBRARY_RECOVERY_PREFIX}${Date.now()}:${createSavedGameId()}`, expectedRaw);
    } catch { return { restored: 0, error: 'Storage could not preserve the original file. Repair was cancelled; download the recovery file first.' }; }
    if (!writeAll(preview.games)) return { restored: 0, error: 'Storage refused the repaired library. The original data has been kept.' };
    return { restored: preview.games.length, error: null };
}

export function latestLibraryRecovery(): string | null {
    try {
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(LIBRARY_RECOVERY_PREFIX)) keys.push(key);
        }
        const latest = keys.sort().at(-1);
        return latest ? localStorage.getItem(latest) : null;
    } catch { return null; }
}
