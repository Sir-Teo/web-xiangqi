import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    budgetAiMoveTime,
    checkFlag,
    createClock,
    createClockStore,
    formatClock,
    msUntilFlag,
    pressClock,
    remainingAt,
    restoreClock,
    runClock,
    saveClock,
} from './gameClock';
import { normalizeSavedClock } from './savedClock';
import { formatPgnTimeControl, parseTimeControl, timeControlFrom } from './timeControl';
import { TIME_CONTROL_PRESETS, timeControlLabel } from './timeControlPresets';
import { createClockSession, type ClockSessionInput } from './gameClockSession';
import type { MoveTreeStructure } from '../hooks/useXiangqi';

const TEN_PLUS_FIVE = { initialMs: 600_000, incrementMs: 5_000 };

describe('time controls', () => {
    it('takes whole minutes and seconds within the custom limits', () => {
        expect(timeControlFrom(10, 5)).toEqual(TEN_PLUS_FIVE);
        expect(timeControlFrom(180, 60)).toEqual({ initialMs: 10_800_000, incrementMs: 60_000 });
        expect(timeControlFrom(0, 5)).toBeNull();
        expect(timeControlFrom(181, 0)).toBeNull();
        expect(timeControlFrom(10, 61)).toBeNull();
        expect(timeControlFrom(10, -1)).toBeNull();
        expect(timeControlFrom(2.5, 0)).toBeNull();
        expect(timeControlFrom(Number.NaN, 0)).toBeNull();
    });

    it('writes and reads the PGN form', () => {
        expect(formatPgnTimeControl(TEN_PLUS_FIVE)).toBe('600+5');
        expect(parseTimeControl('600+5')).toEqual(TEN_PLUS_FIVE);
        expect(parseTimeControl('300+0')).toEqual({ initialMs: 300_000, incrementMs: 0 });
        for (const text of ['600', '600+', '+5', '90+0', '600+5+1', '-600+5', 'abc', '', null, 600]) {
            expect(parseTimeControl(text)).toBeNull();
        }
        for (const preset of TIME_CONTROL_PRESETS) {
            expect(parseTimeControl(formatPgnTimeControl(preset))).toEqual(preset);
        }
    });

    it('names a control the way players do', () => {
        expect(timeControlLabel(TEN_PLUS_FIVE)).toBe('10+5');
        expect(TIME_CONTROL_PRESETS.map(timeControlLabel)).toEqual(['3+2', '5+0', '10+5', '15+10', '30+0']);
    });
});

describe('clock state', () => {
    it('does not run before the first move, which is untimed', () => {
        let clock = createClock(TEN_PLUS_FIVE);
        clock = runClock(clock, 'w', 0);
        expect(clock.running).toBeNull();
        expect(remainingAt(clock, 'w', 50_000)).toBe(600_000);
        clock = pressClock(clock, 'w', 50_000);
        expect(clock.started).toBe(true);
        expect(clock.remaining).toEqual({ w: 600_000, b: 600_000 });
    });

    it("charges the side to move and adds the increment after the mover's move", () => {
        let clock = pressClock(createClock(TEN_PLUS_FIVE), 'w', 0);
        clock = runClock(clock, 'b', 1_000);
        expect(remainingAt(clock, 'b', 13_000)).toBe(588_000);
        expect(remainingAt(clock, 'w', 13_000)).toBe(600_000);
        clock = pressClock(clock, 'b', 13_000);
        expect(clock.running).toBeNull();
        expect(clock.remaining.b).toBe(593_000);
        clock = runClock(clock, 'w', 13_000);
        clock = pressClock(clock, 'w', 20_000);
        expect(clock.remaining).toEqual({ w: 598_000, b: 593_000 });
    });

    it('gives no increment for a move made while the clock was stopped', () => {
        let clock = pressClock(createClock(TEN_PLUS_FIVE), 'w', 0);
        clock = runClock(clock, 'b', 0);
        clock = runClock(clock, null, 4_000);
        expect(clock.remaining.b).toBe(596_000);
        clock = pressClock(clock, 'b', 9_000);
        expect(clock.remaining.b).toBe(596_000);
    });

    it('pauses and resumes without losing time', () => {
        let clock = pressClock(createClock(TEN_PLUS_FIVE), 'w', 0);
        clock = runClock(clock, 'b', 0);
        clock = runClock(clock, null, 10_000);
        expect(remainingAt(clock, 'b', 60_000)).toBe(590_000);
        clock = runClock(clock, 'b', 60_000);
        expect(remainingAt(clock, 'b', 65_000)).toBe(585_000);
        expect(msUntilFlag(clock, 65_000)).toBe(585_000);
    });

    it('flags the running side once its time is gone, and then nothing runs', () => {
        const control = { initialMs: 60_000, incrementMs: 0 };
        let clock = pressClock(createClock(control), 'w', 0);
        clock = runClock(clock, 'b', 0);
        expect(checkFlag(clock, 59_999)).toBe(clock);
        clock = checkFlag(clock, 60_000);
        expect(clock.flagged).toBe('b');
        expect(clock.running).toBeNull();
        expect(clock.remaining.b).toBe(0);
        expect(runClock(clock, 'w', 61_000)).toBe(clock);
        expect(pressClock(clock, 'b', 61_000)).toBe(clock);
    });

    it('flags a mover whose time ran out before the move was noticed', () => {
        let clock = pressClock(createClock({ initialMs: 60_000, incrementMs: 5_000 }), 'w', 0);
        clock = runClock(clock, 'b', 0);
        clock = pressClock(clock, 'b', 70_000);
        expect(clock.flagged).toBe('b');
        expect(clock.remaining.b).toBe(0);
    });
});

