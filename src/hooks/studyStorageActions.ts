/** Saving the study and deleting moves or saved studies, with their undo; bound by `useStudyStorage`. */
import type { StudyStorageContext } from './useStudyStorage';

export async function saveCurrentStudy(ctx: StudyStorageContext, update: boolean) {
  const { setLibraryWritePending, libraryWritePendingRef, loadedSavedStudy, setLastSaveWasUpdate,
    gameIdentity, updateGameInLibrary, saveGameToLibrary, commitMoveComment, storedSnapshot, reportSaveResult,
    currentSaveIdentityRef, aiStrength } = ctx;
  if (libraryWritePendingRef.current || (update && !loadedSavedStudy)) return;
  libraryWritePendingRef.current = true;
  setLibraryWritePending(true);
  commitMoveComment();
  const snapshot = { ...storedSnapshot(), aiLevel: (update && loadedSavedStudy?.aiLevel) || aiStrength };
  setLastSaveWasUpdate(update);
  try {
    const { gameMode: mode, moves, ...rest } = snapshot;
    const saved = update && loadedSavedStudy
      ? await updateGameInLibrary(loadedSavedStudy, snapshot)
      : await saveGameToLibrary(mode, moves, rest);
    // A queued save belongs to the study that requested it.
    if (currentSaveIdentityRef.current === gameIdentity) reportSaveResult(saved);
  } finally {
    libraryWritePendingRef.current = false;
    setLibraryWritePending(false);
  }
}

export function handleDeleteNode(ctx: StudyStorageContext, nodeId: string) {
  const { rootNodeId, treeNodes, deleteNode, captureTreeSnapshot, reviewStatus, handleCancelReview,
    clearBoardMarkers, deleteUndoTimeout, setDeleteUndo } = ctx;
  if (nodeId === rootNodeId) return;
  if (reviewStatus === 'running') handleCancelReview();
  clearBoardMarkers();
  const snapshot = captureTreeSnapshot();
  let removed = 0;
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    removed += 1;
    stack.push(...(treeNodes[id]?.childrenIds ?? []));
  }
  if (!deleteNode(nodeId)) return;
  setDeleteUndo({ snapshot, removed, nodeId });
  deleteUndoTimeout.start();
}

export async function handleDeleteSavedGame(ctx: StudyStorageContext, id: string): Promise<boolean> {
  const { savedGames, deleteGameFromLibrary, libraryUndoTimeout, libraryUndoVersionRef, setLibraryUndo } = ctx;
  const removed = savedGames.find((game) => game.id === id);
  if (!await deleteGameFromLibrary(id)) return false;
  if (!removed) return true;
  libraryUndoVersionRef.current += 1;
  setLibraryUndo({ game: removed });
  libraryUndoTimeout.start();
  return true;
}

export async function handleUndoLibraryDelete(ctx: StudyStorageContext) {
  const { restoreGameToLibrary, libraryUndo, libraryUndoTimeout, libraryUndoVersionRef, libraryUndoButtonRef,
    focusUndoRetryRef, dismissLibraryUndo, setLibraryUndo } = ctx;
  if (!libraryUndo || libraryUndo.pending) return;
  // Undo outlives its expiry while another tab holds the library lock.
  const version = libraryUndoVersionRef.current;
  const hadFocus = document.activeElement === libraryUndoButtonRef.current;
  libraryUndoTimeout.cancel();
  setLibraryUndo({ ...libraryUndo, pending: true });
  const restored = await restoreGameToLibrary(libraryUndo.game);
  if (version !== libraryUndoVersionRef.current) return;
  if (restored) {
    dismissLibraryUndo();
    return;
  }
  // Storage can refuse; keep the toast up and say so.
  focusUndoRetryRef.current = hadFocus;
  setLibraryUndo({ game: libraryUndo.game, failed: true });
}

export function handleUndoDelete(ctx: StudyStorageContext) {
  const { restoreDeletedSubtree, reviewStatus, handleCancelReview, clearBoardMarkers,
    setMoveCommentRestoreVersion, deleteUndo, dismissDeleteUndo } = ctx;
  if (!deleteUndo) return;
  if (reviewStatus === 'running') handleCancelReview();
  clearBoardMarkers();
  if (restoreDeletedSubtree(deleteUndo.snapshot, deleteUndo.nodeId)) {
    setMoveCommentRestoreVersion(version => version + 1);
  }
  dismissDeleteUndo();
}
