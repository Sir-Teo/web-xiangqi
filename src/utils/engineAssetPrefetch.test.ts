import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
    engineAssetCacheUrl,
    engineWeightsCacheName,
    prefetchEngineWeights,
    shouldPrefetchEngine,
    type PrefetchDeps,
} from './engineAssetPrefetch';

const BASE = 'https://example.test/web-xiangqi/';
const WEIGHTS = new Uint8Array(new ArrayBuffer(5)).map((_, i) => i + 1);
const SHA = createHash('sha256').update(WEIGHTS).digest('hex');
const BUILD = 'a'.repeat(64);
const manifest = { version: 1, buildId: BUILD, assets: { 'pikafish.nnue': { sha256: SHA, size: WEIGHTS.length } } };

function fakeDeps(options: { cached?: boolean; body?: Uint8Array<ArrayBuffer>; manifestBody?: unknown } = {}) {
    const store = new Map<string, Response>();
    if (options.cached) store.set(engineAssetCacheUrl(BASE, 'pikafish.nnue', SHA), new Response(WEIGHTS));
    const cache = {
        match: vi.fn(async (key: string) => store.get(key)),
        put: vi.fn(async (key: string, response: Response) => { store.set(key, response); }),
        keys: vi.fn(async () => Array.from(store.keys(), (url) => new Request(url))),
        delete: vi.fn(async (request: Request) => store.delete(request.url)),
    };
    const caches = { open: vi.fn(async () => cache) } as unknown as CacheStorage;
    const fetchMock = vi.fn(async (url: string) => {
        if (url.endsWith('/engine-assets.json')) {
            return new Response(JSON.stringify(options.manifestBody ?? manifest), { headers: { 'content-type': 'application/json' } });
        }
        return new Response(options.body ?? WEIGHTS);
    });
    const deps: PrefetchDeps = {
        fetch: fetchMock as unknown as typeof fetch,
        caches,
        digest: async (bytes) => {
            const hash = createHash('sha256').update(new Uint8Array(bytes)).digest();
            return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
        },
    };
    return { deps, cache, caches, fetchMock, store };
}

describe('shouldPrefetchEngine', () => {
    const fast = { effectiveType: '4g', downlink: 10 };

    it('prefetches on a fast desktop link', () => {
        expect(shouldPrefetchEngine(fast, false)).toBe(true);
    });

    it('does not spend 54MB on a guess, a slow link, data saver or cellular', () => {
        expect(shouldPrefetchEngine(undefined, false)).toBe(false);
        expect(shouldPrefetchEngine({ ...fast, downlink: 5 }, false)).toBe(false);
        expect(shouldPrefetchEngine({ ...fast, effectiveType: '3g' }, false)).toBe(false);
        expect(shouldPrefetchEngine({ ...fast, saveData: true }, false)).toBe(false);
        expect(shouldPrefetchEngine({ ...fast, type: 'cellular' }, false)).toBe(false);
        expect(shouldPrefetchEngine({ effectiveType: '4g' }, false)).toBe(false);
    });

    it('asks a phone to say it is on wifi', () => {
        expect(shouldPrefetchEngine(fast, true)).toBe(false);
        expect(shouldPrefetchEngine({ ...fast, type: 'wifi' }, true)).toBe(true);
    });
});

describe('prefetchEngineWeights', () => {
    it('uses the engine wrapper\'s cache name and key', () => {
        expect(engineWeightsCacheName(BASE)).toBe(`pikafish-weights-sha256-v1-${encodeURIComponent('/web-xiangqi/')}`);
        expect(engineAssetCacheUrl(BASE, 'pikafish.nnue', SHA)).toBe(`https://example.test/web-xiangqi/pikafish.nnue?pikafish-sha256=${SHA}`);
    });

    it('downloads, verifies and stores the network', async () => {
        const { deps, cache, caches } = fakeDeps();
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('fetched');
        expect(caches.open).toHaveBeenCalledWith(engineWeightsCacheName(BASE));
        expect(cache.put).toHaveBeenCalledTimes(1);
        expect(cache.put.mock.calls[0][0]).toBe(engineAssetCacheUrl(BASE, 'pikafish.nnue', SHA));
    });

    it('keeps the network across a rebuild that changed only the cores', async () => {
        // The cache is named for the app path and keyed by the network's hash, not the build.
        const { deps, cache, fetchMock } = fakeDeps({ cached: true, manifestBody: { ...manifest, buildId: 'b'.repeat(64) } });
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('cached');
        expect(cache.put).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('replaces a superseded network instead of keeping both', async () => {
        const { deps, store } = fakeDeps();
        const old = engineAssetCacheUrl(BASE, 'pikafish.nnue', 'c'.repeat(64));
        store.set(old, new Response(WEIGHTS));
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('fetched');
        expect(Array.from(store.keys())).toEqual([engineAssetCacheUrl(BASE, 'pikafish.nnue', SHA)]);
    });

    it('does nothing when the network is already cached', async () => {
        const { deps, cache, fetchMock } = fakeDeps({ cached: true });
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('cached');
        expect(cache.put).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('stores nothing that fails its hash', async () => {
        const { deps, cache } = fakeDeps({ body: new Uint8Array(new ArrayBuffer(5)).fill(9) });
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('mismatch');
        expect(cache.put).not.toHaveBeenCalled();
    });

    it('gives up quietly on a bad manifest or a failed request', async () => {
        await expect(prefetchEngineWeights(BASE, fakeDeps({ manifestBody: { version: 2 } }).deps)).resolves.toBe('unavailable');
        const { deps } = fakeDeps();
        deps.fetch = vi.fn(async () => { throw new TypeError('offline'); }) as unknown as typeof fetch;
        await expect(prefetchEngineWeights(BASE, deps)).resolves.toBe('unavailable');
    });
});
