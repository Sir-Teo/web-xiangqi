import type React from 'react';
import '../i18n/messages/en/appStartup';
import '../i18n/messages/en/appDeferred';
import type { Translate } from '../i18n/core';
import type * as ReviewArtifacts from '../utils/reviewArtifacts';
import type { EngineNoticeState, WorkspaceMode } from '../utils/appUiTypes';
import type { DeviceProfile, EngineBootConfig, LiveAnalysisPolicy, ReviewPolicy } from '../utils/analysisProfile';
import type { ReviewController } from '../utils/reviewController';
import type { ReviewEngineSummary } from '../utils/review';
import type { CandidateSearch } from '../utils/candidateSearch';
import type { EvaluationScoreKind } from '../utils/engineEvalReading';
import { parseCandidateTag } from '../utils/candidateSearch';
import { makeEnginePositionCommand, makeReviewTag, parseAnalysisTag } from '../utils/engineTags';
import { parseAiTag, parseHintTag, parseReviewTag } from '../utils/engineTagParsers';
import { validateMoveStr } from '../utils/xiangqi';
import { startReviewController } from '../utils/reviewController';
import { chooseAiMoveFromPv } from '../utils/aiMoveChoice';
import { normalizeEvalForSide } from '../utils/engineScore';
import { logDiagnosticError } from '../utils/diagnostics';
import { reviewArtifactsModule, reviewHelpersModule, reviewRunModule } from '../utils/lazyModules';
import { chooseHumanMove } from '../utils/humanOpponent';
import type { HumanAnswer } from '../utils/humanMoves';
import type { PvLine } from './useEngine';
import type { useXiangqi } from './useXiangqi';
import type { useGameReview } from './useGameReview';
import type { usePanelLayout } from './usePanelLayout';
import type { usePreferences } from './usePreferences';
import type { AiSpeed } from '../components/Controls/WatchControls';

/**
 * What the engine's answers do to the app: a finished search (review step, hint, computer
 * move, candidate comparison or live analysis), a finished review, and a crashed worker. Each
 * runs only once the engine has answered, so the code loads after first paint (useLazyActions).
 */

type Xiangqi = ReturnType<typeof useXiangqi>;
type Review = ReturnType<typeof useGameReview>;
type Layout = ReturnType<typeof usePanelLayout>;
type AnalysisStage = 'idle' | 'primary-pending' | 'primary-complete' | 'deepen-pending' | 'deep-pending' | 'deep-complete' | 'settled';

