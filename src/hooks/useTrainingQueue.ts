import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { MistakeDrillState } from '../utils/appUiTypes';
import type { PuzzleStart } from '../components/Puzzles/puzzleStore';
import type { GameMode } from '../utils/gameModes';
import { useMistakeQueue } from './useMistakeQueue';
import { addMistakes, dueMistakes, gradeMistake, nextDueAt, replaceCard, type MistakeCard, type NewMistake } from '../utils/mistakeQueue';
import type { ClassicEndgame } from '../utils/classicEndgames';
import type { BoardOrientation } from '../components/Board/Board';
import { isDrillSuccess } from '../utils/mistakeDrill';
import type { ReviewKeyMoment } from '../utils/review';
import { isSideTabShown } from '../utils/layoutMode';
import type { I18n } from '../i18n/react';
import type { Translate } from '../i18n/core';
import type { MoveTreeNode } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { ReviewSummary } from '../utils/review';
import type { LayoutMode } from '../utils/layoutMode';

/** Saved mistakes asked in one sitting, at most. */
const PUZZLE_SESSION_SIZE = 10;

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

/**
 * The Train tab's sessions: the saved-mistake queue (fed by finished reviews, asked
 * through the drill banner), puzzles and the classic endgames.
 */
export function useTrainingQueue(deps: TrainingQueueDeps) {
  const { i18n, t, setOrientation, gameMode, setEngineRequested, startEngineAnalysis, setMobileView, leftPanelTab,
    setLeftPanelTab, treeNodes, rootFen, getNodeFen, reviewStatus, reviewSummary, sideTabState, setDrill,
    setPuzzleSession, drill, puzzleSession, handleLoadFen } = deps;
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
  const askPuzzleCard = useCallback((card: MistakeCard, first: boolean) => {
    if (!handleLoadFen(card.fen, 'PvP', undefined, { skipCheckpoint: !first })) return false;
    startEngineAnalysis();
    const moment: ReviewKeyMoment = {
      nodeId: '',
      moveIndex: 0,
      jumpTarget: 0,
      ply: 0,
      side: card.side,
      quality: card.quality === 'blunder' ? 'blunder' : card.quality === 'inaccuracy' ? 'inaccuracy' : 'mistake',
      swing: 0,
      evalBefore: card.evalBefore,
      evalAfter: card.evalBefore,
      bestMove: card.bestMove,
      playedMove: card.playedMove,
      note: card.source || 'A saved mistake',
    };
    setDrill({ moments: [moment], index: 0, attempt: null, verdict: null, found: 0, finished: false, source: 'queue' });
    setMobileView('board');
    return true;
  }, [handleLoadFen, startEngineAnalysis, setMobileView, setDrill]);
  const startPuzzleSession = useCallback(() => {
    const cards = dueMistakes(mistakeCards, Date.now(), PUZZLE_SESSION_SIZE);
    if (cards.length === 0) return;
    if (!askPuzzleCard(cards[0], true)) return;
    setPuzzleSession({ cardIds: cards.map((card) => card.id), index: 0, found: 0 });
  }, [askPuzzleCard, mistakeCards, setPuzzleSession]);
  const nextPuzzleCard = useCallback(() => {
    if (!drill || drill.source !== 'queue' || !puzzleSession) return;
    const verdict = drill.verdict;
    const found = isDrillSuccess(verdict);
    const cardId = puzzleSession.cardIds[puzzleSession.index];
    // A skip, or an ungradable move, leaves the card in place.
    const graded = verdict !== null && verdict.kind !== 'unavailable';
    if (graded) {
      const now = Date.now();
      updateMistakeQueue((cards) => {
        const card = cards.find((entry) => entry.id === cardId);
        return card ? replaceCard(cards, gradeMistake(card, found, now)) : cards;
      });
    }
    const session = { ...puzzleSession, found: puzzleSession.found + (found ? 1 : 0) };
    let index = session.index + 1;
    while (index < session.cardIds.length) {
      const card = mistakeCards.find((entry) => entry.id === session.cardIds[index]);
      if (card && askPuzzleCard(card, false)) {
        setPuzzleSession({ ...session, index });
        return;
      }
      index += 1;
    }
    setPuzzleSession({ ...session, index: session.cardIds.length });
    setDrill({ ...drill, attempt: null, verdict: null, found: session.found, finished: true });
  }, [askPuzzleCard, drill, mistakeCards, puzzleSession, updateMistakeQueue, setDrill, setPuzzleSession]);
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
  const startPuzzle = useCallback((next: PuzzleStart) => {
    if (!handleLoadFen(next.fen, 'PvP', undefined, { skipCheckpoint: puzzle !== null })) return;
    // Loading the position ends any drill; the engine would give the answer away.
    setEngineRequested(false);
    setOrientation(next.side);
    setPuzzle(next);
    setMobileView('board');
  }, [handleLoadFen, puzzle, setEngineRequested, setOrientation, setMobileView]);
  // --- end puzzles ---

  const playClassicEndgame = useCallback((endgame: ClassicEndgame) => {
    if (!handleLoadFen(endgame.fen, 'PvAI-Black', `${endgame.chinese} ${endgame.name}: ${endgame.lesson}`)) return;
    setLeftPanelTab('graph');
    setMobileView('board');
  }, [handleLoadFen, setLeftPanelTab, setMobileView]);
  return { mistakeCards, mistakeSaveFailed, queueClock, dueMistakeCount, nextMistakeDueAt, startPuzzleSession,
    nextPuzzleCard, puzzle, setPuzzle, startPuzzle, playClassicEndgame };
}
