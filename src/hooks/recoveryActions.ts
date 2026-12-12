/** Answering the recovery prompt (restore, start fresh, undo); bound by `useAutoSaveRecovery`. */
import '../i18n/messages/en/appStartup';
import { librarySource, resolveLibrarySource } from '../utils/librarySource';
import { isWorthAutoSaving } from '../utils/autoSave';
import { clearAutoSaveDraft, writeAutoSaveDraft } from '../utils/autoSaveDrafts';
import type { AutoSaveRecoveryContext } from './useAutoSaveRecovery';

export function dismissAutoSaveRecovery(ctx: AutoSaveRecoveryContext) {
  const { autoSaveRecovery, setRecoveryState, setAutoSaveRecovery, setDiscardedAutoSave, discardedAutoSaveTimeout } = ctx;
  const discarded = autoSaveRecovery;
  if (discarded) clearAutoSaveDraft(discarded.draftId);
  setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(draft => draft.draftId !== discarded?.draftId) }));
  setAutoSaveRecovery(null);
  if (!discarded || !isWorthAutoSaving(discarded.game)) return;
  setDiscardedAutoSave({ snapshot: discarded });
  // Longer than the other undos: the loss may only sink in after a look at the board.
  discardedAutoSaveTimeout.start();
}

export function undoDiscardedAutoSave(ctx: AutoSaveRecoveryContext) {
  const { setLoadedSavedStudy, resumeGameClock, readLibraryGames, handleLoadGame, setDiscardedAutoSave,
    discardedAutoSaveTimeout, discardedAutoSave, dismissDiscardedAutoSave, persistAutoSave } = ctx;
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
}

export async function restoreAutoSavedGame(ctx: AutoSaveRecoveryContext) {
  const { t, setLoadedSavedStudy, setShareLinkNotice, resumeGameClock, readLibraryGames, handleLoadGame,
    autoSaveRecovery, setRecoveryState, setAutoSaveRecovery, setRecoveryError } = ctx;
  if (!autoSaveRecovery) return;
  // Read before loading the game, so the source is resolved against the library as it is.
  const games = await readLibraryGames();
  const restored = handleLoadGame(autoSaveRecovery.game);
  if (!restored) {
    setRecoveryError(t('app.recoveryLoadFailed'));
    return;
  }
  setRecoveryError(null);
  // A timed game comes back with the time each side had, stopped until play resumes.
  resumeGameClock(autoSaveRecovery.clock ?? null);
  const source = resolveLibrarySource(autoSaveRecovery.sourceLibrary, games);
  setLoadedSavedStudy(source);
  if (autoSaveRecovery.sourceLibrary && !source) {
    setShareLinkNotice({ tone: 'warning', text: t('app.recoveredSeparate'), detail: t('app.recoveredSeparateDetail') });
  }
  if (restored && writeAutoSaveDraft({ ...autoSaveRecovery.game, sourceLibrary: source ? librarySource(source) : undefined, clock: autoSaveRecovery.clock }) === 'saved') {
    clearAutoSaveDraft(autoSaveRecovery.draftId);
    setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(draft => draft.draftId !== autoSaveRecovery.draftId) }));
  }
  setAutoSaveRecovery(null);
}
