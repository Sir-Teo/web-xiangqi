/**
 * A file waiting for the library's collection import (`LibraryPgnImport`): a CBL library or a
 * PGN with several games, opened with the installed app or shared to it (`incomingDelivery.ts`).
 * The import takes it when it mounts, or at once if it is already open.
 */
let waiting: File | null = null;
const listeners = new Set<() => void>();

export function offerCollectionFile(file: File): void {
    waiting = file;
    for (const listener of [...listeners]) listener();
}

/** The waiting file, once. */
export function takeCollectionFile(): File | null {
    const file = waiting;
    waiting = null;
    return file;
}

export function onCollectionFile(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
