import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { EngineNoticeState, EngineHashFeedback } from '../utils/appUiTypes';
import { candidateGoCommand, makeCandidateTag, parseCandidateTag, type CandidateSearch } from '../utils/candidateSearch';
import type { BoardState, Side } from '../utils/xiangqi';
import { makeAnalysisTag, makeHintTag, makeThreatTag } from '../utils/engineTags';
import { passMoveFen } from '../utils/threatPosition';
import { formatLineInStyle } from '../utils/xiangqiNotation';
import type { ReviewController } from '../utils/reviewController';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { DeepSearchMode } from '../utils/preferences';
import type { GameResult } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { LiveAnalysisPolicy, SearchBudget } from '../utils/analysisProfile';

const HINT_GO_CMD = 'go depth 14 movetime 900';

export interface EngineToolsDeps {
  t: Translate;
  notationStyle: XiangqiNotationStyle;
  deepSearchMode: DeepSearchMode;
  setAnalysisTab: React.Dispatch<React.SetStateAction<"tree" | "review" | "engine">>;
  setMobileView: React.Dispatch<React.SetStateAction<"analysis" | "board">>;
  setMobileAnalysisTab: React.Dispatch<React.SetStateAction<"review" | "engine" | "moves" | "graph" | "library" | "train">>;
  isPageVisible: boolean;
  engineRestartToken: number;
  deepDiveActive: boolean;
  setDeepDiveActive: (next: boolean) => void;
  threatActive: boolean;
  setThreatActive: React.Dispatch<React.SetStateAction<boolean>>;
  candidatePickerOpen: boolean;
  setCandidatePickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCandidateSearch: React.Dispatch<React.SetStateAction<CandidateSearch | null>>;
  candidateSearch: CandidateSearch | null;
  candidateRunRef: React.MutableRefObject<number>;
  candidateActiveKeyRef: React.MutableRefObject<string>;
  candidateRequestKeyRef: React.MutableRefObject<string>;
  candidateButtonRef: React.RefObject<HTMLButtonElement>;
  setHintMove: React.Dispatch<React.SetStateAction<string | null>>;
  hintMove: string | null;
  hintPending: boolean;
  setHintPending: React.Dispatch<React.SetStateAction<boolean>>;
  setHintUnavailable: React.Dispatch<React.SetStateAction<boolean>>;
  hintUnavailable: boolean;
  setEngineSafetyBootLevel: React.Dispatch<React.SetStateAction<number>>;
  setEngineNotice: React.Dispatch<React.SetStateAction<EngineNoticeState>>;
  paused: boolean;
  board: BoardState;
  currentNodeId: string;
  currentFen: string;
  gameResult: GameResult;
  sideToMove: Side;
  currentPositionCommand: string;
  engineEnabled: boolean;
  aiPlayActive: boolean;
  isAiTurn: boolean;
  reviewStatus: ReviewStatus;
  applyBestMoveRef: React.MutableRefObject<boolean>;
  analysisStageRef: React.MutableRefObject<"idle" | "primary-pending" | "primary-complete" | "deepen-pending" | "deep-pending" | "deep-complete" | "settled">;
  activeAnalysisRequestRef: React.MutableRefObject<string>;
  currentMultiPvRef: React.MutableRefObject<number>;
  currentShowWdlRef: React.MutableRefObject<boolean>;
  reviewControllerRef: React.MutableRefObject<ReviewController>;
  engineRecoveryTimestampsRef: React.MutableRefObject<number[]>;
  restartEngine: () => void;
  liveAnalysisPolicy: LiveAnalysisPolicy;
  analysisRequestKey: string;
  candidateActive: boolean;
  retainCandidateInBackground: boolean;
  clearAnalysisDeepenTimer: () => void;
  engineBootKey: string;
  isReady: boolean;
  readySessionId: number;
  isSearching: boolean;
  isSearchQueued: boolean;
  stopSearch: () => void | undefined;
  getActiveSearchTag: () => string | null;
  queueSearch: (positionCmd: string, goCmd: string, debounceMs?: number, tag?: string) => void;
  clearQueuedSearch: () => void;
  clearPvLines: () => void;
  clearWdl: () => void | undefined;
  setOption: (name: string, value?: string | number | boolean) => void | undefined;
  deepDiveBudget: SearchBudget;
}

/**
 * The engine's on-demand tools: deep dive, the opponent's threat, candidate comparison,
 * the play-mode hint, clearing the hash and restarting the engine.
 */
