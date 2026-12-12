import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyIncomingRoute, deliverIncoming, filesFromHandles, importBoxReady, latestActions, openAppLink, type IncomingActions } from './incomingDelivery';
import { offerCollectionFile, onCollectionFile, takeCollectionFile } from './pendingCollectionImport';
import { SHARE_TARGET_CACHE, shareStashKey } from './shareStash';
import { englishTranslate } from '../i18n/english';

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const ONE_GAME = '[Event "Club"]\n\n1. h2e2 h9g7 1-0\n';

function recorder() {
    const calls: unknown[][] = [];
    const record = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); };
    const actions: IncomingActions = {
        t: englishTranslate,
        openImportBox: record('openImportBox'),
        readFile: record('readFile'),
        setImportText: record('setImportText'),
        setImportError: record('setImportError'),
        loadFen: record('loadFen'),
        openLibrary: record('openLibrary'),
        notice: record('notice'),
    };
    return { actions, calls };
}

/** The import box is already on the page. */
const ready = () => Promise.resolve();

function fakeLocation(href: string) {
    return { href, replace: vi.fn(), reload: vi.fn() } as unknown as Location & { replace: ReturnType<typeof vi.fn>; reload: ReturnType<typeof vi.fn> };
}

afterEach(() => {
    takeCollectionFile();
    vi.unstubAllGlobals();
});

describe('applyIncomingRoute', () => {
    it('hands each route to its import flow', async () => {
        const { actions, calls } = recorder();
        const location = fakeLocation('https://example.test/web-xiangqi/');
        const file = new File([ONE_GAME], 'game.pgn');
        await applyIncomingRoute({ kind: 'file', file }, actions, location, ready);
        await applyIncomingRoute({ kind: 'fen', fen: START }, actions, location, ready);
        await applyIncomingRoute({ kind: 'text', text: ONE_GAME }, actions, location, ready);
        await applyIncomingRoute({ kind: 'unsupported', name: 'photo.png' }, actions, location, ready);
        await applyIncomingRoute({ kind: 'foreign-link', href: 'https://elsewhere.test/' }, actions, location, ready);
        await applyIncomingRoute({ kind: 'empty' }, actions, location, ready);
        expect(calls).toEqual([
            ['openImportBox'], ['readFile', file],
            ['loadFen', START],
            ['openImportBox'], ['setImportText', ONE_GAME],
            ['openImportBox'], ['setImportError', 'photo.png is not a file Web Xiangqi can open. It opens PGN, FEN, XQF, CBR and CBL files.'],
            ['openImportBox'], ['setImportError', 'Only links to this board open here. For a game on another site, export it as PGN and share the file.'],
            ['notice', 'Nothing to open', expect.stringContaining('Share the game again')],
        ]);
    });

    it('leaves a collection for the library import and opens the library', async () => {
        const { actions, calls } = recorder();
        const file = new File(['CCBridgeLibrary'], 'club.cbl');
        const offered: Array<File | null> = [];
        const stop = onCollectionFile(() => offered.push(takeCollectionFile()));
        await applyIncomingRoute({ kind: 'collection', file }, actions, fakeLocation('https://example.test/'), ready);
        stop();
        expect(offered).toEqual([file]);
        expect(calls).toEqual([['openLibrary']]);
    });
});

describe('latestActions', () => {
    it('calls the actions the ref holds at the time of each call', async () => {
        const first = recorder();
        const second = recorder();
        const ref = { current: first.actions };
        const actions = latestActions(ref);
        actions.openImportBox();
        ref.current = second.actions;
        await actions.readFile(new File([ONE_GAME], 'game.pgn'));
        expect(first.calls).toEqual([['openImportBox']]);
        expect(second.calls.map(([name]) => name)).toEqual(['readFile']);
        expect(actions.t('shell.incoming.empty')).toBe('Nothing to open');
    });
});

describe('importBoxReady', () => {
    it('waits until the import box is on the page', async () => {
        let present = false;
        let done = false;
        const waiting = importBoxReady(() => present).then(() => { done = true; });
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(done).toBe(false);
        present = true;
        await waiting;
        expect(done).toBe(true);
    });
});

describe('pending collection file', () => {
    it('waits for the import to mount, and is taken once', () => {
        const file = new File(['x'], 'club.cbl');
        offerCollectionFile(file);
        expect(takeCollectionFile()).toBe(file);
        expect(takeCollectionFile()).toBeNull();
    });
});

describe('openAppLink', () => {
    it('navigates to a link on another address', () => {
        const location = fakeLocation('https://example.test/web-xiangqi/');
        openAppLink('https://example.test/web-xiangqi/?moves=h2e2', location);
        expect(location.replace).toHaveBeenCalledWith('https://example.test/web-xiangqi/?moves=h2e2');
        expect(location.reload).not.toHaveBeenCalled();
    });

    it('reloads when only the part after # changes, which would not reload by itself', () => {
        const location = fakeLocation('https://example.test/web-xiangqi/');
        openAppLink('https://example.test/web-xiangqi/#share=1&moves=h2e2', location);
        expect(location.replace).toHaveBeenCalledWith('https://example.test/web-xiangqi/#share=1&moves=h2e2');
        expect(location.reload).toHaveBeenCalledTimes(1);
    });
});

