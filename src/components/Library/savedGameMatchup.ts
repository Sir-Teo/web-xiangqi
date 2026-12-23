import type { Translate } from '../../i18n/core';
import type { SavedGame } from '../../utils/gameLibrary';
import { aiStrengthLabel } from '../../utils/aiOpponent';
import { englishTranslate } from './libraryText';
import '../../i18n/messages/en/library';
import '../../i18n/messages/en/utilsTextStartup';

/** An imported name can run to 256 characters; the card's details line has the whole of it. */
const MAX_TITLE_NAME = 40;
const shortName = (name: string) => name.length > MAX_TITLE_NAME ? `${name.slice(0, MAX_TITLE_NAME)}…` : name;

/** "You (Red) vs Pikafish, Easy" for a game against the computer. */
export function savedComputerGame(game: SavedGame, t: Translate = englishTranslate): string | undefined {
  if (game.gameMode !== 'PvAI-Black' && game.gameMode !== 'PvAI-Red') return undefined;
  // The mode names the computer's side.
  const side = t(game.gameMode === 'PvAI-Black' ? 'library.sideRed' : 'library.sideBlack');
  return game.aiLevel
    ? t('library.matchupLevel', { side, level: aiStrengthLabel(game.aiLevel, t) })
    : t('library.matchup', { side });
}

/** Who played, for a game without a name of its own: the recorded players, else you and the computer. */
export function savedGameMatchup(game: SavedGame, t: Translate = englishTranslate): string | undefined {
  const { redPlayer, blackPlayer } = game.metadata ?? {};
  if (redPlayer && blackPlayer) return `${shortName(redPlayer)} ${t('library.vs')} ${shortName(blackPlayer)}`;
  return savedComputerGame(game, t);
}