export interface EngineOutputContext {
  t: Translate;
  treeNodes: Xiangqi['treeNodes'];
  activeLineNodeIds: Xiangqi['activeLineNodeIds'];
  board: Xiangqi['board'];
  sideToMove: Xiangqi['sideToMove'];
  gameResult: Xiangqi['gameResult'];
  currentMoveIndex: number;
  getNodeFen: Xiangqi['getNodeFen'];
  applyUciMove: Xiangqi['applyUciMove'];
  setCurrentNodeEval: Xiangqi['setCurrentNodeEval'];
  setNodeReviewDataBulk: Xiangqi['setNodeReviewDataBulk'];
  reviewStatus: Review['status'];
  cancelReview: Review['cancelReview'];
  completeReview: Review['completeReview'];
  updateReviewProgress: Review['updateReviewProgress'];
  reviewControllerRef: React.MutableRefObject<ReviewController>;
  resetReviewController: () => void;
  reviewPolicy: ReviewPolicy;
  /** Runs App's review queue again after a helper engine returned a position. */
  wakeReviewQueue: () => void;
  deviceProfile: DeviceProfile;
  engineBootConfig: EngineBootConfig;
  /** The reader's thread setting; unset for automatic. */
  engineThreads: number | undefined;
  rootFen: string;
  rootNodeId: string;
  isReady: boolean;
  isAiMode: boolean;
  stopAnalysis: () => void;
  clearPvLines: () => void;
  clearWdl: () => void;
  currentMultiPvRef: React.MutableRefObject<number>;
  currentShowWdlRef: React.MutableRefObject<boolean>;
  queueSearch: (positionCmd: string, goCmd: string, debounceMs?: number, tag?: string) => void;
  setOption: (name: string, value?: string | number | boolean) => void;
  setMobileView: Layout['setMobileView'];
  reviewLineSignatureRef: React.MutableRefObject<string>;
  currentLineSignature: string;
  startReview: Review['startReview'];
  getNodeMoves: Xiangqi['getNodeMoves'];
  reviewEngineSummary: ReviewEngineSummary;
  setReviewedLineNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setAnalysisTab: Layout['setAnalysisTab'];
  setMobileAnalysisTab: Layout['setMobileAnalysisTab'];
  analysisTab: Layout['analysisTab'];
  currentPositionCommand: string;
  workspaceMode: WorkspaceMode;
  engineEnabled: boolean;
  aiPlayActive: boolean;
  isAiTurn: boolean;
  setHintPending: React.Dispatch<React.SetStateAction<boolean>>;
  setHintMove: React.Dispatch<React.SetStateAction<string | null>>;
  setHintUnavailable: React.Dispatch<React.SetStateAction<boolean>>;
  applyBestMoveRef: React.MutableRefObject<boolean>;
  pausedRef: React.MutableRefObject<boolean>;
  stepPendingRef: React.MutableRefObject<boolean>;
  aiSpeedRef: React.MutableRefObject<AiSpeed>;
  setPaused: React.Dispatch<React.SetStateAction<boolean>>;
  human: HumanAnswer | null;
  setAiMoveError: React.Dispatch<React.SetStateAction<string | null>>;
  pauseAiWithMoveError: (message: string) => void;
  candidateActiveKeyRef: React.MutableRefObject<string>;
  candidateRequestKeyRef: React.MutableRefObject<string>;
  setCandidateSearch: React.Dispatch<React.SetStateAction<CandidateSearch | null>>;
  setDeepDiveActive: (next: boolean) => void;
  currentAnalysisRequestKeyRef: React.MutableRefObject<string>;
  activeAnalysisRequestRef: React.MutableRefObject<string>;
  analysisStageRef: React.MutableRefObject<AnalysisStage>;
  drillJudgeRef: React.MutableRefObject<(evalScore: number | null, hasExactEvaluation: boolean) => void>;
  liveAnalysisPolicy: LiveAnalysisPolicy;
  engineRecoveryTimestampsRef: React.MutableRefObject<number[]>;
  clearAnalysisDeepenTimer: () => void;
  setEngineNotice: React.Dispatch<React.SetStateAction<EngineNoticeState>>;
  setAnalysisEngineMode: ReturnType<typeof usePreferences>['setAnalysisEngineMode'];
  setEngineSafetyBootLevel: React.Dispatch<React.SetStateAction<number>>;
  restartEngine: () => void;
}

