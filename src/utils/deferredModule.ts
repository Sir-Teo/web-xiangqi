/**
 * A module kept out of the startup bundle and loaded on first use (or earlier, when the page
 * is idle). `get` answers synchronously once it has loaded, so a click handler can keep its
 * user activation, for the clipboard, instead of always waiting on an import.
 */
export interface DeferredModule<T> {
    get(): T | null;
    load(): Promise<T>;
}

export function deferredModule<T>(loader: () => Promise<T>): DeferredModule<T> {
    let value: T | null = null;
    let pending: Promise<T> | null = null;
    return {
        get: () => value,
        load: () => (pending ??= loader().then(
            (module) => (value = module),
            (error: unknown) => { pending = null; throw error; },
        )),
    };
}
