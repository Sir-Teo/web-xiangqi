import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsText';

export type GameMode = 'PvP' | 'PvAI-Black' | 'PvAI-Red' | 'AIvAI';

/** "You play Red", in the reader's language. */
export function gameModeLabel(mode: GameMode, t: Translate = englishTranslate): string {
  return t(`gameModeLong.${mode}`);
}

/** "Red vs AI", in the reader's language. */
export function gameModeShortLabel(mode: GameMode, t: Translate = englishTranslate): string {
  return t(`gameMode.${mode}`);
}

/** The sentence under a mode in the new-game dialog, in the reader's language. */
export function gameModeDescription(mode: GameMode, t: Translate = englishTranslate): string {
  return t(`ut.gameMode.${mode}`);
}

const describeMode = (mode: GameMode) => ({
  mode,
  label: gameModeLabel(mode),
  shortLabel: gameModeShortLabel(mode),
  description: gameModeDescription(mode),
});

/** In English; prefer the functions above for text on screen. */
export const GAME_MODES: Array<{ mode: GameMode; label: string; shortLabel: string; description: string }> = [
  describeMode('PvP'),
  describeMode('PvAI-Black'),
  describeMode('PvAI-Red'),
  describeMode('AIvAI'),
];