export function handleBestMove(ctx: EngineOutputContext, uci: string, score: number, searchTag: string | null,
  completedPvLines: PvLine[], hasEvaluation: boolean, hasExactEvaluation: boolean, scoreKind?: EvaluationScoreKind): void {
  const { t, board, sideToMove, gameResult, currentMoveIndex, getNodeFen,
    applyUciMove, setCurrentNodeEval, reviewStatus, cancelReview, updateReviewProgress, reviewControllerRef,
    resetReviewController, reviewPolicy, analysisTab, currentPositionCommand, engineEnabled, aiPlayActive,
    isAiTurn, setHintPending, setHintMove, setHintUnavailable, applyBestMoveRef, pausedRef, stepPendingRef,
    aiSpeedRef, setPaused, human, setAiMoveError, pauseAiWithMoveError, candidateActiveKeyRef,
    candidateRequestKeyRef, setCandidateSearch, setDeepDiveActive, currentAnalysisRequestKeyRef,
    activeAnalysisRequestRef, analysisStageRef, drillJudgeRef, liveAnalysisPolicy } = ctx;
  const reviewTag = parseReviewTag(searchTag);
  if (reviewTag && reviewControllerRef.current.active) {
    const controller = reviewControllerRef.current;
    if (controller.currentNodeId !== reviewTag.nodeId || controller.phase !== reviewTag.phase) {
      return;
    }
    // Grade only the retained exact reading. The latest PV can be a
    // deeper bound even when the search already supplied an exact score.
    if (!hasExactEvaluation) {
      resetReviewController();
      cancelReview(t(hasEvaluation ? 'app.review.stoppedBound' : 'app.review.stoppedNoEval'));
      return;
    }
    // Loaded before this search was queued (see the review queue in App).
    const run = reviewRunModule.get();
    if (!run) {
      resetReviewController();
      cancelReview(t('app.review.stoppedLoad'));
      return;
    }
    controller.currentNodeId = null;
    run.recordReviewSearch(controller, {
      phase: reviewTag.phase,
      nodeId: reviewTag.nodeId,
      fen: getNodeFen(reviewTag.nodeId),
      child: reviewedChild(ctx, reviewTag.nodeId),
      bestMove: uci,
      score,
      scoreKind,
      lines: completedPvLines,
    }, reviewPolicy);
    controller.wakeHelpers?.();
    updateReviewProgress(controller.completed, controller.total);
    return;
  }

  const hintTag = parseHintTag(searchTag);
  if (hintTag) {
    setHintPending(false);
    if (hintTag.positionCommand !== currentPositionCommand || !aiPlayActive || isAiTurn || gameResult) return;
    // A search can end with no move or an illegal one; explain rather than fail silently.
    const validHint = Boolean(uci) && validateMoveStr(uci, board, sideToMove).ok;
    setHintMove(validHint ? uci : null);
    setHintUnavailable(!validHint);
    return;
  }

  const aiTag = parseAiTag(searchTag);
  if (aiTag) {
    const shouldApplyAiMove =
      applyBestMoveRef.current &&
      !pausedRef.current &&
      isAiTurn &&
      !gameResult &&
      aiTag.positionCommand === currentPositionCommand;
    applyBestMoveRef.current = false;

    if (shouldApplyAiMove) {
      let choice = chooseAiMoveFromPv({
        fallbackMove: uci || '',
        fallbackScore: score,
        pvLines: completedPvLines,
        searchTag,
        strength: aiTag.strength,
      });
      if (human) choice = chooseHumanMove({ ...human, pvLines: completedPvLines, searchTag, fallback: choice });
      if (!choice.move) {
        pauseAiWithMoveError('AI move unavailable');
      } else if (applyUciMove(choice.move)) {
        setAiMoveError(null);
      } else {
        pauseAiWithMoveError('AI move rejected');
      }
    }

    if (shouldApplyAiMove && (aiSpeedRef.current === 'step' || stepPendingRef.current)) {
      stepPendingRef.current = false;
      pausedRef.current = true;
      setPaused(true);
    }
    return;
  }

  const candidateTag = parseCandidateTag(searchTag);
  if (candidateTag) {
    if (candidateTag === candidateActiveKeyRef.current && candidateRequestKeyRef.current === currentAnalysisRequestKeyRef.current) {
      setCandidateSearch(previous => previous?.key === candidateTag ? { ...previous, completed: true } : previous);
      setDeepDiveActive(false);
    }
    return;
  }

  const analysisTag = parseAnalysisTag(searchTag);
  if (!analysisTag) {
    applyBestMoveRef.current = false;
    return;
  }
  if (
    analysisTag.requestKey !== activeAnalysisRequestRef.current ||
    analysisTag.requestKey !== currentAnalysisRequestKeyRef.current
  ) {
    return;
  }

  if (hasExactEvaluation && currentMoveIndex >= 0 && reviewStatus !== 'done') {
    setCurrentNodeEval(normalizeEvalForSide(score, sideToMove), scoreKind);
  }
  drillJudgeRef.current(hasEvaluation ? normalizeEvalForSide(score, sideToMove) : null, hasExactEvaluation);

  if (analysisTag.phase === 'deep') setDeepDiveActive(false);

  if (
    analysisTag.phase === 'primary' &&
    liveAnalysisPolicy.deepen &&
    !document.hidden &&
    engineEnabled &&
    !isAiTurn &&
    !reviewControllerRef.current.active &&
    analysisTab === 'engine'
  ) {
    analysisStageRef.current = 'primary-complete';
  } else {
    analysisStageRef.current = analysisTag.phase === 'deep' ? 'deep-complete' : 'settled';
  }
}

/** The played move after a position on the reviewed line. */
function reviewedChild({ treeNodes, activeLineNodeIds }: Pick<EngineOutputContext, 'treeNodes' | 'activeLineNodeIds'>, nodeId: string) {
  const childId = treeNodes[nodeId]?.childrenIds.find((id) => activeLineNodeIds.includes(id));
  const uci = childId ? treeNodes[childId]?.record?.uci : undefined;
  return childId && uci ? { nodeId: childId, uci } : undefined;
}