describe('filesFromHandles', () => {
    it('reads the files and skips folders and handles that fail', async () => {
        const file = new File([ONE_GAME], 'game.pgn');
        const files = await filesFromHandles([
            { kind: 'directory', name: 'games' },
            { kind: 'file', name: 'gone.pgn', getFile: () => Promise.reject(new Error('gone')) },
            { kind: 'file', name: 'game.pgn', getFile: () => Promise.resolve(file) },
        ]);
        expect(files).toEqual([file]);
    });
});

describe('deliverIncoming', () => {
    it('opens a launched file and says how many others came with it', async () => {
        const { actions, calls } = recorder();
        const game = new File([ONE_GAME], 'game.pgn');
        const other = new File([ONE_GAME], 'other.pgn');
        await deliverIncoming({ kind: 'launch', files: [
            { kind: 'file', getFile: async () => game },
            { kind: 'file', getFile: async () => other },
        ] }, actions, fakeLocation('https://example.test/web-xiangqi/'), ready);
        expect(calls).toEqual([
            ['openImportBox'], ['readFile', game],
            ['notice', 'Opened 1 of 2 files', 'Opened game.pgn. Open the other files one at a time.'],
        ]);
    });

    it('reads a stored share once and reports a missing one', async () => {
        const scope = new URL(import.meta.env.BASE_URL, 'https://example.test/').href;
        const stores = new Map<string, Map<string, Response>>();
        const store = () => stores.get(SHARE_TARGET_CACHE)!;
        stores.set(SHARE_TARGET_CACHE, new Map([[shareStashKey(scope, 'abc', 'meta'), new Response(JSON.stringify({ text: START, files: [] }))]]));
        vi.stubGlobal('caches', {
            has: async (name: string) => stores.has(name),
            open: async () => ({ match: async (key: string) => store().get(key)?.clone() }),
            delete: async (name: string) => stores.delete(name),
        });
        const { actions, calls } = recorder();
        await deliverIncoming({ kind: 'share', id: 'abc' }, actions, fakeLocation('https://example.test/'), ready);
        await deliverIncoming({ kind: 'share', id: 'abc' }, actions, fakeLocation('https://example.test/'), ready);
        expect(calls).toEqual([
            ['loadFen', START],
            ['notice', 'Shared item not found', expect.stringContaining('Share it again')],
        ]);
    });
});

describe('watchIncoming', () => {
    /** A fresh copy of the module: only its first call watches. */
    async function freshWatch() {
        vi.resetModules();
        return (await import('./incomingDelivery')).watchIncoming;
    }

    function fakePage(href: string) {
        const consumers: Array<(params: { files?: readonly { kind?: string; getFile?: () => Promise<File> }[] }) => void> = [];
        const page = {
            location: fakeLocation(href),
            history: { state: { kept: true }, replaceState: vi.fn() },
            launchQueue: { setConsumer: (consumer: (typeof consumers)[number]) => { consumers.push(consumer); } },
        };
        return { page, consumers };
    }

    /** Lets the queued deliveries run. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    it('takes the share off the address, opens it, then opens launches in turn', async () => {
        const watchIncoming = await freshWatch();
        const scope = new URL(import.meta.env.BASE_URL, 'https://example.test/').href;
        const stash = new Map([[shareStashKey(scope, 'abc', 'meta'), new Response(JSON.stringify({ text: START, files: [] }))]]);
        vi.stubGlobal('caches', {
            has: async (name: string) => name === SHARE_TARGET_CACHE,
            open: async () => ({ match: async (key: string) => stash.get(key)?.clone() }),
            delete: async () => true,
        });
        const { actions, calls } = recorder();
        const { page, consumers } = fakePage('https://example.test/?share-target=abc&moves=h2e2');
        watchIncoming({ current: actions }, page, ready);
        expect(page.history.replaceState).toHaveBeenCalledWith({ kept: true }, '', 'https://example.test/?moves=h2e2');
        const game = new File([ONE_GAME], 'game.pgn');
        consumers[0]({ files: [] });
        consumers[0]({ files: [{ kind: 'file', getFile: async () => game }] });
        await settle();
        expect(calls).toEqual([['loadFen', START], ['openImportBox'], ['readFile', game]]);
    });

    it('watches once, and leaves an address without a share alone', async () => {
        const watchIncoming = await freshWatch();
        const { actions } = recorder();
        const { page, consumers } = fakePage('https://example.test/?moves=h2e2');
        watchIncoming({ current: actions }, page, ready);
        watchIncoming({ current: actions }, page, ready);
        expect(page.history.replaceState).not.toHaveBeenCalled();
        expect(consumers).toHaveLength(1);
    });
});
