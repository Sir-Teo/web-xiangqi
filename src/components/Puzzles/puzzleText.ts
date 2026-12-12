/**
 * The sentences the puzzle section and runner build from figures, in the reader's language
 * (`messages/<locale>/train.ts`). Each takes the `t` from `useI18n()` and defaults to English.
 */
import type { Locale, MessageKey, Translate } from '../../i18n/core';
import { englishTranslate } from '../../i18n/english';
import type { PuzzleFilter } from '../../utils/puzzles';
import '../../i18n/messages/en/train';

/** 'Dec 11' for a local 'YYYY-MM-DD', in the reader's language ('12月11日'). */
export function formatPuzzleDay(dateKey: string, locale: Locale = 'en'): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

export const PUZZLE_FILTER_KEYS: Record<PuzzleFilter, MessageKey> = {
    all: 'train.puzzle.filter.all',
    mateInOne: 'train.puzzle.filter.mateInOne',
    longerMate: 'train.puzzle.filter.longerMate',
    winMaterial: 'train.puzzle.filter.winMaterial',
    endgame: 'train.puzzle.filter.endgame',
};

const PIECE_KEYS: Record<string, MessageKey> = {
    R: 'train.puzzle.piece.R',
    N: 'train.puzzle.piece.N',
    C: 'train.puzzle.piece.C',
    A: 'train.puzzle.piece.A',
    B: 'train.puzzle.piece.B',
    K: 'train.puzzle.piece.K',
    P: 'train.puzzle.piece.P',
};

const sideText = (side: 'red' | 'black', t: Translate) => t(side === 'red' ? 'side.red' : 'side.black');

const goalText = (mateIn: number | null, t: Translate) =>
    mateIn ? t('train.puzzle.goalMate', { count: mateIn }) : t('train.puzzle.goalMaterial');

/** "Daily puzzle · Dec 11". */
export function puzzleDailyText(dateKey: string, t: Translate = englishTranslate, locale: Locale = 'en'): string {
    return t('train.puzzle.daily', { date: formatPuzzleDay(dateKey, locale) });
}

/** "Red to move · mate in 2 · rated ~1400". */
export function puzzleSummaryText(side: 'red' | 'black', mateIn: number | null, rating: number, t: Translate = englishTranslate): string {
    return t('train.puzzle.summary', { side: sideText(side, t), goal: goalText(mateIn, t), rating });
}

/** "Red to move: mate in 2." */
export function puzzleAskText(side: 'red' | 'black', mateIn: number | null, t: Translate = englishTranslate): string {
    return t('train.puzzle.ask', { side: sideText(side, t), goal: goalText(mateIn, t) });
}

export function puzzleStreakText(days: number, t: Translate = englishTranslate): string {
    if (days === 0) return t('train.puzzle.streakNone');
    return t(days === 1 ? 'train.puzzle.streakOne' : 'train.puzzle.streakMany', { count: days });
}

export function puzzleStreakNowText(days: number, t: Translate = englishTranslate): string {
    return t(days === 1 ? 'train.puzzle.streakNowOne' : 'train.puzzle.streakNowMany', { count: days });
}

/** How a solve went when it was not clean: wrong moves, a hint, or both. */
export function puzzleSlipsText(slips: number, hinted: boolean, t: Translate = englishTranslate): string {
    if (slips <= 0) return hinted ? t('train.puzzle.hintOnly') : t('train.puzzle.solvedClean');
    if (hinted) return t(slips === 1 ? 'train.puzzle.slipsOneHint' : 'train.puzzle.slipsManyHint', { count: slips });
    return t(slips === 1 ? 'train.puzzle.slipsOne' : 'train.puzzle.slipsMany', { count: slips });
}

/** "Hint: move the cannon (C2…)." for a piece letter on the board, either case. */
export function puzzleHintText(piece: string, prefix: string, t: Translate = englishTranslate): string {
    const key = PIECE_KEYS[piece.toUpperCase()];
    return t('train.puzzle.hint', { piece: t(key ?? 'train.puzzle.piece.unknown'), prefix });
}
