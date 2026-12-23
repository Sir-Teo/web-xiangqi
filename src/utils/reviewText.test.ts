import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/core';
import { catalogue as vi } from '../i18n/vi';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { catalogue as zhHant } from '../i18n/zh-Hant';
import {
    describeReviewEngineSummary,
    formatReviewEngineSummary,
    formatReviewProgressDetail,
    formatReviewQualityCount,
    formatWinPercentLossLabel,
    type ReviewEngineSummary,
    type ReviewMoveQuality,
} from './review';
import { buildReviewNote } from './reviewArtifacts';
import {
    REVIEW_NOTE_KEYS,
    describeReviewLabel,
    reviewChanceDropText,
    reviewEngineDetailText,
    reviewEngineSummaryText,
    reviewNoteText,
    reviewProgressDetailText,
    reviewQualityCountText,
} from './reviewText';
import { REVIEW_MOVE_LABELS } from './reviewLabels';

const zh = createTranslator(zhHans.messages);
const zhTw = createTranslator(zhHant.messages);
const viT = createTranslator(vi.messages);

const QUALITIES: ReviewMoveQuality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

/** One note per branch of `buildReviewNote`. */
const NOTES = [
    buildReviewNote({ quality: 'best', playedMove: 'h2e2', swing: 0, label: 'only-move' }),
    buildReviewNote({ quality: 'good', playedMove: 'h2e2', swing: 0, label: 'slower-mate' }),
    buildReviewNote({ quality: 'best', playedMove: 'h2e2', swing: 0 }),
    buildReviewNote({ quality: 'good', playedMove: 'h2e2', swing: 25 }),
    buildReviewNote({ quality: 'blunder', playedMove: 'h2e2', bestMove: 'b0c2', swing: 500, retainedDecisiveAdvantage: true }),
    buildReviewNote({ quality: 'blunder', playedMove: 'h2e2', bestMove: 'b0c2', swing: 30_000 }),
    buildReviewNote({ quality: 'mistake', playedMove: 'h2e2', bestMove: 'b0c2', swing: 240 }),
    buildReviewNote({ quality: 'inaccuracy', playedMove: 'h2e2', bestMove: 'b0c2', swing: 90 }),
    buildReviewNote({ quality: 'blunder', playedMove: 'h2e2', swing: 900 }),
    buildReviewNote({ quality: 'mistake', playedMove: 'h2e2', swing: 300, retainedDecisiveAdvantage: true }),
    buildReviewNote({ quality: 'mistake', playedMove: 'h2e2', swing: 240 }),
    buildReviewNote({ quality: 'inaccuracy', playedMove: 'h2e2', swing: 90 }),
];

describe('review notes in the reader’s language', () => {
    it('covers every note the review writes', () => {
        expect(NOTES).toHaveLength(REVIEW_NOTE_KEYS.length);
        expect(new Set(NOTES).size).toBe(NOTES.length);
    });

    it('keeps the English words, with losses in pawns', () => {
        for (const note of NOTES) expect(reviewNoteText(note)).toBe(note.replace(/(\d+)(\+?)cp/, (_, loss, more) => `${(loss / 100).toFixed(1)}${more} pawns`));
    });

    it('translates every note, keeping its figure', () => {
        for (const t of [zh, zhTw, viT]) {
            for (const note of NOTES) {
                const text = reviewNoteText(note, undefined, t);
                expect(text, note).not.toBe(note);
                const figure = note.match(/(\d+)\+?cp/)?.[1];
                if (figure) expect(text, note).toContain((Number(figure) / 100).toFixed(1));
            }
        }
        expect(reviewNoteText('Big miss. The engine move was stronger by 1000+cp.', undefined, zh))
            .toBe('严重漏着。引擎着法强 10.0+ 个兵。');
    });

    it('rewrites an older note that named the move, then translates it', () => {
        expect(reviewNoteText('Small slip. b0c2 was stronger by 45cp.', 'b0c2', zh)).toBe('不是最佳着法。引擎着法强 0.5 个兵。');
    });

    it('shows any other note as written', () => {
        expect(reviewNoteText('A comment of my own.', undefined, zh)).toBe('A comment of my own.');
    });
});

describe('review figures keep their English wording', () => {
    const engines: Array<ReviewEngineSummary | undefined> = [
        undefined,
        { tier: 'high', baseDepth: 10, baseMoveTimeMs: 1500, revisitDepth: 12, revisitMoveTimeMs: 3000 },
        { tier: 'mid', baseDepth: 14, baseMoveTimeMs: 1200 },
        { tier: 'low', baseDepth: 8, baseMoveTimeMs: 0, revisitDepth: 9 },
        { tier: 'low', baseDepth: 14, baseMoveTimeMs: 20_000, reproducible: true, threads: 1, hashMB: 16 },
        { tier: 'low', baseDepth: 14, baseMoveTimeMs: 20_000, reproducible: true, threads: 2, cappedPositions: 2 },
        { tier: 'low', baseDepth: 14, baseMoveTimeMs: 20_000, reproducible: true, cappedPositions: 1, hashMB: 16 },
    ];

    it('describes the engine as `review.ts` does', () => {
        for (const engine of engines) {
            expect(reviewEngineSummaryText(engine)).toBe(formatReviewEngineSummary(engine));
            expect(reviewEngineDetailText(engine)).toBe(describeReviewEngineSummary(engine));
        }
    });

    it('counts grades and positions as `review.ts` does', () => {
        for (const quality of QUALITIES) {
            for (const count of [0, 1, 2, 3.7, -1]) {
                expect(reviewQualityCountText(quality, count)).toBe(formatReviewQualityCount(quality, count));
            }
        }
        for (const [done, total] of [[104, 241], [0, 1], [1, 1], [5, 0], [Number.NaN, 4]]) {
            expect(reviewProgressDetailText(done, total)).toBe(formatReviewProgressDetail(done, total));
        }
        for (const loss of [0, 1.234, 21, 120, Number.NaN]) {
            expect(reviewChanceDropText(loss, 'red')).toBe(formatWinPercentLossLabel(loss, 'red'));
            expect(reviewChanceDropText(loss, 'black')).toBe(formatWinPercentLossLabel(loss, 'black'));
        }
    });

    it('writes them in other languages without English words', () => {
        for (const t of [zh, zhTw]) {
            for (const engine of engines) {
                expect(reviewEngineSummaryText(engine, t)).not.toMatch(/thread|capped|revisit|Previous|low|mid|high/);
                expect(reviewEngineDetailText(engine, t)).not.toMatch(/[A-CE-Za-z]{3,}/);
            }
            expect(reviewProgressDetailText(104, 241, t)).not.toMatch(/position/);
            expect(reviewChanceDropText(21, 'red', t)).not.toMatch(/[A-Za-z]/);
            for (const label of REVIEW_MOVE_LABELS) expect(describeReviewLabel(label, t)).not.toMatch(/[A-Za-z]/);
        }
        expect(reviewQualityCountText('inaccuracy', 3, viT)).toBe('3 nước thiếu chính xác');
    });
});
