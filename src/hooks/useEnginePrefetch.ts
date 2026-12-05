import { useEffect, useRef } from 'react';
import {
    PREFETCH_DELAY_MS,
    prefetchEngineWeights,
    shouldPrefetchEngine,
    type PrefetchConnection,
} from '../utils/engineAssetPrefetch';
import { requestPersistentStorage } from '../utils/persistentStorage';

/**
 * Starts the idle engine-network prefetch once per page (see
 * `utils/engineAssetPrefetch`). `pending` is true while nobody has asked for
 * the engine yet; once someone does, the engine's own loader takes over, so a
 * prefetch that has not started is called off and one in flight is aborted
 * rather than downloading the same 54MB beside it.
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
        const connection = (navigator as Navigator & { connection?: PrefetchConnection }).connection;
        if (!shouldPrefetchEngine(connection, mobileLike)) return;

        const controller = new AbortController();
        let idleHandle: number | null = null;
        const run = () => {
            idleHandle = null;
            startedRef.current = true;
            const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href).href;
            prefetchEngineWeights(baseUrl, {
                fetch: window.fetch.bind(window),
                caches: window.caches,
                digest: (bytes) => crypto.subtle.digest('SHA-256', bytes),
            }, controller.signal).then((outcome) => {
                // What was just downloaded is worth keeping through a storage
                // pressure eviction, the same as a download the engine made.
                if (outcome === 'fetched') void requestPersistentStorage();
            }, () => undefined);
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
