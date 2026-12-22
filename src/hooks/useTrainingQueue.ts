import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { trainingActionsModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import type { MistakeDrillState } from '../utils/appUiTypes';
import type { PuzzleStart } from '../components/Puzzles/puzzleStore';
import type { TodayProgress } from '../utils/today';
import type { OpeningStart } from '../components/Openings/repertoireStore';
import type { GameMode } from '../utils/gameModes';
import { useMistakeQueue } from './useMistakeQueue';
import { dueMistakes, nextDueAt, type MistakeCard } from '../utils/mistakeQueue';
import type { PlayedSide } from '../utils/playerSide';
import type { BoardOrientation } from '../components/Board/Board';
import { isSideTabShown } from '../utils/layoutMode';
import type { I18n } from '../i18n/react';
import type { Translate } from '../i18n/core';
import type { GameOnBoard, MoveTreeNode } from './useXiangqi';
import type { RecoveryHold } from './useAutoSaveRecovery';
import type { SavedGame } from '../utils/savedGameFormat';
import type { WorkspaceMode } from '../utils/appUiTypes';
import type { ReviewStatus } from './useGameReview';
import type { ReviewSummary } from '../utils/review';
import type { LayoutMode } from '../utils/layoutMode';

/** The reader's game, waiting while an exercise has the board; `leaveExercise` puts it back. */
export interface ParkedGame {
  game: GameOnBoard;
  gameMode: GameMode;
  workspaceMode: WorkspaceMode;
  orientation: BoardOrientation;
  engineRequested: boolean;
  mobileView: "board" | "analysis";
  loadedSavedStudy: SavedGame | null;
  reviewSummary: ReviewSummary | null;
  reviewedLineNodeIds: string[];
  dismissedGameOverKey: string | null;
  clock: unknown;
  /** The exercise is a whole game (a classic endgame), so the way back needs its own button. */
  asGame: boolean;
}

/** What a runner beside the board is asking: a puzzle or a line of the repertoire. */
export type ExerciseStart = PuzzleStart | OpeningStart;

export interface TrainingQueueDeps {
  /** What to put back after an exercise, and how. */
  parking: Omit<ParkedGame, 'game' | 'clock' | 'asGame' | 'gameMode' | 'reviewSummary'> & {
    captureGame: () => GameOnBoard;
    restoreGame: (game: GameOnBoard) => void;
    recoveryHoldRef: React.MutableRefObject<RecoveryHold>;
    /** Applies everything but the moves themselves. */
    applyParked: (parked: ParkedGame) => void;
  };
  gameIdentity: object;
  /** The side the reader played, null until known (`usePlayedSide`). */
  playedSide: PlayedSide | null;
  rememberPlayedSide: (side: PlayedSide) => void;
  i18n: I18n;
  t: Translate;
  setOrientation: React.Dispatch<React.SetStateAction<BoardOrientation>>;
  gameMode: GameMode;
  setEngineRequested: React.Dispatch<React.SetStateAction<boolean>>;
  startEngineAnalysis: () => void;
  setMobileView: React.Dispatch<React.SetStateAction<"board" | "analysis">>;
  leftPanelTab: "graph" | "library" | "train";
  setLeftPanelTab: React.Dispatch<React.SetStateAction<"graph" | "library" | "train">>;
  treeNodes: Record<string, MoveTreeNode>;
  rootFen: string;
  getNodeFen: (nodeId: string) => string;
  reviewStatus: ReviewStatus;
  reviewSummary: ReviewSummary | null;
  sideTabState: { layout: LayoutMode; mobileView: "board" | "analysis"; selectedTab: "engine" | "review" | "moves" | "graph" | "library" | "train"; leftPanelOpen: boolean; rightPanelOpen: boolean; };
  setDrill: React.Dispatch<React.SetStateAction<MistakeDrillState | null>>;
  setPuzzleSession: React.Dispatch<React.SetStateAction<{ cardIds: string[]; index: number; found: number; } | null>>;
  drill: MistakeDrillState | null;
  puzzleSession: { cardIds: string[]; index: number; found: number; } | null;
  handleLoadFen: (fen: string, nextGameMode?: GameMode, note?: string, options?: { skipCheckpoint?: boolean; }) => boolean;
}

/** What the handlers in `trainingActions.ts` read: the deps plus the queue and puzzle state. */
export interface TrainingQueueContext extends TrainingQueueDeps {
  mistakeCards: MistakeCard[];
  updateMistakeQueue: ReturnType<typeof useMistakeQueue>['update'];
  puzzle: ExerciseStart | null;
  setPuzzle: React.Dispatch<React.SetStateAction<ExerciseStart | null>>;
  parkedRef: React.MutableRefObject<ParkedGame | null>;
  setParked: React.Dispatch<React.SetStateAction<ParkedGame | null>>;
  /** Set while an exercise puts its own position on the board. */
  exerciseLoadRef: React.MutableRefObject<boolean>;
  /** The bound action, so a step of today's practice can start the next with fresh state. */
  runToday: (progress?: TodayProgress) => void;
}

/**
 * The Train tab's sessions: the saved-mistake queue (fed by finished reviews, asked
 * through the drill banner), puzzles and the classic endgames.
 */
export function useTrainingQueue(deps: TrainingQueueDeps) {
  const { playedSide, rememberPlayedSide, leftPanelTab, rootFen, reviewStatus, sideTabState,
    setDrill, setPuzzleSession, drill, puzzleSession } = deps;
  /**
   * Saved mistakes (utils/mistakeQueue): fed by finished reviews, drawn by the Train tab,
   * asked through the drill banner from the root.
   */
  const { cards: mistakeCards, saveFailed: mistakeSaveFailed, update: updateMistakeQueue } = useMistakeQueue();
  const trainVisible = leftPanelTab === 'train' && isSideTabShown('train', sideTabState);
  const [queueClock, setQueueClock] = useState(() => Date.now());
  useEffect(() => {
    if (!trainVisible) return;
    setQueueClock(Date.now());
    const timer = window.setInterval(() => setQueueClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [trainVisible]);
  const dueMistakeCount = useMemo(() => dueMistakes(mistakeCards, queueClock).length, [mistakeCards, queueClock]);
  const nextMistakeDueAt = useMemo(() => nextDueAt(mistakeCards), [mistakeCards]);
  // A queue drill ends when another position is loaded.
  useEffect(() => {
    if (drill?.source !== 'queue' || drill.finished || !puzzleSession) return;
    const cardId = puzzleSession.cardIds[puzzleSession.index];
    const card = mistakeCards.find((entry) => entry.id === cardId);
    if (!card || card.fen.split(' ').slice(0, 2).join(' ') !== rootFen.split(' ').slice(0, 2).join(' ')) {
      setDrill(null);
      setPuzzleSession(null);
    }
  }, [drill, mistakeCards, puzzleSession, rootFen, setDrill, setPuzzleSession]);
  // --- Puzzles (components/Puzzles): the Train tab opens one; PuzzleRunner drives the board. ---
  const [puzzle, setPuzzle] = useState<ExerciseStart | null>(null);
  // --- end puzzles ---
  const [parked, setParked] = useState<ParkedGame | null>(null);
  const parkedRef = useRef<ParkedGame | null>(null);
  const exerciseLoadRef = useRef(false);
  const { recoveryHoldRef } = deps.parking;
  // Another game replaced the exercise: the waiting one went to the recovery drafts.
  useLayoutEffect(() => {
    if (exerciseLoadRef.current) { exerciseLoadRef.current = false; return; }
    if (!parkedRef.current) return;
    parkedRef.current = null;
    recoveryHoldRef.current.held = null;
    setParked(null);
  }, [deps.gameIdentity, recoveryHoldRef]);

  const { startPuzzleSession, nextPuzzleCard, discardPuzzleCard, startPuzzle, playClassicEndgame, leaveExercise, fileMistakes, runToday } = useLazyActions(trainingActionsModule,
    (): TrainingQueueContext => ({ ...deps, mistakeCards, updateMistakeQueue, puzzle, setPuzzle, parkedRef, setParked, exerciseLoadRef, runToday }));
  const previousReviewStatusRef = useRef(reviewStatus);
  useEffect(() => {
    const previous = previousReviewStatusRef.current;
    previousReviewStatusRef.current = reviewStatus;
    // Only a review that just ran adds cards by itself; reopening a saved one does not.
    if (previous === 'running' && reviewStatus === 'done' && playedSide) fileMistakes(playedSide);
  }, [fileMistakes, playedSide, reviewStatus]);
  /** The reader's answer to "Which side did you play?". */
  const choosePlayedSide = useCallback((side: PlayedSide) => {
    rememberPlayedSide(side);
    if (reviewStatus === 'done') fileMistakes(side);
  }, [fileMistakes, rememberPlayedSide, reviewStatus]);
  return { mistakeCards, mistakeSaveFailed, queueClock, dueMistakeCount, nextMistakeDueAt, startPuzzleSession,
    nextPuzzleCard, discardPuzzleCard, puzzle, setPuzzle, startPuzzle, playClassicEndgame, parked, leaveExercise, choosePlayedSide, runToday };
}
