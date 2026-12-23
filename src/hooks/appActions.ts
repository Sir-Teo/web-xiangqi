/** App's board, line and panel commands; bound with useLazyActions, so they load after first paint. */
import type React from 'react';
import '../i18n/messages/en/appDeferred';
import '../i18n/messages/en/appStartup';
import type { BoardArrow, BoardSquare } from '../utils/boardArrows';
import type { HistoricalGame } from '../utils/historicalGames';
import { MAX_STUDY_TREE_NODES } from '../utils/studyLimits';
import type { BoardOrientation } from '../components/Board/Board';
import type { Locale, Translate } from '../i18n/core';
import type { GameMode } from '../utils/gameModes';
import type { WorkspaceMode } from '../utils/appUiTypes';
import type { SavedGame } from '../utils/savedGameFormat';
import { makeReviewLineSignatureFromMoves, rebuildSummaryFromAnnotations, remapReviewSummaryToLine, reviewSideFromStartFen } from '../utils/review';
import type { GameMetadata } from '../utils/gameMetadata';
import type { GameResult, MoveTreeNode, useXiangqi } from './useXiangqi';
import type { Side } from '../utils/xiangqi';
import type { StudyAnalysis } from '../utils/studyAnalysis';
import type { useMistakeDrill } from './useMistakeDrill';
import type { ReviewStatus, useGameReview } from './useGameReview';

type MistakeDrill = ReturnType<typeof useMistakeDrill>;

export interface AppActionsContext {
  setOrientation: React.Dispatch<React.SetStateAction<BoardOrientation>>;
  t: Translate;
  locale: Locale;
  setGameMode: React.Dispatch<React.SetStateAction<GameMode>>;
  setWorkspaceMode: React.Dispatch<React.SetStateAction<WorkspaceMode>>;
  startEngineAnalysis: () => void;
  setMobileView: React.Dispatch<React.SetStateAction<"board" | "analysis">>;
  setAnalysisTab: React.Dispatch<React.SetStateAction<"engine" | "tree" | "review">>;
  setMobileAnalysisTab: React.Dispatch<React.SetStateAction<"engine" | "review" | "moves" | "graph" | "library" | "train">>;
  setLeftPanelTab: React.Dispatch<React.SetStateAction<"graph" | "library" | "train">>;
  openAnalysisPanel: (tab: "tree" | "review" | "engine") => void;
  setUserHighlights: React.Dispatch<React.SetStateAction<BoardSquare[]>>;
  setUserArrows: React.Dispatch<React.SetStateAction<BoardArrow[]>>;
  setLoadedSavedStudy: React.Dispatch<React.SetStateAction<SavedGame | null>>;
  setGraphLoadSweepToken: React.Dispatch<React.SetStateAction<number>>;
  setPaused: React.Dispatch<React.SetStateAction<boolean>>;
  paused: boolean;
  setAiMoveError: React.Dispatch<React.SetStateAction<string | null>>;
  stepPendingRef: React.MutableRefObject<boolean>;
  currentMoveIndex: number;
  currentNodeId: string;
  rootNodeId: string;
  gameMetadata: GameMetadata | undefined;
  setGameMetadata: React.Dispatch<React.SetStateAction<GameMetadata | undefined>>;
  treeNodes: Record<string, MoveTreeNode>;
  activeLineNodeIds: string[];
  rootFen: string;
  gameResult: GameResult;
  setGameResult: React.Dispatch<React.SetStateAction<GameResult>>;
  loadMoves: (moves: string[], startFen?: string, initialPly?: number, rootComment?: string, mainLinePinned?: boolean) => string[];
  sideToMove: Side;
  applyUciMove: (uci: string, evalScore?: number) => boolean;
  drill: MistakeDrill['drill'];
  drillMoment: MistakeDrill['drillMoment'];
  drillParentNodeId: MistakeDrill['drillParentNodeId'];
  setDrill: MistakeDrill['setDrill'];
  focusBoard: () => void;
  setNodeReviewDataBulk: ReturnType<typeof useXiangqi>['setNodeReviewDataBulk'];
  hydrateReview: ReturnType<typeof useGameReview>['hydrateReview'];
  setReviewedLineNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  applyUciLineAtNode: ReturnType<typeof useXiangqi>['applyUciLineAtNode'];
  applyUciMoveAtNode: (parentNodeId: string, uci: string, evalScore?: number) => boolean;
  keepUciLineAtNode: (parentNodeId: string, moves: string[], analysis?: StudyAnalysis) => "kept" | "invalid" | "full" | "line-full";
  getNodeFen: (nodeId: string) => string;
  getNodeMoves: (nodeId: string) => string[];
  currentLineMoves: string[];
  isAiTurn: boolean;
  reviewStatus: ReviewStatus;
  resetReview: () => void;
  applyBestMoveRef: React.MutableRefObject<boolean>;
  isReady: boolean;
  stopSearch: () => void | undefined;
  clearQueuedSearch: () => void;
  stopAnalysis: () => void;
  pause: () => void;
  handleCancelReview: () => void;
  checkpointBeforeReplaceRef: React.MutableRefObject<() => boolean>;
  clearBoardMarkers: () => void;
  analysisForLine: (moves: string[]) => StudyAnalysis | undefined;
  gameOverKey: string | null;
  setDismissedGameOverKey: React.Dispatch<React.SetStateAction<string | null>>;
  showImportNotice: (text: string | null, label?: string) => void;
  moveCommentTarget: string | null;
  handleDeleteNode: (nodeId: string) => void;
  takeBackPlies: 1 | 2;
  canTakeBack: boolean;
  canResign: boolean;
  setNodeRecordedResult: ReturnType<typeof useXiangqi>['setNodeRecordedResult'];
  studyEditorFocusRequestRef: React.MutableRefObject<number>;
  dialogLauncherRef: React.MutableRefObject<HTMLElement | null>;
  setReviewHandoffPending: (pending: boolean) => void;
}

