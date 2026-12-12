import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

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

const ACTIVITY_KEYS: Record<AnalysisActivity, { label: MessageKey; hint: MessageKey }> = {
    // "Analysis off", not "Engine off": in Play mode the engine is still running.
    'analysis-off': { label: 'ut.activity.off', hint: 'ut.activity.offHint' },
    loading: { label: 'ut.activity.loading', hint: 'ut.activity.loadingHint' },
    background: { label: 'ut.activity.background', hint: 'ut.activity.backgroundHint' },
    queued: { label: 'ut.activity.queued', hint: 'ut.activity.queuedHint' },
    searching: { label: 'ut.activity.searching', hint: 'ut.activity.searchingHint' },
    idle: { label: 'ut.activity.idle', hint: 'ut.activity.idleHint' },
};

/** The short word that goes in a stat card. */
export function formatAnalysisActivity(activity: AnalysisActivity, t: Translate = englishTranslate): string {
    return t(ACTIVITY_KEYS[activity].label);
}

/** The sentence behind the word. */
export function describeAnalysisActivity(activity: AnalysisActivity, t: Translate = englishTranslate): string {
    return t(ACTIVITY_KEYS[activity].hint);
}

/** Whether the state is one the user should be told about rather than left to infer. */
export function isAnalysisActivityStalled(activity: AnalysisActivity): boolean {
    return activity === 'background';
}
