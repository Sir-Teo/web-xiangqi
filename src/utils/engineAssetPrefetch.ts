/**
 * Fetching the engine's network before anyone asks for it, on a link where
 * that costs nothing worth mentioning.
 *
 * The first local evaluation waits on `pikafish.nnue`, 53.7MB that no
 * compression shrinks: 1.7s with the file on disk, 24s at 20 Mbps and 89s at
 * 5 Mbps in the December 2026 review. The engine wrapper already keeps what it
 * downloads in Cache Storage, keyed by the build and the file's hash (see
 * `loadPublishedAssets` in `templates/pikafish.js`), so the second visit is
 * fast. This puts the network into that same cache while the page is idle on
 * the first visit, so that the first press of Analyze is the fast one too.
 *
 * Only on a link that says it is fast and unmetered. Browsers without the
 * Network Information API (Safari, Firefox) give no such signal, and 54MB is
 * too much to spend on a guess, so they wait for the click as before.
 */

/** Chromium reports `downlink` rounded and capped at 10 Mbps. */
export const PREFETCH_MIN_DOWNLINK_MBPS = 10;
/** How long the page has to have been loaded before an idle prefetch starts. */
export const PREFETCH_DELAY_MS = 4000;
export const ENGINE_WEIGHTS_FILE = 'pikafish.nnue';

export interface PrefetchConnection {
    effectiveType?: string;
    saveData?: boolean;
    downlink?: number;
    type?: string;
}

export function shouldPrefetchEngine(connection: PrefetchConnection | null | undefined, mobileLike: boolean): boolean {
    if (!connection) return false;
    if (connection.saveData) return false;
    if (connection.type === 'cellular') return false;
    if (connection.effectiveType !== '4g') return false;
    if (typeof connection.downlink !== 'number' || connection.downlink < PREFETCH_MIN_DOWNLINK_MBPS) return false;
    // A phone that reports a fast link may still be on a metered one; only a
    // connection that names itself wifi or wired is taken at its word there.
    if (mobileLike && connection.type !== 'wifi' && connection.type !== 'ethernet') return false;
    return true;
}

/** The wrapper's cache name for one build of the engine under one app path. */
export function engineAssetCacheName(baseUrl: string, buildId: string): string {
    const scope = new URL(baseUrl).pathname;
    return `pikafish-assets-v1-${encodeURIComponent(scope)}-${buildId}`;
}

/** The wrapper's cache key for one asset: its URL, pinned to its hash. */
export function engineAssetCacheUrl(baseUrl: string, name: string, sha256: string): string {
    const url = new URL(`${String(baseUrl).replace(/\/+$/, '')}/${name}`);
    url.searchParams.set('pikafish-sha256', sha256);
    return url.href;
}

interface ManifestEntry { sha256: string; size: number }
interface EngineAssetManifest { version: number; buildId: string; assets: Record<string, ManifestEntry> }

function readManifest(value: unknown): EngineAssetManifest | null {
    if (!value || typeof value !== 'object') return null;
    const manifest = value as Partial<EngineAssetManifest>;
    if (manifest.version !== 1 || typeof manifest.buildId !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.buildId)) return null;
    const entry = manifest.assets?.[ENGINE_WEIGHTS_FILE];
    if (!entry || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.size) || entry.size <= 0) return null;
    return manifest as EngineAssetManifest;
}

export interface PrefetchDeps {
    fetch: typeof fetch;
    caches: CacheStorage;
    digest: (bytes: ArrayBuffer) => Promise<ArrayBuffer>;
}

export type PrefetchOutcome = 'cached' | 'fetched' | 'unavailable' | 'mismatch';

/**
 * Put the engine network into the wrapper's cache, unless it is there already.
 * Resolves rather than throws on anything short of an abort: a prefetch that
 * fails leaves the app exactly where it was without one.
 */
export async function prefetchEngineWeights(baseUrl: string, deps: PrefetchDeps, signal?: AbortSignal): Promise<PrefetchOutcome> {
    try {
        const response = await deps.fetch(`${String(baseUrl).replace(/\/+$/, '')}/engine-assets.json`, { cache: 'no-cache', signal });
        if (!response.ok || !/json/i.test(response.headers.get('content-type') || '')) return 'unavailable';
        const manifest = readManifest(await response.json());
        if (!manifest) return 'unavailable';
        const entry = manifest.assets[ENGINE_WEIGHTS_FILE];
        const cache = await deps.caches.open(engineAssetCacheName(baseUrl, manifest.buildId));
        const key = engineAssetCacheUrl(baseUrl, ENGINE_WEIGHTS_FILE, entry.sha256);
        if (await cache.match(key)) return 'cached';
        const download = await deps.fetch(key, { cache: 'no-cache', signal, priority: 'low' } as RequestInit);
        if (!download.ok) return 'unavailable';
        const bytes = await download.arrayBuffer();
        const hash = Array.from(new Uint8Array(await deps.digest(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
        if (bytes.byteLength !== entry.size || hash !== entry.sha256) return 'mismatch';
        await cache.put(key, new Response(bytes, { headers: { 'Content-Length': String(bytes.byteLength) } }));
        return 'fetched';
    } catch (error) {
        if (signal?.aborted) throw error;
        return 'unavailable';
    }
}
