import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../i18n/messages/en/appStartup';
import type React from 'react';
import { engineToolsActionsModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import type { EngineNoticeState, EngineHashFeedback } from '../utils/appUiTypes';
import { parseCandidateTag, type CandidateSearch } from '../utils/candidateSearch';
import type { BoardState, Side } from '../utils/xiangqi';
import { passMoveFen } from '../utils/threatPosition';
import { formatLineInStyle } from '../utils/xiangqiNotation';
import type { ReviewController } from '../utils/reviewController';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { DeepSearchMode } from '../utils/preferences';
import type { GameResult } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { LiveAnalysisPolicy, SearchBudget } from '../utils/analysisProfile';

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

/** What the handlers in `engineToolsActions.ts` read: the deps plus this hook's own values. */
export interface EngineToolsContext extends EngineToolsDeps {
  canShowThreat: boolean;
  threatFen: string | null;
  canCompareCandidates: boolean;
  candidateBudgetLabel: string;
  canHint: boolean;
  clearedHashTimerRef: React.MutableRefObject<number | null>;
  setEngineHashFeedback: React.Dispatch<React.SetStateAction<EngineHashFeedback>>;
  leaveCandidateSearch: () => void;
}

/**
 * The engine's on-demand tools: deep dive, the opponent's threat, candidate comparison,
 * the play-mode hint, clearing the hash and restarting the engine.
 */
export function useEngineTools(deps: EngineToolsDeps) {
  const { t, notationStyle, deepSearchMode, isPageVisible, engineRestartToken, deepDiveActive, setDeepDiveActive,
    threatActive, setThreatActive, candidatePickerOpen, setCandidatePickerOpen, setCandidateSearch,
    candidateActiveKeyRef, setHintMove, hintMove, hintPending, setHintPending, setHintUnavailable, hintUnavailable,
    paused, board, currentNodeId, currentFen, gameResult, currentPositionCommand, engineEnabled, aiPlayActive,
    isAiTurn, reviewStatus, analysisStageRef, activeAnalysisRequestRef, liveAnalysisPolicy, analysisRequestKey,
    candidateActive, retainCandidateInBackground, clearAnalysisDeepenTimer, engineBootKey, isReady, readySessionId,
    isSearching, isSearchQueued, stopSearch, getActiveSearchTag, clearQueuedSearch, clearPvLines, setOption,
    deepDiveBudget } = deps;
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
  const deepSearchLimitText = deepSearchMode === 'infinite'
    ? 'until stopped'
    : `for up to ${Math.round(deepDiveBudget.moveTimeMs / 1000)}s`;
  /**
   * Ask the engine for the human's move in an AI game. Shares the opponent's queue, and
   * it is the human's turn, so they cannot collide.
   */
  const canHint = aiPlayActive && !isAiTurn && !gameResult && isReady && !paused
    && !isSearching && !isSearchQueued && !hintPending;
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
  const { runThreatSearch, closeCandidatePicker, openCandidatePicker, compareCandidateMoves, stopDeepDive, runDeepDive,
    runHint, handleClearEngineHash, handleRestartEngine } = useLazyActions(engineToolsActionsModule, () => ({ ...deps,
    canShowThreat, threatFen, canCompareCandidates, candidateBudgetLabel, canHint, clearedHashTimerRef,
    setEngineHashFeedback, leaveCandidateSearch }));
  return { canDeepDive, threatFen, canShowThreat, stopThreat, runThreatSearch, canCompareCandidates,
    candidateBudgetLabel, leaveCandidateSearch, closeCandidatePicker, openCandidatePicker, compareCandidateMoves,
    stopDeepDive, runDeepDive, deepSearchLimitText, canHint, runHint, hintText, handleClearEngineHash,
    handleRestartEngine, engineHashFeedback };
}
