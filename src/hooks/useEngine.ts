import { createSelectorStore } from '../utils/selectorStore';
import { createEngineTelemetryStore, type EngineTelemetryStore } from '../utils/engineTelemetryStore';
import type { EvaluationScoreKind } from '../utils/engineEvalReading';
import type { ScoreBound } from '../utils/engineScore';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { EngineRuntimeVariant } from '../utils/analysisProfile';
import type { EngineAssetProgress } from '../utils/engineAssetProgress';
import type { EngineSession, EngineSessionHost } from '../utils/engineSession';
import { engineSessionModule } from '../utils/lazyModules';

export type PvLine = {
    depth: string;
    score: number;
    scoreStr: string;
    moves: string[];
    multipv?: number;
    searchTag: string | null;
    /** The engine reported this score as a bound, not a value. */
    bounded?: boolean;
    /** Direction in the engine's side-to-move perspective, if reported unambiguously. */
    bound?: ScoreBound;
    /** Win/draw/loss per mille for the side to move, when UCI_ShowWDL is on. */
    wdl?: WdlStats;
    /** Reported with this PV, independent of later search-wide telemetry. */
    effort?: EngineSearchEffort;
};

export type WdlStats = { win: number; draw: number; loss: number };

export type EngineSearchStats = {
    depth?: number;
    seldepth?: number;
    nodes?: number;
    nps?: number;
    hashfull?: number;
    timeMs?: number;
};

export type EngineSearchEffort = Pick<EngineSearchStats, 'nodes' | 'timeMs' | 'seldepth'>;

export interface EngineInitOptions {
    enabled?: boolean;
    variant?: EngineRuntimeVariant;
    allowSIMD?: boolean;
    threads?: number;
    hashMB?: number;
    captureInfoLines?: boolean;
    onBestMove?: (uci: string, score: number, searchTag: string | null, pvLines: PvLine[], hasEvaluation: boolean, hasExactEvaluation: boolean, scoreKind?: EvaluationScoreKind) => void;
    onWorkerError?: (message: string) => void;
    /** The engine answers with the small network until the full one has downloaded; a stable setter. */
    onQuickNetwork?: (value: boolean) => void;
    restartToken?: number;
}

const NO_LINES: PvLine[] = [];

/**
 * The engine as React sees it: its state, the stores its output streams into, and the
 * commands App sends. The protocol itself (`utils/engineSession.ts`) loads the first time the
 * engine is enabled; until then every command is a no-op, as it would be with no engine.
 * Lines and search telemetry go to external stores, so only the views that show them
 * re-render as they stream in.
 */
