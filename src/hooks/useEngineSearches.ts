import { useEffect } from 'react';
import type React from 'react';
import type { AiSpeed } from '../components/Controls/WatchControls';
import type { CandidateSearch } from '../utils/candidateSearch';
import { makeAiTag, makeAnalysisTag, parseAnalysisTag } from '../utils/engineTags';
import type { ReviewController } from '../utils/reviewController';
import { buildAiGoCommand } from '../utils/aiOpponent';
import type { AiSearchConfig, AiStrength } from '../utils/aiOpponent';
import type { GameResult } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { PvLineCount } from '../utils/preferences';
import type { LiveAnalysisPolicy } from '../utils/analysisProfile';

/** The pause before the computer moves, by speed (step mode moves at once). */
const AI_SPEED_MS: Record<Exclude<AiSpeed, 'step'>, number> = {
  slow: 1500,
  normal: 800,
  fast: 150,
};

export interface EngineSearchesDeps {
  aiStrength: AiStrength;
  aiSpeedRef: React.MutableRefObject<AiSpeed>;
  aiSpeed: AiSpeed;
  isPageVisible: boolean;
  deepDiveActiveRef: React.MutableRefObject<boolean>;
  setDeepDiveActive: (next: boolean) => void;
  threatActive: boolean;
  candidateSearch: CandidateSearch | null;
  paused: boolean;
  pausedRef: React.MutableRefObject<boolean>;
  stepPendingRef: React.MutableRefObject<boolean>;
  gameResult: GameResult;
  currentPositionCommand: string;
  engineEnabled: boolean;
  isAiTurn: boolean;
  /** The computer waits: the engine is ruling on a repetition that may end the game. */
  aiMoveHeld: boolean;
  engineRequired: boolean;
  fitClockAiDelay: (delayMs: number) => number;
  fitClockAiSearch: (config: AiSearchConfig) => AiSearchConfig;
  reviewStatus: ReviewStatus;
  applyBestMoveRef: React.MutableRefObject<boolean>;
  analysisStageRef: React.MutableRefObject<"idle" | "primary-pending" | "primary-complete" | "deepen-pending" | "deep-pending" | "deep-complete" | "settled">;
  analysisDeepenTimerRef: React.MutableRefObject<number | null>;
  activeAnalysisRequestRef: React.MutableRefObject<string>;
  currentAnalysisRequestKeyRef: React.MutableRefObject<string>;
  hasCurrentDeepResult: () => boolean;
  currentMultiPvRef: React.MutableRefObject<number>;
  currentShowWdlRef: React.MutableRefObject<boolean>;
  reviewControllerRef: React.MutableRefObject<ReviewController>;
  engineDetailEnabled: boolean;
  analysisMultiPv: PvLineCount;
  analysisWdlEnabled: boolean;
  liveAnalysisPolicy: LiveAnalysisPolicy;
  analysisRequestKey: string;
  candidateActive: boolean;
  retainCandidateInBackground: boolean;
  clearAnalysisDeepenTimer: () => void;
  isReady: boolean;
  readySessionId: number;
  isSearching: boolean;
  isSearchQueued: boolean;
  stopSearch: () => void | undefined;
  getActiveSearchTag: () => string | null;
  queueSearch: (positionCmd: string, goCmd: string, debounceMs?: number, tag?: string) => void;
  clearQueuedSearch: () => void;
  clearPvLines: () => void;
  trimPvLines: (maxLines?: number) => void;
  clearWdl: () => void | undefined;
  setOption: (name: string, value?: string | number | boolean) => void | undefined;
  aiSearchConfig: AiSearchConfig;
}

/**
 * The searches App starts on its own: engine options for the current view, live analysis of the
 * position and its deeper follow-up, and the computer's move in a game against it.
 */
