import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import type { MistakeDrillState } from '../utils/appUiTypes';
import type { PlayedSide } from '../utils/playerSide';
import type { BoardState } from '../utils/xiangqi';
import { formatUciMove } from '../utils/moveNotation';
import { isDrillSuccess, judgeCompletedDrillAttempt, judgeDrillAttempt, orderDrillMoments } from '../utils/mistakeDrill';
import { formatMoveInStyle } from '../utils/xiangqiNotation';
import { formatWinPercentLoss, type ReviewKeyMoment } from '../utils/review';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { MoveTreeNode } from './useXiangqi';
import type { ReviewStatus } from './useGameReview';
import type { ReviewSummary } from '../utils/review';

export interface MistakeDrillDeps {
  t: Translate;
  notationStyle: XiangqiNotationStyle;
  setMobileView: React.Dispatch<React.SetStateAction<"board" | "analysis">>;
  candidatePickerOpen: boolean;
  currentNodeId: string;
  rootNodeId: string;
  treeNodes: Record<string, MoveTreeNode>;
  jumpToNode: (nodeId: string) => void;
  engineEnabled: boolean;
  reviewStatus: ReviewStatus;
  reviewSummary: ReviewSummary | null;
  playedSide: PlayedSide | null;
  drillJudgeRef: React.MutableRefObject<(evalScore: number | null, hasExactEvaluation: boolean) => void>;
  rootBoardSnapshot: BoardState;
  formatReviewMoveText: (nodeId: string, uci: string) => string;
  canDeepDive: boolean;
  runDeepDive: () => void;
}

