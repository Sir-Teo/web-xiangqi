import { useEffect, useRef } from 'react';
import type { IncomingActions, LaunchQueue } from '../utils/incomingDelivery';

type LaunchParams = Parameters<Parameters<LaunchQueue['setConsumer']>[0]>[0];

/**
 * Files opened with the installed app (the manifest's `file_handlers`, through `launchQueue`) and
 * items shared to it (`share_target`, which coi-sw.js hands over as `?share-target=`). Once `ready`,
 * this listens for launches itself and loads `utils/incomingDelivery.ts`, which does the rest, only
 * when a launch brings files or the address names a share. Chromium has `launchQueue` in every
 * tab, so waiting for files keeps the delivery code off ordinary visits.
 */
export function useIncomingFiles(actions: IncomingActions, ready: boolean): void {
    const actionsRef = useRef(actions);
    useEffect(() => { actionsRef.current = actions; });
    useEffect(() => {
        if (!ready) return;
        const launchQueue = (window as { launchQueue?: LaunchQueue }).launchQueue;
        const shared = window.location.search.includes('share-target=');
        if (!launchQueue && !shared) return;
        let consumer: ((params: LaunchParams) => void) | null = null;
        const pending: LaunchParams[] = [];
        let loading = false;
        const load = () => {
            if (loading) return;
            loading = true;
            import('../utils/incomingDelivery').then(({ watchIncoming }) => watchIncoming(actionsRef, {
                location: window.location,
                history: window.history,
                // Launches that came while the code loaded are handed over first, in order.
                launchQueue: { setConsumer(next) { consumer = next; for (const params of pending.splice(0)) next(params); } },
            }), () => {
                // The chunk failed to load (offline before it was stored): nothing opens.
            });
        };
        launchQueue?.setConsumer((params) => {
            if (!params.files?.length) return;
            if (consumer) consumer(params);
            else { pending.push(params); load(); }
        });
        if (shared) load();
    }, [ready]);
}
