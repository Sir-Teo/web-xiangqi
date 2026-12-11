import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MISTAKE_QUEUE_STORAGE_KEY, addMistakes, type MistakeCard, type NewMistake } from '../utils/mistakeQueue';
import { START_POSITION_FEN } from '../utils/xiangqi';

/** One component's worth of React: state lives in cells by call order, effects run once. */
const fakeReact = vi.hoisted(() => {
    const cells: unknown[] = [];
    const effects: Array<() => void | (() => void)> = [];
    let cursor = 0;
    return {
        cells,
        effects,
        reset() { cells.length = 0; effects.length = 0; cursor = 0; },
        rewind() { cursor = 0; },
        useState(initial: unknown) {
            const index = cursor++;
            if (!(index in cells)) cells[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
            const set = (next: unknown) => {
                cells[index] = typeof next === 'function' ? (next as (value: unknown) => unknown)(cells[index]) : next;
            };
            return [cells[index], set];
        },
    };
});

vi.mock('react', () => ({
    useState: fakeReact.useState,
    useCallback: (callback: unknown) => callback,
    useEffect: (effect: () => void | (() => void)) => { fakeReact.effects.push(effect); },
}));

class FakeStorage {
    readonly items = new Map<string, string>();
    full = false;
    getItem(key: string) { return this.items.get(key) ?? null; }
    setItem(key: string, value: string) {
        if (this.full) throw new Error('QuotaExceededError');
        this.items.set(key, value);
    }
    removeItem(key: string) { this.items.delete(key); }
}

const MISTAKE: NewMistake = {
    fen: START_POSITION_FEN, side: 'red', bestMove: 'h2e2', playedMove: 'a3a4',
    quality: 'mistake', evalBefore: 20, source: 'test',
};
const addOne = (cards: MistakeCard[]) => addMistakes(cards, [MISTAKE], 1);

let storage: FakeStorage;
let storageListener: ((event: Partial<StorageEvent>) => void) | null;

beforeEach(() => {
    fakeReact.reset();
    storage = new FakeStorage();
    storageListener = null;
    vi.stubGlobal('window', {
        localStorage: storage,
        addEventListener: (type: string, listener: (event: Partial<StorageEvent>) => void) => { if (type === 'storage') storageListener = listener; },
        removeEventListener: () => {},
    });
});

afterEach(() => { vi.unstubAllGlobals(); });

async function mountQueue() {
    const hook = await import('./useMistakeQueue');
    const render = () => { fakeReact.rewind(); return hook.useMistakeQueue(); };
    const first = render();
    for (const effect of fakeReact.effects.splice(0)) effect();
    return { update: first.update, render, saveError: hook.MISTAKE_QUEUE_SAVE_ERROR };
}

it('keeps a change storage refuses out of memory and reports it', async () => {
    const queue = await mountQueue();
    storage.full = true;
    queue.update(addOne);
    expect(queue.render()).toMatchObject({ cards: [], saveError: queue.saveError });
    expect(storage.getItem(MISTAKE_QUEUE_STORAGE_KEY)).toBeNull();

    storage.full = false;
    queue.update(addOne);
    const saved = queue.render();
    expect(saved.cards).toHaveLength(1);
    expect(saved.saveError).toBeNull();
    expect(JSON.parse(storage.getItem(MISTAKE_QUEUE_STORAGE_KEY)!)).toEqual(saved.cards);
});

it('empties when another tab clears storage', async () => {
    const queue = await mountQueue();
    queue.update(addOne);
    expect(queue.render().cards).toHaveLength(1);
    storage.items.clear();
    storageListener!({ key: null, newValue: null, storageArea: storage as unknown as Storage });
    expect(queue.render().cards).toEqual([]);
});

it('follows another tab-s queue and ignores other keys and session storage', async () => {
    const queue = await mountQueue();
    const elsewhere = JSON.stringify(addOne([]));
    storage.items.set(MISTAKE_QUEUE_STORAGE_KEY, elsewhere);
    storageListener!({ key: 'xiangqi:preferences:v1', storageArea: storage as unknown as Storage });
    storageListener!({ key: MISTAKE_QUEUE_STORAGE_KEY, newValue: elsewhere, storageArea: {} as Storage });
    expect(queue.render().cards).toEqual([]);
    storageListener!({ key: MISTAKE_QUEUE_STORAGE_KEY, newValue: elsewhere, storageArea: storage as unknown as Storage });
    expect(queue.render().cards).toHaveLength(1);
});