/** Learn from mistakes: the drill over a finished review's key moments and its banner text. */
export function useMistakeDrill(deps: MistakeDrillDeps) {
  const { t, notationStyle, setMobileView, candidatePickerOpen, currentNodeId, rootNodeId, treeNodes, jumpToNode,
    engineEnabled, reviewStatus, reviewSummary, playedSide, drillJudgeRef, rootBoardSnapshot, formatReviewMoveText, canDeepDive,
    runDeepDive } = deps;
  /**
   * Learn from mistakes: walk the key moments, put the position before each on the board
   * with engine arrows hidden, and grade the reader's move on the review's scale.
   * Attempts stay in the tree as variations.
   */
  const [drill, setDrill] = useState<MistakeDrillState | null>(null);
  const drillMoments = useMemo(
    // The reader's own moves, once it is known which they are.
    () => (reviewStatus === 'done' && reviewSummary
      ? orderDrillMoments(reviewSummary.keyMoments.filter((moment) => !playedSide || playedSide === 'none' || moment.side === playedSide))
      : []),
    [playedSide, reviewStatus, reviewSummary]
  );
  const canStartDrill = engineEnabled && drillMoments.length > 0;
  const drillMoment = drill && !drill.finished ? drill.moments[drill.index] ?? null : null;
  const drillParentNodeId = !drillMoment ? null
    : drill?.source === 'queue' ? rootNodeId
    : treeNodes[drillMoment.nodeId]?.parentId ?? null;
  const [puzzleSession, setPuzzleSession] = useState<{ cardIds: string[]; index: number; found: number } | null>(null);
  const drillAsking = Boolean(drillMoment && !drill?.verdict);
  /** Until the move is found or shown, a wrong try included, since the question can be asked again. */
  const drillUnsolved = Boolean(drillMoment && !isDrillSuccess(drill?.verdict ?? null) && drill?.verdict?.kind !== 'shown');
  const askDrillMoment = useCallback((moment: ReviewKeyMoment) => {
    jumpToNode(treeNodes[moment.nodeId]?.parentId ?? rootNodeId);
  }, [jumpToNode, rootNodeId, treeNodes]);
  const startMistakeDrill = useCallback(() => {
    if (drillMoments.length === 0) return;
    setDrill({ moments: drillMoments, index: 0, attempt: null, verdict: null, found: 0, finished: false });
    askDrillMoment(drillMoments[0]);
    setMobileView('board');
  }, [askDrillMoment, drillMoments, setMobileView]);
  const nextDrillMoment = useCallback(() => {
    if (!drill) return;
    const found = drill.found + (isDrillSuccess(drill.verdict) ? 1 : 0);
    const index = drill.index + 1;
    if (index >= drill.moments.length) {
      setDrill({ ...drill, found, index, attempt: null, verdict: null, finished: true });
      return;
    }
    setDrill({ ...drill, found, index, attempt: null, verdict: null });
    askDrillMoment(drill.moments[index]);
  }, [askDrillMoment, drill]);
  // The engine's and the game's moves grade immediately; others wait for the evaluation
  // via drillJudgeRef.
  useEffect(() => {
    if (!drill || drill.finished || drill.verdict || drill.attempt || !drillMoment || !drillParentNodeId) return;
    if (currentNodeId === drillParentNodeId) return;
    const node = treeNodes[currentNodeId];
    if (!node?.record || node.parentId !== drillParentNodeId) return;
    const uci = node.record.uci;
    setDrill({ ...drill, attempt: { nodeId: currentNodeId, uci }, verdict: judgeDrillAttempt(drillMoment, uci, null) });
  }, [currentNodeId, drill, drillMoment, drillParentNodeId, treeNodes]);
  drillJudgeRef.current = (evalScore, hasExactEvaluation) => {
    if (!drill || drill.finished || (drill.verdict && drill.verdict.kind !== 'unavailable') || !drill.attempt || !drillMoment) return;
    if (currentNodeId !== drill.attempt.nodeId) return;
    const verdict = judgeCompletedDrillAttempt(drillMoment, drill.attempt.uci, evalScore, hasExactEvaluation);
    setDrill({ ...drill, verdict });
  };
  const canRetryDrillAnalysis = canDeepDive && !candidatePickerOpen && currentNodeId === drill?.attempt?.nodeId;
  const retryDrillAnalysis = useCallback(() => {
    if (!drill || !canRetryDrillAnalysis) return;
    setDrill({ ...drill, verdict: null });
    runDeepDive();
  }, [canRetryDrillAnalysis, drill, runDeepDive]);
  // Review drills end with the review; queue drills load their own position.
  useEffect(() => {
    if (drill && drill.source !== 'queue' && reviewStatus !== 'done') setDrill(null);
  }, [drill, reviewStatus]);
  const drillCopy = useMemo(() => {
    if (!drill) return null;
    const fromQueue = drill.source === 'queue';
    if (drill.finished) {
      return fromQueue && puzzleSession
        ? {
            headline: t('drill.done', { found: puzzleSession.found, total: puzzleSession.cardIds.length }),
            detail: t('drill.doneQueue'),
          }
        : {
            headline: t('drill.done', { found: drill.found, total: drill.moments.length }),
            detail: t('drill.doneReview'),
          };
    }
    if (!drillMoment) return null;
    const side = drillMoment.side === 'red' ? t('side.red') : t('side.black');
    // Queue drills are asked from the root, so format from that board.
    const formatDrillMove = (uci: string) => fromQueue
      ? notationStyle === 'uci' ? formatUciMove(uci) : formatMoveInStyle(rootBoardSnapshot, uci, notationStyle)
      : formatReviewMoveText(drillMoment.nodeId, uci);
    const bestText = drillMoment.bestMove ? formatDrillMove(drillMoment.bestMove) : '';
    const attemptText = drill.attempt ? formatDrillMove(drill.attempt.uci) : '';
    const verdict = drill.verdict;
    if (!verdict) {
      return drill.attempt
        ? { headline: t('drill.checking'), detail: t('drill.played', { side, move: attemptText }) }
        : fromQueue
          ? {
              headline: t('drill.askQueue', { side }),
              detail: t('drill.askQueueDetail', {
                source: drillMoment.note,
                move: formatDrillMove(drillMoment.playedMove),
                quality: t(`qualityArticle.${drillMoment.quality}`),
              }),
            }
          : {
              headline: t('drill.askGame', { side }),
              detail: t('drill.askGameDetail', { ply: drillMoment.ply, quality: t(`qualityArticle.${drillMoment.quality}`) }),
            };
    }
    switch (verdict.kind) {
      case 'unavailable':
        return {
          headline: t('drill.notGraded'),
          detail: verdict.reason === 'bound' ? t('drill.notGradedBound') : t('drill.notGradedMissing'),
        };
      case 'best':
        return { headline: t('drill.best', { move: attemptText }), detail: '' };
      case 'good':
        return {
          headline: t('drill.good', { move: attemptText }),
          detail: t('drill.goodDetail', { loss: formatWinPercentLoss(verdict.winPercentLoss), move: bestText }),
        };
      case 'wrong':
        return {
          headline: t('drill.wrong', { move: attemptText }),
          detail: t('drill.wrongDetail', { quality: t(`quality.${verdict.quality}`), loss: formatWinPercentLoss(verdict.winPercentLoss) }),
        };
      case 'repeat':
        return { headline: t(fromQueue ? 'drill.repeatQueue' : 'drill.repeatGame', { move: attemptText }), detail: t('drill.repeatDetail') };
      case 'shown':
        return { headline: t('drill.shown', { move: bestText }), detail: '' };
    }
  }, [drill, drillMoment, formatReviewMoveText, notationStyle, puzzleSession, rootBoardSnapshot, t]);
  const drillVerdictKind = drill
    ? drill.finished ? 'finished' as const : drill.verdict?.kind ?? (drill.attempt ? 'pending' as const : 'asking' as const)
    : null;
  const drillIsLast = drill?.source === 'queue'
    ? Boolean(puzzleSession && puzzleSession.index >= puzzleSession.cardIds.length - 1)
    : Boolean(drill && drill.index >= drill.moments.length - 1);
  return { setDrill, drill, drillMoments, canStartDrill, drillMoment, drillParentNodeId, setPuzzleSession,
    puzzleSession, drillAsking, drillUnsolved, askDrillMoment, startMistakeDrill, nextDrillMoment, canRetryDrillAnalysis,
    retryDrillAnalysis, drillCopy, drillVerdictKind, drillIsLast };
}