export function handleToggleHighlight(ctx: AppActionsContext, square: BoardSquare) {
  const { setUserHighlights } = ctx;
  setUserHighlights((prev) => {
    const exists = prev.some((item) => item.file === square.file && item.rank === square.rank);
    if (exists) {
      return prev.filter((item) => item.file !== square.file || item.rank !== square.rank);
    }
    return [...prev, square].slice(-12);
  });
}

export function handleAddUserArrow(ctx: AppActionsContext, from: BoardSquare, to: BoardSquare) {
  const { setUserArrows } = ctx;
  setUserArrows((prev) => {
    const isSameArrow = (arrow: BoardArrow) =>
      arrow.from.file === from.file &&
      arrow.from.rank === from.rank &&
      arrow.to.file === to.file &&
      arrow.to.rank === to.rank;
    const exists = prev.some(isSameArrow);
    const withoutExisting = prev.filter((arrow) => !isSameArrow(arrow));
    if (exists) return withoutExisting;
    const nextArrow: BoardArrow = { from, to, color: '#60a5fa', kind: 'user', opacity: 0.72, strokeWidth: 4 };
    return [
      ...withoutExisting,
      nextArrow,
    ].slice(-12);
  });
}

/**
 * Keep this position and play it against the engine. The reader takes the side to move
 * (so the engine does not move first); only the line up to here is kept.
 */
export function playFromHere(ctx: AppActionsContext) {
  const { setOrientation, setGameMode, setWorkspaceMode, setMobileView, setLoadedSavedStudy,
    setGraphLoadSweepToken, setPaused, setAiMoveError, rootNodeId, gameMetadata, setGameMetadata, treeNodes,
    rootFen, loadMoves, sideToMove, currentLineMoves, resetReview, stopAnalysis, handleCancelReview,
    checkpointBeforeReplaceRef } = ctx;
  if (!checkpointBeforeReplaceRef.current()) return;
  stopAnalysis();
  handleCancelReview();
  resetReview();
  setAiMoveError(null);
  setPaused(false);
  setGameMode(sideToMove === 'w' ? 'PvAI-Black' : 'PvAI-Red');
  setOrientation(sideToMove === 'w' ? 'red' : 'black');
  setWorkspaceMode('play');
  setLoadedSavedStudy(null);
  loadMoves(currentLineMoves, rootFen, undefined, treeNodes[rootNodeId]?.comment);
  setGameMetadata(gameMetadata);
  setGraphLoadSweepToken((token) => token + 1);
  setMobileView('board');
}

export function handleKeepPvLine(ctx: AppActionsContext, moves: string[]) {
  const { t, locale, currentNodeId, gameResult, keepUciLineAtNode, isAiTurn, reviewStatus, isReady,
    analysisForLine, showImportNotice } = ctx;
  if (!isReady || gameResult || isAiTurn || reviewStatus === 'running') return;
  const result = keepUciLineAtNode(currentNodeId, moves, analysisForLine(moves));
  showImportNotice(result === 'kept'
    ? t('app.line.kept')
    : result === 'full'
      ? t('app.line.studyFull', { count: MAX_STUDY_TREE_NODES.toLocaleString(locale) })
      : result === 'line-full'
        ? t('app.line.lineFull')
      : t('app.line.illegal'));
}

export function handlePlayBookMove(ctx: AppActionsContext, uci: string) {
  const { setAnalysisTab, setMobileAnalysisTab, gameResult, applyUciMove, isAiTurn, clearBoardMarkers } = ctx;
  if (!uci || gameResult || isAiTurn) return;
  clearBoardMarkers();
  applyUciMove(uci);
  setAnalysisTab('tree');
  setMobileAnalysisTab('moves');
}

