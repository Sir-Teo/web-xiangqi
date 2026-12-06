export type HistoricalGame = {
  id: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  date: string;
  result: 'red' | 'black' | 'draw';
  opening?: string;
  /** Where the moves came from, so the record can be checked. Required. */
  source: string;
  moves: string[];
};

/**
 * Empty until a verified set exists. Each entry needs a `source`; an excerpt's `result`
 * belongs to the full game, not the excerpt; `historicalGames.test.ts` replays every
 * line, since `loadMoves` silently stops at the first illegal move.
 */
export const HISTORICAL_GAMES: HistoricalGame[] = [];
