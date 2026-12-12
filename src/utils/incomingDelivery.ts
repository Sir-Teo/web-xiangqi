/**
 * Opens what the installed app was handed: takes the share the address names and each file
 * `launchQueue` passes on, reads them, decides where each goes (`incomingRoute.ts`) and hands it
 * to the app's own import flows. `hooks/useIncomingFiles.ts` loads this once the app can take an
 * import, and only in a browser with `launchQueue` or on an address with a share.
 */
import type { Translate } from '../i18n/core';
import { routeIncoming, type IncomingDelivery, type IncomingRoute } from './incomingRoute';
import { SHARE_TARGET_PARAM, takeSharedStash } from './shareStash';
import { offerCollectionFile } from './pendingCollectionImport';
import '../i18n/messages/en/shellDeferred';

/** What the app does with each route; supplied by `App.tsx`. */
export interface IncomingActions {
    t: Translate;
    /** Opens the New Game dialog on its import box. */
    openImportBox: () => void;
    /** The import box reads the file, as if it were picked there: XQF and CBR open on the board. */
    readFile: (file: File) => Promise<void> | void;
    setImportText: (text: string) => void;
    /** A message under the import box. */
    setImportError: (message: string) => void;
    /** Loaded onto the board, or refused in the New Game dialog's FEN field. */
    loadFen: (fen: string) => void;
    /** The library panel, where the collection import takes the waiting file. */
    openLibrary: () => void;
    /** The short notice by the board: about 25 characters, and a full label. */
    notice: (text: string, label: string) => void;
}

/** Actions that call whatever `ref` holds when each is called, not when they were handed over. */
export function latestActions(ref: { readonly current: IncomingActions }): IncomingActions {
    return {
        t: (...args) => ref.current.t(...args),
        openImportBox: () => ref.current.openImportBox(),
        readFile: (file) => ref.current.readFile(file),
        setImportText: (text) => ref.current.setImportText(text),
        setImportError: (message) => ref.current.setImportError(message),
        loadFen: (fen) => ref.current.loadFen(fen),
        openLibrary: () => ref.current.openLibrary(),
        notice: (text, label) => ref.current.notice(text, label),
    };
}

/** Most of the wait for the dialog's chunk, on a slow first open. */
const IMPORT_BOX_WAIT_MS = 10_000;

/**
 * Resolves once the import box is on the page. The dialog loads on demand and cancels any read
 * in progress as it mounts, so a file is handed over only after that.
 */
export function importBoxReady(find: () => unknown = () => document.getElementById('new-game-line-input')): Promise<void> {
    const started = Date.now();
    return new Promise((resolve) => {
        const check = () => {
            if (find() || Date.now() - started > IMPORT_BOX_WAIT_MS) resolve();
            else setTimeout(check, 25);
        };
        check();
    });
}

async function inImportBox(actions: IncomingActions, fill: () => Promise<void> | void, ready: () => Promise<void>): Promise<void> {
    actions.openImportBox();
    await ready();
    await fill();
}

/** A file handle from `launchQueue`; only files are opened. */
export type LaunchFileHandle = { kind?: string; name?: string; getFile?: () => Promise<File> };

export type IncomingSource =
    | { kind: 'share'; id: string }
    | { kind: 'launch'; files: readonly LaunchFileHandle[] };

export async function filesFromHandles(handles: readonly LaunchFileHandle[]): Promise<File[]> {
    const files: File[] = [];
    for (const handle of handles) {
        if (handle.kind !== undefined && handle.kind !== 'file') continue;
        try {
            const file = await handle.getFile?.();
            if (file) files.push(file);
        } catch {
            // A file moved or deleted since the launch: the others still open.
        }
    }
    return files;
}

/**
 * Opens a link to this board. A link that differs from the page only after `#` would not reload
 * it, and the page reads a link only as it loads.
 */
export function openAppLink(href: string, location: Pick<Location, 'href' | 'replace' | 'reload'>): void {
    const withoutHash = (value: string) => value.split('#')[0];
    const sameDocument = href.includes('#') && withoutHash(href) === withoutHash(location.href);
    location.replace(href);
    if (sameDocument) location.reload();
}

