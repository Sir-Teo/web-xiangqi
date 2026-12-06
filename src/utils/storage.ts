/** Storage access that never throws (private mode, blocked cookies, quota). */

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function getLocalStorage(): KeyValueStorage | null {
    try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
        // globalThis covers a worker or a test environment with no window.
        return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    } catch {
        return null;
    }
}

export function readStorage(key: string, storage: KeyValueStorage | null = getLocalStorage()): string | null {
    try {
        return storage?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

export function writeStorage(key: string, value: string, storage: KeyValueStorage | null = getLocalStorage()): boolean {
    try {
        if (!storage) return false;
        storage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function removeStorage(key: string, storage: KeyValueStorage | null = getLocalStorage()): boolean {
    try {
        if (!storage) return false;
        storage.removeItem(key);
        return true;
    } catch {
        return false;
    }
}
