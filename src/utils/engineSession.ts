/**
 * The engine's session: boots Pikafish, speaks UCI, queues searches and batches its output
 * into the stores `useEngine` hands over. Loaded the first time the engine is asked for, so
 * the protocol stays out of the startup bundle; `useEngine` keeps the React state.
 */
import { createWarmEngineSlot, warmEngineDuration } from './warmEngine';
import { samePvReading } from './samePvReading';
import type { SelectorStore, StoreUpdate } from './selectorStore';
import { createNavigationAnalysisCache, navigationAnalysisKey } from './navigationAnalysisCache';
import type { EngineTelemetryStore } from './engineTelemetryStore';
import { parseScoreBound } from './engineScore';
import { detectCoarsePointer, detectEngineBootConfig } from './analysisProfile';
import { MATE_SCORE_BASE } from './engineEvalReading';
import { emptyEvalReading, takeEvalReading } from './evalReadingCompare';
import { type EngineAssetProgress } from './engineAssetProgress';
import { shouldPublishAssetProgress } from './engineAssetPublish';
import { requestPersistentStorage } from './persistentStorage';
import { ENGINE_RULE_JUDGE_COMMAND, isEngineRuleJudgeLine } from './engineRuleJudge';
import type { EngineInitOptions, EngineSearchStats, PvLine, WdlStats } from '../hooks/useEngine';

const OUTPUT_LINE_LIMIT = 100;
const INFO_FLUSH_MS = 200;
const ENGINE_SCRIPT_LOAD_TIMEOUT_MS = 12000;
const ENGINE_READY_TIMEOUT_MS = 90000;
/**
 * A ruling waits for the running search to end, so allow for a move's think time; past this
 * the reader keeps the local verdict alone.
 */
const RULE_JUDGE_TIMEOUT_MS = 8000;
/** The same for a static evaluation, which waits out a running search instead of stopping it. */
const STATIC_EVAL_TIMEOUT_MS = 60_000;
/** The engine's `eval` command, and the line of its report that carries the result. */
const ENGINE_EVAL_COMMAND = 'eval';
const isEngineEvalLine = (line: string) => line.startsWith('Final evaluation');

export type EngineSearchEffort = Pick<EngineSearchStats, 'nodes' | 'timeMs' | 'seldepth'>;

type SearchRequest = {
    positionCmd: string;
    goCmd: string;
    signature: string;
    tag?: string;
};

type WindowWithEngineQa = Window & { __WEB_XIANGQI_ENGINE_READY_TIMEOUT_MS?: number };

export function detectSIMDSupport(): boolean {
    try {
        return WebAssembly.validate(new Uint8Array([
            0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,
            10,10,1,8,0,65,0,253,15,253,98,11
        ]));
    } catch (_) { return false; }
}

/**
 * Fallback engine resources from the device tier (not the window size) when the caller
 * passes none.
 */
function defaultEngineBootConfig() {
    return detectEngineBootConfig();
}

function getEngineReadyTimeoutMs() {
    if (typeof window === 'undefined') return ENGINE_READY_TIMEOUT_MS;
    const override = Number((window as WindowWithEngineQa).__WEB_XIANGQI_ENGINE_READY_TIMEOUT_MS);
    if (Number.isFinite(override) && override > 0) {
        return Math.max(50, Math.trunc(override));
    }
    return ENGINE_READY_TIMEOUT_MS;
}

export function getEngineAssetUrl(fileName = '') {
    if (typeof window === 'undefined') return `${import.meta.env.BASE_URL}${fileName}`;
    return new URL(fileName, new URL(import.meta.env.BASE_URL, window.location.href)).href;
}

function logEngineDiagnosticWarning(message: string, ...details: unknown[]) {
    if (import.meta.env.DEV) {
        console.warn(message, ...details);
    }
}

function logEngineDiagnosticError(message: string, ...details: unknown[]) {
    if (import.meta.env.DEV) {
        console.error(message, ...details);
    }
}

function hasPikafishRuntimeHint(value: string) {
    const normalized = value.toLowerCase();
    return normalized.includes('pikafish.js') ||
        normalized.includes('pikafish-core') ||
        normalized.includes('pikafishcore') ||
        normalized.includes('pikafish worker') ||
        normalized.includes('worker engine');
}

function hasMemoryAccessOutOfBounds(value: string) {
    return value.toLowerCase().includes('memory access out of bounds');
}

function reasonToDiagnosticText(reason: unknown) {
    if (!reason) return '';
    if (reason instanceof Error) {
        return [reason.name, reason.message, reason.stack].filter(Boolean).join('\n');
    }
    if (typeof reason === 'object') {
        const record = reason as Record<string, unknown>;
        return [record.name, record.message, record.stack, String(reason)].filter(Boolean).join('\n');
    }
    return String(reason);
}

export function shouldSuppressEngineRuntimeError(filename: string, message: string) {
    const normalizedFilename = String(filename || '');
    const normalizedMessage = String(message || '');
    return hasMemoryAccessOutOfBounds(normalizedMessage) && hasPikafishRuntimeHint(normalizedFilename);
}

export function shouldSuppressEngineRuntimeRejection(reason: unknown) {
    const diagnostic = reasonToDiagnosticText(reason);
    return hasMemoryAccessOutOfBounds(diagnostic) && hasPikafishRuntimeHint(diagnostic);
}

/** `upperbound` / `lowerbound` on a UCI info line: the score is not exact. */
export const BOUNDED_SCORE_PATTERN = /\b(?:upperbound|lowerbound)\b/;

export function isBoundedScoreLine(line: string): boolean {
    return BOUNDED_SCORE_PATTERN.test(line);
}

/**
 * Whether a new line replaces its multipv slot: yes, except a bound arriving after the
 * exact score at the same depth (aspiration re-search). A deeper bound still wins.
 */
export function shouldReplacePvLine(previous: PvLine | undefined, next: PvLine): boolean {
    if (!previous) return true;
    if (!next.bounded) return true;
    if (previous.bounded) return true;
    return Number(next.depth) > Number(previous.depth);
}

export function parseBestMoveUci(message: string) {
    const match = String(message).trim().match(/^bestmove\s+([a-i][0-9][a-i][0-9])(?:\s|$)/i);
    return match?.[1].toLowerCase() ?? '';
}

export function parsePvUciMoves(value: string) {
    const moves: string[] = [];
    for (const token of String(value).trim().split(/\s+/)) {
        if (!token) continue;
        if (!/^[a-i][0-9][a-i][0-9]$/i.test(token)) break;
        moves.push(token.toLowerCase());
    }
    return moves;
}

