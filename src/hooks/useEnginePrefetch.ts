import { useEffect, useRef } from 'react';
import type { PrefetchConnection } from '../utils/engineAssetPrefetch';
import { requestPersistentStorage } from '../utils/persistentStorage';

/** Kept here rather than imported: the module it describes loads later. */
const PREFETCH_DELAY_MS = 4000;

/**
 * Idle prefetch of the engine network, once per page (see `utils/engineAssetPrefetch`).
 * Cancelled or aborted once the engine itself is requested. Skipped under automation,
 * where tests count engine requests.
 */
export function useEnginePrefetch(pending: boolean, mobileLike: boolean): void {
    const startedRef = useRef(false);

    useEffect(() => {
        if (!pending || startedRef.current || typeof window === 'undefined') return;
        if (typeof caches === 'undefined' || !globalThis.crypto?.subtle || navigator.webdriver) return;
        // Cheap pre-check; the module re-checks the link properly.
        const connection = (navigator as Navigator & { connection?: PrefetchConnection }).connection;
        if (!connection || connection.saveData) return;

        const controller = new AbortController();
        let idleHandle: number | null = null;
        const run = () => {
            idleHandle = null;
            import('../utils/engineAssetPrefetch').then(({ prefetchEngineWeights, shouldPrefetchEngine }) => {
                if (controller.signal.aborted || !shouldPrefetchEngine(connection, mobileLike)) return;
                startedRef.current = true;
                const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href).href;
                return prefetchEngineWeights(baseUrl, {
                    fetch: window.fetch.bind(window),
                    caches: window.caches,
                    digest: (bytes) => crypto.subtle.digest('SHA-256', bytes),
                }, controller.signal).then((outcome) => {
                    // Keep it through storage-pressure eviction, like the engine's own download.
                    if (outcome === 'fetched') void requestPersistentStorage();
                });
            }).catch(() => undefined);
        };
        const timer = window.setTimeout(() => {
            if (typeof window.requestIdleCallback === 'function') {
                idleHandle = window.requestIdleCallback(run, { timeout: 10000 });
            } else {
                run();
            }
        }, PREFETCH_DELAY_MS);

        return () => {
            window.clearTimeout(timer);
            if (idleHandle !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleHandle);
            controller.abort();
        };
    }, [mobileLike, pending]);
}
