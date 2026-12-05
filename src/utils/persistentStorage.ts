/**
 * Ask the browser to keep this origin's storage when it is under pressure.
 *
 * The engine weights are 53 MB, cached in Cache Storage after a verified
 * download, and that download is most of what a first visit costs. Without a
 * persistence grant the cache is "best effort": storage pressure, or Safari's
 * eviction of script-writable storage on sites not visited for a week, can
 * delete it and put the next visit back behind the same wait. `persist()` is
 * the one call that asks for more. Chromium grants it silently to sites a
 * reader uses or has installed; Firefox may ask; Safari decides on its own
 * heuristics. A refusal changes nothing, so the answer is not surfaced.
 *
 * Asked once per page, after the engine has reached `readyok` -- that is, once
 * there is something in the cache worth keeping and the reader has shown they
 * want the engine.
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

/** Test seam: forget that the request was made. */
export function resetPersistentStorageRequestForTests(): void {
    requested = null;
}
