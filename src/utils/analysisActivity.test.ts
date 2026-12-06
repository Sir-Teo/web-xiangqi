import { describe, expect, it } from 'vitest';
import {
    describeAnalysisActivity,
    formatAnalysisActivity,
    isAnalysisActivityStalled,
    resolveAnalysisActivity,
    type AnalysisActivityInput,
} from './analysisActivity';

const running: AnalysisActivityInput = {
    engineEnabled: true,
    isReady: true,
    pageVisible: true,
    isSearchQueued: false,
    isSearching: true,
    deepSearchRunning: false,
    reviewRunning: false,
};

describe('resolveAnalysisActivity', () => {
    it('reports a search that is running', () => {
        expect(resolveAnalysisActivity(running)).toBe('searching');
    });

    it('reports an engine with nothing to do', () => {
        expect(resolveAnalysisActivity({ ...running, isSearching: false })).toBe('idle');
    });

    it('prefers the queued search over the one still finishing', () => {
        // A newer position waiting matters more than the old one draining.
        expect(resolveAnalysisActivity({ ...running, isSearchQueued: true })).toBe('queued');
    });

    it('says the engine is off before anything else', () => {
        expect(resolveAnalysisActivity({ ...running, engineEnabled: false, isReady: false })).toBe('analysis-off');
    });

    /** Hiding the tab does not stop a deep search. */
    it('does not call a running deep search paused', () => {
        expect(resolveAnalysisActivity({ ...running, pageVisible: false, deepSearchRunning: true })).toBe('searching');
        expect(isAnalysisActivityStalled(
            resolveAnalysisActivity({ ...running, pageVisible: false, deepSearchRunning: true })
        )).toBe(false);
    });

    /** `visibilitychange` does not stop a review either, so its progress keeps advancing while hidden. */
    it('does not call a running review paused', () => {
        const hiddenReview = { ...running, pageVisible: false, reviewRunning: true };
        expect(resolveAnalysisActivity(hiddenReview)).toBe('searching');
        expect(isAnalysisActivityStalled(resolveAnalysisActivity(hiddenReview))).toBe(false);
        // No `go` is outstanding between two review positions; it must not blink to "Paused".
        expect(resolveAnalysisActivity({ ...hiddenReview, isSearching: false })).toBe('searching');
    });

    it('still says paused when the hidden tab has only live analysis to lose', () => {
        expect(resolveAnalysisActivity({ ...running, pageVisible: false })).toBe('background');
    });

    it('says paused again once the deep search is over', () => {
        expect(resolveAnalysisActivity({
            ...running, pageVisible: false, deepSearchRunning: false, isSearching: false,
        })).toBe('background');
    });

    it('says loading before it says paused', () => {
        expect(resolveAnalysisActivity({ ...running, isReady: false, pageVisible: false })).toBe('loading');
    });

    it('says paused for a backgrounded tab even while a search is still winding down', () => {
        // `isSearching` stays true until the engine answers the `stop` sent on hide.
        expect(resolveAnalysisActivity({ ...running, pageVisible: false })).toBe('background');
        expect(resolveAnalysisActivity({ ...running, pageVisible: false, isSearchQueued: true })).toBe('background');
    });
});

describe('what the user is told', () => {
    it('gives every state a word and a sentence', () => {
        const states = ['analysis-off', 'loading', 'background', 'queued', 'searching', 'idle'] as const;
        for (const state of states) {
            expect(formatAnalysisActivity(state)).toBeTruthy();
            expect(describeAnalysisActivity(state)).toBeTruthy();
        }
    });

    it('explains the pause rather than leaving it to be guessed', () => {
        expect(formatAnalysisActivity('background')).toBe('Paused');
        expect(describeAnalysisActivity('background')).toContain('background');
        expect(describeAnalysisActivity('background')).toContain('resumes');
    });

    it('singles out the one state that will not resolve on its own', () => {
        expect(isAnalysisActivityStalled('background')).toBe(true);
        expect(isAnalysisActivityStalled('queued')).toBe(false);
        expect(isAnalysisActivityStalled('idle')).toBe(false);
        expect(isAnalysisActivityStalled('loading')).toBe(false);
    });
});

describe('the words the states are shown as', () => {
    /** Play mode runs the engine; only the live evaluation is off. */
    it('does not say the engine is off while the engine is playing', () => {
        expect(formatAnalysisActivity('analysis-off')).toBe('Analysis off');
        expect(formatAnalysisActivity('analysis-off')).not.toMatch(/engine/i);
    });

    it('agrees with the hint underneath it, which sends the reader to Analysis', () => {
        expect(describeAnalysisActivity('analysis-off')).toMatch(/Analysis/);
    });

    it('gives every state a word and a sentence', () => {
        for (const activity of ['analysis-off', 'loading', 'background', 'queued', 'searching', 'idle'] as const) {
            expect(formatAnalysisActivity(activity)).toBeTruthy();
            expect(describeAnalysisActivity(activity)).toMatch(/\.$/);
        }
    });
});
