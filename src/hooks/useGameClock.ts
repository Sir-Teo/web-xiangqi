/**
 * Clocks for a timed game in Play. The New Game dialog arms a time control; the clock binds to
 * the game that the start creates and is dropped when any other game replaces it. The clock
 * itself (`utils/gameClockSession.ts`) and its view load only when a timed game starts.
 *
 * Rules (docs/architecture.md, "Clocks"): the first move is untimed and starts the clocks. The
 * side to move's clock runs only while the board is at the end of the line in Play, the game
 * is on, the page is visible and play is not paused. A move adds the increment if the mover's
 * clock was running. A flag fall loses.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ClockSession } from '../utils/gameClockSession';
import type { ClockStore } from '../utils/gameClock';
import type { MoveTreeStructure } from './useXiangqi';
import type { AiSearchConfig } from '../utils/aiOpponent';
import type { ClockSide, TimeControl } from '../utils/timeControl';

type SessionModule = typeof import('../utils/gameClockSession');

/** What the board shows for a timed game. */
export interface GameClockView {
    store: ClockStore;
    control: TimeControl;
}

export interface UseGameClockOptions {
    /** Changes whenever a different game is on the board (`useXiangqi().gameIdentity`). */
    gameIdentity: unknown;
    currentNodeId: string;
    moveStructure: MoveTreeStructure;
    sideToMove: ClockSide;
    /** Play workspace, page visible, not paused; the clock adds game over and line end. */
    playing: boolean;
    gameOver: boolean;
    /** A timed game began; read through a ref, so it need not be stable. */
    onStart: (control: TimeControl) => void;
    /** `loser`'s flag fell at `nodeId`; called again when the board returns there. */
    onFlag: (loser: ClockSide, nodeId: string) => void;
}

const noSubscription = () => () => {};
const noFlag = () => null;

export function useGameClock({ gameIdentity, currentNodeId, moveStructure, sideToMove, playing, gameOver, onStart, onFlag }: UseGameClockOptions) {
    const [session, setSession] = useState<{ identity: unknown; clock: ClockSession } | null>(null);
    const [sessionModule, setSessionModule] = useState<SessionModule | null>(null);
    /** A clock armed for the game a start creates: `from` is the game it replaces. */
    const pendingRef = useRef<{ control: TimeControl; from: unknown; target?: unknown } | null>(null);
    const identityRef = useRef(gameIdentity);
    identityRef.current = gameIdentity;
    const callbacksRef = useRef({ onStart, onFlag });
    callbacksRef.current = { onStart, onFlag };

    /** Call after a start that replaced the game; null plays without a clock. */
    const armForNewGame = useCallback((control: TimeControl | null) => {
        pendingRef.current = control ? { control, from: identityRef.current } : null;
        if (!control) return;
        import('../utils/gameClockSession').then(setSessionModule, () => {
            // Offline without the chunk: the game goes on without a clock.
            pendingRef.current = null;
        });
    }, []);

    useEffect(() => {
        const pending = pendingRef.current;
        if (pending && gameIdentity !== pending.from) {
            pending.target ??= gameIdentity;
            if (pending.target === gameIdentity && !sessionModule) return;
            pendingRef.current = null;
            if (pending.target === gameIdentity && sessionModule) {
                const clock = sessionModule.createClockSession(pending.control, (loser, nodeId) => callbacksRef.current.onFlag(loser, nodeId));
                setSession({ identity: gameIdentity, clock });
                callbacksRef.current.onStart(pending.control);
                return;
            }
        }
        setSession((current) => (current && current.identity !== gameIdentity ? null : current));
    }, [gameIdentity, sessionModule]);

    useEffect(() => () => session?.clock.dispose(), [session]);

    useEffect(() => {
        session?.clock.sync({ nodeId: currentNodeId, structure: moveStructure, sideToMove, playing, gameOver });
    }, [currentNodeId, gameOver, moveStructure, playing, session, sideToMove]);

    const flagged = useSyncExternalStore(session?.clock.subscribe ?? noSubscription, session?.clock.flagged ?? noFlag);
    const fitAiSearch = useCallback((config: AiSearchConfig) => session?.clock.fitAiSearch(config) ?? config, [session]);
    const fitAiDelay = useCallback((delayMs: number) => session?.clock.fitAiDelay(delayMs) ?? delayMs, [session]);

    return {
        /** The bound clock for the board, or null for an untimed game. */
        view: (session?.clock.view ?? null) as GameClockView | null,
        /** The side whose flag fell in this game. */
        flagged,
        armForNewGame,
        fitAiSearch,
        fitAiDelay,
    };
}
