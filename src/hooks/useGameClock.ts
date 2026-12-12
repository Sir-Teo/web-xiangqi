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
    /** A timed game began (not one resumed from its recovery copy); read through a ref, so it need not be stable. */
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
    const pendingRef = useRef<{ control?: TimeControl; saved?: unknown; from: unknown; target?: unknown } | null>(null);
    const identityRef = useRef(gameIdentity);
    identityRef.current = gameIdentity;
    const callbacksRef = useRef({ onStart, onFlag });
    callbacksRef.current = { onStart, onFlag };

    const arm = useCallback((pending: { control: TimeControl } | { saved: unknown } | null) => {
        pendingRef.current = pending ? { ...pending, from: identityRef.current } : null;
        if (!pending) return;
        import('../utils/gameClockSession').then(setSessionModule, () => {
            // Offline without the chunk: the game goes on without a clock.
            pendingRef.current = null;
        });
    }, []);
    /** Call after a start that replaced the game; null plays without a clock. */
    const armForNewGame = useCallback((control: TimeControl | null) => arm(control ? { control } : null), [arm]);
    /**
     * Call after loading a recovery copy with its clock (`savedClock.ts`), which resumes
     * stopped; null, or a clock that fails the check, plays without one.
     */
    const resumeForNewGame = useCallback((saved: unknown) => arm(saved ? { saved } : null), [arm]);

    useEffect(() => {
        const pending = pendingRef.current;
        if (pending && gameIdentity !== pending.from) {
            pending.target ??= gameIdentity;
            if (pending.target === gameIdentity && !sessionModule) return;
            pendingRef.current = null;
            const saved = pending.saved === undefined ? null : sessionModule?.normalizeSavedClock(pending.saved);
            const control = saved?.control ?? pending.control;
            if (pending.target === gameIdentity && sessionModule && control) {
                const clock = sessionModule.createClockSession(control, (loser, nodeId) => callbacksRef.current.onFlag(loser, nodeId), undefined, saved ?? undefined);
                setSession({ identity: gameIdentity, clock });
                if (!saved) callbacksRef.current.onStart(control);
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
    const sessionRef = useRef(session);
    sessionRef.current = session;
    /** The clock for the recovery copy, read when the copy is written; stable. */
    const save = useCallback(() => {
        const current = sessionRef.current;
        // Until the effect drops it, a replaced game's clock is still here.
        if (current && current.identity === identityRef.current) return current.clock.save();
        // A resumed clock whose code is still loading belongs to the game it was armed for.
        const pending = pendingRef.current;
        if (pending?.saved !== undefined && pending.from !== identityRef.current && (pending.target ?? identityRef.current) === identityRef.current) return pending.saved;
        return null;
    }, []);

    return {
        /** The bound clock for the board, or null for an untimed game. */
        view: (session?.clock.view ?? null) as GameClockView | null,
        /** The side whose flag fell in this game. */
        flagged,
        armForNewGame,
        resumeForNewGame,
        save,
        fitAiSearch,
        fitAiDelay,
    };
}