describe('formatClock', () => {
    it.each([
        [600_000, '10:00'],
        [599_999, '9:59'],
        [65_000, '1:05'],
        [10_000, '0:10'],
        [9_999, '0:09.9'],
        [9_850, '0:09.8'],
        [450, '0:00.4'],
        [0, '0:00.0'],
        [-50, '0:00.0'],
        [3_723_000, '1:02:03'],
        [Number.NaN, '0:00.0'],
    ])('shows %d ms as %s', (ms, text) => {
        expect(formatClock(ms)).toBe(text);
    });
});

describe('budgetAiMoveTime', () => {
    it('keeps to the level when there is plenty of time', () => {
        expect(budgetAiMoveTime(1_000, 600_000, 5_000)).toBe(1_000);
    });

    it('thinks faster as its time runs down', () => {
        expect(budgetAiMoveTime(4_000, 30_000, 0)).toBe(1_000);
        expect(budgetAiMoveTime(4_000, 3_000, 0)).toBe(100);
        expect(budgetAiMoveTime(4_000, 600, 0)).toBe(50);
    });

    it('spends most of the increment and never more than half its time', () => {
        expect(budgetAiMoveTime(undefined, 30_000, 2_000)).toBe(2_600);
        expect(budgetAiMoveTime(undefined, 2_000, 10_000)).toBe(1_000);
    });
});

