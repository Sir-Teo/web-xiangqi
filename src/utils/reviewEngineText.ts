import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import type { ReviewEngineSummary } from './review';
import '../i18n/messages/en/reviewStartup';
import { engineTier, engineTime } from './reviewSummaryText';

/**
 * The engine line of a review summary, for the panels that show it.
 */

/** `formatReviewEngineSummary` in the reader's language. */
export function reviewEngineSummaryText(engine: ReviewEngineSummary | undefined, t: Translate = englishTranslate): string {
    if (!engine) return t('review.engine.previous');
    if (engine.reproducible) {
        const threads = engine.threads ?? 1;
        return [
            t(threads === 1 ? 'review.engine.depthThreadOne' : 'review.engine.depthThreadMany', { depth: engine.baseDepth, threads }),
            ...(engine.cappedPositions ? [t('review.engine.capped', { count: engine.cappedPositions })] : []),
        ].join(' · ');
    }
    return [
        t('review.engine.tierShort', { tier: engineTier(engine, t), depth: engine.baseDepth, time: engineTime(engine.baseMoveTimeMs, t) }),
        ...(typeof engine.revisitDepth === 'number'
            ? [t('review.engine.revisitShort', { depth: engine.revisitDepth, time: engineTime(engine.revisitMoveTimeMs ?? 0, t) })]
            : []),
    ].join(' · ');
}
