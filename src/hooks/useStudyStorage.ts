import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { GameMode } from '../utils/gameModes';
import type { AiStrength } from '../utils/aiOpponent';
import { studyContentParts, studyDetailsContent, studyMoveContent } from '../utils/studyContent';
import { librarySource } from '../utils/librarySource';
import { useUndoTimeout } from './useUndoTimeout';
import { useLazyActions } from './useLazyActions';
import { studyStorageActionsModule } from '../utils/lazyModules';
import type { MoveRecord, MoveTreeSnapshot } from './useXiangqi';
import { START_POSITION_FEN, type Side } from '../utils/xiangqi';
import { createSavedMoveTreeSerializer, serializeSavedMoveTree } from '../utils/savedMoveTree';
import type { SavedGame } from '../utils/savedGameFormat';
import { distinctMoveTreePath } from '../utils/moveTreePath';
import { normalizeMoveComment } from '../utils/moveComment';
import { peekLiveAnalysis, type LiveAnalysisSource } from './useLiveAnalysis';
import { readSnapshotEval } from '../utils/liveAnalysis';
import { makeReviewLineSignatureFromMoves } from '../utils/review';
import type { Translate } from '../i18n/core';
import type { GameResult, MoveTreeNode, MoveTreeStructure, RootPosition } from './useXiangqi';
import type { GameMetadata } from '../utils/gameMetadata';
import type { ReviewStatus } from './useGameReview';
import type { ReviewSummary } from '../utils/review';
import type { RecordedResult } from '../utils/recordedResult';
import type { useGameClock } from './useGameClock';
import type { useGameLibrary } from './useGameLibrary';

type GameLibrary = ReturnType<typeof useGameLibrary>;

export interface StudyStorageDeps {
  t: Translate;
  gameMode: GameMode;
  aiStrength: AiStrength;
  libraryWritePending: boolean;
  setLibraryWritePending: React.Dispatch<React.SetStateAction<boolean>>;
  libraryWritePendingRef: React.MutableRefObject<boolean>;
  loadedSavedStudy: SavedGame | null;
  setLoadedSavedStudy: React.Dispatch<React.SetStateAction<SavedGame | null>>;
  setLastSaveWasUpdate: React.Dispatch<React.SetStateAction<boolean>>;
  currentMoveIndex: number;
  currentNodeId: string;
  rootNodeId: string;
  gameIdentity: RootPosition;
  gameMetadata: GameMetadata | undefined;
  treeNodes: Record<string, MoveTreeNode>;
  moveStructure: MoveTreeStructure;
  activeLineNodeIds: string[];
  rootFen: string;
  gameResult: GameResult;
  sideToMove: Side;
  deleteNode: (nodeId: string) => boolean;
  captureTreeSnapshot: () => MoveTreeSnapshot;
  restoreDeletedSubtree: (snapshot: MoveTreeSnapshot, removedId: string) => boolean;
  hasMoveTreeMoves: boolean;
  hasStudyBranches: boolean;
  hasAnnotatedStudyMoves: boolean;
  /** The timed game's clock for the recovery copy; library saves leave it out. */
  saveGameClock: ReturnType<typeof useGameClock>['save'];
  reviewStatus: ReviewStatus;
  reviewSummary: ReviewSummary | null;
  handleCancelReview: () => void;
  reviewMatchesActiveLine: boolean;
  reviewedHistory: MoveRecord[];
  clearBoardMarkers: () => void;
  liveAnalysisRef: React.MutableRefObject<LiveAnalysisSource>;
  rootComment: string | undefined;
  rootResult: RecordedResult | undefined;
  selectedRecordedResult: RecordedResult | undefined;
  mainLinePinned: true | undefined;
  exportOpeningName: string | undefined;
  updateGameInLibrary: GameLibrary['update'];
  saveGameToLibrary: GameLibrary['save'];
  savedGames: SavedGame[];
  deleteGameFromLibrary: (id: string) => Promise<boolean>;
  restoreGameToLibrary: (game: SavedGame) => Promise<boolean>;
  setSavedToast: React.Dispatch<React.SetStateAction<boolean>>;
  setSaveFailedToast: React.Dispatch<React.SetStateAction<boolean>>;
  savedToastTimerRef: React.MutableRefObject<number | null>;
  moveCommentDraft: string;
  moveCommentEditRef: React.MutableRefObject<{ gameIdentity: object; nodeId: string; draft: string; } | null>;
  treeNodesRef: React.MutableRefObject<Record<string, MoveTreeNode>>;
  commitMoveComment: () => void;
  setMoveCommentRestoreVersion: React.Dispatch<React.SetStateAction<number>>;
  canSaveCurrentPosition: boolean;
}

/** A game as the library stores it, before it gets an id and a save time. */
type StoredGame = Omit<SavedGame, 'id' | 'savedAt'>;

