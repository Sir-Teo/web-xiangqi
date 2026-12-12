import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { REVIEW_LABEL_THRESHOLDS, type ReviewMoveLabel, type ReviewStanding } from './reviewLabels';
import type { ReviewWhy, ReviewWhyId, ReviewWhyPiece } from './reviewWhy';
import {
    clampWinPercentLoss,
    formatReviewEngineMoveTime,
    formatReviewNoteForDisplay,
    type ReviewEngineSummary,
    type ReviewMoveQuality,
    type ReviewSide,
} from './review';
import '../i18n/messages/en/review';

/**
 * The words for review labels, reasons, notes and figures, in the reader's language. Only
 * the review panel needs them, so they load with it rather than with the app. Every helper
 * takes the `t` from `useI18n()` and defaults to English. See docs/grading.md.
 */

/** A `{param}` template per reason, in `messages/<locale>/review.ts`. */
export const REVIEW_WHY_TEMPLATES: Record<ReviewWhyId, MessageKey> = {
    'misses-mate': 'review.why.missesMate',
    'allows-mate': 'review.why.allowsMate',
    'loses-piece': 'review.why.losesPiece',
    'drops-standing': 'review.why.dropsStanding',
    'gives-up-chances': 'review.why.givesUpChances',
};

export const REVIEW_WHY_PIECE_WORDS: Record<ReviewWhyPiece, MessageKey> = {
    r: 'review.why.piece.r',
    n: 'review.why.piece.n',
    c: 'review.why.piece.c',
    a: 'review.why.piece.a',
    b: 'review.why.piece.b',
    p: 'review.why.piece.p',
};

export const REVIEW_WHY_STANDING_WORDS: Record<ReviewStanding, MessageKey> = {
    winning: 'review.why.standing.winning',
    better: 'review.why.standing.better',
    level: 'review.why.standing.level',
    worse: 'review.why.standing.worse',
    losing: 'review.why.standing.losing',
};

/** The sentence, with moves written by `formatMove` (the engine's move from the position before). */
export function renderReviewWhy(
    why: ReviewWhy,
    formatMove: (uci: string) => string = (uci) => uci,
    t: Translate = englishTranslate,
): string {
    const { params } = why;
    return t(REVIEW_WHY_TEMPLATES[why.id], {
        best: formatMove(params.best),
        ...(typeof params.mate === 'number' ? { mate: params.mate } : {}),
        ...(params.piece ? { piece: t(REVIEW_WHY_PIECE_WORDS[params.piece]) } : {}),
        ...(params.from ? { from: t(REVIEW_WHY_STANDING_WORDS[params.from]) } : {}),
        ...(params.to ? { to: t(REVIEW_WHY_STANDING_WORDS[params.to]) } : {}),
        ...(typeof params.points === 'number' ? { points: params.points } : {}),
    });
}

export function describeReviewLabel(label: ReviewMoveLabel, t: Translate = englishTranslate): string {
    switch (label) {
        case 'only-move':
            return t('review.labelInfo.onlyMove', { gap: REVIEW_LABEL_THRESHOLDS.onlyMoveGap });
        case 'missed-win':
            return t('review.labelInfo.missedWin', { winning: REVIEW_LABEL_THRESHOLDS.winning });
        case 'slower-mate':
            return t('review.labelInfo.slowerMate');
    }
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

/** `formatReviewProgressDetail` in the reader's language: "N of M positions"; null without a total. */
export function reviewProgressDetailText(completed: number, total: number, t: Translate = englishTranslate): string | null {
    if (!Number.isFinite(total) || total <= 0) return null;
    const cap = Math.floor(total);
    const done = Math.min(cap, Math.max(0, Math.floor(Number.isFinite(completed) ? completed : 0)));
    return t(cap === 1 ? 'review.positionsOne' : 'review.positionsMany', { done, total: cap });
}

/** `formatWinPercentLossLabel` in the reader's language. */
export function reviewChanceDropText(loss: number, side: ReviewSide, t: Translate = englishTranslate): string {
    const normalized = clampWinPercentLoss(loss);
    const precision = normalized < 10 ? 1 : 0;
    return t('review.chanceDrop', {
        side: t(side === 'red' ? 'side.red' : 'side.black'),
        points: Number(normalized.toFixed(precision)),
    });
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
