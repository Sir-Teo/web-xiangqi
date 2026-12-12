import type { PvLine } from './useEngine';
import type { SelectorStore } from '../utils/selectorStore';
import { readEvalDisplay, readLiveAnalysis, sameEvalDisplay, type EvalDisplay, type EvalDisplayContext, type LiveAnalysisInputs, type LiveAnalysisReading } from '../utils/liveAnalysis';
import { useStoreSelector } from './useStoreSelector';

/** The engine's line store and the search the board is showing. */
export interface LiveAnalysisSource extends LiveAnalysisInputs {
    lines: SelectorStore<PvLine[]>;
}

/**
 * Subscribes a view to the engine's lines. The view re-renders only when what `select`
 * returns changes (by `equal`), so a deeper search that moves nothing on screen costs nothing.
 */
export function useLiveAnalysis<V>(source: LiveAnalysisSource, select: (reading: LiveAnalysisReading) => V, equal?: (left: V, right: V) => boolean): V {
    return useStoreSelector(source.lines, (lines) => select(readLiveAnalysis(lines, source)), equal);
}

/** The reading at this moment, for event handlers and saves that do not render it. */
export function peekLiveAnalysis(source: LiveAnalysisSource): LiveAnalysisReading {
    return readLiveAnalysis(source.lines.getSnapshot(), source);
}

/** The fields of `EvalDisplay` a view shows; it re-renders only when one of them changes. */
export function useEvalDisplay<K extends keyof EvalDisplay>(live: LiveAnalysisSource, context: EvalDisplayContext, keys: readonly K[]): Pick<EvalDisplay, K> {
    return useLiveAnalysis(live, (reading) => {
        const display = readEvalDisplay(reading, context);
        const picked = {} as Pick<EvalDisplay, K>;
        for (const key of keys) picked[key] = display[key];
        return picked;
    }, sameEvalDisplay);
}
