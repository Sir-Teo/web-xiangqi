import { describe, expect, it } from 'vitest';
import { createTranslator } from '../../i18n/core';
import { catalogue as vi } from '../../i18n/vi';
import { catalogue as zhHans } from '../../i18n/zh-Hans';
import { catalogue as zhHant } from '../../i18n/zh-Hant';
import {
    formatPuzzleDay,
    puzzleAskText,
    puzzleDailyText,
    puzzleHintText,
    puzzleSlipsText,
    puzzleStreakNowText,
    puzzleStreakText,
    puzzleSummaryText,
} from './puzzleText';

const zh = createTranslator(zhHans.messages);
const zhTw = createTranslator(zhHant.messages);
const viT = createTranslator(vi.messages);

describe('puzzle text in English', () => {
    it('reads as the browser suite expects', () => {
        expect(puzzleDailyText('2026-12-11')).toBe('Daily puzzle · Dec 11');
        expect(puzzleSummaryText('red', 2, 1400)).toBe('Red to move · mate in 2 · rated ~1400');
        expect(puzzleSummaryText('black', null, 1250)).toBe('Black to move · win material · rated ~1250');
        expect(puzzleAskText('black', 1)).toBe('Black to move: mate in 1.');
        expect(puzzleStreakText(0)).toBe('No streak yet');
        expect(puzzleStreakText(1)).toBe('Streak: 1 day');
        expect(puzzleStreakText(3)).toBe('Streak: 3 days');
        expect(puzzleStreakNowText(3)).toBe('Daily streak: 3 days.');
        expect(puzzleSlipsText(1, false)).toBe('1 wrong move.');
        expect(puzzleSlipsText(2, true)).toBe('2 wrong moves, with a hint.');
        expect(puzzleSlipsText(0, true)).toBe('with a hint.');
        expect(puzzleHintText('c', 'C2')).toBe('Hint: move the cannon (C2…).');
        expect(puzzleHintText('', 'C2')).toBe('Hint: move the piece (C2…).');
    });
});

describe('puzzle text in other languages', () => {
    it('writes the daily date in the reader’s language', () => {
        expect(formatPuzzleDay('2026-12-11', 'zh-Hans')).toBe('12月11日');
        expect(puzzleDailyText('2026-12-11', zh, 'zh-Hans')).toBe('每日一题 · 12月11日');
        expect(puzzleDailyText('2026-12-11', zhTw, 'zh-Hant')).toBe('每日一題 · 12月11日');
    });

    it('builds every sentence without English words', () => {
        for (const t of [zh, zhTw]) {
            const texts = [
                puzzleSummaryText('red', 2, 1400, t), puzzleSummaryText('black', null, 1250, t), puzzleAskText('black', 1, t),
                puzzleStreakText(0, t), puzzleStreakText(3, t), puzzleStreakNowText(1, t),
                puzzleSlipsText(1, false, t), puzzleSlipsText(2, true, t), puzzleSlipsText(0, true, t), puzzleHintText('R', '车二', t),
            ];
            for (const text of texts) expect(text).not.toMatch(/[A-Za-z]/);
        }
        expect(puzzleSummaryText('red', 2, 1400, zh)).toBe('红方先走 · 2 步杀 · 难度约 1400');
        expect(puzzleHintText('n', 'N2', viT)).toBe('Gợi ý: đi quân Mã (N2…).');
        expect(puzzleAskText('red', null, viT)).toBe('Đỏ đi: ăn quân.');
    });
});
