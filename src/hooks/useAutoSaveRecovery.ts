import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../i18n/messages/en/appStartup';
import type React from 'react';
import type * as AutoSaveWorker from '../utils/autoSaveWorker';
import { autoSaveWorkerModule } from '../utils/lazyModules';
import type { ShareLinkNotice } from '../utils/appUiTypes';
import { isWorthAutoSaving, type AutoSavedGame, type AutoSaveInput, type AutoSaveWriteResult } from '../utils/autoSave';
import { clearAutoSaveDraft, commitPreparedAutoSaveDraft, currentDraftId, readRecoveryState, readAutoSaveDrafts, writeAutoSaveDraft, type RecoveryDraft } from '../utils/autoSaveDrafts';
import { librarySource, resolveLibrarySource } from '../utils/librarySource';
import { useUndoTimeout } from './useUndoTimeout';
import { studyContent } from '../utils/studyContent';
import type { SavedGame } from '../utils/savedGameFormat';
import { createSavedGameId } from '../utils/savedGameId';
import type { Translate } from '../i18n/core';
import type { useStudyStorage } from './useStudyStorage';
import type { useGameClock } from './useGameClock';

type StudyStorage = ReturnType<typeof useStudyStorage>;

const AUTO_SAVE_DEBOUNCE_MS = 600;

export interface AutoSaveRecoveryDeps {
  t: Translate;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setShowNewGameMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setLoadedSavedStudy: React.Dispatch<React.SetStateAction<SavedGame | null>>;
  setShareLinkNotice: React.Dispatch<React.SetStateAction<ShareLinkNotice>>;
  resumeGameClock: ReturnType<typeof useGameClock>['resumeForNewGame'];
  checkpointBeforeReplaceRef: React.MutableRefObject<() => boolean>;
  /** A shared link is on the board; a study that needs no question then stays in the library. */
  hasIncomingLink: boolean;
  readLibraryGames: () => Promise<SavedGame[]>;
  recoveryCopy: StudyStorage['recoveryCopy'];
  currentGameSnapshot: StudyStorage['currentGameSnapshot'];
  recoveryHoldRef: React.MutableRefObject<RecoveryHold>;
  handleLoadGame: (game: SavedGame, initialPly?: number, openPrimaryLine?: boolean, selectedMoves?: string[], selectedPath?: number[]) => boolean;
}

/**
 * While a Train exercise borrows the board, the recovery copy stays that of the game waiting
 * behind it (`held`); `useAutoSaveRecovery` fills in the functions.
 */
export interface RecoveryHold {
  held: AutoSaveInput | null;
  /** The exercise is itself a game worth keeping (an endgame against the engine). */
  keepExercise: boolean;
  /** The recovery copy of what is on the board now. */
  capture: () => AutoSaveInput | null;
  persist: (snapshot: AutoSaveInput) => void;
  /** Keeps a copy among the recovery drafts, unless there is nothing worth keeping; false if it could not. */
  checkpoint: (snapshot: AutoSaveInput) => boolean;
}

export const emptyRecoveryHold: RecoveryHold = {
  held: null, keepExercise: false, capture: () => null, persist: () => undefined, checkpoint: () => true,
};

/** A draft set aside by "Start fresh", kept for the length of its undo toast. */
export interface DiscardedAutoSave {
  snapshot: AutoSavedGame;
  failed?: boolean;
  downloadFailed?: boolean;
}

/**
 * The recovery copy of the game in progress: the drafts offered once at startup (restore,
 * start fresh with an undo), the debounced auto-save (prepared in a worker when large), the
 * checkpoint taken before a game is replaced, and the flush when the page is hidden. The
 * copy keeps a timed game's clock (`recoveryCopy`); restoring resumes it.
 */
