import { useEffect, useRef, useState } from 'react';
import type { IncomingActions, IncomingSource, LaunchFileHandle } from '../utils/incomingDelivery';

/** Added by coi-sw.js when it opens the app on a stored share (`utils/shareStash.ts`). */
const SHARE_PARAM = 'share-target';

type LaunchQueue = { setConsumer: (consumer: (params: { files?: readonly LaunchFileHandle[] }) => void) => void };

/**
 * Files opened with the installed app (the manifest's `file_handlers`, through `launchQueue`) and
 * items shared to it (`share_target`). Only the detection is here: the reading and routing
 * (`utils/incomingDelivery.ts`) load once something arrives, and wait while `ready` is false.
 */
export function useIncomingFiles(actions: IncomingActions, ready: boolean): void {
    const actionsRef = useRef(actions);
    useEffect(() => { actionsRef.current = actions; });
    const waiting = useRef<IncomingSource[]>([]);
    const [arrivals, setArrivals] = useState(0);

    useEffect(() => {
        const arrive = (source: IncomingSource) => {
            waiting.current.push(source);
            setArrivals((count) => count + 1);
        };
        const url = new URL(window.location.href);
        const id = url.searchParams.get(SHARE_PARAM);
        if (id !== null) {
            // Off the address at once, so a reload does not look for the share again.
            url.searchParams.delete(SHARE_PARAM);
            window.history.replaceState(window.history.state, '', url.href);
            arrive({ kind: 'share', id });
        }
        (window as Window & { launchQueue?: LaunchQueue }).launchQueue?.setConsumer((params) => {
            if (params.files?.length) arrive({ kind: 'launch', files: params.files });
        });
    }, []);

    useEffect(() => {
        if (!ready || !waiting.current.length) return;
        const sources = waiting.current.splice(0);
        // Each call goes to the latest render's action: the dialog opens between steps.
        const latest: IncomingActions = {
            t: (...args) => actionsRef.current.t(...args),
            openImportBox: () => actionsRef.current.openImportBox(),
            readFile: (file) => actionsRef.current.readFile(file),
            setImportText: (text) => actionsRef.current.setImportText(text),
            setImportError: (message) => actionsRef.current.setImportError(message),
            loadFen: (fen) => actionsRef.current.loadFen(fen),
            openLibrary: () => actionsRef.current.openLibrary(),
            notice: (text, label) => actionsRef.current.notice(text, label),
        };
        void import('../utils/incomingDelivery').then(async ({ deliverIncoming }) => {
            for (const source of sources) await deliverIncoming(source, latest);
        }).catch(() => {
            // The chunk failed to load (offline before it was stored): nothing opens.
        });
    }, [ready, arrivals]);
}