export function handlePlayReviewBestMove(ctx: AppActionsContext, nodeId: string, bestMove: string) {
  const { setAnalysisTab, setMobileAnalysisTab, treeNodes, gameResult, applyUciMoveAtNode, clearBoardMarkers } = ctx;
  const parentNodeId = treeNodes[nodeId]?.parentId;
  if (!parentNodeId || !bestMove || gameResult) return;
  clearBoardMarkers();
  const moved = applyUciMoveAtNode(parentNodeId, bestMove);
  if (moved) {
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
  }
}

export function handlePracticeReviewMoment(ctx: AppActionsContext, nodeId: string) {
  const { setOrientation, setGameMode, setWorkspaceMode, setMobileView, setAnalysisTab, setMobileAnalysisTab,
    setLoadedSavedStudy, setGraphLoadSweepToken, setPaused, setAiMoveError, rootNodeId, gameMetadata,
    setGameMetadata, treeNodes, rootFen, setGameResult, loadMoves, getNodeFen, getNodeMoves, resetReview,
    stopAnalysis, handleCancelReview, checkpointBeforeReplaceRef } = ctx;
  const parentNodeId = treeNodes[nodeId]?.parentId;
  if (!parentNodeId) return;
  const practiceMoves = getNodeMoves(parentNodeId);
  const practiceSide = getNodeFen(parentNodeId).trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';

  if (!checkpointBeforeReplaceRef.current()) return;
  stopAnalysis();
  handleCancelReview();
  resetReview();
  setGameResult(null);
  setAiMoveError(null);
  setPaused(false);
  setGameMode(practiceSide === 'w' ? 'PvAI-Black' : 'PvAI-Red');
  setOrientation(practiceSide === 'w' ? 'red' : 'black');
  setWorkspaceMode('play');
  setLoadedSavedStudy(null);
  loadMoves(practiceMoves, rootFen, undefined, treeNodes[rootNodeId]?.comment);
  setGameMetadata(gameMetadata);
  setAnalysisTab('tree');
  setMobileAnalysisTab('moves');
  setGraphLoadSweepToken((token) => token + 1);
  setMobileView('board');
}

export function handleTakeBack(ctx: AppActionsContext) {
  const { setAiMoveError, stepPendingRef, currentMoveIndex, activeLineNodeIds, applyBestMoveRef, stopSearch,
    clearQueuedSearch, handleDeleteNode, takeBackPlies, canTakeBack } = ctx;
  if (!canTakeBack) return;
  const cutNodeId = activeLineNodeIds[currentMoveIndex - takeBackPlies + 1];
  if (!cutNodeId) return;
  applyBestMoveRef.current = false;
  clearQueuedSearch();
  stopSearch();
  stepPendingRef.current = false;
  setAiMoveError(null);
  handleDeleteNode(cutNodeId);
}

/** The reader gives up a game against the computer: recorded as the engine's win. */
export function handleResign(ctx: AppActionsContext) {
  const { canResign, isAiTurn, sideToMove, applyBestMoveRef, clearQueuedSearch, stopSearch, stepPendingRef,
    setGameResult, setNodeRecordedResult, currentNodeId, setGameMetadata } = ctx;
  if (!canResign) return;
  applyBestMoveRef.current = false;
  clearQueuedSearch();
  stopSearch();
  stepPendingRef.current = false;
  const result = (sideToMove === 'w') === isAiTurn ? 'red-wins' : 'black-wins';
  setGameResult(result);
  setNodeRecordedResult(currentNodeId, result);
  setGameMetadata(metadata => ({ ...metadata, termination: 'resignation' }));
}

