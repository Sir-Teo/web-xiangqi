import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { MAX_SHARED_FILES, SHARE_TARGET_CACHE, SHARE_TARGET_PARAM, shareStashKey, takeSharedStash } from './shareStash';

/**
 * The manifest's share target end to end, without a browser: public/coi-sw.js (run as it is) stores
 * a multipart POST, and `takeSharedStash` reads what it stored.
 */
const SCOPE = 'https://example.test/web-xiangqi/';
const WORKER = readFileSync(new URL('../../public/coi-sw.js', import.meta.url), 'utf8');
const MANIFEST = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8'));

const keyOf = (request: RequestInfo | URL) => (typeof request === 'string' ? request : request instanceof URL ? request.href : request.url);

/** Cache Storage in memory: enough of it for the worker and the reader. */
class MemoryCache {
    entries = new Map<string, Response>();
    async match(request: RequestInfo | URL) { return this.entries.get(keyOf(request))?.clone(); }
    async put(request: RequestInfo | URL, response: Response) { this.entries.set(keyOf(request), response); }
    async delete(request: RequestInfo | URL) { return this.entries.delete(keyOf(request)); }
    async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
}

class MemoryCacheStorage {
    stores = new Map<string, MemoryCache>();
    async open(name: string) {
        if (!this.stores.has(name)) this.stores.set(name, new MemoryCache());
        return this.stores.get(name)!;
    }
    async has(name: string) { return this.stores.has(name); }
    async delete(name: string) { return this.stores.delete(name); }
    async keys() { return [...this.stores.keys()]; }
    async match(request: RequestInfo | URL) {
        for (const store of this.stores.values()) {
            const hit = await store.match(request);
            if (hit) return hit;
        }
        return undefined;
    }
}

type FetchEventLike = { request: Request; respondWith: (response: Promise<Response> | Response) => void; waitUntil: (promise: Promise<unknown>) => void };

function startWorker(storage: MemoryCacheStorage) {
    const listeners = new Map<string, (event: FetchEventLike) => void>();
    const self = {
        addEventListener: (type: string, listener: (event: FetchEventLike) => void) => listeners.set(type, listener),
        registration: { scope: SCOPE, active: null },
        location: new URL('coi-sw.js', SCOPE),
        skipWaiting: () => Promise.resolve(),
        clients: { claim: () => Promise.resolve() },
    };
    const fetched: string[] = [];
    runInNewContext(WORKER, {
        self, caches: storage, URL, Request, Response, Headers, FormData, Blob, File, console,
        fetch: async (request: RequestInfo) => { fetched.push(keyOf(request)); return new Response('network'); },
    });
    /** What the worker answers, or null when it leaves the request to the browser. */
    const dispatch = async (request: Request): Promise<Response | null> => {
        let answer: Promise<Response> | Response | null = null;
        listeners.get('fetch')!({ request, respondWith: (response) => { answer = response; }, waitUntil: () => {} });
        return answer ? await answer : null;
    };
    return { dispatch, fetched };
}

function sharePost(form: FormData, url = `${SCOPE}?${SHARE_TARGET_PARAM}`) {
    return new Request(url, { method: 'POST', body: form });
}

const shareIdOf = (response: Response) => new URL(response.headers.get('Location')!).searchParams.get(SHARE_TARGET_PARAM)!;

