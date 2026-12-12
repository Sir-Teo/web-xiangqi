/**
 * Game clocks for play: each side's time left, whose clock runs, and the flag.
 *
 * The state functions are pure and take `now` (milliseconds on a monotonic clock);
 * `createClockStore` adds the timer that notices a flag fall and a subscription for views.
 * The rules (docs/architecture.md, "Clocks"): the first move is untimed and starts the
 * clocks; after that the side to move's clock runs, and a move adds the increment to the
 * mover's time if their clock was running. A flag fall loses, whatever is left on the board.
 */
import { SECOND, type ClockSide, type TimeControl } from './timeControl';
import type { SavedClock } from './savedClock';

export type { ClockSide, SavedClock, TimeControl };

export interface ClockState {
    readonly control: TimeControl;
    /** Time left: as of `since` for the running side, now for the other. */
    readonly remaining: Readonly<Record<ClockSide, number>>;
    readonly running: ClockSide | null;
    readonly since: number;
    /** False until the first move, which is untimed. */
    readonly started: boolean;
    readonly flagged: ClockSide | null;
}

export function createClock(control: TimeControl): ClockState {
    return {
        control,
        remaining: { w: control.initialMs, b: control.initialMs },
        running: null,
        since: 0,
        started: false,
        flagged: null,
    };
}

export function otherSide(side: ClockSide): ClockSide {
    return side === 'w' ? 'b' : 'w';
}

export function remainingAt(state: ClockState, side: ClockSide, now: number): number {
    if (state.running !== side) return state.remaining[side];
    return Math.max(0, state.remaining[side] - Math.max(0, now - state.since));
}

/** Charge the running side for the time since `since`; out of time is a flag. */
function settle(state: ClockState, now: number): ClockState {
    const side = state.running;
    if (!side) return state;
    const left = remainingAt(state, side, now);
    if (left <= 0) return { ...state, remaining: { ...state.remaining, [side]: 0 }, running: null, flagged: side };
    return { ...state, remaining: { ...state.remaining, [side]: left }, since: now };
}

/** Run `side`'s clock (null stops both). Nothing runs before the first move or after a flag. */
export function runClock(state: ClockState, side: ClockSide | null, now: number): ClockState {
    const wanted = state.started && !state.flagged ? side : null;
    if (state.running === wanted) return state;
    const settled = settle(state, now);
    if (settled.flagged) return settled;
    return wanted ? { ...settled, running: wanted, since: now } : { ...settled, running: null };
}

/**
 * `mover` has moved. The first move starts the clocks; after that the mover is charged and
 * gets the increment, but only if their clock was running (a move made while play was paused
 * earns nothing). The next side's clock starts with `runClock`.
 */
export function pressClock(state: ClockState, mover: ClockSide, now: number): ClockState {
    if (state.flagged) return state;
    if (!state.started) return { ...state, started: true };
    if (state.running !== mover) return state;
    const settled = settle(state, now);
    if (settled.flagged) return settled;
    return {
        ...settled,
        remaining: { ...settled.remaining, [mover]: settled.remaining[mover] + state.control.incrementMs },
        running: null,
    };
}

/** The clock as the recovery copy keeps it (`savedClock.ts`); it resumes stopped. */
export function saveClock(state: ClockState, now: number): SavedClock {
    return {
        control: { ...state.control },
        remaining: { w: Math.round(remainingAt(state, 'w', now)), b: Math.round(remainingAt(state, 'b', now)) },
        started: state.started,
        flagged: state.flagged,
    };
}

export function restoreClock(saved: SavedClock): ClockState {
    return {
        control: { ...saved.control },
        remaining: { ...saved.remaining },
        running: null,
        since: 0,
        started: saved.started,
        flagged: saved.flagged,
    };
}

/** The running side's flag, once its time is gone; otherwise the same state. */
export function checkFlag(state: ClockState, now: number): ClockState {
    if (!state.running || remainingAt(state, state.running, now) > 0) return state;
    return settle(state, now);
}

export function msUntilFlag(state: ClockState, now: number): number | null {
    return state.running ? remainingAt(state, state.running, now) : null;
}

/** Below this a clock shows tenths. */
export const CLOCK_TENTHS_BELOW_MS = 10 * SECOND;

/** "4:59", "1:02:03", and "0:09.8" in the last ten seconds. Time is truncated, as clocks do. */
export function formatClock(ms: number): string {
    const left = Math.max(0, Number.isFinite(ms) ? ms : 0);
    if (left < CLOCK_TENTHS_BELOW_MS) {
        const tenths = Math.floor(left / 100);
        return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
    }
    const totalSeconds = Math.floor(left / SECOND);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/**
 * The computer's think time on the clock: about a thirtieth of what is left plus most of the
 * increment, never more than half the time left nor more than its level allows.
 */
export function budgetAiMoveTime(levelMoveTimeMs: number | undefined, remainingMs: number, incrementMs: number): number {
    const share = remainingMs / 30 + incrementMs * 0.8;
    const budget = Math.min(levelMoveTimeMs ?? Number.POSITIVE_INFINITY, share, remainingMs / 2);
    return Math.max(50, Math.floor(budget));
}

/** The computer's pause before it starts thinking, which its clock pays for, is kept short. */
export const TIMED_AI_DELAY_MS = 150;

export interface ClockStore {
    getState: () => ClockState | null;
    subscribe: (listener: () => void) => () => void;
    /** A fresh clock for the control, or none. */
    start: (control: TimeControl | null) => void;
    /** The clock as it was saved, stopped. */
    restore: (saved: SavedClock) => void;
    press: (mover: ClockSide) => void;
    run: (side: ClockSide | null) => void;
    now: () => number;
    dispose: () => void;
}

const monotonicNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/** A clock with a timer that settles the flag the moment the running side's time is gone. */
export function createClockStore(now: () => number = monotonicNow): ClockStore {
    let state: ClockState | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const listeners = new Set<() => void>();

    const disarm = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };
    const arm = () => {
        disarm();
        const wait = state ? msUntilFlag(state, now()) : null;
        if (wait === null) return;
        timer = setTimeout(() => {
            timer = null;
            if (!state) return;
            const next = checkFlag(state, now());
            // A timer can fire a little early; wait out the rest.
            if (next === state) arm();
            else commit(next);
        }, Math.ceil(wait));
    };
    const commit = (next: ClockState | null) => {
        if (next === state) return;
        state = next;
        arm();
        listeners.forEach(listener => listener());
    };

    return {
        getState: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        start: control => commit(control ? createClock(control) : null),
        restore: saved => commit(restoreClock(saved)),
        press: mover => { if (state) commit(pressClock(state, mover, now())); },
        run: side => { if (state) commit(runClock(state, side, now())); },
        now,
        dispose: () => {
            disarm();
            listeners.clear();
        },
    };
}