describe('createClockStore', () => {
    let time = 0;
    const now = () => time;
    const advance = (ms: number) => {
        time += ms;
        vi.advanceTimersByTime(ms);
    };

    beforeEach(() => {
        time = 0;
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('falls the flag on time and tells its listeners', () => {
        const store = createClockStore(now);
        const listener = vi.fn();
        store.subscribe(listener);
        store.start({ initialMs: 60_000, incrementMs: 0 });
        store.press('w');
        store.run('b');
        listener.mockClear();
        advance(59_000);
        expect(listener).not.toHaveBeenCalled();
        expect(store.getState()?.flagged).toBeNull();
        advance(1_000);
        expect(store.getState()?.flagged).toBe('b');
        expect(listener).toHaveBeenCalledTimes(1);
        store.dispose();
    });

    it('keeps no timer while paused and none after a new clock replaces the old', () => {
        const store = createClockStore(now);
        store.start({ initialMs: 60_000, incrementMs: 0 });
        store.press('w');
        store.run('b');
        advance(30_000);
        store.run(null);
        expect(vi.getTimerCount()).toBe(0);
        advance(120_000);
        expect(store.getState()?.flagged).toBeNull();
        store.run('b');
        store.start(null);
        expect(store.getState()).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('waits out a timer that fires early', () => {
        const store = createClockStore(now);
        store.start({ initialMs: 1_000, incrementMs: 0 });
        store.press('w');
        store.run('b');
        // The timer fires but the monotonic clock has only moved 900 ms.
        time += 900;
        vi.advanceTimersByTime(1_000);
        expect(store.getState()?.flagged).toBeNull();
        expect(vi.getTimerCount()).toBe(1);
        time += 100;
        vi.advanceTimersByTime(100);
        expect(store.getState()?.flagged).toBe('b');
    });

    it('stops telling a listener once it unsubscribes', () => {
        const store = createClockStore(now);
        const listener = vi.fn();
        const unsubscribe = store.subscribe(listener);
        store.start(TEN_PLUS_FIVE);
        unsubscribe();
        store.press('w');
        expect(listener).toHaveBeenCalledTimes(1);
    });
});

/** A line of moves as the move tree stores it: root, then one child per ply. */
function line(length: number): MoveTreeStructure {
    const structure: MoveTreeStructure = {};
    for (let ply = 0; ply <= length; ply += 1) {
        const id = ply === 0 ? 'root' : `n${ply}`;
        structure[id] = { id, parentId: ply === 0 ? null : ply === 1 ? 'root' : `n${ply - 1}`, childrenIds: ply < length ? [`n${ply + 1}`] : [] };
    }
    return structure;
}

describe('createClockSession', () => {
    let time = 0;
    const now = () => time;
    const advance = (ms: number) => {
        time += ms;
        vi.advanceTimersByTime(ms);
    };
    /** The board after `plies` moves at the end of the line. */
    const at = (plies: number, extra: Partial<ClockSessionInput> = {}): ClockSessionInput => ({
        nodeId: plies === 0 ? 'root' : `n${plies}`,
        structure: line(plies),
        sideToMove: plies % 2 === 0 ? 'w' : 'b',
        playing: true,
        gameOver: false,
        ...extra,
    });

    beforeEach(() => {
        time = 0;
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('starts on the first move and charges each side with increment', () => {
        const session = createClockSession(TEN_PLUS_FIVE, vi.fn(), now);
        const { store } = session.view;
        session.sync(at(0));
        advance(30_000);
        expect(store.getState()?.remaining).toEqual({ w: 600_000, b: 600_000 });
        session.sync(at(1));
        expect(store.getState()?.running).toBe('b');
        advance(12_000);
        session.sync(at(2));
        expect(store.getState()?.remaining.b).toBe(593_000);
        expect(store.getState()?.running).toBe('w');
        advance(4_000);
        session.sync(at(3));
        expect(store.getState()?.remaining).toEqual({ w: 601_000, b: 593_000 });
        session.dispose();
    });

    it('pauses while the board looks back, the page is hidden or the game is over', () => {
        const session = createClockSession(TEN_PLUS_FIVE, vi.fn(), now);
        const { store } = session.view;
        session.sync(at(0));
        session.sync(at(1));
        session.sync(at(2));
        expect(store.getState()?.running).toBe('w');
        // Back one move: the line goes on past the board.
        session.sync({ ...at(2), nodeId: 'n1', sideToMove: 'b' });
        expect(store.getState()?.running).toBeNull();
        session.sync(at(2));
        expect(store.getState()?.running).toBe('w');
        session.sync(at(2, { playing: false }));
        expect(store.getState()?.running).toBeNull();
        session.sync(at(2, { gameOver: true }));
        expect(store.getState()?.running).toBeNull();
        advance(60_000);
        expect(store.getState()?.remaining.w).toBe(600_000);
    });

    it('presses no clock for a jump to a move already in the tree', () => {
        const session = createClockSession(TEN_PLUS_FIVE, vi.fn(), now);
        const { store } = session.view;
        session.sync(at(0));
        session.sync(at(1));
        session.sync({ ...at(2), nodeId: 'root', sideToMove: 'w' });
        // Forward again to n1: the node existed already.
        session.sync({ ...at(2), nodeId: 'n1', sideToMove: 'b' });
        expect(store.getState()?.remaining).toEqual({ w: 600_000, b: 600_000 });
    });

    it('reports the flag where it fell, and again when the board comes back there', () => {
        const onFlag = vi.fn();
        const session = createClockSession({ initialMs: 60_000, incrementMs: 0 }, onFlag, now);
        session.sync(at(0));
        session.sync(at(1));
        advance(60_000);
        expect(onFlag).toHaveBeenCalledWith('b', 'n1');
        expect(session.flagged()).toBe('b');
        session.sync(at(1, { gameOver: true }));
        expect(onFlag).toHaveBeenCalledTimes(1);
        // Stepping back recomputes the result from the position; returning restores the flag.
        session.sync({ ...at(1), nodeId: 'root', sideToMove: 'w' });
        session.sync(at(1));
        expect(onFlag).toHaveBeenCalledTimes(2);
    });

    it('fits the computer\'s search and pause to its clock once the clocks run', () => {
        const session = createClockSession({ initialMs: 60_000, incrementMs: 0 }, vi.fn(), now);
        const config = { depth: 20, multiPv: 1, moveTimeMs: 4_000 };
        session.sync(at(0));
        expect(session.fitAiSearch(config)).toBe(config);
        session.sync(at(1));
        expect(session.fitAiSearch(config).moveTimeMs).toBe(2_000);
        expect(session.fitAiDelay(800)).toBe(150);
    });

    it('saves each side\'s time now and resumes stopped from it', () => {
        const session = createClockSession(TEN_PLUS_FIVE, vi.fn(), now);
        session.sync(at(0));
        session.sync(at(1));
        advance(12_345.6);
        const saved = session.save();
        expect(saved).toEqual({ control: TEN_PLUS_FIVE, remaining: { w: 600_000, b: 587_654 }, started: true, flagged: null });
        expect(normalizeSavedClock(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
        session.dispose();

        // A later page: its monotonic clock starts again from a different origin.
        time = 5;
        const resumed = createClockSession(TEN_PLUS_FIVE, vi.fn(), now, saved!);
        const { store } = resumed.view;
        expect(store.getState()).toMatchObject({ remaining: { w: 600_000, b: 587_654 }, running: null, started: true });
        // Restoring is not a move: the first sync presses nothing, then runs the side to move.
        resumed.sync(at(1));
        expect(store.getState()?.running).toBe('b');
        advance(7_654);
        resumed.sync(at(2));
        expect(store.getState()?.remaining).toEqual({ w: 600_000, b: 585_000 });
        expect(store.getState()?.running).toBe('w');
        resumed.dispose();
    });

    it('keeps a flag that fell before the copy without reporting it again', () => {
        const onFlag = vi.fn();
        const saved = { control: { initialMs: 60_000, incrementMs: 0 }, remaining: { w: 30_000, b: 0 }, started: true, flagged: 'b' as const };
        const session = createClockSession(saved.control, onFlag, now, saved);
        session.sync(at(1));
        advance(60_000);
        session.sync(at(1, { gameOver: true }));
        expect(session.flagged()).toBe('b');
        expect(session.view.store.getState()?.running).toBeNull();
        expect(onFlag).not.toHaveBeenCalled();
    });

    it('lets a side whose time ran out just before the copy lose on resuming', () => {
        const onFlag = vi.fn();
        const state = runClock(pressClock(createClock({ initialMs: 60_000, incrementMs: 0 }), 'w', 0), 'b', 0);
        const saved = saveClock(state, 61_000);
        expect(saved.remaining.b).toBe(0);
        expect(saved.flagged).toBeNull();
        const session = createClockSession(saved.control, onFlag, now, saved);
        session.sync(at(1));
        advance(1);
        expect(onFlag).toHaveBeenCalledWith('b', 'n1');
    });
});

describe('saved clocks', () => {
    const clock = { control: TEN_PLUS_FIVE, remaining: { w: 412_000, b: 598_000 }, started: true, flagged: null };

    it('restores the times, stopped', () => {
        expect(restoreClock(clock)).toEqual({ ...clock, running: null, since: 0 });
        expect(saveClock(restoreClock(clock), 9e9)).toEqual(clock);
    });

    it('refuses anything out of range, so a damaged copy loses only its clock', () => {
        expect(normalizeSavedClock(clock)).toEqual(clock);
        for (const damaged of [
            null, 'clock', {}, { ...clock, control: null },
            { ...clock, control: { initialMs: 0, incrementMs: 0 } },
            { ...clock, control: { initialMs: 181 * 60_000, incrementMs: 0 } },
            { ...clock, control: { initialMs: 600_000, incrementMs: 61_000 } },
            { ...clock, remaining: { w: -1, b: 1 } },
            { ...clock, remaining: { w: 1.5, b: 1 } },
            { ...clock, remaining: { w: 1e12, b: 1 } },
            { ...clock, remaining: { w: 1 } },
            { ...clock, started: 'yes' },
            { ...clock, flagged: 'red' },
            // A flag needs a started clock and an empty one.
            { ...clock, flagged: 'w' },
            { ...clock, started: false, flagged: 'w', remaining: { w: 0, b: 1 } },
        ]) expect(normalizeSavedClock(damaged)).toBeNull();
        expect(normalizeSavedClock({ ...clock, flagged: 'w', remaining: { w: 0, b: 1 } })).toMatchObject({ flagged: 'w' });
    });
});