export function useEngineSearches(deps: EngineSearchesDeps) {
  const { aiStrength, aiSpeedRef, aiSpeed, isPageVisible, deepDiveActiveRef, setDeepDiveActive, threatActive,
    candidateSearch, paused, pausedRef, stepPendingRef, gameResult, currentPositionCommand, engineEnabled, isAiTurn,
    aiMoveHeld, engineRequired, fitClockAiDelay, fitClockAiSearch, reviewStatus, applyBestMoveRef, analysisStageRef,
    analysisDeepenTimerRef, activeAnalysisRequestRef, currentAnalysisRequestKeyRef, hasCurrentDeepResult,
    currentMultiPvRef, currentShowWdlRef, reviewControllerRef, engineDetailEnabled, analysisMultiPv,
    analysisWdlEnabled, liveAnalysisPolicy, analysisRequestKey, candidateActive, retainCandidateInBackground,
    clearAnalysisDeepenTimer, isReady, readySessionId, isSearching, isSearchQueued, stopSearch, getActiveSearchTag,
    queueSearch, clearQueuedSearch, clearPvLines, trimPvLines, clearWdl, setOption, aiSearchConfig } = deps;
  useEffect(() => {
    if (!isReady) {
      currentMultiPvRef.current = 1;
      currentShowWdlRef.current = false;
      return;
    }
    if (!engineRequired) return;

    const targetMultiPv = reviewStatus === 'running'
      ? 1
      : isAiTurn
        ? aiSearchConfig.multiPv
        : candidateActive ? candidateSearch!.moves.length : analysisMultiPv;
    const showWdl = engineDetailEnabled && analysisWdlEnabled && !candidateActive;

    if (currentMultiPvRef.current !== targetMultiPv) {
      currentMultiPvRef.current = targetMultiPv;
      setOption('MultiPV', targetMultiPv);
      if (targetMultiPv === 1) {
        trimPvLines(1);
      } else {
        clearPvLines();
      }
    }

    if (currentShowWdlRef.current !== showWdl) {
      currentShowWdlRef.current = showWdl;
      setOption('UCI_ShowWDL', showWdl);
      if (!showWdl) {
        clearWdl();
      }
    }
  }, [aiSearchConfig.multiPv, analysisMultiPv, analysisWdlEnabled, candidateActive, candidateSearch, clearPvLines, clearWdl, engineDetailEnabled, engineRequired, isAiTurn, isReady, readySessionId, reviewStatus, setOption, trimPvLines, currentMultiPvRef, currentShowWdlRef]);

  useEffect(() => {
    // Runs before the teardown so hiding the tab does not stop a deep search, and a
    // completed manual analysis survives until invalidated.
    const retainDeepResult = engineEnabled && isReady && !isAiTurn
      && !reviewControllerRef.current.active && hasCurrentDeepResult();
    if (!isPageVisible && (deepDiveActiveRef.current || retainCandidateInBackground || retainDeepResult)) return;
    if (!engineEnabled || !isReady || isAiTurn || reviewControllerRef.current.active || !isPageVisible) {
      activeAnalysisRequestRef.current = '';
      analysisStageRef.current = 'idle';
      setDeepDiveActive(false);
      clearAnalysisDeepenTimer();
      clearQueuedSearch();
      clearPvLines();
      clearWdl();
      // Stop only searches this effect started; review and hint searches are not ours.
      if (isSearching && parseAnalysisTag(getActiveSearchTag())) {
        stopSearch();
      }
      return;
    }

    // Do not overwrite a threat or candidate search the reader asked for.
    if (threatActive || candidateActive) return;

    if (activeAnalysisRequestRef.current !== analysisRequestKey) {
      activeAnalysisRequestRef.current = analysisRequestKey;
      analysisStageRef.current = 'idle';
      // The deep search belonged to the position that just went away.
      setDeepDiveActive(false);
      clearAnalysisDeepenTimer();
      clearPvLines();
      clearWdl();
      applyBestMoveRef.current = false;
    }

    if (analysisStageRef.current !== 'idle') {
      return;
    }

    analysisStageRef.current = 'primary-pending';
    queueSearch(
      currentPositionCommand,
      liveAnalysisPolicy.primary.goCmd,
      liveAnalysisPolicy.debounceMs,
      makeAnalysisTag('primary', analysisRequestKey),
    );
  }, [
    analysisRequestKey,
    clearAnalysisDeepenTimer,
    clearQueuedSearch,
    clearPvLines,
    clearWdl,
    currentPositionCommand,
    engineEnabled,
    getActiveSearchTag,
    isPageVisible,
    isAiTurn,
    isReady,
    isSearching,
    liveAnalysisPolicy.debounceMs,
    liveAnalysisPolicy.primary.goCmd,
    queueSearch,
    setDeepDiveActive,
    stopSearch,
    threatActive,
    candidateActive,
    retainCandidateInBackground,
    hasCurrentDeepResult,
    readySessionId, activeAnalysisRequestRef, analysisStageRef, applyBestMoveRef, deepDiveActiveRef, reviewControllerRef,
  ]);

  useEffect(() => {
    if (analysisStageRef.current !== 'primary-complete') return;
    const deepenPolicy = liveAnalysisPolicy.deepen;
    if (
      !deepenPolicy ||
      !engineEnabled ||
      !isReady ||
      isAiTurn ||
      // A deepen search would replace the threat or candidate result on screen.
      threatActive || candidateActive ||
      reviewControllerRef.current.active ||
      !isPageVisible ||
      !engineDetailEnabled
    ) {
      analysisStageRef.current = 'settled';
      return;
    }

    clearAnalysisDeepenTimer();
    const requestKey = analysisRequestKey;
    analysisDeepenTimerRef.current = window.setTimeout(() => {
      analysisDeepenTimerRef.current = null;
      if (
        activeAnalysisRequestRef.current !== requestKey ||
        currentAnalysisRequestKeyRef.current !== requestKey ||
        analysisStageRef.current !== 'primary-complete' ||
        document.hidden ||
        !engineEnabled ||
        isAiTurn ||
        reviewControllerRef.current.active ||
        !engineDetailEnabled
      ) {
        return;
      }

      analysisStageRef.current = 'deepen-pending';
      queueSearch(
        currentPositionCommand,
        deepenPolicy.goCmd,
        0,
        makeAnalysisTag('deepen', requestKey),
      );
    }, deepenPolicy.delayMs);

    return clearAnalysisDeepenTimer;
  }, [
    analysisRequestKey,
    clearAnalysisDeepenTimer,
    currentPositionCommand,
    engineDetailEnabled,
    engineEnabled,
    isPageVisible,
    isAiTurn,
    isReady,
    liveAnalysisPolicy.deepen,
    queueSearch,
    threatActive,
    candidateActive, activeAnalysisRequestRef, analysisDeepenTimerRef, analysisStageRef, currentAnalysisRequestKeyRef, reviewControllerRef,
  ]);

  useEffect(() => {
    if (!isReady) return;
    if (!isPageVisible) {
      applyBestMoveRef.current = false;
      return undefined;
    }
    if (gameResult || reviewControllerRef.current.active || reviewStatus === 'running') {
      applyBestMoveRef.current = false;
      return undefined;
    }

    if (!isAiTurn) {
      applyBestMoveRef.current = false;
      return undefined;
    }

    if (aiMoveHeld) {
      return undefined;
    }

    if (isSearching || isSearchQueued) {
      return undefined;
    }

    if (pausedRef.current && !stepPendingRef.current) {
      return undefined;
    }

    // On a clock the pause before thinking is the computer's own time, so it is kept short.
    const delayMs = fitClockAiDelay(aiSpeedRef.current === 'step'
      ? 0
      : (AI_SPEED_MS[aiSpeedRef.current as Exclude<AiSpeed, 'step'>] ?? 800));
    const aiSearchDepth = aiSearchConfig.depth;

    const timer = setTimeout(() => {
      if (!isPageVisible) {
        applyBestMoveRef.current = false;
        return;
      }
      if (pausedRef.current && !stepPendingRef.current) {
        return;
      }
      applyBestMoveRef.current = true;
      queueSearch(
        currentPositionCommand,
        buildAiGoCommand(fitClockAiSearch(aiSearchConfig)),
        0,
        makeAiTag(currentPositionCommand, aiSearchDepth, aiStrength),
      );
    }, delayMs);

    return () => clearTimeout(timer);
  }, [aiMoveHeld, aiSearchConfig, aiSpeed, aiStrength, currentPositionCommand, fitClockAiDelay, fitClockAiSearch, gameResult, isAiTurn, isPageVisible, isReady, readySessionId, isSearchQueued, isSearching, paused, queueSearch, reviewStatus, aiSpeedRef, applyBestMoveRef, pausedRef, reviewControllerRef, stepPendingRef]);
}
