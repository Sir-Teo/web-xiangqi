import { afterEach, expect, it, vi } from 'vitest';

/**
 * Drives `useEngine`'s search queue against a scripted engine. There is no DOM here, so React is
 * replaced by one render: refs and callbacks behave as in the app, state setters do nothing, and
 * effects run once when the test asks.
 */
const harness = vi.hoisted(() => ({ effects: [] as Array<() => void | (() => void)> }));

vi.mock('react', () => ({
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
    useRef: (current: unknown) => ({ current }),
    useCallback: (callback: unknown) => callback,
    useMemo: (factory: () => unknown) => factory(),
    useEffect: (effect: () => void | (() => void)) => { harness.effects.push(effect); },
    useLayoutEffect: (effect: () => void | (() => void)) => { harness.effects.push(effect); },
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));

class ScriptedEngine {
    readonly sent: string[] = [];
    readonly variant = 'single';
    private listeners: Array<(line: string) => void> = [];
    addMessageListener(listener: (line: string) => void) { this.listeners.push(listener); }
    removeMessageListener(listener: (line: string) => void) { this.listeners = this.listeners.filter((entry) => entry !== listener); }
    terminate() {}
    postMessage(command: string) {
        this.sent.push(command);
        if (command === 'uci') queueMicrotask(() => this.say('uciok'));
        if (command === 'isready') queueMicrotask(() => this.say('readyok'));
    }
    say(line: string) { for (const listener of this.listeners) listener(line); }
    count(command: string) { return this.sent.filter((entry) => entry === command).length; }
}

const cleanups: Array<() => void> = [];

async function bootEngine() {
    harness.effects.length = 0;
    const engine = new ScriptedEngine();
    const listeners = { addEventListener() {}, removeEventListener() {} };
    vi.stubGlobal('window', {
        ...listeners,
        setTimeout: (callback: () => void, ms?: number) => globalThis.setTimeout(callback, ms),
        clearTimeout: (id: number) => globalThis.clearTimeout(id),
        location: { href: 'http://localhost/' },
        matchMedia: () => ({ matches: false }),
        Pikafish: Object.assign(() => {}, { createWorkerEngine: async () => engine }),
    });
    vi.stubGlobal('document', { ...listeners, visibilityState: 'visible', scripts: [] });
    // Node 20, which CI runs, has no `navigator`; Node 22's has no deviceMemory or storage either.
    vi.stubGlobal('navigator', { hardwareConcurrency: 4, userAgent: 'node', language: 'en-US' });
    const engineHook = await import('./useEngine');
    const bestMoves: Array<{ uci: string; tag: string | null }> = [];
    const api = engineHook.useEngine({
        variant: 'single', allowSIMD: false, threads: 1, hashMB: 16,
        onBestMove: (uci, _score, tag) => bestMoves.push({ uci, tag }),
    });
    for (const effect of harness.effects) {
        const cleanup = effect();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
    }
    await vi.waitFor(() => expect(engine.sent).toContain('isready'), { timeout: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { api, engine, bestMoves };
}

afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    vi.unstubAllGlobals();
    vi.resetModules();
});

const POSITION = 'position startpos';
const GO = 'go depth 20';

it('keeps the running search when the same one is asked for again', async () => {
    const { api, engine } = await bootEngine();
    api.queueSearch(POSITION, GO, 0, 'analysis');
    api.queueSearch(POSITION, GO, 0, 'analysis');
    expect(engine.count(GO)).toBe(1);
    expect(engine.count('stop')).toBe(0);
});

it('runs a search again when it is asked for after being stopped', async () => {
    const { api, engine, bestMoves } = await bootEngine();
    api.queueSearch(POSITION, GO, 0, 'analysis');
    api.stopSearch();
    // Asked for again before the stopped search has answered.
    api.queueSearch(POSITION, GO, 0, 'analysis');
    expect(engine.count(GO)).toBe(1);

    engine.say('info depth 3 score cp 10 pv h2e2');
    engine.say('bestmove h2e2');
    // The stopped search's shallow answer is not the end: the request runs in full.
    expect(engine.count(GO)).toBe(2);
    expect(engine.count('stop')).toBe(1);

    engine.say('info depth 20 score cp 30 pv b2e2');
    engine.say('bestmove b2e2');
    expect(bestMoves.at(-1)).toEqual({ uci: 'b2e2', tag: 'analysis' });
    expect(engine.count(GO)).toBe(2);
});

const CHASE = 'position fen 4k4/9/R8/9/1c7/9/9/9/9/3K5 w - - 0 1 moves a7a5 b5b7 a5a7 b7b5 a7a5 b5b7 a5a7 b7b5';
const CHASE_RULING = 'rulejudge claim outcome loss value -32000 reason perpetual-chase';

it('asks an idle engine for a ruling at once', async () => {
    const { api, engine } = await bootEngine();
    const ruling = api.requestRuleJudge(CHASE);
    expect(engine.sent.slice(-2)).toEqual([CHASE, 'rulejudge']);
    engine.say(CHASE_RULING);
    await expect(ruling).resolves.toBe(CHASE_RULING);
});

it('holds a ruling until a search ends, then sets the search position again', async () => {
    const { api, engine, bestMoves } = await bootEngine();
    api.queueSearch(POSITION, GO, 0, 'ai');
    const ruling = api.requestRuleJudge(CHASE);
    // The engine rules only when idle; a fixed search is left to finish.
    expect(engine.count('rulejudge')).toBe(0);
    expect(engine.count('stop')).toBe(0);

    engine.say('bestmove h2e2');
    const sent = engine.sent.slice(engine.sent.indexOf(GO) + 1);
    expect(sent).toEqual([CHASE, 'rulejudge', POSITION]);
    expect(bestMoves.at(-1)).toEqual({ uci: 'h2e2', tag: 'ai' });
    engine.say(CHASE_RULING);
    await expect(ruling).resolves.toBe(CHASE_RULING);
});

it('pauses endless analysis for a ruling and runs it again after', async () => {
    const { api, engine, bestMoves } = await bootEngine();
    api.queueSearch(POSITION, 'go infinite', 0, 'analysis');
    const ruling = api.requestRuleJudge(CHASE);
    expect(engine.count('stop')).toBe(1);

    engine.say('bestmove h2e2');
    // The paused search's move is not a result.
    expect(bestMoves).toEqual([]);
    expect(engine.sent.indexOf('rulejudge')).toBeLessThan(engine.sent.lastIndexOf('go infinite'));
    expect(engine.count('go infinite')).toBe(2);
    engine.say(CHASE_RULING);
    await expect(ruling).resolves.toBe(CHASE_RULING);
});

it('gives up on a ruling in time and never takes its late reply for the next', async () => {
    const { api, engine } = await bootEngine();
    vi.useFakeTimers();
    try {
        const late = api.requestRuleJudge(CHASE);
        vi.advanceTimersByTime(8000);
        await expect(late).resolves.toBeNull();
    } finally {
        vi.useRealTimers();
    }
    const next = api.requestRuleJudge(POSITION);
    engine.say(CHASE_RULING);
    engine.say('rulejudge none');
    await expect(next).resolves.toBe('rulejudge none');
});
