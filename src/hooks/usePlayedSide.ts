import { useCallback, useEffect, useState } from 'react';
import type React from 'react';
import type { GameMetadata } from '../utils/gameMetadata';
import type { GameMode } from '../utils/gameModes';
import { namesAfterChoice, playedSideOf, readPlayerNames, sideForMode, writePlayerNames, type PlayedSide } from '../utils/playerSide';

/** The side the reader played in the game on the board (`utils/playerSide`), kept with the game. */
export function usePlayedSide({ gameMetadata, setGameMetadata, gameMode, movesPlayed }: {
  gameMetadata: GameMetadata | undefined;
  setGameMetadata: React.Dispatch<React.SetStateAction<GameMetadata | undefined>>;
  gameMode: GameMode;
  movesPlayed: number;
}) {
  const [names, setNames] = useState(readPlayerNames);
  const playedSide = playedSideOf(gameMetadata, gameMode, names);
  // A finished game against the engine becomes a local board for its review, so note the side as it starts.
  const startedAs = movesPlayed > 0 && movesPlayed <= 2 ? sideForMode(gameMode) : null;
  useEffect(() => {
    if (startedAs && startedAs !== 'none') setGameMetadata((metadata) => metadata?.yourSide ? metadata : { ...metadata, yourSide: startedAs });
  }, [setGameMetadata, startedAs]);
  const rememberPlayedSide = useCallback((side: PlayedSide) => {
    const next = namesAfterChoice(readPlayerNames(), gameMetadata, side);
    writePlayerNames(next);
    setNames(next);
    setGameMetadata((metadata) => ({ ...metadata, yourSide: side }));
  }, [gameMetadata, setGameMetadata]);
  return { playedSide, rememberPlayedSide };
}