/** What the save and delete commands in `studyStorageActions` read: the deps plus this hook's own state. */
export interface StudyStorageContext extends StudyStorageDeps {
  /** The current game as a library save stores it, pending note included. */
  storedSnapshot: () => StoredGame;
  reportSaveResult: (saved: SavedGame | null) => void;
  currentSaveIdentityRef: React.MutableRefObject<RootPosition>;
  deleteUndo: DeleteUndo | null;
  setDeleteUndo: React.Dispatch<React.SetStateAction<DeleteUndo | null>>;
  deleteUndoTimeout: ReturnType<typeof useUndoTimeout>;
  dismissDeleteUndo: () => void;
  libraryUndo: LibraryUndo | null;
  setLibraryUndo: React.Dispatch<React.SetStateAction<LibraryUndo | null>>;
  libraryUndoTimeout: ReturnType<typeof useUndoTimeout>;
  libraryUndoVersionRef: React.MutableRefObject<number>;
  libraryUndoButtonRef: React.RefObject<HTMLButtonElement>;
  focusUndoRetryRef: React.MutableRefObject<boolean>;
  dismissLibraryUndo: () => void;
}

/** A deleted move and what it took with it, while its undo toast is up. */
type DeleteUndo = { snapshot: MoveTreeSnapshot; removed: number; nodeId: string };
/** A deleted saved study, while its undo toast is up. */
type LibraryUndo = { game: SavedGame; failed?: boolean; pending?: boolean; downloadFailed?: boolean };

/**
 * The current game as stored: the snapshot that library saves and recovery copies are made
 * from, the saved-study indicator, saving and updating a study, and the undoable deletes
 * of a move or a saved game.
 */
