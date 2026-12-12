import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { formatReviewEngineMoveTime, formatReviewNoteForDisplay, type ReviewEngineSummary, type ReviewMoveQuality } from './review';
import '../i18n/messages/en/reviewStartup';

/**
 * The words for a finished review that show outside the review panel: the move-quality counts and
 * the review engine in the bottom bar, and the key-moment notes on the move tree's chips. They load
 * with the app; the rest of the review text waits for the review panel (reviewText.ts re-exports these).
 */

const QUALITY_COUNT_KEYS: Record<ReviewMoveQuality, [MessageKey, MessageKey]> = {
    best: ['review.bestOne', 'review.bestMany'],
    good: ['review.goodOne', 'review.goodMany'],
    inaccuracy: ['review.inaccuracyOne', 'review.inaccuracyMany'],
    mistake: ['review.mistakeOne', 'review.mistakeMany'],
    blunder: ['review.blunderOne', 'review.blunderMany'],
};

/** `formatReviewQualityCount` in the reader's language: "1 mistake", "3 inaccuracies". */
export function reviewQualityCountText(quality: ReviewMoveQuality, count: number, t: Translate = englishTranslate): string {
    const normalized = Math.max(0, Math.trunc(count));
    const [one, many] = QUALITY_COUNT_KEYS[quality];
    return t(normalized === 1 ? one : many, { count: normalized });
}

const TIER_KEYS: Record<string, MessageKey> = {
    low: 'review.engine.tierLow',
    mid: 'review.engine.tierMid',
    high: 'review.engine.tierHigh',
};

function engineTime(ms: number, t: Translate): string {
    return Number.isFinite(ms) && ms > 0 ? formatReviewEngineMoveTime(ms) : t('review.engine.unknownTime');
}

function engineTier(engine: ReviewEngineSummary, t: Translate): string {
    return Object.hasOwn(TIER_KEYS, engine.tier) ? t(TIER_KEYS[engine.tier]) : String(engine.tier);
}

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

/** `describeReviewEngineSummary` in the reader's language. */
export function reviewEngineDetailText(engine: ReviewEngineSummary | undefined, t: Translate = englishTranslate): string {
    if (!engine) return t('review.engine.unavailable');
    if (engine.reproducible) {
        const params = { depth: engine.baseDepth, threads: engine.threads ?? 1, hash: engine.hashMB ?? '' };
        const detail = t(engine.hashMB ? 'review.engine.detailFixedTable' : 'review.engine.detailFixed', params);
        const capped = engine.cappedPositions;
        if (!capped) return detail;
        return t(capped === 1 ? 'review.engine.detailCappedOne' : 'review.engine.detailCappedMany', {
            detail, count: capped, time: engineTime(engine.baseMoveTimeMs, t),
        });
    }
    const params = {
        tier: engineTier(engine, t),
        depth: engine.baseDepth,
        time: engineTime(engine.baseMoveTimeMs, t),
        revisitDepth: engine.revisitDepth ?? '',
        revisitTime: engineTime(engine.revisitMoveTimeMs ?? 0, t),
    };
    return t(typeof engine.revisitDepth === 'number' ? 'review.engine.detailTierRevisit' : 'review.engine.detailTier', params);
}

/**
 * Every note `buildReviewNote` writes, by key. Notes are stored in English with the review
 * (and in PGN comments), so they are matched against these templates to be shown in the
 * reader's language.
 */
export const REVIEW_NOTE_KEYS = [
    'review.note.onlyMove',
    'review.note.slowerMate',
    'review.note.best',
    'review.note.good',
    'review.note.stillWinningLine',
    'review.note.blunderBetter',
    'review.note.mistakeBetter',
    'review.note.inaccuracyBetter',
    'review.note.blunderSwing',
    'review.note.stillWinningDrop',
    'review.note.mistakeDrop',
    'review.note.slip',
] as const satisfies readonly MessageKey[];

let notePatterns: Array<{ key: MessageKey; pattern: RegExp }> | null = null;

function reviewNotePatterns() {
    notePatterns ??= REVIEW_NOTE_KEYS.map((key) => {
        const [before, after = ''] = englishTranslate(key).split('{loss}');
        const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hasLoss = englishTranslate(key).includes('{loss}');
        return { key, pattern: new RegExp(`^${escape(before)}${hasLoss ? '(\\S+?)' : ''}${escape(after)}$`) };
    });
    return notePatterns;
}

/**
 * A key moment's note in the reader's language: older note shapes are rewritten first
 * (`formatReviewNoteForDisplay`), then a note written by `buildReviewNote` is translated.
 * Any other note (one typed or imported) is shown as it is.
 */
export function reviewNoteText(note: string, bestMove?: string, t: Translate = englishTranslate): string {
    const display = formatReviewNoteForDisplay(note, bestMove);
    for (const { key, pattern } of reviewNotePatterns()) {
        const match = pattern.exec(display);
        if (match) return t(key, match[1] === undefined ? undefined : { loss: match[1] });
    }
    return display;
}