describe('share target', () => {
    it('stores shared files and text, then opens the app on them; the page reads them once', async () => {
        const storage = new MemoryCacheStorage();
        const worker = startWorker(storage);
        const form = new FormData();
        form.append('title', 'Club game');
        form.append('text', 'Round 3');
        form.append('url', 'https://elsewhere.test/game');
        form.append('files', new File(['[Event "Club"]\n1. h2e2 h9g7 1-0'], 'club.pgn', { type: 'application/x-chess-pgn' }));
        form.append('files', new File([new Uint8Array([0x58, 0x51, 1, 2, 3])], 'game.xqf', { type: 'application/octet-stream' }));

        const response = (await worker.dispatch(sharePost(form)))!;
        expect(response.status).toBe(303);
        const location = new URL(response.headers.get('Location')!);
        expect(location.href.split('?')[0]).toBe(SCOPE);
        const id = shareIdOf(response);
        expect(id).toMatch(/^[0-9a-z-]+$/);
        expect(worker.fetched).toEqual([]);

        const delivery = (await takeSharedStash(id, SCOPE, storage as unknown as CacheStorage))!;
        expect(delivery).toMatchObject({ title: 'Club game', text: 'Round 3', url: 'https://elsewhere.test/game' });
        expect(delivery.files.map((file) => [file.name, file.type, file.size])).toEqual([
            ['club.pgn', 'application/x-chess-pgn', 31],
            ['game.xqf', 'application/octet-stream', 5],
        ]);
        expect(await delivery.files[0].text()).toBe('[Event "Club"]\n1. h2e2 h9g7 1-0');
        expect([...new Uint8Array(await delivery.files[1].arrayBuffer())]).toEqual([0x58, 0x51, 1, 2, 3]);

        // Picked up once: the store is gone, so a reload finds nothing.
        expect(await storage.has(SHARE_TARGET_CACHE)).toBe(false);
        expect(await takeSharedStash(id, SCOPE, storage as unknown as CacheStorage)).toBeNull();
    });

    it('keeps one share at a time and at most the file limit', async () => {
        const storage = new MemoryCacheStorage();
        const worker = startWorker(storage);
        const first = new FormData();
        first.append('text', 'first');
        const firstId = shareIdOf((await worker.dispatch(sharePost(first)))!);
        const second = new FormData();
        for (let index = 0; index < MAX_SHARED_FILES + 3; index++) second.append('files', new File([`${index}`], `${index}.pgn`));
        const secondId = shareIdOf((await worker.dispatch(sharePost(second)))!);
        expect(secondId).not.toBe(firstId);
        const cache = await storage.open(SHARE_TARGET_CACHE);
        expect(await cache.match(shareStashKey(SCOPE, firstId, 'meta'))).toBeUndefined();
        const delivery = (await takeSharedStash(secondId, SCOPE, storage as unknown as CacheStorage))!;
        expect(delivery.files).toHaveLength(MAX_SHARED_FILES);
        expect(delivery.text).toBeUndefined();
    });

    it('sends the page on with `failed` when the body cannot be read', async () => {
        const worker = startWorker(new MemoryCacheStorage());
        const response = (await worker.dispatch(new Request(`${SCOPE}?${SHARE_TARGET_PARAM}`, {
            method: 'POST', body: 'not multipart', headers: { 'Content-Type': 'multipart/form-data; boundary=x' },
        })))!;
        expect(response.status).toBe(303);
        expect(shareIdOf(response)).toBe('failed');
    });

    it('leaves other POSTs and GETs of the page to their usual handling', async () => {
        const worker = startWorker(new MemoryCacheStorage());
        expect(await worker.dispatch(new Request(`${SCOPE}other?${SHARE_TARGET_PARAM}`, { method: 'POST', body: new FormData() }))).toBeNull();
        expect(await worker.dispatch(new Request(SCOPE, { method: 'POST', body: new FormData() }))).toBeNull();
        const page = (await worker.dispatch(new Request(`${SCOPE}?${SHARE_TARGET_PARAM}=abc`)))!;
        expect(await page.text()).toBe('network');
        expect(page.headers.get('Cross-Origin-Embedder-Policy')).toBe('require-corp');
    });

    it('reads nothing for an unknown or malformed id, and never throws', async () => {
        const storage = new MemoryCacheStorage();
        expect(await takeSharedStash('failed', SCOPE, storage as unknown as CacheStorage)).toBeNull();
        expect(await takeSharedStash('../meta', SCOPE, storage as unknown as CacheStorage)).toBeNull();
        const cache = await storage.open(SHARE_TARGET_CACHE);
        await cache.put(shareStashKey(SCOPE, 'bad', 'meta'), new Response('{not json'));
        expect(await takeSharedStash('bad', SCOPE, storage as unknown as CacheStorage)).toBeNull();
        expect(await storage.has(SHARE_TARGET_CACHE)).toBe(false);
        expect(await takeSharedStash('any', SCOPE, undefined)).toBeNull();
    });

    it('names the same cache and parameter as the worker', () => {
        expect(WORKER).toContain(`const SHARE_CACHE = '${SHARE_TARGET_CACHE}';`);
        expect(WORKER).toContain(`const SHARE_PARAM = '${SHARE_TARGET_PARAM}';`);
        expect(WORKER).toContain(`const SHARE_FILE_LIMIT = ${MAX_SHARED_FILES};`);
    });
});

describe('manifest', () => {
    it('opens every format the import reads, from the system and the share sheet', () => {
        const handled = MANIFEST.file_handlers.flatMap((handler: { accept: Record<string, string[]> }) => Object.values(handler.accept).flat());
        expect([...handled].sort()).toEqual(['.cbl', '.cbr', '.fen', '.pgn', '.xqf']);
        for (const handler of MANIFEST.file_handlers) expect(new URL(handler.action, SCOPE).href).toBe(SCOPE);
        const files = MANIFEST.share_target.params.files[0];
        for (const extension of ['.pgn', '.fen', '.xqf', '.cbr', '.cbl']) expect(files.accept).toContain(extension);
    });

    it('posts shares where the worker takes them, with the fields it reads', () => {
        const target = MANIFEST.share_target;
        expect(target).toMatchObject({ method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', url: 'url' } });
        expect(target.params.files[0].name).toBe('files');
        const action = new URL(target.action, SCOPE);
        expect(action.href.split('?')[0]).toBe(SCOPE);
        expect(action.searchParams.has(SHARE_TARGET_PARAM)).toBe(true);
    });
});
