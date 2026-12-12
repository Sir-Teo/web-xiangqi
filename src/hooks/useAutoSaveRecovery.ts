import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import type * as AutoSaveWorker from '../utils/autoSaveWorker';
import { autoSaveWorkerModule, recoveryActionsModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import type { ShareLinkNotice } from '../utils/appUiTypes';
import { isWorthAutoSaving, type AutoSavedGame, type AutoSaveInput } from '../utils/autoSave';
import { commitPreparedAutoSaveDraft, currentDraftId, readRecoveryState, readAutoSaveDrafts, writeAutoSaveDraft, type RecoveryDraft } from '../utils/autoSaveDrafts';
import { useUndoTimeout } from './useUndoTimeout';
import type { SavedGame } from '../utils/savedGameFormat';
import { createSavedGameId } from '../utils/savedGameId';
import type { Translate } from '../i18n/core';
import type { useStudyStorage } from './useStudyStorage';
import type { useGameClock } from './useGameClock';
import type { RecoveryState } from '../utils/autoSaveDrafts';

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
  readLibraryGames: () => Promise<SavedGame[]>;
  recoveryCopy: StudyStorage['recoveryCopy'];
  currentGameSnapshot: StudyStorage['currentGameSnapshot'];
  handleLoadGame: (game: SavedGame, initialPly?: number, openPrimaryLine?: boolean, selectedMoves?: string[], selectedPath?: number[]) => boolean;
}

/** A draft set aside by "Start fresh", kept for the length of its undo toast. */
export interface DiscardedAutoSave {
  snapshot: AutoSavedGame;
  failed?: boolean;
  downloadFailed?: boolean;
}

/** What the handlers in `recoveryActions.ts` read: the deps plus this hook's state. */
export interface AutoSaveRecoveryContext extends AutoSaveRecoveryDeps {
  autoSaveRecovery: RecoveryDraft | null;
  setAutoSaveRecovery: React.Dispatch<React.SetStateAction<RecoveryDraft | null>>;
  setRecoveryState: React.Dispatch<React.SetStateAction<RecoveryState>>;
  setRecoveryError: React.Dispatch<React.SetStateAction<string | null>>;
  discardedAutoSave: DiscardedAutoSave | null;
  setDiscardedAutoSave: React.Dispatch<React.SetStateAction<DiscardedAutoSave | null>>;
  discardedAutoSaveTimeout: ReturnType<typeof useUndoTimeout>;
  dismissDiscardedAutoSave: () => void;
  persistAutoSave: (snapshot: AutoSaveInput) => void;
}

/**
 * The recovery copy of the game in progress: the drafts offered once at startup (restore,
 * start fresh with an undo), the debounced auto-save (prepared in a worker when large), the
 * checkpoint taken before a game is replaced, and the flush when the page is hidden. The
 * copy keeps a timed game's clock (`recoveryCopy`); restoring resumes it.
 */
export function useAutoSaveRecovery(deps: AutoSaveRecoveryDeps) {
  const { setShowSettings, setShowNewGameMenu, checkpointBeforeReplaceRef, recoveryCopy, currentGameSnapshot } = deps;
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
    if (recoveryDrafts.length && !isolatedPreview) setAutoSaveRecovery(recoveryDrafts[0]);
    setAutoSaveChecked(true);
  }, [recoveryDrafts]);
  const [autoSaveIssue, setAutoSaveIssue] = useState<'failed' | 'too-large' | null>(null);
  const autoSaveJobRef = useRef<AbortController | null>(null);
  const persistAutoSave = useCallback((snapshot: AutoSaveInput) => {
    autoSaveJobRef.current?.abort();
    autoSaveJobRef.current = null;
    const result = writeAutoSaveDraft(snapshot);
    setAutoSaveIssue(result === 'failed' || result === 'too-large' ? result : null);
  }, []);
  // Rewritten as the stored evaluations and opening settle; the live eval is excluded
  // (see the ref above).
  useEffect(() => {
    if (!autoSaveChecked || autoSaveRecovery) return;
    const controller = new AbortController();
    const write = ({ prepareAutoSaveInWorker, shouldPrepareAutoSaveInWorker }: typeof AutoSaveWorker) => {
      const snapshot = recoveryCopy(currentGameSnapshot);
      if (!shouldPrepareAutoSaveInWorker(snapshot)) { persistAutoSave(snapshot); return; }
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = controller;
      void prepareAutoSaveInWorker(snapshot, controller.signal).then(prepared => {
        if (controller.signal.aborted || autoSaveJobRef.current !== controller) return;
        autoSaveJobRef.current = null;
        const result = commitPreparedAutoSaveDraft(prepared);
        setAutoSaveIssue(result === 'failed' || result === 'too-large' ? result : null);
      }).catch(() => { /* Cancellation leaves the last durable snapshot intact. */ });
    };
    // The worker's client loads on idle; a write due before then waits for it.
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
  }, [autoSaveChecked, autoSaveRecovery, currentGameSnapshot, persistAutoSave, recoveryCopy]);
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
    checkpointBeforeReplaceRef.current = () => {
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = null;
      const snapshot = recoverySnapshot();
      if (!isWorthAutoSaving(snapshot)) return true;
      // The same game checkpointed twice is one copy, however its clock has moved.
      const { clock: _clock, ...game } = snapshot;
      const signature = JSON.stringify(game);
      if (signature === lastCheckpointRef.current?.signature && readAutoSaveDrafts().some(draft => draft.draftId === lastCheckpointRef.current?.id)) return true;
      const id = `checkpoint-${createSavedGameId()}`;
      const result = writeAutoSaveDraft(snapshot, undefined, Date.now(), id);
      if (result !== 'saved') {
        setAutoSaveIssue(result === 'too-large' ? 'too-large' : 'failed');
        setShowNewGameMenu(false);
        setShowSettings(false);
        return false;
      }
      lastCheckpointRef.current = { signature, id };
      const drafts = readAutoSaveDrafts().filter(draft => draft.draftId !== currentDraftId);
      setRecoveryState(state => ({ ...state, drafts }));
      return true;
    };
  }, [recoverySnapshot, checkpointBeforeReplaceRef, setShowNewGameMenu, setShowSettings]);
  useEffect(() => {
    if (!autoSaveChecked || autoSaveRecovery) return;
    const flush = () => persistAutoSave(recoverySnapshot());
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [autoSaveChecked, autoSaveRecovery, persistAutoSave, recoverySnapshot]);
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
  const { dismissAutoSaveRecovery, undoDiscardedAutoSave, restoreAutoSavedGame } = useLazyActions(recoveryActionsModule,
    () => ({ ...deps, autoSaveRecovery, setAutoSaveRecovery, setRecoveryState, setRecoveryError, discardedAutoSave,
      setDiscardedAutoSave, discardedAutoSaveTimeout, dismissDiscardedAutoSave, persistAutoSave }));
  return { setRecoveryState, recoveryDrafts, recoveryProblems, recoveryError, setRecoveryError,
    setRecoveryDownloadFailed, recoveryDownloadFailed, autoSaveRecovery, setAutoSaveRecovery, autoSaveChecked,
    autoSaveIssue, persistAutoSave, discardedAutoSave, setDiscardedAutoSave, discardedAutoSaveTimeout,
    dismissDiscardedAutoSave, dismissAutoSaveRecovery, undoDiscardedAutoSave, restoreAutoSavedGame };
}
