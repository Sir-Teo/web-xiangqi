/** The engine panel's commands (threat, candidates, deep dive, hint, hash, restart); bound by `useEngineTools`. */
import '../i18n/messages/en/appStartup';
import '../i18n/messages/en/appDeferred';
import { candidateGoCommand, makeCandidateTag } from '../utils/candidateCommands';
import { makeAnalysisTag } from '../utils/engineTags';
import { makeHintTag, makeThreatTag } from '../utils/engineTagParsers';
import type { EngineToolsContext } from './useEngineTools';

const HINT_GO_CMD = 'go depth 14 movetime 900';

export function runThreatSearch(ctx: EngineToolsContext) {
  const { setThreatActive, analysisStageRef, liveAnalysisPolicy, analysisRequestKey, queueSearch, canShowThreat,
    threatFen } = ctx;
  if (!canShowThreat || !threatFen) return;
  analysisStageRef.current = 'settled';
  setThreatActive(true);
  queueSearch(
    `position fen ${threatFen}`,
    liveAnalysisPolicy.primary.goCmd,
    0,
    makeThreatTag(analysisRequestKey),
  );
}

export function closeCandidatePicker(ctx: EngineToolsContext) {
  const { setCandidatePickerOpen, candidateButtonRef, leaveCandidateSearch } = ctx;
  leaveCandidateSearch();
  setCandidatePickerOpen(false);
  candidateButtonRef.current?.focus({ preventScroll: true });
}

export function openCandidatePicker(ctx: EngineToolsContext) {
  const { setAnalysisTab, setMobileView, setMobileAnalysisTab, setCandidatePickerOpen, canCompareCandidates } = ctx;
  if (!canCompareCandidates) return;
  setAnalysisTab('engine');
  setMobileAnalysisTab('engine');
  setMobileView('analysis');
  setCandidatePickerOpen(true);
}

export function compareCandidateMoves(ctx: EngineToolsContext, moves: string[], deep = false) {
  const { t, deepSearchMode, setDeepDiveActive, setCandidateSearch, candidateRunRef, candidateActiveKeyRef,
    candidateRequestKeyRef, board, sideToMove, currentPositionCommand, applyBestMoveRef, analysisStageRef,
    activeAnalysisRequestRef, currentMultiPvRef, currentShowWdlRef, liveAnalysisPolicy, analysisRequestKey,
    clearAnalysisDeepenTimer, queueSearch, clearPvLines, clearWdl, setOption, deepDiveBudget, canCompareCandidates,
    candidateBudgetLabel } = ctx;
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
}

export function stopDeepDive(ctx: EngineToolsContext) {
  const { setDeepDiveActive, setCandidateSearch, analysisStageRef, stopSearch, clearQueuedSearch } = ctx;
  // Also cancel a search still waiting on its predecessor's bestmove.
  clearQueuedSearch();
  stopSearch();
  setDeepDiveActive(false);
  analysisStageRef.current = 'settled';
  setCandidateSearch(previous => previous ? { ...previous, completed: true } : previous);
}

export function runDeepDive(ctx: EngineToolsContext) {
  const { deepSearchMode, setDeepDiveActive, candidateSearch, currentPositionCommand, engineEnabled, isAiTurn,
    analysisStageRef, reviewControllerRef, analysisRequestKey, candidateActive, isReady, queueSearch, deepDiveBudget } = ctx;
  if (!isReady || !engineEnabled || isAiTurn || reviewControllerRef.current.active) return;
  if (candidateActive && candidateSearch) {
    compareCandidateMoves(ctx, candidateSearch.moves, true);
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
}

export function runHint(ctx: EngineToolsContext) {
  const { setHintMove, setHintPending, setHintUnavailable, currentPositionCommand, queueSearch, canHint } = ctx;
  if (!canHint) return;
  setHintMove(null);
  setHintUnavailable(false);
  setHintPending(true);
  queueSearch(currentPositionCommand, HINT_GO_CMD, 0, makeHintTag(currentPositionCommand));
}

export function handleClearEngineHash(ctx: EngineToolsContext) {
  const { isSearching, isSearchQueued, setOption, clearedHashTimerRef, setEngineHashFeedback } = ctx;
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
}

export function handleRestartEngine(ctx: EngineToolsContext) {
  const { setEngineSafetyBootLevel, setEngineNotice, applyBestMoveRef, analysisStageRef, activeAnalysisRequestRef,
    engineRecoveryTimestampsRef, restartEngine, clearAnalysisDeepenTimer, clearQueuedSearch } = ctx;
  applyBestMoveRef.current = false;
  activeAnalysisRequestRef.current = '';
  analysisStageRef.current = 'idle';
  engineRecoveryTimestampsRef.current = [];
  clearAnalysisDeepenTimer();
  clearQueuedSearch();
  setEngineSafetyBootLevel(0);
  setEngineNotice({ tone: 'warning', kind: 'restarting' });
  restartEngine();
}
