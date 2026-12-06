/**
 * Asks once per page for persistent storage so the cached engine weights survive eviction.
 * A refusal changes nothing, so the answer is not surfaced.
 */
let requested: Promise<boolean> | null = null;

type StorageManagerLike = {
    persisted?: () => Promise<boolean>;
    persist?: () => Promise<boolean>;
};

export function requestPersistentStorage(storage: StorageManagerLike | undefined = globalThis.navigator?.storage): Promise<boolean> {
    if (requested) return requested;
    requested = (async () => {
        if (!storage || typeof storage.persist !== 'function') return false;
        try {
            if (typeof storage.persisted === 'function' && await storage.persisted()) return true;
            return await storage.persist();
        } catch {
            return false;
        }
    })();
    return requested;
}

export function resetPersistentStorageRequestForTests(): void {
    requested = null;
}