export function useEngine(options: EngineInitOptions = {}) {
    const [isReady, setIsReady] = useState(false);
    // A fast replacement can become ready within the same React batch that
    // marked its predecessor unready. Session identity must still change.
    const [readySessionId, setReadySessionId] = useState(0);
    const [engineName, setEngineName] = useState<string | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    const [variant, setVariant] = useState<string>('unknown');
    const telemetryRef = useRef<EngineTelemetryStore | null>(null);
    if (!telemetryRef.current) telemetryRef.current = createEngineTelemetryStore();
    const [recommendations] = useState(() => createSelectorStore<PvLine[]>([]));
    const [isSearchQueued, setIsSearchQueued] = useState(false);
    /** Download progress of the engine weights; null before the first byte and once ready. */
    const [assetProgress, setAssetProgress] = useState<EngineAssetProgress | null>(null);
    const enabled = options.enabled ?? true;
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;
    const onBestMoveRef = useRef(options.onBestMove);
    const onWorkerErrorRef = useRef(options.onWorkerError);
    const onQuickNetworkRef = useRef(options.onQuickNetwork);
    const captureInfoLinesRef = useRef(options.captureInfoLines ?? false);
    const sessionRef = useRef<EngineSession | null>(null);

    useEffect(() => {
        onBestMoveRef.current = options.onBestMove;
    }, [options.onBestMove]);

    useEffect(() => {
        onWorkerErrorRef.current = options.onWorkerError;
    }, [options.onWorkerError]);

    useEffect(() => {
        captureInfoLinesRef.current = options.captureInfoLines ?? false;
    }, [options.captureInfoLines]);

    const { variant: runtimeVariant, allowSIMD, threads, hashMB, restartToken } = options;
    useEffect(() => {
        if (!enabled) {
            if (sessionRef.current) {
                sessionRef.current.disable();
                return;
            }
            // No session has run yet: report the state of an engine that is off.
            setIsReady(false);
            setIsSearching(false);
            setVariant('disabled');
            telemetryRef.current!.setOutput([]);
            recommendations.set(NO_LINES);
            setAssetProgress(null);
            telemetryRef.current!.setStats(null);
            return;
        }
        let live = true;
        let stop: (() => void) | null = null;
        const begin = ({ createEngineSession }: typeof import('../utils/engineSession')) => {
            if (!live) return;
            if (!sessionRef.current) {
                const host: EngineSessionHost = {
                    setIsReady, setReadySessionId, setEngineName, setIsSearching, setVariant, setIsSearchQueued, setAssetProgress,
                    setQuickNetwork: (value) => onQuickNetworkRef.current?.(value),
                    recommendations,
                    telemetry: telemetryRef.current!,
                    isEnabled: () => enabledRef.current,
                    captureInfoLines: () => captureInfoLinesRef.current,
                    onBestMove: (...args) => onBestMoveRef.current?.(...args),
                    onWorkerError: (message) => onWorkerErrorRef.current?.(message),
                };
                sessionRef.current = createEngineSession(host);
            }
            stop = sessionRef.current.start({ variant: runtimeVariant, allowSIMD, threads, hashMB, restartToken });
        };
        const loaded = engineSessionModule.get();
        if (loaded) begin(loaded);
        else {
            // Still loading: the engine is not ready yet, as while its script downloads.
            setIsSearching(false);
            engineSessionModule.load().then(begin, () => {
                if (live) onWorkerErrorRef.current?.('[boot-error] The engine code could not be loaded.');
            });
        }
        return () => {
            live = false;
            stop?.();
        };
    }, [enabled, runtimeVariant, allowSIMD, threads, hashMB, restartToken, recommendations]);

    useEffect(() => () => {
        sessionRef.current?.dispose();
        sessionRef.current = null;
    }, []);

    const stopSearch = useCallback(() => sessionRef.current?.stopSearch(), []);
    /**
     * Tag of the running search, or null. A ref so callers' effects can tell whether the
     * running search is theirs to stop.
     */
    const getActiveSearchTag = useCallback(() => sessionRef.current?.getActiveSearchTag() ?? null, []);
    const queueSearch = useCallback((positionCmd: string, goCmd: string, debounceMs = 0, tag?: string) => {
        sessionRef.current?.queueSearch(positionCmd, goCmd, debounceMs, tag);
    }, []);
    const clearQueuedSearch = useCallback(() => {
        if (sessionRef.current) sessionRef.current.clearQueuedSearch();
        else setIsSearchQueued(false);
    }, []);
    const clearPvLines = useCallback(() => {
        if (sessionRef.current) sessionRef.current.clearPvLines();
        else {
            recommendations.set(NO_LINES);
            telemetryRef.current!.setStats(null);
        }
    }, [recommendations]);
    const trimPvLines = useCallback((maxLines = 1) => {
        if (sessionRef.current) sessionRef.current.trimPvLines(maxLines);
        else {
            recommendations.set(NO_LINES);
            telemetryRef.current!.setStats(null);
        }
    }, [recommendations]);
    const clearWdl = useCallback(() => sessionRef.current?.clearWdl(), []);
    const setOption = useCallback((name: string, value?: string | number | boolean) => sessionRef.current?.setOption(name, value), []);
    const getLatestPvLines = useCallback(() => sessionRef.current?.getLatestPvLines() ?? NO_LINES, []);
    /** The engine's ruling on a position (`EngineSession.requestRuleJudge`); null with no engine. */
    const requestRuleJudge = useCallback(
        (positionCmd: string) => sessionRef.current?.requestRuleJudge(positionCmd) ?? Promise.resolve(null), []);
    const requestStaticEval = useCallback(
        (positionCmd: string) => sessionRef.current?.requestStaticEval(positionCmd) ?? Promise.resolve(null), []);

    return {
        isReady,
        readySessionId,
        engineName,
        isSearching,
        isSearchQueued,
        variant,
        stopSearch,
        getActiveSearchTag,
        queueSearch,
        clearQueuedSearch,
        clearPvLines,
        trimPvLines,
        clearWdl,
        setOption,
        telemetry: telemetryRef.current,
        recommendations,
        getLatestPvLines,
        requestRuleJudge,
        requestStaticEval,
        assetProgress,
    };
}