/**
 * `showReview`: open the Review panel. The game-over hand-off opened it already, and a reader
 * who moved to another panel while the engine got ready stays there.
 */
export function beginGameReview(ctx: EngineOutputContext, showReview: boolean): void {
  const { activeLineNodeIds, applyBestMoveRef, clearPvLines, clearWdl, completeReview, currentLineSignature,
    currentMultiPvRef, currentShowWdlRef, engineEnabled, isAiMode, isReady, pausedRef, resetReviewController,
    reviewControllerRef, reviewEngineSummary, reviewLineSignatureRef, rootNodeId, setAnalysisTab,
    setMobileAnalysisTab, setMobileView, setOption, setPaused, startReview, stepPendingRef, stopAnalysis,
    treeNodes } = ctx;
  if (applyBestMoveRef.current) return;
  if (!engineEnabled || !isReady || reviewControllerRef.current.active) return;
  if (isAiMode) {
    stepPendingRef.current = false;
    pausedRef.current = true;
    setPaused(true);
  }
  stopAnalysis();
  resetReviewController();
  clearPvLines();
  clearWdl();
  currentMultiPvRef.current = 1;
  currentShowWdlRef.current = false;
  setOption('MultiPV', 1);
  setOption('UCI_ShowWDL', false);
  if (showReview) {
    setAnalysisTab('review');
    setMobileAnalysisTab('review');
    setMobileView('analysis');
  }
  reviewLineSignatureRef.current = currentLineSignature;

  const totalSteps = activeLineNodeIds.length + 1;
  const artifacts = reviewArtifactsModule.load();
  void reviewRunModule.load().catch(() => undefined);
  if (!startReview(totalSteps)) {
    void artifacts.then(({ computeReviewArtifacts }) => {
      completeReview(computeReviewArtifacts(activeLineNodeIds, treeNodes, undefined, Date.now(), reviewEngineSummary).summary);
    }, () => undefined);
    return;
  }

  reviewControllerRef.current = startReviewController([rootNodeId, ...activeLineNodeIds]);
  void startReviewHelpers(ctx);
}

/** Puts a desktop's spare cores on the review that just started (`utils/reviewHelpers.ts`). */
async function startReviewHelpers(ctx: EngineOutputContext): Promise<void> {
  const { reviewControllerRef, reviewPolicy, deviceProfile, engineBootConfig, engineThreads, rootFen, getNodeMoves,
    getNodeFen, updateReviewProgress, wakeReviewQueue } = ctx;
  const controller = reviewControllerRef.current;
  // After a crash the engine runs in its safer mode, so nothing extra is started.
  if (!controller.active || engineBootConfig.saferBoot) return;
  // Without this code the review runs on the main engine alone.
  const helpers = await reviewHelpersModule.load().catch(() => null);
  if (!helpers || !controller.active || reviewControllerRef.current !== controller) return;
  helpers.startReviewHelpers({
    controller,
    policy: reviewPolicy,
    count: helpers.reviewHelperCount(deviceProfile, controller.total, engineThreads),
    createEngine: (signal) => helpers.createReviewHelperEngine(engineBootConfig.allowSIMD, signal),
    positionCommand: (nodeId) => makeEnginePositionCommand(rootFen, getNodeMoves(nodeId)),
    position: (nodeId) => ({ fen: getNodeFen(nodeId), child: reviewedChild(ctx, nodeId) }),
    onRecorded: () => updateReviewProgress(controller.completed, controller.total),
    onReturned: wakeReviewQueue,
  });
}

