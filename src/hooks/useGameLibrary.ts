import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryState, SavedGame } from '../utils/gameLibrary';
import type { GameMode } from '../utils/gameModes';
import { libraryActionsModule } from '../utils/lazyModules';
import { GAME_LIBRARY_STORAGE_KEY, LEGACY_STORAGE_KEYS } from '../utils/storageKeys';

/** Writes stay blocked until the real library has been read. */
const UNREAD: LibraryState = { games: [], mutationBlocked: true, raw: null };

/** Shown when the library's code cannot load (offline, on a build that has since changed). */
const LIBRARY_UNAVAILABLE = 'The library could not be opened. Check your connection and try again.';

/** Whether anything is stored, without parsing it: an empty library is ready at once. */
function hasStoredLibrary(): boolean {
    try {
        return Boolean(localStorage.getItem(GAME_LIBRARY_STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEYS[GAME_LIBRARY_STORAGE_KEY]));
    } catch {
        return true;
    }
}

/**
 * The saved library. Its code (`utils/libraryActions`) loads after first paint, so the games
 * arrive a moment later; a large library is then parsed in a worker. `loading` is true until
 * then whenever anything is stored.
 */
export function useGameLibrary() {
    const [saveError, setSaveError] = useState<string | null>(null);
    const [libraryState, setLibraryState] = useState<LibraryState>(() => libraryActionsModule.get()?.loadLibraryState() ?? UNREAD);
    const [loading, setLoading] = useState(() => !libraryActionsModule.get() && hasStoredLibrary());
    const generation = useRef(0);
    const publish = useCallback((state: LibraryState) => { generation.current++; setLibraryState(state); setLoading(false); }, []);

    useEffect(() => {
        const controller = new AbortController();
        const token = ++generation.current;
        const current = () => !controller.signal.aborted && token === generation.current;
        void libraryActionsModule.load().then(async library => {
            if (!current()) return;
            const initial = library.initialLibraryState();
            if (!initial.pendingRaw) { publish(initial.state); return; }
            const raw = initial.pendingRaw;
            try {
                const result = await library.readLibraryInWorker(raw, controller.signal);
                if (current()) publish(library.adoptLibraryState(raw, result));
            } catch {
                if (current()) publish(library.loadLibraryState());
            }
        }, () => {
            // The library's code did not load (offline on a stale build): show it empty, writes blocked.
            if (current()) setLoading(false);
        });
        return () => controller.abort();
    }, [publish]);

    const refresh = useCallback(() => {
        void libraryActionsModule.load().then(library => publish(library.loadLibraryState()), () => undefined);
    }, [publish]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const onStorage = (event: StorageEvent) => {
            if (event.storageArea && event.storageArea !== window.localStorage) return;
            if (event.key !== GAME_LIBRARY_STORAGE_KEY && event.key !== null) return;
            refresh();
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [refresh]);

    /** Every saved game as storage holds it now, for code that must not wait for a render. */
    const readGames = useCallback(async (): Promise<SavedGame[]> => {
        const library = await libraryActionsModule.load().catch(() => null);
        return library ? library.loadLibraryState().games : [];
    }, []);

    const save = useCallback(async (
        gameMode: GameMode,
        moves: string[],
        options: {
            metadata?: SavedGame['metadata'];
            aiLevel?: SavedGame['aiLevel'];
            opening?: string;
            finalEval?: number;
            finalEvalKind?: SavedGame['finalEvalKind'];
            label?: string;
            startFen?: string;
            result?: SavedGame['result'];
            moveTree?: SavedGame['moveTree'];
            review?: SavedGame['review'];
        } = {}
    ): Promise<SavedGame | null> => {
        const library = await libraryActionsModule.load().catch(() => null);
        if (!library) { setSaveError(LIBRARY_UNAVAILABLE); return null; }
        const result = await library.withLibraryMutation(() => library.saveGameWithResult({
            gameMode,
            ...options,
            moves,
            result: options.result ?? 'ongoing',
        }), { game: null, error: library.LIBRARY_LOCK_ERROR });
        setSaveError(result.error);
        if (result.game) publish(library.loadLibraryState());
        return result.game;
    }, [publish]);

    const remove = useCallback(async (id: string): Promise<boolean> => {
        const library = await libraryActionsModule.load().catch(() => null);
        if (!library) return false;
        const ok = await library.withLibraryMutation(() => library.deleteGame(id), false);
        publish(library.loadLibraryState());
        return ok;
    }, [publish]);

    const restore = useCallback(async (game: SavedGame): Promise<boolean> => {
        const library = await libraryActionsModule.load().catch(() => null);
        if (!library) return false;
        const ok = await library.withLibraryMutation(() => library.restoreGame(game), false);
        publish(library.loadLibraryState());
        return ok;
    }, [publish]);

    const update = useCallback(async (source: SavedGame, replacement: Omit<SavedGame, 'id' | 'savedAt'>): Promise<SavedGame | null> => {
        const library = await libraryActionsModule.load().catch(() => null);
        if (!library) { setSaveError(LIBRARY_UNAVAILABLE); return null; }
        const result = await library.withLibraryMutation(() => {
            library.migratePracticeProgressRevision(source);
            return library.updateSavedGameWithResult(source, replacement);
        }, { game: null, error: library.LIBRARY_LOCK_ERROR });
        setSaveError(result.error);
        publish(library.loadLibraryState());
        return result.game;
    }, [publish]);

    const rename = useCallback(async (id: string, label: string): Promise<boolean> => {
        const library = await libraryActionsModule.load().catch(() => null);
        if (!library) return false;
        const ok = await library.withLibraryMutation(() => library.renameGame(id, label), false);
        publish(library.loadLibraryState());
        return ok;
    }, [publish]);

    return { games: libraryState.games, libraryState, loading, save, update, saveError, remove, restore, rename, refresh, readGames };
}
