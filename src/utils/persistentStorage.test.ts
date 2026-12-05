import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage, resetPersistentStorageRequestForTests } from './persistentStorage';

afterEach(() => resetPersistentStorageRequestForTests());

describe('requestPersistentStorage', () => {
    it('asks once per page and reuses the answer', async () => {
        const persist = vi.fn(async () => true);
        const storage = { persisted: async () => false, persist };
        expect(await requestPersistentStorage(storage)).toBe(true);
        expect(await requestPersistentStorage(storage)).toBe(true);
        expect(persist).toHaveBeenCalledTimes(1);
    });

    it('does not ask again when the origin is already persisted', async () => {
        const persist = vi.fn(async () => true);
        expect(await requestPersistentStorage({ persisted: async () => true, persist })).toBe(true);
        expect(persist).not.toHaveBeenCalled();
    });

    it('treats a missing API or a thrown error as a refusal', async () => {
        expect(await requestPersistentStorage(undefined)).toBe(false);
        resetPersistentStorageRequestForTests();
        expect(await requestPersistentStorage({ persist: async () => { throw new Error('denied'); } })).toBe(false);
    });
});