/** The engine's resources; `useEngine` starts a session again whenever one changes. */
export type EngineSessionConfig = Pick<EngineInitOptions, 'variant' | 'allowSIMD' | 'threads' | 'hashMB' | 'restartToken'>;

/** What a session reports to `useEngine`: its React state, its output stores and the latest options. */
export interface EngineSessionHost {
    setIsReady(value: boolean): void;
    setReadySessionId(value: number): void;
    setEngineName(value: string | null): void;
    setIsSearching(value: boolean): void;
    setVariant(value: string): void;
    setIsSearchQueued(value: boolean): void;
    setAssetProgress(value: EngineAssetProgress | null): void;
    /** Whether the engine answers with the small network while the full one downloads. */
    setQuickNetwork(value: boolean): void;
    recommendations: SelectorStore<PvLine[]>;
    telemetry: EngineTelemetryStore;
    /** Whether the page still wants the engine; a session that is not wanted parks its instance. */
    isEnabled(): boolean;
    captureInfoLines(): boolean;
    onBestMove: EngineInitOptions['onBestMove'];
    onWorkerError: EngineInitOptions['onWorkerError'];
}

export type EngineSession = ReturnType<typeof createEngineSession>;

export function createEngineSession(host: EngineSessionHost) {
    const { setIsReady, setReadySessionId, setEngineName, setIsSearching, setVariant, setIsSearchQueued, setAssetProgress, setQuickNetwork, recommendations } = host;
    const telemetryRef = { current: host.telemetry };
    const setPvLines = (update: StoreUpdate<PvLine[]>) => recommendations.set(update);
    const wdlRef = { current: null as WdlStats | null };
    const enabledRef = { get current() { return host.isEnabled(); } };
    const warmEngine = createWarmEngineSlot();
    const instanceKeys = { current: new WeakMap<object, string>() };
    const instanceListeners = { current: new WeakMap<object, (line: string) => void>() };
    const healthyInstances = { current: new WeakSet<object>() };
    const engineRef = { current: null as any };
    const onBestMoveRef = { get current() { return host.onBestMove; } };
    const onWorkerErrorRef = { get current() { return host.onWorkerError; } };
    const outputLinesRef = { current: [] as string[] };
    const pvLinesRef = { current: [] as PvLine[] };
    const getLatestPvLines = () => pvLinesRef.current;
    const pvSlotRef = { current: {} as Record<number, PvLine> };
    /**
     * Latest evaluation for the running search, passed to `onBestMove`. Reset to 0 per search;
     * the callback separately reports whether a score arrived, so 0 is never read as an eval.
     */
    const latestEvalRef = { current: 0 };
    const pendingInfoLineRef = { current: null as string | null };
    /** Buffered evaluation for the running search and whether it is exact or a bound. */
    const pendingEvalRef = { current: emptyEvalReading() };
    const pendingWdlRef = { current: null as WdlStats | null };
    const pendingSearchStatsRef = { current: null as EngineSearchStats | null };
    const pvDirtyRef = { current: false };
    const captureInfoLinesRef = { get current() { return host.captureInfoLines(); } };
    const infoFlushTimerRef = { current: null as number | null };
    const queuedSearchTimerRef = { current: null as number | null };
    const engineBootTimerRef = { current: null as number | null };
    const engineBootAbortRef = { current: null as AbortController | null };
    const engineReadyTimerRef = { current: null as number | null };
    const didConfigureSessionRef = { current: false };
    const initTokenRef = { current: 0 };
    const isSearchingRef = { current: false };
    const stopRequestedRef = { current: false };
    /** Last progress published to React; throttled so every chunk does not re-render the app. */
    const publishedAssetProgressRef = { current: null as EngineAssetProgress | null };
    const pendingSearchRef = { current: null as SearchRequest | null };
    const pendingOptionCommandsRef = { current: new Map() as Map<string, string> };
    const activeSearchSignatureRef = { current: '' };
    const activeSearchTagRef = { current: null as string | null };
    /** Touch devices only: the page is hidden, so searches wait (see the pause effect below). */
    const pausedWhileHiddenRef = { current: false };
    /** The running search was stopped by that pause and will run again; its bestmove is not a result. */
    const discardBestMoveRef = { current: false };
    const navigationCacheRef = { current: createNavigationAnalysisCache() };
    const activeNavigationCacheKeyRef = { current: null as string | null };
    const handleUciOutRef = { current: ((_rawMsg: string) => {}) as (rawMsg: string) => void };
    type RuleWaiter = { instance: object; command: string; settle: ((line: string | null) => void) | null; timer: number };
    /**
     * Rulings (`rulejudge`, utils/engineRuleJudge.ts) and static evaluations (`eval`,
     * utils/pieceValues.ts) sent to each instance, in the order the
     * engine answers them. One that timed out keeps its place with no one to tell, so a late
     * reply is never taken for the next ruling's.
     */
    const ruleWaitersRef = { current: [] as RuleWaiter[] };
    /**
     * Rulings asked while a search runs, sent when it ends. The engine rules only when idle:
     * during a search the threaded core answers `none` whatever the moves, and the
     * single-threaded one reads nothing until the search is over.
     */
    const queuedRulingsRef = { current: [] as { positionCmd: string; waiter: RuleWaiter }[] };
    /** The last `position` sent for a search, set again after a ruling's own `position`. */
    const lastPositionRef = { current: '' };
    const settleRuleWaiters = (instance: object | null) => {
        const ended = (waiter: RuleWaiter) => {
            if (instance && waiter.instance !== instance) return false;
            window.clearTimeout(waiter.timer);
            waiter.settle?.(null);
            return true;
        };
        ruleWaitersRef.current = ruleWaitersRef.current.filter((waiter) => !ended(waiter));
        queuedRulingsRef.current = queuedRulingsRef.current.filter(({ waiter }) => !ended(waiter));
    };

    const terminateEngineInstance = ((engineInstance: any) => {
        if (!engineInstance || typeof engineInstance.terminate !== 'function') return;
        // A stopped engine answers nothing more.
        settleRuleWaiters(engineInstance);
        if (engineInstance === engineRef.current) lastPositionRef.current = '';
        const listener = instanceListeners.current.get(engineInstance);
        if (listener) engineInstance.removeMessageListener?.(listener);
        instanceListeners.current.delete(engineInstance);
        healthyInstances.current.delete(engineInstance);
        try {
            const termination = engineInstance.terminate();
            if (termination && typeof termination.catch === 'function') {
                termination.catch(() => {});
            }
        } catch (_) {}
    });

    const commitOutputLines = ((nextLines: string[]) => {
        const trimmed = nextLines.slice(-OUTPUT_LINE_LIMIT);
        outputLinesRef.current = trimmed;
        telemetryRef.current!.setOutput(trimmed);
    });

    const appendOutputLine = ((line: string) => {
        if (!captureInfoLinesRef.current) return;
        commitOutputLines([...outputLinesRef.current, line]);
    });

    const clearBufferedInfoState = (() => {
        if (infoFlushTimerRef.current !== null) {
            window.clearTimeout(infoFlushTimerRef.current);
            infoFlushTimerRef.current = null;
        }
        pendingInfoLineRef.current = null;
        pendingEvalRef.current = emptyEvalReading();
        pendingWdlRef.current = null;
        pendingSearchStatsRef.current = null;
        pvDirtyRef.current = false;
    });

    const flushBufferedInfo = (() => {
        if (infoFlushTimerRef.current !== null) {
            window.clearTimeout(infoFlushTimerRef.current);
            infoFlushTimerRef.current = null;
        }

        if (pendingInfoLineRef.current && captureInfoLinesRef.current) {
            commitOutputLines([...outputLinesRef.current, pendingInfoLineRef.current]);
        }
        pendingInfoLineRef.current = null;

        const bufferedEval = pendingEvalRef.current.score;
        if (bufferedEval !== null) {
            latestEvalRef.current = bufferedEval;
        }

        if (pendingWdlRef.current !== null) {
            wdlRef.current = pendingWdlRef.current;
            pendingWdlRef.current = null;
        }

        if (pendingSearchStatsRef.current !== null) {
            const update = pendingSearchStatsRef.current;
            // Info lines may update only some counters; keep the rest until the next search.
            telemetryRef.current!.setStats(previous => ({ ...previous, ...update }));
            pendingSearchStatsRef.current = null;
        }

        if (pvDirtyRef.current) {
            pvDirtyRef.current = false;
            const sorted = Object.values(pvSlotRef.current).sort((a, b) => (a.multipv ?? 0) - (b.multipv ?? 0));
            pvLinesRef.current = sorted;
            setPvLines(previous => samePvReading(previous, sorted) ? previous : sorted);
        }
    });

    const scheduleInfoFlush = (() => {
        if (infoFlushTimerRef.current !== null) return;
        infoFlushTimerRef.current = window.setTimeout(() => {
            flushBufferedInfo();
        }, INFO_FLUSH_MS);
    });

    const clearSearchStats = (() => {
        pendingSearchStatsRef.current = null;
        telemetryRef.current!.setStats(null);
    });

    const clearEngineReadyTimer = (() => {
        if (engineReadyTimerRef.current !== null) {
            window.clearTimeout(engineReadyTimerRef.current);
            engineReadyTimerRef.current = null;
        }
    });

    const clearEngineBootTimer = (() => {
        if (engineBootTimerRef.current !== null) {
            window.clearTimeout(engineBootTimerRef.current);
            engineBootTimerRef.current = null;
        }
        engineBootAbortRef.current?.abort();
        engineBootAbortRef.current = null;
    });

    const clearPvLines = (() => {
        pvSlotRef.current = {};
        pvLinesRef.current = [];
        pvDirtyRef.current = false;
        setPvLines([]);
        clearSearchStats();
    });

    const trimPvLines = ((maxLines = 1) => {
        const limit = Math.max(0, Math.trunc(maxLines));
        const sorted = Object.values(pvSlotRef.current).sort((a, b) => (a.multipv ?? 0) - (b.multipv ?? 0));
        const trimmed = sorted.slice(0, limit);
        pvSlotRef.current = Object.fromEntries(trimmed.map(pv => [pv.multipv ?? 0, pv]));
        pvLinesRef.current = trimmed;
        pvDirtyRef.current = false;
        setPvLines(trimmed);
        clearSearchStats();
    });

    const clearWdl = (() => {
        pendingWdlRef.current = null;
        wdlRef.current = null;
    });

    const sendCommand = ((cmd: string) => {
        if (engineRef.current) {
            if (cmd.startsWith('position ')) lastPositionRef.current = cmd;
            engineRef.current.postMessage(cmd);
            appendOutputLine(`> ${cmd}`);
        } else {
            logEngineDiagnosticWarning("Engine not ready, ignoring command:", cmd);
        }
    });

    const setOption = ((name: string, value?: string | number | boolean) => {
        // A queued option changes the running search too; never cache across configurations.
        navigationCacheRef.current.clear();
        activeNavigationCacheKeyRef.current = null;
        let suffix = '';
        if (typeof value !== 'undefined') {
            const normalizedValue = typeof value === 'boolean' ? (value ? 'true' : 'false') : value;
            suffix = ` value ${normalizedValue}`;
        }
        const command = `setoption name ${name}${suffix}`;

        if (!engineRef.current || isSearchingRef.current || stopRequestedRef.current) {
            pendingOptionCommandsRef.current.set(name, command);
            return;
        }

        sendCommand(command);
    });

    const flushPendingOptions = (() => {
        if (!engineRef.current || isSearchingRef.current || pendingOptionCommandsRef.current.size === 0) {
            return;
        }

        const commands = Array.from(pendingOptionCommandsRef.current.values());
        pendingOptionCommandsRef.current.clear();
        commands.forEach((command) => sendCommand(command));
    });

    // `isSearching` follows real search commands and stays true after `stop` until `bestmove`.
    const startSearch = ((cmd: string) => {
        const normalized = cmd.trim().toLowerCase();
        if (normalized.startsWith('go')) {
            setIsSearching(true);
            isSearchingRef.current = true;
            stopRequestedRef.current = false;
            discardBestMoveRef.current = false;
        }
        sendCommand(cmd);
    });

    // Never send `stop` to an idle engine: it crashes the WASM build (signature mismatch).
    const stopSearch = (() => {
        if (!isSearchingRef.current || stopRequestedRef.current) return;
        stopRequestedRef.current = true;
        sendCommand('stop');
    });

    /**
     * Tag of the running search, or null. A ref so callers' effects can tell whether the
     * running search is theirs to stop.
     */
    const getActiveSearchTag = () => activeSearchTagRef.current;

    const clearQueuedSearch = (() => {
        pendingSearchRef.current = null;
        setIsSearchQueued(false);
        if (queuedSearchTimerRef.current !== null) {
            window.clearTimeout(queuedSearchTimerRef.current);
            queuedSearchTimerRef.current = null;
        }
    });

    const dispatchQueuedSearch = (() => {
        if (!engineRef.current || !pendingSearchRef.current || pausedWhileHiddenRef.current) return;
        // A stale bestmove must not dispatch the next position before the debounce.
        if (queuedSearchTimerRef.current !== null) return;

        if (isSearchingRef.current) {
            stopSearch();
            return;
        }

        const nextRequest = pendingSearchRef.current;
        pendingSearchRef.current = null;
        setIsSearchQueued(false);
        flushPendingOptions();
        const cacheKey = navigationAnalysisKey(nextRequest.positionCmd, nextRequest.goCmd, nextRequest.tag);
        const cached = navigationCacheRef.current.get(cacheKey);
        if (cached) {
            // Restore recommendations, not stale telemetry; complete like a UCI search.
            activeNavigationCacheKeyRef.current = null;
            activeSearchSignatureRef.current = nextRequest.signature;
            activeSearchTagRef.current = null;
            pendingInfoLineRef.current = null;
            pendingSearchStatsRef.current = null;
            pendingWdlRef.current = null;
            pendingEvalRef.current = cached.reading;
            latestEvalRef.current = cached.reading.score!;
            pvLinesRef.current = cached.lines;
            pvSlotRef.current = Object.fromEntries(cached.lines.map(line => [line.multipv ?? 1, line]));
            pvDirtyRef.current = false;
            wdlRef.current = cached.wdl;
            setPvLines(cached.lines);
            clearSearchStats();
            onBestMoveRef.current?.(cached.bestMove, cached.reading.score!, nextRequest.tag ?? null,
                cached.lines.slice(), true, true, cached.reading.kind);
            return;
        }
        activeNavigationCacheKeyRef.current = cacheKey;
        activeSearchSignatureRef.current = nextRequest.signature;
        activeSearchTagRef.current = nextRequest.tag ?? null;
        stopRequestedRef.current = false;
        pendingInfoLineRef.current = null;
        pendingEvalRef.current = emptyEvalReading();
        pendingWdlRef.current = null;
        latestEvalRef.current = 0;
        pvSlotRef.current = {};
        pvLinesRef.current = [];
        pvDirtyRef.current = false;
        setPvLines([]);
        wdlRef.current = null;
        clearSearchStats();
        startSearch(nextRequest.positionCmd);
        startSearch(nextRequest.goCmd);
    });

    const queueSearch = ((positionCmd: string, goCmd: string, debounceMs = 0, tag?: string) => {
        const signature = `${positionCmd}\n${goCmd}\n${tag ?? ''}`;
        if (activeSearchSignatureRef.current === signature && isSearchingRef.current && !stopRequestedRef.current && !pendingSearchRef.current) {
            return;
        }
        if (
            pendingSearchRef.current?.signature === signature &&
            (queuedSearchTimerRef.current !== null || isSearchingRef.current || activeSearchSignatureRef.current === signature)
        ) {
            return;
        }

        pendingSearchRef.current = { positionCmd, goCmd, signature, tag };
        setIsSearchQueued(true);

        if (queuedSearchTimerRef.current !== null) {
            window.clearTimeout(queuedSearchTimerRef.current);
            queuedSearchTimerRef.current = null;
        }

        // Cached positions skip the engine and the debounce.
        if (debounceMs <= 0 || navigationCacheRef.current.get(navigationAnalysisKey(positionCmd, goCmd, tag))) {
            dispatchQueuedSearch();
            return;
        }

        queuedSearchTimerRef.current = window.setTimeout(() => {
            queuedSearchTimerRef.current = null;
            dispatchQueuedSearch();
        }, debounceMs);
    });

    // Pause while hidden on touch devices, as Lichess does: a phone keeps a background tab's
    // worker running on battery. The running search stops and is queued again unless something
    // newer is waiting; the queue is held until the page is visible.
    const onVisibilityPause = () => {
        if (document.visibilityState === 'hidden') {
            pausedWhileHiddenRef.current = true;
            if (queuedSearchTimerRef.current !== null) {
                window.clearTimeout(queuedSearchTimerRef.current);
                queuedSearchTimerRef.current = null;
            }
            const signature = activeSearchSignatureRef.current;
            if (!isSearchingRef.current || stopRequestedRef.current || !signature) return;
            if (!pendingSearchRef.current) {
                // The signature is queueSearch's `position\ngo\ntag`.
                const [positionCmd, goCmd, tag] = signature.split('\n');
                pendingSearchRef.current = { positionCmd, goCmd, signature, tag: tag || undefined };
                setIsSearchQueued(true);
            }
            discardBestMoveRef.current = true;
            stopSearch();
        } else if (pausedWhileHiddenRef.current) {
            pausedWhileHiddenRef.current = false;
            dispatchQueuedSearch();
        }
    };

    const initializeEngine = ((initToken: number, options: EngineSessionConfig, manifestResponse?: Promise<Response | null>) => {
        navigationCacheRef.current.clear();
        activeNavigationCacheKeyRef.current = null;
        if (typeof (window as any).Pikafish !== 'function' || typeof (window as any).Pikafish.createWorkerEngine !== 'function') {
            setIsReady(false);
            setIsSearching(false);
            isSearchingRef.current = false;
            activeSearchSignatureRef.current = '';
            clearQueuedSearch();
            onWorkerErrorRef.current?.('[boot-error] Pikafish loader finished without the engine API.');
            logEngineDiagnosticWarning('Pikafish loader finished without the engine API.');
            return;
        }

        if (engineRef.current) {
            terminateEngineInstance(engineRef.current);
            engineRef.current = null;
        }
        clearEngineBootTimer();
        clearEngineReadyTimer();
        clearQueuedSearch();
        clearBufferedInfoState();
        activeSearchSignatureRef.current = '';
        pendingOptionCommandsRef.current.clear();
        stopRequestedRef.current = false;
        isSearchingRef.current = false;

        // Wait for the constructor; "auto" variant by default.
        const pikafishFactory = (window as any).Pikafish;
        const fallbackBootConfig = options.threads === undefined || options.hashMB === undefined
            ? defaultEngineBootConfig()
            : null;
        const threads = options.threads ?? fallbackBootConfig!.threads;
        const hashMB = options.hashMB ?? fallbackBootConfig!.hashMB;
        const runtimeKey = JSON.stringify([options.variant || 'auto', options.allowSIMD ?? detectSIMDSupport(), threads, hashMB, options.restartToken]);
        didConfigureSessionRef.current = false;
        publishedAssetProgressRef.current = null;
        setAssetProgress(null);
        setQuickNetwork(false);
        setIsReady(false);
        setIsSearching(false);
        telemetryRef.current!.setStats(null);
        setVariant('unknown');
        setEngineName(null);

        const readyTimeoutMs = getEngineReadyTimeoutMs();
        // Keep the boot watchdog alive while download bytes advance; UCI-ready has its own deadline.
        const armBootTimeout = () => {
            if (engineBootTimerRef.current !== null) window.clearTimeout(engineBootTimerRef.current);
            engineBootTimerRef.current = window.setTimeout(() => {
                if (initToken !== initTokenRef.current || engineRef.current) return;
                engineBootTimerRef.current = null;
                initTokenRef.current += 1;
                clearEngineBootTimer();
                setIsReady(false);
                setIsSearching(false);
                isSearchingRef.current = false;
                activeSearchSignatureRef.current = '';
                activeSearchTagRef.current = null;
                clearQueuedSearch();
                telemetryRef.current!.setStats(null);
                stopRequestedRef.current = false;
                onWorkerErrorRef.current?.(`[boot-error] Pikafish startup made no download progress for ${Math.ceil(readyTimeoutMs / 1000)}s.`);
            }, readyTimeoutMs);
        };
        armBootTimeout();
        let startupBytes = 0;

        const handleAssetProgress = (progress: EngineAssetProgress) => {
            if (initToken !== initTokenRef.current) return;
            if (!engineRef.current && Number.isFinite(progress.loaded) && progress.loaded > startupBytes) {
                startupBytes = progress.loaded;
                armBootTimeout();
            }
            if (!shouldPublishAssetProgress(publishedAssetProgressRef.current, progress)) return;
            publishedAssetProgressRef.current = progress;
            setAssetProgress(progress);
        };

        // The worker installs the full network before the next search it is sent.
        const handleFullNetwork = () => {
            if (initToken !== initTokenRef.current) return;
            navigationCacheRef.current.clear();
            activeNavigationCacheKeyRef.current = null;
            publishedAssetProgressRef.current = null;
            setAssetProgress(null);
            setQuickNetwork(false);
        };

        let createEnginePromise: Promise<any>;
        try {
            const controller = new AbortController();
            engineBootAbortRef.current = controller;
            const engineBasePath = getEngineAssetUrl();
            const retained = warmEngine.take(runtimeKey);
            createEnginePromise = retained ? Promise.resolve(retained) : Promise.resolve(pikafishFactory.createWorkerEngine({
                signal: controller.signal,
                basePath: engineBasePath,
                workerScript: getEngineAssetUrl('pikafish.js'),
                nnuePath: getEngineAssetUrl('pikafish.nnue'),
                assetManifest: true,
                manifestResponse,
                variant: options.variant || 'auto',
                allowSIMD: options.allowSIMD ?? detectSIMDSupport(),
                threads,
                hashMB,
                initTimeoutMs: readyTimeoutMs,
                extendInitTimeoutOnProgress: true,
                onAssetProgress: handleAssetProgress,
                quickNetwork: true,
                onFullNetwork: handleFullNetwork,
            }));
        } catch (err: any) {
            clearEngineBootTimer();
            clearEngineReadyTimer();
            setIsReady(false);
            setIsSearching(false);
            isSearchingRef.current = false;
            engineRef.current = null;
            activeSearchSignatureRef.current = '';
            clearQueuedSearch();
            onWorkerErrorRef.current?.(`[boot-error] ${err?.message || String(err)}`);
            logEngineDiagnosticError("Failed to boot Pikafish engine", err);
            return;
        }

        createEnginePromise
            .then((engineInstance: any) => {
                if (initToken !== initTokenRef.current) {
                    terminateEngineInstance(engineInstance);
                    return;
                }
                // A late constructor must not clear the replacement attempt's watchdog.
                clearEngineBootTimer();

                engineRef.current = engineInstance;
                instanceKeys.current.set(engineInstance, runtimeKey);
                setVariant(String(engineInstance?.variant || options.variant || 'auto'));
                setQuickNetwork(Boolean(engineInstance?.quickNetwork));

                const listener = (msg: string) => {
                    if (initToken !== initTokenRef.current) return;
                    handleUciOutRef.current(msg);
                };
                instanceListeners.current.set(engineInstance, listener);
                engineInstance.addMessageListener(listener);

                engineReadyTimerRef.current = window.setTimeout(() => {
                    if (initToken !== initTokenRef.current || engineRef.current !== engineInstance) return;
                    engineReadyTimerRef.current = null;
                    terminateEngineInstance(engineInstance);
                    engineRef.current = null;
                    setIsReady(false);
                    setIsSearching(false);
                    isSearchingRef.current = false;
                    activeSearchSignatureRef.current = '';
                    activeSearchTagRef.current = null;
                    clearQueuedSearch();
                    telemetryRef.current!.setStats(null);
                    stopRequestedRef.current = false;
                    onWorkerErrorRef.current?.(`[worker-error] Pikafish did not become ready within ${Math.ceil(readyTimeoutMs / 1000)}s.`);
                }, readyTimeoutMs);
                engineInstance.postMessage('uci');
            })
            .catch((err: any) => {
                if (initToken !== initTokenRef.current) return;
                clearEngineBootTimer();
                clearEngineReadyTimer();
                setIsReady(false);
                setIsSearching(false);
                isSearchingRef.current = false;
                engineRef.current = null;
                activeSearchSignatureRef.current = '';
                clearQueuedSearch();
                onWorkerErrorRef.current?.(`[boot-error] ${err?.message || String(err)}`);
                logEngineDiagnosticError("Failed to boot Pikafish engine", err);
            });
    });

    /** Back to the state of an engine that is off: no instance, no lines, no queue. */
    const disable = () => {
        initTokenRef.current += 1;
        terminateEngineInstance(engineRef.current);
        engineRef.current = null;
        clearEngineBootTimer();
        clearEngineReadyTimer();
        navigationCacheRef.current.clear();
        activeNavigationCacheKeyRef.current = null;
        clearQueuedSearch();
        clearBufferedInfoState();
        latestEvalRef.current = 0;
        pvSlotRef.current = {};
        pvLinesRef.current = [];
        outputLinesRef.current = [];
        activeSearchSignatureRef.current = '';
        activeSearchTagRef.current = null;
        pendingOptionCommandsRef.current.clear();
        stopRequestedRef.current = false;
        didConfigureSessionRef.current = false;
        setIsReady(false);
        setIsSearching(false);
        isSearchingRef.current = false;
        setVariant('disabled');
        telemetryRef.current!.setOutput([]);
        setPvLines([]);
        wdlRef.current = null;
        publishedAssetProgressRef.current = null;
        setAssetProgress(null);
        setQuickNetwork(false);
        telemetryRef.current!.setStats(null);
    };

    /** Boots the engine for `options`; the returned cleanup parks or ends it. */
    const start = (options: EngineSessionConfig) => {
        // Use the script index.html declared; inject a loader only if missing.
        const initToken = ++initTokenRef.current;
        const engineScriptSrc = `${import.meta.env.BASE_URL}pikafish.js`;
        let script: HTMLScriptElement | null = null;
        let scriptLoadTimer: number | null = null;
        let didReportScriptFailure = false;
        let manifestResponse: Promise<Response | null> | undefined;
        clearBufferedInfoState();
        isSearchingRef.current = false;
        stopRequestedRef.current = false;
        activeSearchSignatureRef.current = '';
        activeSearchTagRef.current = null;
        setIsSearching(false);

        const clearScriptLoadWatch = () => {
            if (scriptLoadTimer !== null) {
                window.clearTimeout(scriptLoadTimer);
                scriptLoadTimer = null;
            }
            if (script) {
                script.removeEventListener('load', handleScriptLoad);
                script.removeEventListener('error', handleScriptError);
            }
        };

        const reportScriptFailure = (reason: string) => {
            if (initToken !== initTokenRef.current || didReportScriptFailure) return;
            didReportScriptFailure = true;
            clearScriptLoadWatch();
            setIsReady(false);
            setIsSearching(false);
            isSearchingRef.current = false;
            activeSearchSignatureRef.current = '';
            activeSearchTagRef.current = null;
            clearQueuedSearch();
            const message = `[boot-error] Pikafish loader failed: ${reason}.`;
            onWorkerErrorRef.current?.(message);
            logEngineDiagnosticWarning(message);
        };

        const begin = () => {
            if (initToken !== initTokenRef.current) return;
            initializeEngine(initToken, options, manifestResponse);
        };

        const handleScriptLoad = () => {
            clearScriptLoadWatch();
            if (typeof (window as any).Pikafish === 'function' && typeof (window as any).Pikafish.createWorkerEngine === 'function') {
                begin();
                return;
            }
            reportScriptFailure('script loaded without registering the engine API');
        };

        const handleScriptError = () => {
            reportScriptFailure(`could not download ${engineScriptSrc}`);
        };

        if (typeof (window as any).Pikafish === 'function' && typeof (window as any).Pikafish.createWorkerEngine === 'function') {
            begin();
        } else {
            const existingScript = Array.from(document.scripts).find((candidate) => {
                const src = candidate.getAttribute('src') || '';
                return src.includes('/pikafish.js');
            }) as HTMLScriptElement | undefined;

            script = existingScript ?? document.createElement('script');
            if (!existingScript) {
                script.id = 'pikafish-script';
                script.src = engineScriptSrc;
                script.async = true;
            }
            script.addEventListener('load', handleScriptLoad, { once: true });
            script.addEventListener('error', handleScriptError, { once: true });
            scriptLoadTimer = window.setTimeout(() => {
                reportScriptFailure(`timed out loading ${engineScriptSrc}`);
            }, ENGINE_SCRIPT_LOAD_TIMEOUT_MS);
            if (!existingScript) {
                document.body.appendChild(script);
                // Alongside the script: the worker needs it first, and would otherwise ask only once it runs.
                manifestResponse = fetch(getEngineAssetUrl('engine-assets.json'), { cache: 'no-cache' }).catch(() => null);
            }
        }

        const listeners = instanceListeners.current;
        const healthy = healthyInstances.current;
        const keys = instanceKeys.current;
        return () => {
            initTokenRef.current += 1;
            clearScriptLoadWatch();
            clearEngineBootTimer();
            clearEngineReadyTimer();
            clearQueuedSearch();
            clearBufferedInfoState();
            const instance = engineRef.current;
            const searching = isSearchingRef.current;
            const memoryGB = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 0;
            const mobileLike = window.matchMedia('(pointer: coarse)').matches;
            const duration = warmEngineDuration(memoryGB, mobileLike, options.hashMB ?? defaultEngineBootConfig().hashMB);
            const listener = instance && listeners.get(instance);
            if (listener) instance.removeMessageListener?.(listener);
            if (instance) listeners.delete(instance);
            if (!enabledRef.current && document.visibilityState === 'visible' && instance && healthy.has(instance) && !instance.quickNetwork
                && typeof instance.removeMessageListener === 'function' && duration > 0) {
                warmEngine.park(instance, keys.get(instance)!, searching, duration);
            } else {
                warmEngine.dispose();
                terminateEngineInstance(instance);
            }
            isSearchingRef.current = false;
            stopRequestedRef.current = false;
            activeSearchSignatureRef.current = '';
            engineRef.current = null;
            activeSearchTagRef.current = null;
        };
    };

    const handleUciOut = (rawMsg: string) => {
        const msg = rawMsg.trim();
        if (!msg) return;
        const isEvalLine = isEngineEvalLine(msg);
        if (isEvalLine || isEngineRuleJudgeLine(msg)) {
            const command = isEvalLine ? ENGINE_EVAL_COMMAND : ENGINE_RULE_JUDGE_COMMAND;
            const waiter = ruleWaitersRef.current.findIndex((candidate) => candidate.instance === engineRef.current && candidate.command === command);
            if (waiter >= 0) {
                const [answered] = ruleWaitersRef.current.splice(waiter, 1);
                window.clearTimeout(answered.timer);
                answered.settle?.(msg);
            }
            return;
        }
        if (msg.startsWith('id name ')) setEngineName(msg.slice(8).trim().slice(0, 120) || null);

        if (msg === 'uciok') {
            appendOutputLine(msg);
            if (!didConfigureSessionRef.current) {
                didConfigureSessionRef.current = true;
                setOption('MultiPV', 1);
                setOption('UCI_ShowWDL', false);
                setOption('Ponder', false);
                sendCommand('ucinewgame');
            }
            sendCommand('isready');
        } else if (msg === 'readyok') {
            if (engineRef.current) healthyInstances.current.add(engineRef.current);
            setReadySessionId(initTokenRef.current);
            clearEngineReadyTimer();
            appendOutputLine(msg);
            setIsReady(true);
            void requestPersistentStorage();
            if (publishedAssetProgressRef.current !== null && !engineRef.current?.quickNetwork) {
                publishedAssetProgressRef.current = null;
                setAssetProgress(null);
            }
        } else if (msg.startsWith('[worker-error]')) {
            clearEngineReadyTimer();
            flushBufferedInfo();
            appendOutputLine(msg);
            // Mark the engine unavailable so callers do not retry the same search in a loop.
            terminateEngineInstance(engineRef.current);
            setQuickNetwork(false);
            setIsReady(false);
            setIsSearching(false);
            isSearchingRef.current = false;
            engineRef.current = null;
            activeSearchSignatureRef.current = '';
            activeSearchTagRef.current = null;
            clearQueuedSearch();
            telemetryRef.current!.setStats(null);
            stopRequestedRef.current = false;
            onWorkerErrorRef.current?.(msg);
        } else if (msg.startsWith('bestmove')) {
            flushBufferedInfo();
            appendOutputLine(msg);
            setIsSearching(false);
            isSearchingRef.current = false;
            const searchWasStopped = stopRequestedRef.current;
            stopRequestedRef.current = false;
            const completedSearchTag = activeSearchTagRef.current;
            activeSearchTagRef.current = null;
            const uciMove = parseBestMoveUci(msg);
            const cacheKey = activeNavigationCacheKeyRef.current;
            activeNavigationCacheKeyRef.current = null;
            if (cacheKey && !searchWasStopped && uciMove && pendingEvalRef.current.exact
                && pendingEvalRef.current.score !== null && pvLinesRef.current.some(line => !line.bounded && line.moves[0] === uciMove)) {
                navigationCacheRef.current.set(cacheKey, { bestMove: uciMove, reading: pendingEvalRef.current,
                    lines: pvLinesRef.current.slice(), wdl: wdlRef.current });
            }
            const pausedSearch = discardBestMoveRef.current;
            discardBestMoveRef.current = false;
            // Idle until the next search is sent, which the bestmove handler may do at once:
            // the engine reads commands in order, so the rulings go first.
            flushQueuedRulings();
            if (!pausedSearch) {
                onBestMoveRef.current?.(uciMove, latestEvalRef.current, completedSearchTag, pvLinesRef.current.slice(), pendingEvalRef.current.score !== null, pendingEvalRef.current.exact, pendingEvalRef.current.kind);
            }
            if (pendingSearchRef.current) {
                dispatchQueuedSearch();
            } else {
                flushPendingOptions();
            }
        } else if (!msg.startsWith('info') && !ruleWaitersRef.current.some(({ command }) => command === ENGINE_EVAL_COMMAND)) {
            // Not the tables `eval` prints on the way to its result.
            appendOutputLine(msg);
        }

        if (msg.startsWith('info')) {
            pendingInfoLineRef.current = msg;
            const depthMatch = msg.match(/\bdepth (\d+)/);
            const scoreMatch = msg.match(/\bscore cp ([+-]?\d+)/);
            const mateMatch = msg.match(/\bscore mate ([+-]?\d+)/);
            const multipvMatch = msg.match(/\bmultipv (\d+)/);
            const wdlMatch = msg.match(/\bwdl (\d+) (\d+) (\d+)/);
            const seldepthMatch = msg.match(/\bseldepth (\d+)/);
            const nodesMatch = msg.match(/\bnodes (\d+)/);
            const npsMatch = msg.match(/\bnps (\d+)/);
            const hashfullMatch = msg.match(/\bhashfull (\d+)/);
            const timeMatch = msg.match(/\btime (\d+)/);

            const multipvIndex = multipvMatch ? parseInt(multipvMatch[1], 10) - 1 : 0;
            const nextSearchStats: EngineSearchStats = {};
            let hasSearchStats = false;
            if (depthMatch) {
                nextSearchStats.depth = parseInt(depthMatch[1], 10);
                hasSearchStats = true;
            }
            if (seldepthMatch) {
                nextSearchStats.seldepth = parseInt(seldepthMatch[1], 10);
                hasSearchStats = true;
            }
            if (nodesMatch) {
                nextSearchStats.nodes = parseInt(nodesMatch[1], 10);
                hasSearchStats = true;
            }
            if (npsMatch) {
                nextSearchStats.nps = parseInt(npsMatch[1], 10);
                hasSearchStats = true;
            }
            if (hashfullMatch) {
                nextSearchStats.hashfull = parseInt(hashfullMatch[1], 10);
                hasSearchStats = true;
            }
            if (timeMatch) {
                nextSearchStats.timeMs = parseInt(timeMatch[1], 10);
                hasSearchStats = true;
            }
            if (hasSearchStats) {
                pendingSearchStatsRef.current = {
                    ...(pendingSearchStatsRef.current ?? {}),
                    ...nextSearchStats,
                };
            }

            let finalScore = 0;
            if (scoreMatch) {
                finalScore = parseInt(scoreMatch[1], 10);
            } else if (mateMatch) {
                const mateIn = parseInt(mateMatch[1], 10);
                finalScore = mateIn > 0 ? MATE_SCORE_BASE - mateIn : -MATE_SCORE_BASE - mateIn;
            }

            if (multipvIndex === 0) {
                if (scoreMatch || mateMatch) {
                    // A bound is used only until an exact score arrives for this search.
                    pendingEvalRef.current = takeEvalReading(
                        pendingEvalRef.current,
                        finalScore,
                        BOUNDED_SCORE_PATTERN.test(msg),
                        scoreMatch ? 'cp' : 'mate'
                    );
                }
                if (wdlMatch) {
                    pendingWdlRef.current = {
                        win: parseInt(wdlMatch[1], 10),
                        draw: parseInt(wdlMatch[2], 10),
                        loss: parseInt(wdlMatch[3], 10),
                    };
                }
            }

            const pvMatch = msg.match(/\bpv (.*)/);
            if (depthMatch && pvMatch && (scoreMatch || mateMatch)) {
                const moves = parsePvUciMoves(pvMatch[1]);
                if (moves.length === 0) {
                    scheduleInfoFlush();
                    return;
                }

                let scoreStr = '';
                if (scoreMatch) {
                    scoreStr = finalScore > 0 ? `+${finalScore}` : `${finalScore}`;
                } else if (mateMatch) {
                    const mateIn = parseInt(mateMatch![1], 10);
                    scoreStr = mateIn > 0 ? `+M${mateIn}` : `-M${Math.abs(mateIn)}`;
                }

                const newPv: PvLine = {
                    depth: depthMatch[1],
                    score: finalScore,
                    scoreStr,
                    moves,
                    multipv: multipvIndex,
                    searchTag: activeSearchTagRef.current,
                    bounded: BOUNDED_SCORE_PATTERN.test(msg),
                    bound: parseScoreBound(msg),
                    ...(nodesMatch || timeMatch || seldepthMatch ? { effort: {
                        ...(nodesMatch ? { nodes: parseInt(nodesMatch[1], 10) } : {}),
                        ...(timeMatch ? { timeMs: parseInt(timeMatch[1], 10) } : {}),
                        ...(seldepthMatch ? { seldepth: parseInt(seldepthMatch[1], 10) } : {}),
                    } } : {}),
                    // Each line keeps its own WDL for candidate comparison; only the first feeds the bar.
                    ...(wdlMatch ? { wdl: {
                        win: parseInt(wdlMatch[1], 10),
                        draw: parseInt(wdlMatch[2], 10),
                        loss: parseInt(wdlMatch[3], 10),
                    } } : {}),
                };

                // A bound may not displace the same-depth exact score (see shouldReplacePvLine).
                const heldPv = pvSlotRef.current[multipvIndex];
                const heldThisSearch = heldPv?.searchTag === activeSearchTagRef.current;
                if (!heldThisSearch || shouldReplacePvLine(heldPv, newPv)) {
                    pvSlotRef.current[multipvIndex] = newPv;
                    pvDirtyRef.current = true;
                }
            }

            scheduleInfoFlush();
        }
    };

    handleUciOutRef.current = handleUciOut;

    // A parked instance is not kept for a page the reader has left.
    const onHidden = () => { if (document.visibilityState === 'hidden') warmEngine.dispose(); };
    const handleWindowError = (event: ErrorEvent) => {
        if (!shouldSuppressEngineRuntimeError(event.filename || '', event.message || '')) {
            return;
        }
        event.preventDefault();
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
        if (!shouldSuppressEngineRuntimeRejection(event.reason)) return;
        event.preventDefault();
    };
    const pauseWhenHidden = detectCoarsePointer();
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', warmEngine.dispose);
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    if (pauseWhenHidden) document.addEventListener('visibilitychange', onVisibilityPause);

    /** The page is done with the engine: stop listening and end any instance. */
    const dispose = () => {
        document.removeEventListener('visibilitychange', onHidden);
        window.removeEventListener('pagehide', warmEngine.dispose);
        window.removeEventListener('error', handleWindowError);
        window.removeEventListener('unhandledrejection', handleUnhandledRejection);
        if (pauseWhenHidden) document.removeEventListener('visibilitychange', onVisibilityPause);
        warmEngine.dispose();
        clearBufferedInfoState();
        clearEngineBootTimer();
        if (queuedSearchTimerRef.current !== null) {
            window.clearTimeout(queuedSearchTimerRef.current);
            queuedSearchTimerRef.current = null;
        }
        clearEngineReadyTimer();
    };

    /**
     * Sends one ruling to an idle engine: the position to rule on, `rulejudge`, then the last
     * search's position again, so a `go` sent on its own still searches what it was meant to.
     */
    const sendRuling = (positionCmd: string, waiter: RuleWaiter) => {
        if (!waiter.settle || waiter.instance !== engineRef.current) return;
        ruleWaitersRef.current.push(waiter);
        engineRef.current.postMessage(positionCmd);
        engineRef.current.postMessage(waiter.command);
        if (lastPositionRef.current) engineRef.current.postMessage(lastPositionRef.current);
    };
    /** Sends the rulings asked during a search; call once the engine is idle. */
    const flushQueuedRulings = () => {
        for (const { positionCmd, waiter } of queuedRulingsRef.current.splice(0)) sendRuling(positionCmd, waiter);
    };
    /**
     * The engine's ruling on a position (`position ... moves ...`): its `rulejudge` line, or
     * null when no engine is ready or it does not answer in time.
     */
    const requestRuleJudge = (positionCmd: string, timeoutMs = RULE_JUDGE_TIMEOUT_MS, command = ENGINE_RULE_JUDGE_COMMAND) => new Promise<string | null>((resolve) => {
        const instance = engineRef.current;
        if (!instance || !healthyInstances.current.has(instance) || !positionCmd.startsWith('position ')) {
            resolve(null);
            return;
        }
        const waiter: RuleWaiter = { instance, command, settle: resolve, timer: 0 };
        waiter.timer = window.setTimeout(() => {
            waiter.settle = null;
            resolve(null);
        }, timeoutMs);
        if (!isSearchingRef.current) {
            sendRuling(positionCmd, waiter);
            return;
        }
        queuedRulingsRef.current.push({ positionCmd, waiter });
        // Analysis never ends by itself: pause it for the ruling and run it again, as the
        // hidden-page pause does. Its bestmove is not a result.
        const signature = activeSearchSignatureRef.current;
        if (stopRequestedRef.current || !signature || !/\binfinite\b/.test(signature.split('\n')[1] ?? '')) return;
        if (!pendingSearchRef.current) {
            const [searchPosition, goCmd, tag] = signature.split('\n');
            pendingSearchRef.current = { positionCmd: searchPosition, goCmd, signature, tag: tag || undefined };
            setIsSearchQueued(true);
        }
        discardBestMoveRef.current = true;
        stopSearch();
    });
    /** The network's own reading of a position without a search: `eval`'s "Final evaluation" line, or null. */
    const requestStaticEval = (positionCmd: string) => requestRuleJudge(positionCmd, STATIC_EVAL_TIMEOUT_MS, ENGINE_EVAL_COMMAND);

    return {
        start,
        disable,
        requestRuleJudge,
        requestStaticEval,
        dispose,
        stopSearch,
        getActiveSearchTag,
        queueSearch,
        clearQueuedSearch,
        clearPvLines,
        trimPvLines,
        clearWdl,
        setOption,
        getLatestPvLines,
    };
}
