/** Display text shared by the library components, in the reader's language. */
import { createTranslator, type Locale, type MessageKey, type Translate } from '../../i18n/core';
import type { SavedGame } from '../../utils/savedGameFormat';
import type { HistoricalGame } from '../../utils/historicalGames';
import { formatReviewEngineMoveTime, type ReviewEngineSummary } from '../../utils/review';
import '../../i18n/messages/en/library';
import '../../i18n/messages/en/libraryStartup';

export const englishTranslate: Translate = createTranslator({});

/** English keeps the host's own date format; other languages format dates in that language. */
export function dateLocaleFor(locale: Locale): string | undefined {
  return locale === 'en' ? undefined : locale;
}

export function countText(t: Translate, count: number, one: MessageKey, many: MessageKey): string {
  return t(count === 1 ? one : many, { count });
}

export function gameCountText(count: number, t: Translate = englishTranslate): string {
  return countText(t, count, 'library.gameCountOne', 'library.gameCountMany');
}

/** A saved game's `result` may be missing, so there is an explicit "No result". */
export function resultText(result: HistoricalGame['result'] | SavedGame['result'], t: Translate = englishTranslate): string {
  if (result === 'red') return t('library.resultRed');
  if (result === 'black') return t('library.resultBlack');
  if (result === 'draw') return t('library.resultDraw');
  if (result === 'ongoing') return t('library.resultOngoing');
  return t('library.resultNone');
}

/** Review counts are whole and never negative, as in `formatReviewCount`. */
export function reviewCountText(count: number, one: MessageKey, many: MessageKey, t: Translate = englishTranslate): string {
  return countText(t, Math.max(0, Math.trunc(count)), one, many);
}

const TIER_KEYS: Record<string, MessageKey> = {
  low: 'library.engineTierLow',
  mid: 'library.engineTierMid',
  high: 'library.engineTierHigh',
};

function engineParts(engine: ReviewEngineSummary, t: Translate) {
  const time = (ms: number) => Number.isFinite(ms) && ms > 0 ? formatReviewEngineMoveTime(ms) : t('library.unknownTime');
  return {
    tier: Object.hasOwn(TIER_KEYS, engine.tier) ? t(TIER_KEYS[engine.tier]) : String(engine.tier),
    depth: engine.baseDepth,
    time: time(engine.baseMoveTimeMs),
    revisitDepth: engine.revisitDepth ?? '',
    revisitTime: time(engine.revisitMoveTimeMs ?? 0),
  };
}

/** `formatReviewEngineSummary` in the reader's language. */
export function reviewEngineText(engine: ReviewEngineSummary | undefined, t: Translate = englishTranslate): string {
  if (!engine) return t('library.enginePrevious');
  return t(typeof engine.revisitDepth === 'number' ? 'library.engineShortRevisit' : 'library.engineShort', engineParts(engine, t));
}

/** `describeReviewEngineSummary` in the reader's language. */
export function reviewEngineDetail(engine: ReviewEngineSummary | undefined, t: Translate = englishTranslate): string {
  if (!engine) return t('library.engineUnavailable');
  return t(typeof engine.revisitDepth === 'number' ? 'library.engineDetailRevisit' : 'library.engineDetail', engineParts(engine, t));
}
