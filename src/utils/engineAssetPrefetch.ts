/**
 * Prefetch the NNUE into the engine wrapper's Cache Storage (`loadPublishedAssets` in
 * `templates/pikafish.js`) while idle, so the first Analyze is fast. Only on a link that
 * reports itself fast and unmetered; without the Network Information API, never.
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
    // A fast phone link may still be metered; only trust one that says wifi or wired.
    if (mobileLike && connection.type !== 'wifi' && connection.type !== 'ethernet') return false;
    return true;
}

/**
 * The wrapper's cache for the network under one app path. Keyed by the network's hash, not
 * the build, so a core-only rebuild keeps it.
 */
export function engineWeightsCacheName(baseUrl: string): string {
    const scope = new URL(baseUrl).pathname;
    return `pikafish-weights-sha256-v1-${encodeURIComponent(scope)}`;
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
 * Put the engine network into the wrapper's cache unless already there. Resolves on
 * failure (only an abort rejects); a failed prefetch changes nothing.
 */
export async function prefetchEngineWeights(baseUrl: string, deps: PrefetchDeps, signal?: AbortSignal): Promise<PrefetchOutcome> {
    try {
        const response = await deps.fetch(`${String(baseUrl).replace(/\/+$/, '')}/engine-assets.json`, { cache: 'no-cache', signal });
        if (!response.ok || !/json/i.test(response.headers.get('content-type') || '')) return 'unavailable';
        const manifest = readManifest(await response.json());
        if (!manifest) return 'unavailable';
        const entry = manifest.assets[ENGINE_WEIGHTS_FILE];
        const cache = await deps.caches.open(engineWeightsCacheName(baseUrl));
        const key = engineAssetCacheUrl(baseUrl, ENGINE_WEIGHTS_FILE, entry.sha256);
        if (await cache.match(key)) return 'cached';
        const download = await deps.fetch(key, { cache: 'no-cache', signal, priority: 'low' } as RequestInit);
        if (!download.ok) return 'unavailable';
        const bytes = await download.arrayBuffer();
        const hash = Array.from(new Uint8Array(await deps.digest(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
        if (bytes.byteLength !== entry.size || hash !== entry.sha256) return 'mismatch';
        await cache.put(key, new Response(bytes, { headers: { 'Content-Length': String(bytes.byteLength) } }));
        // One network per app path, as the wrapper keeps it.
        for (const request of await cache.keys()) if (request.url !== key) await cache.delete(request);
        return 'fetched';
    } catch (error) {
        if (signal?.aborted) throw error;
        return 'unavailable';
    }
}