/** The main engine's next review search, or the finished review; App calls it whenever that engine is free. */
export function searchNextInReview(ctx: EngineOutputContext): void {
  const { t, reviewControllerRef, reviewPolicy, wakeReviewQueue, resetReviewController, cancelReview, setOption,
    queueSearch, rootFen, getNodeMoves } = ctx;
  const controller = reviewControllerRef.current;
  // Loaded when the review started; carry on once it arrives (App's effect runs again).
  const waitFor = (loading: Promise<unknown>) => {
    void loading.then(wakeReviewQueue, () => {
      resetReviewController();
      cancelReview(t('app.review.stoppedLoad'));
    });
  };
  const run = reviewRunModule.get();
  if (!run) { waitFor(reviewRunModule.load()); return; }
  const next = run.takeNextReviewSearch(controller, reviewPolicy);
  if (!next) {
    // A helper engine is still searching; its result runs App's effect again.
    if (controller.helping > 0) return;
    const artifacts = reviewArtifactsModule.get();
    if (artifacts) finalizeReview(ctx, artifacts);
    else waitFor(reviewArtifactsModule.load());
    return;
  }
  // A cleared table makes each reading depend on the position alone, not on the one before.
  setOption('Clear Hash');
  // Same command shape as live analysis: the move list lets the engine see repetitions
  // (perpetual check/chase lose in xiangqi), which a bare FEN hides.
  queueSearch(makeEnginePositionCommand(rootFen, getNodeMoves(next.nodeId)), next.goCmd, 0, makeReviewTag(next.phase, next.nodeId));
}

function finalizeReview(ctx: EngineOutputContext, { computeReviewArtifacts }: typeof ReviewArtifacts): void {
  const { treeNodes, activeLineNodeIds, setNodeReviewDataBulk, completeReview, reviewControllerRef,
    resetReviewController, reviewEngineSummary, setReviewedLineNodeIds, setAnalysisTab, setMobileAnalysisTab } = ctx;
  const controller = reviewControllerRef.current;
  // Keep all in-flight results private until the entire line is reviewed.
  // Cancel/error must not leave mixed-depth scores or erase study annotations.
  const reviewedTree = { ...treeNodes };
  for (const nodeId of activeLineNodeIds) {
    const node = treeNodes[nodeId];
    if (node?.record) reviewedTree[nodeId] = { ...node, record: {
      ...node.record,
      evalScoreKind: controller.provisionalKinds.get(nodeId),
      bestMove: controller.recommendations.get(nodeId)?.bestMove,
      bestLine: controller.recommendations.get(nodeId)?.bestLine,
    } };
  }
  const reviewedAt = Date.now();
  const { summary, annotations } = computeReviewArtifacts(
    activeLineNodeIds,
    reviewedTree,
    controller.provisionalEvals,
    reviewedAt,
    reviewEngineSummary,
    controller.provisionalKinds,
    controller,
  );
  setNodeReviewDataBulk(annotations, { replaceRecommendations: true });
  resetReviewController();
  completeReview(summary);
  setReviewedLineNodeIds(activeLineNodeIds);
  setAnalysisTab('review');
  setMobileAnalysisTab('review');
}

/** What the loader says when a file did not arrive; browsers word a refused fetch differently. */
const DOWNLOAD_FAILURE = /failed to fetch|networkerror|load failed|loader failed|no download progress/i;

export function handleEngineWorkerError(ctx: EngineOutputContext, message: string): void {
  const { cancelReview, reviewControllerRef, resetReviewController, workspaceMode, applyBestMoveRef,
    activeAnalysisRequestRef, analysisStageRef, engineRecoveryTimestampsRef, clearAnalysisDeepenTimer,
    setEngineNotice, setAnalysisEngineMode, setEngineSafetyBootLevel, restartEngine } = ctx;
  const now = Date.now();
  engineRecoveryTimestampsRef.current = [
    ...engineRecoveryTimestampsRef.current.filter((timestamp) => now - timestamp < 15000),
    now,
  ];

  applyBestMoveRef.current = false;
  activeAnalysisRequestRef.current = '';
  analysisStageRef.current = 'idle';
  clearAnalysisDeepenTimer();

  if (reviewControllerRef.current.active) {
    resetReviewController();
    cancelReview();
  }

  if (engineRecoveryTimestampsRef.current.length > 3) {
    logDiagnosticError('Pikafish worker crashed repeatedly; automatic restart suppressed.', message);
    setEngineNotice({ tone: 'danger', kind: DOWNLOAD_FAILURE.test(message) ? 'download' : 'crashed' });
    return;
  }

  setEngineNotice({ tone: 'warning', kind: 'recovering' });
  if (workspaceMode === 'analysis') {
    setAnalysisEngineMode('stable');
  }
  if (engineRecoveryTimestampsRef.current.length >= 2) {
    setEngineSafetyBootLevel(1);
  }

  restartEngine();
}