export async function applyIncomingRoute(route: IncomingRoute, actions: IncomingActions,
    location: Pick<Location, 'href' | 'replace' | 'reload'>, ready: () => Promise<void> = importBoxReady): Promise<void> {
    const { t } = actions;
    switch (route.kind) {
        case 'file': return inImportBox(actions, () => actions.readFile(route.file), ready);
        case 'text': return inImportBox(actions, () => actions.setImportText(route.text), ready);
        case 'foreign-link': return inImportBox(actions, () => actions.setImportError(t('shell.incoming.foreignLink')), ready);
        case 'unsupported': return inImportBox(actions, () => actions.setImportError(t('shell.incoming.unsupported', { name: route.name })), ready);
        case 'collection': offerCollectionFile(route.file); actions.openLibrary(); return;
        case 'fen': actions.loadFen(route.fen); return;
        case 'link': openAppLink(route.href, location); return;
        case 'empty': actions.notice(t('shell.incoming.empty'), t('shell.incoming.emptyLabel'));
    }
}

/** Reads, routes and opens one arrival. Never throws: a failure is reported by the board. */
export async function deliverIncoming(source: IncomingSource, actions: IncomingActions, location: Location = window.location,
    ready: () => Promise<void> = importBoxReady): Promise<void> {
    const { t } = actions;
    const scope = new URL(import.meta.env.BASE_URL, location.href).href;
    let delivery: IncomingDelivery | null;
    if (source.kind === 'share') delivery = await takeSharedStash(source.id, scope);
    else delivery = { files: await filesFromHandles(source.files) };
    if (!delivery) {
        actions.notice(t('shell.incoming.lost'), t('shell.incoming.lostLabel'));
        return;
    }
    let routed: Awaited<ReturnType<typeof routeIncoming>>;
    try {
        routed = await routeIncoming(delivery, scope);
    } catch {
        const name = delivery.files[0]?.name ?? '';
        await inImportBox(actions, () => actions.setImportError(t('shell.incoming.unreadable', { name })), ready);
        return;
    }
    const { route, skipped } = routed;
    await applyIncomingRoute(route, actions, location, ready);
    // After the import, which clears the notice when it starts.
    if (skipped > 0 && (route.kind === 'file' || route.kind === 'collection')) {
        actions.notice(t('shell.incoming.moreFiles', { count: skipped + 1 }), t('shell.incoming.moreFilesLabel', { name: route.file.name }));
    }
}

export type LaunchQueue = { setConsumer: (consumer: (params: { files?: readonly LaunchFileHandle[] }) => void) => void };
/** The parts of `window` this reads; a test passes its own. */
export type IncomingPage = {
    location: Location;
    history: Pick<History, 'state' | 'replaceState'>;
    launchQueue?: LaunchQueue;
};

let watching = false;

/**
 * Opens the share the address names, then each launch as it comes, one at a time. Each step
 * reads the actions of the latest render, since the dialog opens between steps. Only the first
 * call does anything.
 */
export function watchIncoming(ref: { readonly current: IncomingActions }, page: IncomingPage = window,
    ready: () => Promise<void> = importBoxReady): void {
    if (watching) return;
    watching = true;
    const actions = latestActions(ref);
    let queue = Promise.resolve();
    const arrive = (source: IncomingSource) => {
        queue = queue.then(() => deliverIncoming(source, actions, page.location, ready)).catch(() => undefined);
    };
    const url = new URL(page.location.href);
    const id = url.searchParams.get(SHARE_TARGET_PARAM);
    if (id !== null) {
        // Off the address first, so a reload does not look for the share again.
        url.searchParams.delete(SHARE_TARGET_PARAM);
        page.history.replaceState(page.history.state, '', url.href);
        arrive({ kind: 'share', id });
    }
    page.launchQueue?.setConsumer((params) => {
        if (params.files?.length) arrive({ kind: 'launch', files: params.files });
    });
}
