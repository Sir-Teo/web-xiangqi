import { describe, expect, it } from 'vitest';
import { createTranslator } from '../../i18n/core';
import { catalogue as zhHans } from '../../i18n/zh-Hans';
import { resultLabel } from '../../utils/savedGameLabels';
import { describeReviewEngineSummary, formatReviewCount, formatReviewEngineSummary, type ReviewEngineSummary } from '../../utils/review';
import { dateLocaleFor, resultText, reviewCountText, reviewEngineDetail, reviewEngineText } from './libraryText';

const ENGINES: (ReviewEngineSummary | undefined)[] = [
  undefined,
  { tier: 'mid', baseDepth: 14, baseMoveTimeMs: 300 },
  { tier: 'high', baseDepth: 16, baseMoveTimeMs: 1500, revisitDepth: 20, revisitMoveTimeMs: 4000 },
  { tier: 'low', baseDepth: 10, baseMoveTimeMs: 0, revisitDepth: 12 },
];

describe('library text', () => {
  it('matches the English the utils produce', () => {
    for (const result of ['red', 'black', 'draw', 'ongoing', undefined] as const) {
      expect(resultText(result)).toBe(resultLabel(result));
    }
    for (const count of [0, 1, 2, 1.7, -3]) {
      expect(reviewCountText(count, 'library.blundersOne', 'library.blundersMany')).toBe(formatReviewCount(count, 'blunder'));
      expect(reviewCountText(count, 'library.inaccuraciesOne', 'library.inaccuraciesMany')).toBe(formatReviewCount(count, 'inaccuracy', 'inaccuracies'));
    }
    for (const engine of ENGINES) {
      expect(reviewEngineText(engine)).toBe(formatReviewEngineSummary(engine));
      expect(reviewEngineDetail(engine)).toBe(describeReviewEngineSummary(engine));
    }
  });

  it('speaks the reader’s language', () => {
    const t = createTranslator(zhHans.messages);
    expect(resultText('red', t)).toBe('红胜');
    expect(reviewEngineText(ENGINES[2], t)).toBe('高档 · D16/1.5s · 复查 D20/4s');
    expect(reviewCountText(2, 'library.mistakesOne', 'library.mistakesMany', t)).toBe('错着 2');
  });

  it('keeps the host date format in English only', () => {
    expect(dateLocaleFor('en')).toBeUndefined();
    expect(dateLocaleFor('vi')).toBe('vi');
  });
});
