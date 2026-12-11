import { createTranslator, type MessageKey, type Translate } from '../i18n/core';

const englishTranslate: Translate = createTranslator({});

/**
 * What the analysis engine is doing right now, shared by the graph State card, the
 * engine Search card and the status line so they never disagree.
 */
export type AnalysisActivity =
    | 'analysis-off'
    | 'loading'
    | 'background'
    | 'queued'
    | 'searching'
    | 'idle';

export interface AnalysisActivityInput {
    /** Live analysis is on (false in Play mode, where the engine still plays). */
    engineEnabled: boolean;
    /** The worker has answered `readyok`. */
    isReady: boolean;
    /** `document.hidden` is false. */
    pageVisible: boolean;
    /** A search is waiting on the debounce or on the running one to finish. */
    isSearchQueued: boolean;
    /** A `go` is outstanding. */
    isSearching: boolean;
    /** A deep/infinite search is running; it keeps going while the tab is hidden. */
    deepSearchRunning: boolean;
    /** A Game Review pass is running; it also keeps going while the tab is hidden. */
    reviewRunning: boolean;
}

/**
 * Ordered most decisive first. `background` outranks `searching` because `isSearching`
 * stays true until `bestmove` arrives after `stop`; deep searches and reviews are not
 * stopped when hidden, so they still report `searching`.
 */
export function resolveAnalysisActivity(input: AnalysisActivityInput): AnalysisActivity {
    if (!input.engineEnabled) return 'analysis-off';
    if (!input.isReady) return 'loading';
    if (!input.pageVisible) return input.deepSearchRunning || input.reviewRunning ? 'searching' : 'background';
    if (input.isSearchQueued) return 'queued';
    if (input.isSearching) return 'searching';
    return 'idle';
}

const ACTIVITY_LABELS: Record<AnalysisActivity, MessageKey> = {
    // "Analysis off", not "Engine off": in Play mode the engine is still running.
    'analysis-off': 'panels.activity.analysisOff',
    loading: 'panels.activity.loading',
    background: 'panels.activity.background',
    queued: 'panels.activity.queued',
    searching: 'panels.activity.searching',
    idle: 'panels.activity.idle',
};

/** The short word that goes in a stat card. */
export function formatAnalysisActivity(activity: AnalysisActivity, t: Translate = englishTranslate): string {
    return t(ACTIVITY_LABELS[activity]);
}

const ACTIVITY_HINTS: Record<AnalysisActivity, MessageKey> = {
    'analysis-off': 'panels.activity.analysisOffHint',
    loading: 'panels.activity.loadingHint',
    background: 'panels.activity.backgroundHint',
    queued: 'panels.activity.queuedHint',
    searching: 'panels.activity.searchingHint',
    idle: 'panels.activity.idleHint',
};

/** The sentence behind the word. */
export function describeAnalysisActivity(activity: AnalysisActivity, t: Translate = englishTranslate): string {
    return t(ACTIVITY_HINTS[activity]);
}

/** Whether the state is one the user should be told about rather than left to infer. */
export function isAnalysisActivityStalled(activity: AnalysisActivity): boolean {
    return activity === 'background';
}