export function useStudyStorage(deps: StudyStorageDeps) {
  const { t, gameMode, libraryWritePending, loadedSavedStudy, setLoadedSavedStudy, currentMoveIndex, currentNodeId,
    rootNodeId, gameIdentity, gameMetadata, treeNodes, moveStructure, activeLineNodeIds, rootFen, gameResult,
    sideToMove, hasMoveTreeMoves, hasStudyBranches, hasAnnotatedStudyMoves, saveGameClock, reviewSummary,
    reviewMatchesActiveLine, reviewedHistory, liveAnalysisRef, rootComment, rootResult, selectedRecordedResult,
    mainLinePinned, exportOpeningName, setSavedToast, setSaveFailedToast, savedToastTimerRef, moveCommentDraft,
    moveCommentEditRef, treeNodesRef, canSaveCurrentPosition } = deps;
  const savedReviewSnapshot = useMemo(() => {
    if (!reviewSummary) return undefined;
    return {
      summary: reviewSummary,
      annotations: reviewedHistory.map((record, moveIndex) => ({
        moveIndex,
        evalScore: record.evalScore,
        evalScoreKind: record.evalScoreKind,
        bestMove: record.bestMove,
        bestLine: record.bestLine,
        quality: record.quality,
        swing: record.swing,
        winPercentLoss: record.winPercentLoss,
        reviewNote: record.reviewNote,
        reviewLabel: record.reviewLabel,
      })),
    };
  }, [reviewedHistory, reviewSummary]);
  /**
   * Live eval read through a ref at write time, not as a memo dep, so streaming info does
   * not rebuild the snapshot or keep resetting the auto-save debounce.
   */
  // While a bound is live, keep the position's stored exact reading.
  const readCurrentSnapshotEval = () => readSnapshotEval(peekLiveAnalysis(liveAnalysisRef.current), sideToMove, treeNodes[currentNodeId]?.record);
  const snapshotEvalRef = useRef(readCurrentSnapshotEval);
  snapshotEvalRef.current = readCurrentSnapshotEval;
  // Serialize only when the tree changes or a compact line needs its continuation.
  const savedLineLength = reviewMatchesActiveLine ? activeLineNodeIds.length : currentMoveIndex + 1;
  const needsSnapshotTree = hasMoveTreeMoves && Boolean(mainLinePinned || hasStudyBranches || hasAnnotatedStudyMoves
    || savedLineLength === 0 || savedLineLength < activeLineNodeIds.length);
  // Recovery and the saved-study indicator share one serialization.
  const [serializeStudyTree] = useState(createSavedMoveTreeSerializer);
  const fullStudyTree = useMemo(() => {
    if (needsSnapshotTree || loadedSavedStudy) return serializeStudyTree(treeNodes, rootNodeId);
    serializeStudyTree.clear();
    return undefined;
  }, [needsSnapshotTree, loadedSavedStudy, treeNodes, rootNodeId, serializeStudyTree]);
  const snapshotMoveTree = needsSnapshotTree ? fullStudyTree : undefined;
  const snapshotMoveTreePath = useMemo(() => needsSnapshotTree
    ? distinctMoveTreePath(moveStructure, rootNodeId, activeLineNodeIds.slice(0, savedLineLength)) : undefined,
  [needsSnapshotTree, moveStructure, rootNodeId, activeLineNodeIds, savedLineLength]);
  const currentGameSnapshot = useMemo(() => {
    // The whole line when it is the reviewed one; otherwise up to the cursor and no
    // review, so annotations are never attached to the wrong moves.
    const saveNodeIds = reviewMatchesActiveLine
      ? activeLineNodeIds
      : activeLineNodeIds.slice(0, currentMoveIndex + 1);
    const moves = saveNodeIds
      .map(id => treeNodes[id]?.record?.uci)
      .filter((uci): uci is string => Boolean(uci));
    return {
      gameMode,
      sourceLibrary: loadedSavedStudy ? librarySource(loadedSavedStudy) : undefined,
      metadata: gameMetadata,
      rootComment,
      rootResult,
      mainLinePinned,
      moves,
      cursorPly: currentMoveIndex + 1,
      ...(snapshotMoveTreePath ? { moveTreePath: snapshotMoveTreePath } : {}),
      opening: exportOpeningName,
      startFen: rootFen !== START_POSITION_FEN ? rootFen : undefined,
      result: ((gameResult ?? selectedRecordedResult) === 'red-wins' ? 'red' : (gameResult ?? selectedRecordedResult) === 'black-wins' ? 'black' : (gameResult ?? selectedRecordedResult) === 'draw' ? 'draw' : 'ongoing') as SavedGame['result'],
      moveTree: snapshotMoveTree,
      review: reviewMatchesActiveLine && reviewSummary
        ? {
            ...savedReviewSnapshot!,
            summary: {
              ...reviewSummary,
              lineSignature: makeReviewLineSignatureFromMoves(moves),
            },
          }
        : undefined,
    };
  }, [loadedSavedStudy, selectedRecordedResult, activeLineNodeIds, currentMoveIndex, exportOpeningName, gameMetadata, gameMode, gameResult, snapshotMoveTree, snapshotMoveTreePath, reviewMatchesActiveLine, reviewSummary, rootFen, rootComment, rootResult, mainLinePinned, savedReviewSnapshot, treeNodes]);
  const currentStudyMoveContent = useMemo(() => loadedSavedStudy
    ? studyMoveContent({ moves: [], moveTree: fullStudyTree }) : null, [loadedSavedStudy, fullStudyTree]);
  const currentStudyDetailsContent = useMemo(() => studyDetailsContent({ gameMode,
    startFen: rootFen, rootComment, rootResult, mainLinePinned, metadata: gameMetadata,
    review: currentGameSnapshot.review }), [gameMode, rootFen, rootComment, rootResult, mainLinePinned, gameMetadata, currentGameSnapshot.review]);
  const savedStudyContent = useMemo(() => loadedSavedStudy ? studyContentParts(loadedSavedStudy) : null, [loadedSavedStudy]);
  const commentStillPending = normalizeMoveComment(moveCommentDraft) !== normalizeMoveComment(
    currentNodeId === rootNodeId ? treeNodes[rootNodeId]?.comment : treeNodes[currentNodeId]?.record?.comment);
  const studyModified = Boolean(loadedSavedStudy && (currentStudyMoveContent !== savedStudyContent?.moves
    || currentStudyDetailsContent !== savedStudyContent?.details || commentStillPending));
  const emptySavedStudy = Boolean(loadedSavedStudy && studyModified && !canSaveCurrentPosition && !libraryWritePending);
  const studySaveLabel = libraryWritePending ? t('study.saving') : !loadedSavedStudy ? t('study.unsaved') : studyModified ? t('study.modified') : t('study.saved');
  const mobileStudySaveLabel = libraryWritePending ? t('study.saving') : !loadedSavedStudy ? t('mobile.saveStudy') : studyModified ? t('mobile.saveChanges') : t('study.saved');
  const snapshotForStorage = useCallback((snapshot: typeof currentGameSnapshot) => {
    const finalEval = snapshotEvalRef.current();
    let stored = {
      ...snapshot,
      finalEval: finalEval.score,
      finalEvalKind: finalEval.kind,
    };
    const pending = moveCommentEditRef.current;
    if (pending?.gameIdentity !== gameIdentity) return stored;
    const node = treeNodesRef.current[pending.nodeId];
    const normalized = normalizeMoveComment(pending.draft);
    if (pending.nodeId === rootNodeId) {
      stored = { ...stored, rootComment: normalized };
    } else if (node?.record && normalized !== node.record.comment) {
      const record = { ...node.record };
      if (normalized) record.comment = normalized;
      else delete record.comment;
      const patched = { ...treeNodesRef.current, [pending.nodeId]: { ...node, record } };
      stored = { ...stored, moveTree: serializeSavedMoveTree(patched, rootNodeId) };
    }
    return stored;
  }, [gameIdentity, rootNodeId, moveCommentEditRef, treeNodesRef]);
  /** The recovery copy also keeps a timed game's clock; a library save never does. */
  const recoveryCopy = useCallback(
    (snapshot: typeof currentGameSnapshot) => ({ ...snapshotForStorage(snapshot), clock: saveGameClock() }),
    [saveGameClock, snapshotForStorage]);
  const reportSaveResult = useCallback((saved: SavedGame | null) => {
    if (saved) setLoadedSavedStudy(saved);
    if (savedToastTimerRef.current !== null) {
      window.clearTimeout(savedToastTimerRef.current);
      savedToastTimerRef.current = null;
    }
    setSavedToast(Boolean(saved));
    setSaveFailedToast(!saved);
    // Recovery instructions persist until dismissed, saved or replaced; success fades.
    if (saved) savedToastTimerRef.current = window.setTimeout(() => {
      savedToastTimerRef.current = null;
      setSavedToast(false);
    }, 1800);
  }, [savedToastTimerRef, setLoadedSavedStudy, setSaveFailedToast, setSavedToast]);
  const currentSaveIdentityRef = useRef(gameIdentity);
  useLayoutEffect(() => { currentSaveIdentityRef.current = gameIdentity; }, [gameIdentity]);
  const { saveCurrentStudy, handleDeleteNode, handleDeleteSavedGame, handleUndoLibraryDelete, handleUndoDelete }
    = useLazyActions(studyStorageActionsModule, (): StudyStorageContext => ({
      ...deps, storedSnapshot: () => snapshotForStorage(currentGameSnapshot), reportSaveResult, currentSaveIdentityRef, deleteUndo,
      setDeleteUndo, deleteUndoTimeout, dismissDeleteUndo, libraryUndo, setLibraryUndo, libraryUndoTimeout,
      libraryUndoVersionRef, libraryUndoButtonRef, focusUndoRetryRef, dismissLibraryUndo,
    }));
  const handleSaveGame = useCallback(() => saveCurrentStudy(false), [saveCurrentStudy]);
  const handleUpdateSavedStudy = useCallback(() => saveCurrentStudy(true), [saveCurrentStudy]);
  /** Deletions are undoable for a few seconds instead of confirmed up front. */
  const [deleteUndo, setDeleteUndo] = useState<DeleteUndo | null>(null);
  const deleteUndoTimeout = useUndoTimeout(10000, () => setDeleteUndo(null));
  const dismissDeleteUndo = useCallback(() => {
    deleteUndoTimeout.cancel();
    setDeleteUndo(null);
  }, [deleteUndoTimeout]);
  // A new game may share the root FEN; identity changes on reset, import and load.
  useEffect(() => { dismissDeleteUndo(); }, [dismissDeleteUndo, gameIdentity]);
  /**
   * Deleting a saved study gets the same undo toast as deleting a move. The record is
   * captured first and restored under its own id, so references to it stay valid.
   */
  const [libraryUndo, setLibraryUndo] = useState<LibraryUndo | null>(null);
  const libraryUndoTimeout = useUndoTimeout(10000, () => setLibraryUndo(null));
  const libraryUndoVersionRef = useRef(0);
  const libraryUndoButtonRef = useRef<HTMLButtonElement>(null);
  const focusUndoRetryRef = useRef(false);
  useLayoutEffect(() => {
    if (!focusUndoRetryRef.current || libraryUndo?.pending) return;
    focusUndoRetryRef.current = false;
    // Disabling the pending button can blur it; refocus only if focus did not move on.
    if (libraryUndo?.failed && (document.activeElement === document.body || document.activeElement === libraryUndoButtonRef.current)) {
      libraryUndoButtonRef.current?.focus({ preventScroll: true });
      libraryUndoButtonRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [libraryUndo]);
  const dismissLibraryUndo = useCallback(() => {
    libraryUndoVersionRef.current += 1;
    libraryUndoTimeout.cancel();
    setLibraryUndo(null);
  }, [libraryUndoTimeout]);
  return { currentGameSnapshot, emptySavedStudy, studySaveLabel, mobileStudySaveLabel, recoveryCopy, handleSaveGame,
    handleUpdateSavedStudy, deleteUndo, deleteUndoTimeout, dismissDeleteUndo, handleDeleteNode, libraryUndo,
    setLibraryUndo, libraryUndoTimeout, libraryUndoButtonRef, dismissLibraryUndo, handleDeleteSavedGame,
    handleUndoLibraryDelete, handleUndoDelete };
}
