import { useEffect, useRef } from 'react';
import type { PrefetchConnection } from '../utils/engineAssetPrefetch';
import { requestPersistentStorage } from '../utils/persistentStorage';

/** Kept here rather than imported: the module it describes loads later. */
const PREFETCH_DELAY_MS = 4000;

/**
 * Starts the idle engine-network prefetch once per page (see
 * `utils/engineAssetPrefetch`). `pending` is true while nobody has asked for
 * the engine yet; once someone does, the engine's own loader takes over, so a
 * prefetch that has not started is called off and one in flight is aborted
 * rather than downloading the same 54MB beside it.
 *
 * The prefetch code itself is fetched when the delay is up, not at startup:
 * nothing about it is needed before then, and the startup budget is tight.
 *
 * Not under automation: the browser suites count engine requests to prove that
 * opening a study downloads nothing, and a background download they did not
 * ask for would make those counts depend on timing.
 */
export function useEnginePrefetch(pending: boolean, mobileLike: boolean): void {
    const startedRef = useRef(false);

    useEffect(() => {
        if (!pending || startedRef.current || typeof window === 'undefined') return;
        if (typeof caches === 'undefined' || !globalThis.crypto?.subtle || navigator.webdriver) return;
        // Cheap enough to check before anything is scheduled; the module below
        // checks the same link properly.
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
                    // What was just downloaded is worth keeping through a storage
                    // pressure eviction, the same as a download the engine made.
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
