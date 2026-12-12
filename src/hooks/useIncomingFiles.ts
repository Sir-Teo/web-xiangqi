import { useEffect, useRef } from 'react';
import type { IncomingActions } from '../utils/incomingDelivery';

/**
 * Files opened with the installed app (the manifest's `file_handlers`, through `launchQueue`) and
 * items shared to it (`share_target`, which coi-sw.js hands over as `?share-target=`). Once `ready`,
 * and only where either can happen, this loads `utils/incomingDelivery.ts`, which does the rest.
 */
export function useIncomingFiles(actions: IncomingActions, ready: boolean): void {
    const actionsRef = useRef(actions);
    useEffect(() => { actionsRef.current = actions; });
    useEffect(() => {
        if (!ready || !('launchQueue' in window || window.location.search.includes('share-target='))) return;
        import('../utils/incomingDelivery').then(({ watchIncoming }) => watchIncoming(actionsRef), () => {
            // The chunk failed to load (offline before it was stored): nothing opens.
        });
    }, [ready]);
}
