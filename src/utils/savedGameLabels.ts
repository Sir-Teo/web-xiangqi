import type { SavedGame } from './gameLibrary';
import type { HistoricalGame } from './historicalGames';

/** A saved game's `result` may be missing, so there is an explicit "No result". */
export function resultLabel(result: HistoricalGame['result'] | SavedGame['result']): string {
    if (result === 'red') return 'Red wins';
    if (result === 'black') return 'Black wins';
    if (result === 'draw') return 'Draw';
    if (result === 'ongoing') return 'Ongoing';
    return 'No result';
}