export function useAutoSaveRecovery(deps: AutoSaveRecoveryDeps) {
  const { t, setShowSettings, setShowNewGameMenu, setLoadedSavedStudy, setShareLinkNotice, resumeGameClock,
    checkpointBeforeReplaceRef, readLibraryGames, recoveryCopy, currentGameSnapshot, recoveryHoldRef,
    handleLoadGame, hasIncomingLink } = deps;
  // Auto-save: offer the last draft once, before the first write, so a fresh board
  // cannot overwrite it.
  const autoSaveCheckedRef = useRef(false);
  const [recoveryState, setRecoveryState] = useState(readRecoveryState);
  const { problems: recoveryProblems, drafts: recoveryDrafts } = recoveryState;
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryDownloadFailed, setRecoveryDownloadFailed] = useState(false);
  const [autoSaveRecovery, setAutoSaveRecovery] = useState<RecoveryDraft | null>(null);
  const [autoSaveChecked, setAutoSaveChecked] = useState(false);
  useEffect(() => {
    if (autoSaveCheckedRef.current) return;
    autoSaveCheckedRef.current = true;
    // Credentialless previews keep drafts only for the parent page's lifetime.
    const isolatedPreview = (window as Window & { credentialless?: boolean }).credentialless === true;
    const draft = isolatedPreview ? undefined : recoveryDrafts[0];
    const ask = () => { if (draft) setAutoSaveRecovery(draft); setAutoSaveChecked(true); };
    if (!draft?.sourceLibrary || draft.clock || recoveryDrafts.length > 1) { ask(); return; }
    // A study the library already holds word for word needs no question: it just reopens.
    void readLibraryGames().then(async games => {
      const source = resolveLibrarySource(draft.sourceLibrary, games);
      if (!source || studyContent(source) !== studyContent(draft.game)) { ask(); return; }
      if (!hasIncomingLink) await restoreDraftRef.current(draft);
      setAutoSaveChecked(true);
    }).catch(ask);
  }, [hasIncomingLink, readLibraryGames, recoveryDrafts]);
  useEffect(() => { void autoSaveWorkerModule.load().catch(() => undefined); }, []);
  const [autoSaveIssue, setAutoSaveIssue] = useState<'failed' | 'too-large' | null>(null);
  const autoSaveJobRef = useRef<AbortController | null>(null);
  // The moves on the board when a copy before replacing them failed. The next automatic save
  // of the same moves may well succeed; it must not take away the word of why nothing happened.
  const refusedMovesRef = useRef<string | null>(null);
  const settleAutoSave = useCallback((result: AutoSaveWriteResult, snapshot: AutoSaveInput, automatic: boolean) => {
    if (result === 'failed' || result === 'too-large') { setAutoSaveIssue(result); return; }
    if (automatic && refusedMovesRef.current === snapshot.moves.join()) return;
    refusedMovesRef.current = null;
    setAutoSaveIssue(null);
  }, []);
  const persistAutoSave = useCallback((snapshot: AutoSaveInput, automatic = false) => {
    autoSaveJobRef.current?.abort();
    autoSaveJobRef.current = null;
    settleAutoSave(writeAutoSaveDraft(snapshot), snapshot, automatic);
  }, [settleAutoSave]);
  // Rewritten as the stored evaluations and opening settle; the live eval is excluded
  // (see the ref above).
  useEffect(() => {
    // An exercise is on the board: the copy stays the waiting game's.
    if (!autoSaveChecked || autoSaveRecovery || recoveryHoldRef.current.held) return;
    const controller = new AbortController();
    const write = ({ prepareAutoSaveInWorker, shouldPrepareAutoSaveInWorker }: typeof AutoSaveWorker) => {
      const snapshot = recoveryCopy(currentGameSnapshot);
      if (!shouldPrepareAutoSaveInWorker(snapshot)) { persistAutoSave(snapshot, true); return; }
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = controller;
      void prepareAutoSaveInWorker(snapshot, controller.signal).then(prepared => {
        if (controller.signal.aborted || autoSaveJobRef.current !== controller) return;
        autoSaveJobRef.current = null;
        settleAutoSave(commitPreparedAutoSaveDraft(prepared), snapshot, true);
      }).catch(() => { /* Cancellation leaves the last durable snapshot intact. */ });
    };
    // The worker's client loads after first paint; a write due before then waits for it.
    const timeout = window.setTimeout(() => {
      const loaded = autoSaveWorkerModule.get();
      if (loaded) write(loaded);
      else void autoSaveWorkerModule.load().then(module => { if (!controller.signal.aborted) write(module); }, () => undefined);
    }, AUTO_SAVE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
      if (autoSaveJobRef.current === controller) autoSaveJobRef.current = null;
    };
  }, [autoSaveChecked, autoSaveRecovery, currentGameSnapshot, persistAutoSave, recoveryCopy, recoveryHoldRef, settleAutoSave]);
  const currentGameSnapshotRef = useRef(currentGameSnapshot);
  useLayoutEffect(() => {
    currentGameSnapshotRef.current = currentGameSnapshot;
  }, [currentGameSnapshot]);
  /**
   * Also flush on `pagehide`: mobile browsers can discard a background tab before the
   * debounce fires. The note draft is merged in since it has not reached the tree yet.
   */
  const recoverySnapshot = useCallback(() => recoveryCopy(currentGameSnapshotRef.current), [recoveryCopy]);
  const lastCheckpointRef = useRef<{ signature: string; id: string } | null>(null);
  useLayoutEffect(() => {
    const checkpoint = (snapshot: AutoSaveInput) => {
      if (!isWorthAutoSaving(snapshot)) return true;
      // The same game checkpointed twice is one copy, however its clock has moved.
      const { clock: _clock, ...game } = snapshot;
      const signature = JSON.stringify(game);
      if (signature === lastCheckpointRef.current?.signature && readAutoSaveDrafts().some(draft => draft.draftId === lastCheckpointRef.current?.id)) return true;
      const id = `checkpoint-${createSavedGameId()}`;
      const result = writeAutoSaveDraft(snapshot, undefined, Date.now(), id);
      if (result !== 'saved') {
        setAutoSaveIssue(result === 'too-large' ? 'too-large' : 'failed');
        refusedMovesRef.current = snapshot.moves.join();
        setShowNewGameMenu(false);
        setShowSettings(false);
        return false;
      }
      lastCheckpointRef.current = { signature, id };
      const drafts = readAutoSaveDrafts().filter(draft => draft.draftId !== currentDraftId);
      setRecoveryState(state => ({ ...state, drafts }));
      return true;
    };
    checkpointBeforeReplaceRef.current = () => {
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = null;
      const { held, keepExercise } = recoveryHoldRef.current;
      return (!held || checkpoint(held)) && ((held && !keepExercise) || checkpoint(recoverySnapshot()));
    };
    Object.assign(recoveryHoldRef.current, { capture: recoverySnapshot, persist: persistAutoSave, checkpoint });
  }, [recoverySnapshot, checkpointBeforeReplaceRef, persistAutoSave, recoveryHoldRef, setShowNewGameMenu, setShowSettings]);
  useEffect(() => {
    if (!autoSaveChecked || autoSaveRecovery) return;
    const flush = () => persistAutoSave(recoveryHoldRef.current.held ?? recoverySnapshot());
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [autoSaveChecked, autoSaveRecovery, persistAutoSave, recoveryHoldRef, recoverySnapshot]);
  /**
   * "Start fresh" discards the only copy of an unfinished game, so keep the snapshot for
   * the length of an undo toast.
   */
  const [discardedAutoSave, setDiscardedAutoSave] = useState<DiscardedAutoSave | null>(null);
  const discardedAutoSaveTimeout = useUndoTimeout(30000, () => setDiscardedAutoSave(null));
  const dismissDiscardedAutoSave = useCallback(() => {
    discardedAutoSaveTimeout.cancel();
    setDiscardedAutoSave(null);
  }, [discardedAutoSaveTimeout]);
  const dismissAutoSaveRecovery = useCallback(() => {
    const discarded = autoSaveRecovery;
    if (discarded) clearAutoSaveDraft(discarded.draftId);
    setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(draft => draft.draftId !== discarded?.draftId) }));
    setAutoSaveRecovery(null);
    if (!discarded || !isWorthAutoSaving(discarded.game)) return;
    setDiscardedAutoSave({ snapshot: discarded });
    // Longer than the other undos: the loss may only sink in after a look at the board.
    discardedAutoSaveTimeout.start();
  }, [autoSaveRecovery, discardedAutoSaveTimeout]);
  const undoDiscardedAutoSave = useCallback(() => {
    if (!discardedAutoSave) return;
    // Same path as Restore.
    if (!handleLoadGame(discardedAutoSave.snapshot.game)) {
      // Keep the toast; it is the only copy of the game.
      discardedAutoSaveTimeout.cancel();
      setDiscardedAutoSave({ snapshot: discardedAutoSave.snapshot, failed: true });
      return;
    }
    resumeGameClock(discardedAutoSave.snapshot.clock ?? null);
    // Write back immediately rather than after the debounce, so closing the tab cannot lose
    // the game again; `persistAutoSave` reports storage failures as usual.
    persistAutoSave({ ...discardedAutoSave.snapshot.game, sourceLibrary: discardedAutoSave.snapshot.sourceLibrary, clock: discardedAutoSave.snapshot.clock });
    dismissDiscardedAutoSave();
    const sourceLibrary = discardedAutoSave.snapshot.sourceLibrary;
    void readLibraryGames().then(games => setLoadedSavedStudy(resolveLibrarySource(sourceLibrary, games)));
  }, [discardedAutoSave, discardedAutoSaveTimeout, dismissDiscardedAutoSave, handleLoadGame, persistAutoSave, readLibraryGames, resumeGameClock, setLoadedSavedStudy]);
  const restoreDraft = useCallback(async (draft: RecoveryDraft) => {
    // Read before loading the game, so the source is resolved against the library as it is.
    const games = await readLibraryGames();
    const restored = handleLoadGame(draft.game);
    if (!restored) {
      setRecoveryError(t('app.recoveryLoadFailed'));
      return;
    }
    setRecoveryError(null);
    // A timed game comes back with the time each side had, stopped until play resumes.
    resumeGameClock(draft.clock ?? null);
    const source = resolveLibrarySource(draft.sourceLibrary, games);
    setLoadedSavedStudy(source);
    if (draft.sourceLibrary && !source) {
      setShareLinkNotice({ tone: 'warning', text: t('app.recoveredSeparate'), detail: t('app.recoveredSeparateDetail') });
    }
    if (restored && writeAutoSaveDraft({ ...draft.game, sourceLibrary: source ? librarySource(source) : undefined, clock: draft.clock }) === 'saved') {
      clearAutoSaveDraft(draft.draftId);
      setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(other => other.draftId !== draft.draftId) }));
    }
    setAutoSaveRecovery(null);
  }, [handleLoadGame, readLibraryGames, resumeGameClock, t, setLoadedSavedStudy, setShareLinkNotice]);
  const restoreDraftRef = useRef(restoreDraft);
  useLayoutEffect(() => { restoreDraftRef.current = restoreDraft; }, [restoreDraft]);
  const restoreAutoSavedGame = useCallback(async () => {
    if (autoSaveRecovery) await restoreDraft(autoSaveRecovery);
  }, [autoSaveRecovery, restoreDraft]);
  return { setRecoveryState, recoveryDrafts, recoveryProblems, recoveryError, setRecoveryError,
    setRecoveryDownloadFailed, recoveryDownloadFailed, autoSaveRecovery, setAutoSaveRecovery, autoSaveChecked,
    autoSaveIssue, persistAutoSave, discardedAutoSave, setDiscardedAutoSave, discardedAutoSaveTimeout,
    dismissDiscardedAutoSave, dismissAutoSaveRecovery, undoDiscardedAutoSave, restoreAutoSavedGame };
}
