/**
 * A timed game's clock, driven by the board: `useGameClock` creates one when a timed game
 * starts (this module loads only then) and feeds it the position after every change.
 */
import { budgetAiMoveTime, createClockStore, remainingAt, saveClock, TIMED_AI_DELAY_MS, type ClockStore, type SavedClock } from './gameClock';
import type { AiSearchConfig } from './aiOpponent';
import type { ClockSide, TimeControl } from './timeControl';
import type { MoveTreeStructure } from '../hooks/useXiangqi';

export { normalizeSavedClock } from './savedClock';

export interface ClockSessionInput {
    nodeId: string;
    structure: MoveTreeStructure;
    sideToMove: ClockSide;
    /** Play workspace, page visible, not paused. */
    playing: boolean;
    gameOver: boolean;
}

export interface ClockSession {
    view: { store: ClockStore; control: TimeControl };
    sync: (input: ClockSessionInput) => void;
    subscribe: (listener: () => void) => () => void;
    flagged: () => ClockSide | null;
    /** Each side's time now, for the recovery copy. */
    save: () => SavedClock | null;
    fitAiSearch: (config: AiSearchConfig) => AiSearchConfig;
    fitAiDelay: (delayMs: number) => number;
    dispose: () => void;
}

/**
 * `onFlag` runs when a flag falls, with the node the board was on, and again whenever the
 * board comes back to that node while the game reads as unfinished, so the result stays.
 * `saved` resumes a clock from the recovery copy, stopped, with the time each side had; a
 * flag that fell before the copy was written is not reported again (the game keeps its result).
 */
export function createClockSession(
    control: TimeControl,
    onFlag: (loser: ClockSide, nodeId: string) => void,
    now?: () => number,
    saved?: SavedClock,
): ClockSession {
    const store = createClockStore(now);
    if (saved) store.restore(saved);
    else store.start(control);
    let previous: { nodeId: string; structure: MoveTreeStructure } | null = null;
    let flag: { side: ClockSide; nodeId: string } | null = null;

    const unsubscribe = store.subscribe(() => {
        const side = store.getState()?.flagged;
        if (!side || flag || !previous) return;
        flag = { side, nodeId: previous.nodeId };
        onFlag(side, flag.nodeId);
    });

    return {
        view: { store, control },
        sync(input) {
            // A new move from the end of the line presses the mover's clock.
            if (previous && previous.nodeId !== input.nodeId
                && input.structure[input.nodeId]?.parentId === previous.nodeId
                && !previous.structure[input.nodeId]) {
                store.press(input.sideToMove === 'w' ? 'b' : 'w');
            }
            previous = { nodeId: input.nodeId, structure: input.structure };
            const atLineEnd = (input.structure[input.nodeId]?.childrenIds.length ?? 0) === 0;
            store.run(input.playing && !input.gameOver && atLineEnd ? input.sideToMove : null);
            if (flag && flag.nodeId === input.nodeId && !input.gameOver) onFlag(flag.side, flag.nodeId);
        },
        subscribe: store.subscribe,
        flagged: () => store.getState()?.flagged ?? null,
        save() {
            const state = store.getState();
            return state ? saveClock(state, store.now()) : null;
        },
        fitAiSearch(config) {
            const state = store.getState();
            if (!state?.running || state.flagged) return config;
            const left = remainingAt(state, state.running, store.now());
            return { ...config, moveTimeMs: budgetAiMoveTime(config.moveTimeMs, left, state.control.incrementMs) };
        },
        // The computer's pause before it thinks is its own time, so keep it short.
        fitAiDelay: (delayMs) => (store.getState()?.flagged ? delayMs : Math.min(delayMs, TIMED_AI_DELAY_MS)),
        dispose() {
            unsubscribe();
            store.dispose();
        },
    };
}