export function useEngineTools(deps: EngineToolsDeps) {
  const { t, notationStyle, deepSearchMode, setAnalysisTab, setMobileView, setMobileAnalysisTab, isPageVisible,
    engineRestartToken, deepDiveActive, setDeepDiveActive, threatActive, setThreatActive, candidatePickerOpen,
    setCandidatePickerOpen, setCandidateSearch, candidateSearch, candidateRunRef, candidateActiveKeyRef,
    candidateRequestKeyRef, candidateButtonRef, setHintMove, hintMove, hintPending, setHintPending,
    setHintUnavailable, hintUnavailable, setEngineSafetyBootLevel, setEngineNotice, paused, board, currentNodeId,
    currentFen, gameResult, sideToMove, currentPositionCommand, engineEnabled, aiPlayActive, isAiTurn, reviewStatus,
    applyBestMoveRef, analysisStageRef, activeAnalysisRequestRef, currentMultiPvRef, currentShowWdlRef,
    reviewControllerRef, engineRecoveryTimestampsRef, restartEngine, liveAnalysisPolicy, analysisRequestKey,
    candidateActive, retainCandidateInBackground, clearAnalysisDeepenTimer, engineBootKey, isReady, readySessionId,
    isSearching, isSearchQueued, stopSearch, getActiveSearchTag, queueSearch, clearQueuedSearch, clearPvLines,
    clearWdl, setOption, deepDiveBudget } = deps;
  const [engineHashFeedback, setEngineHashFeedback] = useState<EngineHashFeedback>(null);
  const clearedHashTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (clearedHashTimerRef.current !== null) window.clearTimeout(clearedHashTimerRef.current);
  }, []);
  /**
   * Search this position as deep as a bounded wait allows. Shares the live searches' queue
   * and tag, so changing position cancels it.
   */
  // Deep dive and threat are mutually exclusive (see `canShowThreat`): otherwise stopping
  // the threat would queue a primary search over the deep one.
  const canDeepDive = isReady && engineEnabled && !isAiTurn
    && reviewStatus !== 'running' && !threatActive && (!candidatePickerOpen || candidateActive);
  /**
   * Pass the move and let the engine answer: what is the threat? Unavailable in check
   * (`passMoveFen` refuses). Bare `position fen`: no move reaches this position, so there
   * is no repetition history to send.
   */
  const threatFen = useMemo(() => passMoveFen(currentFen), [currentFen]);
  // A background tab cancels searches, so hide the threat card rather than leave it on
  // "Searching…".
  const canShowThreat = isReady && engineEnabled && !isAiTurn && isPageVisible
    && reviewStatus !== 'running' && !deepDiveActive && !candidatePickerOpen && Boolean(threatFen);
  const stopThreat = useCallback(() => {
    // Live analysis restarts only from `idle`; without this the eval bar and candidates
    // stay blank after a threat. Kept outside the state updater (dev runs updaters twice).
    analysisStageRef.current = 'idle';
    setThreatActive(false);
  }, [analysisStageRef, setThreatActive]);
  const runThreatSearch = useCallback(() => {
    if (!canShowThreat || !threatFen) return;
    analysisStageRef.current = 'settled';
    setThreatActive(true);
    queueSearch(
      `position fen ${threatFen}`,
      liveAnalysisPolicy.primary.goCmd,
      0,
      makeThreatTag(analysisRequestKey),
    );
  }, [analysisRequestKey, canShowThreat, liveAnalysisPolicy.primary.goCmd, queueSearch, threatFen, analysisStageRef, setThreatActive]);
  // Session identity too: a fast restart can skip the isReady=false render.
  useEffect(() => {
    setThreatActive(false);
  }, [analysisRequestKey, engineBootKey, readySessionId, setThreatActive]);
  // Anything that takes the engine away also ends the threat, which lets live analysis
  // restart.
  useEffect(() => {
    if (threatActive && !canShowThreat) stopThreat();
  }, [canShowThreat, stopThreat, threatActive]);
  const canCompareCandidates = isReady && engineEnabled && !isAiTurn && !gameResult && isPageVisible
    && reviewStatus !== 'running' && !deepDiveActive && !threatActive;
  const candidateBudgetLabel = t('app.budget.upTo', { seconds: liveAnalysisPolicy.primary.moveTimeMs / 1000, depth: liveAnalysisPolicy.primary.depth });
  const leaveCandidateSearch = useCallback(() => {
    if (!candidateActiveKeyRef.current) return;
    candidateActiveKeyRef.current = '';
    setCandidateSearch(null);
    setDeepDiveActive(false);
    analysisStageRef.current = 'idle';
    activeAnalysisRequestRef.current = '';
    clearAnalysisDeepenTimer();
    clearQueuedSearch();
    clearPvLines();
    if (parseCandidateTag(getActiveSearchTag())) stopSearch();
  }, [clearAnalysisDeepenTimer, clearPvLines, clearQueuedSearch, getActiveSearchTag, setDeepDiveActive, stopSearch, activeAnalysisRequestRef, analysisStageRef, candidateActiveKeyRef, setCandidateSearch]);
  const closeCandidatePicker = useCallback(() => {
    leaveCandidateSearch();
    setCandidatePickerOpen(false);
    candidateButtonRef.current?.focus({ preventScroll: true });
  }, [leaveCandidateSearch, candidateButtonRef, setCandidatePickerOpen]);
  const openCandidatePicker = useCallback(() => {
    if (!canCompareCandidates) return;
    setAnalysisTab('engine');
    setMobileAnalysisTab('engine');
    setMobileView('analysis');
    setCandidatePickerOpen(true);
  }, [canCompareCandidates, setAnalysisTab, setMobileAnalysisTab, setMobileView, setCandidatePickerOpen]);
  const compareCandidateMoves = useCallback((moves: string[], deep = false) => {
    if (!canCompareCandidates) return;
    const go = deep ? deepSearchMode === 'infinite' ? 'go infinite' : deepDiveBudget.goCmd : liveAnalysisPolicy.primary.goCmd;
    const goCmd = candidateGoCommand(go, moves, board, sideToMove);
    if (!goCmd) return;
    const key = `${analysisRequestKey}::candidates:${moves.join(',')}::run:${++candidateRunRef.current}`;
    candidateActiveKeyRef.current = key;
    candidateRequestKeyRef.current = analysisRequestKey;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'settled';
    applyBestMoveRef.current = false;
    clearAnalysisDeepenTimer();
    clearPvLines();
    clearWdl();
    setDeepDiveActive(deep);
    const budgetLabel = deep
      ? deepSearchMode === 'infinite' ? t('app.budget.untilStopped') : t('app.budget.upTo', { seconds: deepDiveBudget.moveTimeMs / 1000, depth: deepDiveBudget.depth })
      : candidateBudgetLabel;
    setCandidateSearch({ requestKey: analysisRequestKey, key, moves: [...moves], completed: false, backgroundAllowed: deep, budgetLabel });
    // Options before the search, so the predecessor stops before MultiPV changes.
    currentMultiPvRef.current = moves.length;
    currentShowWdlRef.current = false;
    setOption('MultiPV', moves.length);
    setOption('UCI_ShowWDL', false);
    queueSearch(currentPositionCommand, goCmd, 0, makeCandidateTag(key));
  }, [analysisRequestKey, board, canCompareCandidates, candidateBudgetLabel, clearAnalysisDeepenTimer, clearPvLines, clearWdl, t,
    currentPositionCommand, deepDiveBudget, deepSearchMode, liveAnalysisPolicy.primary.goCmd, queueSearch, setDeepDiveActive, setOption, sideToMove, activeAnalysisRequestRef, analysisStageRef, applyBestMoveRef, candidateActiveKeyRef, candidateRequestKeyRef, candidateRunRef, currentMultiPvRef, currentShowWdlRef, setCandidateSearch]);
  useEffect(() => {
    candidateActiveKeyRef.current = '';
    setCandidateSearch(null);
  }, [analysisRequestKey, engineRestartToken, readySessionId, candidateActiveKeyRef, setCandidateSearch]);
  useEffect(() => { setCandidatePickerOpen(false); }, [currentPositionCommand, setCandidatePickerOpen]);
  useEffect(() => {
    if (!engineEnabled || !isReady || isAiTurn || gameResult || reviewStatus === 'running' || (!isPageVisible && !retainCandidateInBackground)) {
      leaveCandidateSearch();
    }
  }, [engineEnabled, gameResult, isAiTurn, isPageVisible, isReady, leaveCandidateSearch, retainCandidateInBackground, reviewStatus]);
  const stopDeepDive = useCallback(() => {
    // Also cancel a search still waiting on its predecessor's bestmove.
    clearQueuedSearch();
    stopSearch();
    setDeepDiveActive(false);
    analysisStageRef.current = 'settled';
    setCandidateSearch(previous => previous ? { ...previous, completed: true } : previous);
  }, [clearQueuedSearch, setDeepDiveActive, stopSearch, analysisStageRef, setCandidateSearch]);
  const runDeepDive = useCallback(() => {
    if (!isReady || !engineEnabled || isAiTurn || reviewControllerRef.current.active) return;
    if (candidateActive && candidateSearch) {
      compareCandidateMoves(candidateSearch.moves, true);
      return;
    }
    analysisStageRef.current = 'deep-pending';
    setDeepDiveActive(true);
    queueSearch(
      currentPositionCommand,
      deepSearchMode === 'infinite' ? 'go infinite' : deepDiveBudget.goCmd,
      0,
      makeAnalysisTag('deep', analysisRequestKey),
    );
  }, [analysisRequestKey, candidateActive, candidateSearch, compareCandidateMoves, currentPositionCommand, deepDiveBudget.goCmd, deepSearchMode, engineEnabled, isAiTurn, isReady, queueSearch, setDeepDiveActive, analysisStageRef, reviewControllerRef]);
  const deepSearchLimitText = deepSearchMode === 'infinite'
    ? 'until stopped'
    : `for up to ${Math.round(deepDiveBudget.moveTimeMs / 1000)}s`;
  /**
   * Ask the engine for the human's move in an AI game. Shares the opponent's queue, and
   * it is the human's turn, so they cannot collide.
   */
  const canHint = aiPlayActive && !isAiTurn && !gameResult && isReady && !paused
    && !isSearching && !isSearchQueued && !hintPending;
  const runHint = useCallback(() => {
    if (!canHint) return;
    setHintMove(null);
    setHintUnavailable(false);
    setHintPending(true);
    queueSearch(currentPositionCommand, HINT_GO_CMD, 0, makeHintTag(currentPositionCommand));
  }, [canHint, currentPositionCommand, queueSearch, setHintMove, setHintPending, setHintUnavailable]);
  useEffect(() => {
    // Hints belong to this position and engine session; a dead worker never clears
    // hintPending.
    setHintMove(null);
    setHintPending(false);
    setHintUnavailable(false);
  }, [currentNodeId, aiPlayActive, engineBootKey, readySessionId, isReady, setHintMove, setHintPending, setHintUnavailable]);
  const hintText = useMemo(() => {
    if (hintPending) return t('app.hint.thinking');
    if (hintUnavailable) return t('app.hint.none');
    if (!hintMove) return null;
    return t('app.hint.move', { move: formatLineInStyle(board, [hintMove], notationStyle, 1) });
  }, [board, hintMove, hintPending, hintUnavailable, notationStyle, t]);
  const handleClearEngineHash = useCallback(() => {
    if (clearedHashTimerRef.current !== null) {
      window.clearTimeout(clearedHashTimerRef.current);
      clearedHashTimerRef.current = null;
    }
    if (isSearching || isSearchQueued) {
      setEngineHashFeedback('queued');
      return;
    }
    setOption('Clear Hash');
    setEngineHashFeedback('cleared');
    clearedHashTimerRef.current = window.setTimeout(() => {
      clearedHashTimerRef.current = null;
      setEngineHashFeedback(null);
    }, 1800);
  }, [isSearchQueued, isSearching, setOption]);
  useEffect(() => {
    if (engineHashFeedback !== 'queued') return;
    if (!isReady) {
      setEngineHashFeedback(null);
      return;
    }
    if (isSearching || isSearchQueued) return;

    if (clearedHashTimerRef.current !== null) {
      window.clearTimeout(clearedHashTimerRef.current);
    }
    setOption('Clear Hash');
    setEngineHashFeedback('cleared');
    clearedHashTimerRef.current = window.setTimeout(() => {
      clearedHashTimerRef.current = null;
      setEngineHashFeedback(null);
    }, 1800);
  }, [engineHashFeedback, isReady, isSearchQueued, isSearching, setOption]);
  const handleRestartEngine = useCallback(() => {
    applyBestMoveRef.current = false;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'idle';
    engineRecoveryTimestampsRef.current = [];
    clearAnalysisDeepenTimer();
    clearQueuedSearch();
    setEngineSafetyBootLevel(0);
    setEngineNotice({ tone: 'warning', kind: 'restarting' });
    restartEngine();
  }, [clearAnalysisDeepenTimer, clearQueuedSearch, restartEngine, activeAnalysisRequestRef, analysisStageRef, applyBestMoveRef, engineRecoveryTimestampsRef, setEngineNotice, setEngineSafetyBootLevel]);
  return { canDeepDive, threatFen, canShowThreat, stopThreat, runThreatSearch, canCompareCandidates,
    candidateBudgetLabel, leaveCandidateSearch, closeCandidatePicker, openCandidatePicker, compareCandidateMoves,
    stopDeepDive, runDeepDive, deepSearchLimitText, canHint, runHint, hintText, handleClearEngineHash,
    handleRestartEngine, engineHashFeedback };
}
