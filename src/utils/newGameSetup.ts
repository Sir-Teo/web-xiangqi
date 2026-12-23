import type { BoardOrientation } from '../components/Board/Board';
import type { WorkspaceMode } from './appUiTypes';
import type { GameMode } from './gameModes';

function isAiGameModeValue(mode: GameMode) {
  return mode !== 'PvP';
}

/**
 * The workspace a newly started game belongs in, or null to leave it alone. AI games
 * take Play; a local game leaves Play only if the app put the reader there.
 */
export function workspaceForNewGame(nextMode: GameMode, previousMode: GameMode): WorkspaceMode | null {
  if (isAiGameModeValue(nextMode)) return 'play';
  return isAiGameModeValue(previousMode) ? 'analysis' : null;
}

/** Red at the bottom, unless a person plays Black; null keeps the board as it is, for two people at it. */
export function orientationForHuman(mode: GameMode): BoardOrientation | null {
  if (mode === 'PvAI-Black' || mode === 'AIvAI') return 'red';
  if (mode === 'PvAI-Red') return 'black';
  return null;
}