export function openMoveCommentEditor(ctx: AppActionsContext) {
  const { openAnalysisPanel, paused, isAiTurn, pause, moveCommentTarget, studyEditorFocusRequestRef,
    dialogLauncherRef } = ctx;
  if (!moveCommentTarget) return;
  const request = ++studyEditorFocusRequestRef.current;
  const source = dialogLauncherRef.current ?? document.activeElement;
  // Stop can still return a bestmove, so pause first.
  if (isAiTurn && !paused) pause();
  openAnalysisPanel('tree');
  window.setTimeout(() => {
    if (request !== studyEditorFocusRequestRef.current
      || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const input = document.getElementById('move-comment-input');
    const active = document.activeElement;
    if (active !== document.body && active !== source && active !== input) return;
    input?.focus();
    if (input && input === document.activeElement) input.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, 0);
}

export function handleLoadHistoricalGame(ctx: AppActionsContext, game: HistoricalGame) {
  const { setGameMode, setWorkspaceMode, setMobileView, setAnalysisTab, setMobileAnalysisTab, setLeftPanelTab,
    setLoadedSavedStudy, setGraphLoadSweepToken, setAiMoveError, loadMoves, resetReview, stopAnalysis,
    handleCancelReview, checkpointBeforeReplaceRef } = ctx;
  if (!checkpointBeforeReplaceRef.current()) return;
  stopAnalysis();
  handleCancelReview();
  resetReview();
  setAiMoveError(null);
  setGameMode('PvP');
  setWorkspaceMode('analysis');
  setLeftPanelTab('graph');
  setAnalysisTab('tree');
  setLoadedSavedStudy(null);
  loadMoves(game.moves);
  setMobileView('analysis');
  setMobileAnalysisTab('moves');
  setGraphLoadSweepToken((token) => token + 1);
}

export function dismissGameOverForReview(ctx: AppActionsContext) {
  const { startEngineAnalysis, setMobileView, setAnalysisTab, setMobileAnalysisTab, gameOverKey,
    setDismissedGameOverKey, setReviewHandoffPending } = ctx;
  if (gameOverKey) {
    setDismissedGameOverKey(gameOverKey);
  }
  startEngineAnalysis();
  setAnalysisTab('review');
  setMobileView('analysis');
  setMobileAnalysisTab('review');
  setReviewHandoffPending(true);
}

export function handlePlayPvMove(ctx: AppActionsContext, uci: string | undefined): void {
  const { gameResult, clearBoardMarkers, applyUciMove, setAnalysisTab, setMobileAnalysisTab } = ctx;
  if (!uci || gameResult) return;
  clearBoardMarkers();
  applyUciMove(uci);
  setAnalysisTab('tree');
  setMobileAnalysisTab('moves');
}

/**
 * Play an engine line up to the chosen move. The panel stays, since the next line to
 * click is the one reported for the new position.
 */
export function handlePlayPvLine(ctx: AppActionsContext, moves: string[], count: number): void {
  const { gameResult, isAiTurn, clearBoardMarkers, applyUciLineAtNode, currentNodeId } = ctx;
  if (gameResult || isAiTurn || count <= 0) return;
  clearBoardMarkers();
  applyUciLineAtNode(currentNodeId, moves.slice(0, count));
}

/** A saved game's review, put back on the line it was loaded as. */
export function showSavedReview(ctx: AppActionsContext, game: SavedGame, loadedNodeIds: string[]): void {
  const { setNodeReviewDataBulk, hydrateReview, setReviewedLineNodeIds } = ctx;
  if (!game.review) return;
  setNodeReviewDataBulk(
    game.review.annotations
      .map((annotation) => {
        const nodeId = loadedNodeIds[annotation.moveIndex];
        if (!nodeId) return null;
        return {
          nodeId,
          evalScore: annotation.evalScore,
          evalScoreKind: annotation.evalScoreKind,
          bestMove: annotation.bestMove,
          bestLine: annotation.bestLine,
          quality: annotation.quality,
          swing: annotation.swing,
          winPercentLoss: annotation.winPercentLoss,
          reviewNote: annotation.reviewNote,
          reviewLabel: annotation.reviewLabel,
        };
      })
      .filter((annotation): annotation is NonNullable<typeof annotation> => Boolean(annotation))
  );
  // Rebuilt from annotations, so summaries saved under an older scoring stay comparable.
  hydrateReview(remapReviewSummaryToLine({
    ...rebuildSummaryFromAnnotations(game.review.annotations, game.review.summary, reviewSideFromStartFen(game.startFen)),
    lineSignature: makeReviewLineSignatureFromMoves(game.moves),
  }, loadedNodeIds));
  setReviewedLineNodeIds(loadedNodeIds.slice(0, game.moves.length));
}

export function showDrillAnswer(ctx: AppActionsContext, event: React.MouseEvent<HTMLButtonElement>): void {
  const { t, drill, drillMoment, drillParentNodeId, applyUciMoveAtNode, showImportNotice, setDrill, clearBoardMarkers, focusBoard } = ctx;
  if (!drill || !drillMoment?.bestMove || !drillParentNodeId) return;
  if (!applyUciMoveAtNode(drillParentNodeId, drillMoment.bestMove)) {
    showImportNotice(t('app.drill.answerUnavailable'), t('app.drill.answerUnavailableDetail'));
    const button = event.currentTarget;
    requestAnimationFrame(() => {
      if (button === document.activeElement) button.scrollIntoView({ block: 'nearest' });
    });
    return;
  }
  // Batch the verdict with the move so the attempt effect does not grade the answer.
  setDrill({ ...drill, verdict: { kind: 'shown' } });
  clearBoardMarkers();
  focusBoard();
}
