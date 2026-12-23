/** Browser storage keys, namespaced and versioned so a format change can migrate. */
import { readStorage, removeStorage, writeStorage, type KeyValueStorage, getLocalStorage } from './storage';

export const BEGINNER_GUIDE_STORAGE_KEY = 'xiangqi:beginner-guide-dismissed:v1';
export const RULE_LESSONS_STORAGE_KEY = 'xiangqi:rule-lessons:v1';
export const PREFERENCES_STORAGE_KEY = 'xiangqi:preferences:v1';
export const AUTO_SAVED_GAME_KEY = 'xiangqi:auto-saved-game:v1';
export const PUZZLE_LEVEL_STORAGE_KEY = 'xiangqi:puzzle-level:v1';
export const LAST_OPPONENT_STORAGE_KEY = 'xiangqi:last-opponent:v1';
export const GAME_LIBRARY_STORAGE_KEY = 'xiangqi:library:v1';

/** Pre-versioning names. */
export const LEGACY_STORAGE_KEYS: Readonly<Record<string, string>> = {
    [PREFERENCES_STORAGE_KEY]: 'xiangqi-app-preferences',
    [AUTO_SAVED_GAME_KEY]: 'xiangqi-auto-saved-game',
    [GAME_LIBRARY_STORAGE_KEY]: 'xiangqi-game-library',
};

/** Falls back to the legacy key and migrates it; the value is returned even if the write fails. */
export function readVersionedStorage(
    key: string,
    storage: KeyValueStorage | null = getLocalStorage(),
): string | null {
    const current = readStorage(key, storage);
    if (current !== null) return current;

    const legacyKey = LEGACY_STORAGE_KEYS[key];
    if (!legacyKey) return null;

    const legacy = readStorage(legacyKey, storage);
    if (legacy === null) return null;

    if (writeStorage(key, legacy, storage)) removeStorage(legacyKey, storage);
    return legacy;
}
