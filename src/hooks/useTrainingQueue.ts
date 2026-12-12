import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { trainingActionsModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import type { MistakeDrillState } from '../utils/appUiTypes';
import type { PuzzleStart } from '../components/Puzzles/puzzleStore';
import type { GameMode } from '../utils/gameModes';
import { useMistakeQueue } from './useMistakeQueue';
import { addMistakes, dueMistakes, nextDueAt, type MistakeCard, type NewMistake } from '../utils/mistakeQueue';
import type { BoardOrientation } from '../components/Board/Board';
import { isSideTabShown } from '../utils/layoutMode';
import type { I18n } from '../i18n/react';
import type { Translate } from '../i18n/core';
import type { MoveTreeNode } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { ReviewSummary } from '../utils/review';
import type { LayoutMode } from '../utils/layoutMode';

export interface TrainingQueueDeps {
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
  puzzle: PuzzleStart | null;
  setPuzzle: React.Dispatch<React.SetStateAction<PuzzleStart | null>>;
}

/**
 * The Train tab's sessions: the saved-mistake queue (fed by finished reviews, asked
 * through the drill banner), puzzles and the classic endgames.
 */
export function useTrainingQueue(deps: TrainingQueueDeps) {
  const { i18n, t, gameMode, leftPanelTab, treeNodes, rootFen, getNodeFen, reviewStatus, reviewSummary, sideTabState,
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
  const previousReviewStatusRef = useRef(reviewStatus);
  useEffect(() => {
    const previous = previousReviewStatusRef.current;
    previousReviewStatusRef.current = reviewStatus;
    // Only a review that just ran adds cards; reopening a saved one does not.
    if (previous !== 'running' || reviewStatus !== 'done' || !reviewSummary || gameMode === 'AIvAI') return;
    const humanSide = gameMode === 'PvAI-Black' ? 'red' : gameMode === 'PvAI-Red' ? 'black' : null;
    const reviewedOn = new Date(reviewSummary.reviewedAt).toLocaleDateString(i18n.locale === 'en' ? undefined : i18n.locale, { day: 'numeric', month: 'short' });
    const mistakes: NewMistake[] = [];
    for (const moment of reviewSummary.keyMoments) {
      if (moment.quality === 'inaccuracy' || !moment.bestMove) continue;
      if (humanSide && moment.side !== humanSide) continue;
      const parentId = treeNodes[moment.nodeId]?.parentId;
      if (!parentId) continue;
      mistakes.push({
        fen: getNodeFen(parentId),
        side: moment.side,
        bestMove: moment.bestMove,
        playedMove: moment.playedMove,
        quality: moment.quality,
        evalBefore: moment.evalBefore,
        source: t('train.source', { date: reviewedOn, move: Math.ceil(moment.ply / 2) }),
      });
    }
    if (mistakes.length > 0) updateMistakeQueue((cards) => addMistakes(cards, mistakes, Date.now()));
  }, [gameMode, getNodeFen, i18n.locale, reviewStatus, reviewSummary, t, treeNodes, updateMistakeQueue]);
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
  const [puzzle, setPuzzle] = useState<PuzzleStart | null>(null);
  // --- end puzzles ---

  const { startPuzzleSession, nextPuzzleCard, startPuzzle, playClassicEndgame } = useLazyActions(trainingActionsModule,
    () => ({ ...deps, mistakeCards, updateMistakeQueue, puzzle, setPuzzle }));
  return { mistakeCards, mistakeSaveFailed, queueClock, dueMistakeCount, nextMistakeDueAt, startPuzzleSession,
    nextPuzzleCard, puzzle, setPuzzle, startPuzzle, playClassicEndgame };
}
