import type { Dispatch, FocusEvent, RefObject, SetStateAction } from 'react';
import { downloadRecoveryGame } from '../../utils/recoveryDownload';
import { IconX } from '../icons';
import { downloadTextFile } from '../../utils/fileOutput';
import type { RecoveryProblem } from '../../utils/autoSaveDrafts';
import type { RecoveryState } from '../../utils/autoSaveDrafts';
import type { AutoSavedGame } from '../../utils/autoSave';
import type { SavedGame } from '../../utils/savedGameFormat';
import type { MoveTreeSnapshot } from '../../hooks/useXiangqi';
import type { RecoveryDraft } from '../../utils/autoSaveDrafts';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/notices';

export interface NoticeStackProps {
  discardedAutoSave: { snapshot: AutoSavedGame; failed?: boolean; downloadFailed?: boolean; } | null;
  discardedAutoSaveTimeout: { start: () => void; cancel: () => void; bindings: { ref: RefObject<HTMLDivElement>; onFocusCapture: () => void; onBlurCapture: (event: FocusEvent<HTMLDivElement>) => void; onPointerEnter: () => void; onPointerLeave: () => void; }; };
  setDiscardedAutoSave: Dispatch<SetStateAction<{ snapshot: AutoSavedGame; failed?: boolean; downloadFailed?: boolean; } | null>>;
  undoDiscardedAutoSave: () => void;
  dismissDiscardedAutoSave: () => void;
  libraryUndo: { game: SavedGame; failed?: boolean; pending?: boolean; downloadFailed?: boolean; } | null;
  libraryUndoTimeout: { start: () => void; cancel: () => void; bindings: { ref: RefObject<HTMLDivElement>; onFocusCapture: () => void; onBlurCapture: (event: FocusEvent<HTMLDivElement>) => void; onPointerEnter: () => void; onPointerLeave: () => void; }; };
  libraryUndoButtonRef: RefObject<HTMLButtonElement>;
  handleUndoLibraryDelete: () => Promise<void>;
  setLibraryUndo: Dispatch<SetStateAction<{ game: SavedGame; failed?: boolean; pending?: boolean; downloadFailed?: boolean; } | null>>;
  dismissLibraryUndo: () => void;
  deleteUndo: { snapshot: MoveTreeSnapshot; removed: number; nodeId: string; } | null;
  deleteUndoTimeout: { start: () => void; cancel: () => void; bindings: { ref: RefObject<HTMLDivElement>; onFocusCapture: () => void; onBlurCapture: (event: FocusEvent<HTMLDivElement>) => void; onPointerEnter: () => void; onPointerLeave: () => void; }; };
  handleUndoDelete: () => void;
  dismissDeleteUndo: () => void;
  moveCapacityError: string | null;
  dismissMoveCapacityError: () => void;
  saveFailedToast: boolean;
  librarySaveError: string | null;
  setSaveFailedToast: Dispatch<SetStateAction<boolean>>;
  openLibraryPanel: () => void;
  recoveryProblems: RecoveryProblem[];
  autoSaveRecovery: RecoveryDraft | null;
  setRecoveryDownloadFailed: Dispatch<SetStateAction<boolean>>;
  recoveryDownloadFailed: boolean;
  setRecoveryState: Dispatch<SetStateAction<RecoveryState>>;
  autoSaveIssue: "failed" | "too-large" | null;
  handleDownloadPgn: () => void;
  exportFailureKey: ExportFailureKey | null;
  /** Saves the current game again after an autosave failed. */
  retryAutoSave: () => void;
  emptySavedStudy: boolean;
}

export function NoticeStack({
  discardedAutoSave,
  discardedAutoSaveTimeout,
  setDiscardedAutoSave,
  undoDiscardedAutoSave,
  dismissDiscardedAutoSave,
  libraryUndo,
  libraryUndoTimeout,
  libraryUndoButtonRef,
  handleUndoLibraryDelete,
  setLibraryUndo,
  dismissLibraryUndo,
  deleteUndo,
  deleteUndoTimeout,
  handleUndoDelete,
  dismissDeleteUndo,
  moveCapacityError,
  dismissMoveCapacityError,
  saveFailedToast,
  librarySaveError,
  setSaveFailedToast,
  openLibraryPanel,
  recoveryProblems,
  autoSaveRecovery,
  setRecoveryDownloadFailed,
  recoveryDownloadFailed,
  setRecoveryState,
  autoSaveIssue,
  handleDownloadPgn,
  exportFailureKey,
  retryAutoSave,
  emptySavedStudy,
}: NoticeStackProps) {
  const { t } = useI18n();
  const discardedMoves = discardedAutoSave?.snapshot.game.moves.length ?? 0;
  return (
    <>
      {/* Notices take their own row so a persistent warning leaves the board usable. */}
      <div className="app-notice-stack">
        {discardedAutoSave ? (
          <div {...discardedAutoSaveTimeout.bindings} className={`undo-toast ${discardedAutoSave.failed ? 'undo-toast-failed' : ''}`} role="status" data-testid="discard-undo-toast">
            <span>
              {discardedAutoSave.failed
                ? t('notices.discardFailed')
                : t(discardedMoves === 1 ? 'notices.discardedOne' : 'notices.discardedMany', { count: discardedMoves })}
            </span>
            {discardedAutoSave.failed ? (
              <button type="button" className="undo-toast-btn" data-testid="discard-undo-download"
                aria-label={t(discardedAutoSave.downloadFailed ? 'notices.downloadFailedRetryUnfinished' : 'notices.downloadDataUnfinished')}
                onClick={() => {
                  const snapshot = discardedAutoSave.snapshot;
                  const ok = downloadRecoveryGame(snapshot.game, 'xiangqi-unfinished-game.json');
                  setDiscardedAutoSave(current => current?.snapshot === snapshot ? { ...current, downloadFailed: !ok } : current);
                }}>{t(discardedAutoSave.downloadFailed ? 'notices.downloadFailedRetry' : 'notices.downloadData')}</button>
            ) : (
              <button type="button" className="undo-toast-btn" onClick={undoDiscardedAutoSave} data-testid="discard-undo-btn">{t('notices.undo')}</button>
            )}
            <button type="button" className="undo-toast-dismiss" onClick={dismissDiscardedAutoSave} aria-label={t('notices.dismiss')}>
              <IconX />
            </button>
          </div>
        ) : null}
        {libraryUndo ? (
          <div {...libraryUndoTimeout.bindings} className={`undo-toast ${libraryUndo.failed ? 'undo-toast-failed' : ''}`} role="status" data-testid="library-undo-toast">
            <span>
              {libraryUndo.pending ? t('notices.restoring') : libraryUndo.failed
                ? t('notices.restoreFailed')
                : libraryUndo.game.label
                  ? t('notices.deletedNamed', { name: libraryUndo.game.label })
                  : t('notices.deleted')}
            </span>
            <button type="button" className="undo-toast-btn" ref={libraryUndoButtonRef} onClick={handleUndoLibraryDelete}
              disabled={libraryUndo.pending} data-testid={libraryUndo.failed ? 'library-retry-undo-btn' : 'library-undo-btn'}>
              {t(libraryUndo.pending ? 'notices.restoringShort' : libraryUndo.failed ? 'notices.retryRestore' : 'notices.undo')}
            </button>
            {libraryUndo.failed && <button type="button" className="undo-toast-btn" data-testid="library-undo-download"
              aria-label={t(libraryUndo.downloadFailed ? 'notices.downloadFailedRetryDeleted' : 'notices.downloadDataDeleted')}
              onClick={() => {
                const game = libraryUndo.game;
                const ok = downloadRecoveryGame(game, 'xiangqi-deleted-game.json');
                setLibraryUndo(current => current?.game === game ? { ...current, downloadFailed: !ok } : current);
              }}>{t(libraryUndo.downloadFailed ? 'notices.downloadFailedRetry' : 'notices.downloadData')}</button>}
            <button type="button" className="undo-toast-dismiss" onClick={dismissLibraryUndo} aria-label={t('notices.dismiss')}>
              <IconX />
            </button>
          </div>
        ) : null}
        {deleteUndo ? (
          <div {...deleteUndoTimeout.bindings} className="undo-toast" role="status" data-testid="delete-undo-toast">
            <span>{t(deleteUndo.removed === 1 ? 'notices.removedOne' : 'notices.removedMany', { count: deleteUndo.removed })}</span>
            <button type="button" className="undo-toast-btn" onClick={handleUndoDelete} data-testid="delete-undo-btn">{t('notices.undo')}</button>
            <button type="button" className="undo-toast-dismiss" onClick={dismissDeleteUndo} aria-label={t('notices.dismiss')}>
              <IconX />
            </button>
          </div>
        ) : null}

        {moveCapacityError && (
          <div className="save-error-notice" role="alert" data-testid="study-capacity-error">
            <span>{moveCapacityError}</span>
            <button type="button" className="undo-toast-dismiss" onClick={dismissMoveCapacityError} aria-label={t('notices.dismissStudyLimit')}><IconX /></button>
          </div>
        )}

        {saveFailedToast && librarySaveError ? (
          <div className="save-error-notice" role="alert" data-testid="save-game-error">
            <span>{librarySaveError}</span>
            <button type="button" className="undo-toast-btn" onClick={() => { setSaveFailedToast(false); openLibraryPanel(); }}>{t('notices.openLibrary')}</button>
            <button type="button" className="undo-toast-dismiss" onClick={() => setSaveFailedToast(false)} aria-label={t('notices.dismissSaveError')}><IconX /></button>
          </div>
        ) : null}

        {recoveryProblems.length > 0 && !autoSaveRecovery && (
          <div className="save-error-notice" role="alert" data-testid="recovery-data-error">
            <span>{t(recoveryProblems.length === 1 ? 'notices.recoveryProblemsOne' : 'notices.recoveryProblemsMany', { count: recoveryProblems.length })}</span>
            <button type="button" className="undo-toast-btn" onClick={() => {
              const ok = downloadTextFile('xiangqi-recovery-data.json', JSON.stringify(recoveryProblems, null, 2), 'application/json');
              setRecoveryDownloadFailed(!ok);
            }}>{t(recoveryDownloadFailed ? 'notices.downloadFailedRetry' : 'notices.downloadRecoveryData')}</button>
            <button type="button" className="undo-toast-dismiss" onClick={() => setRecoveryState(state => ({ ...state, problems: [] }))} aria-label={t('notices.dismissRecovery')}><IconX /></button>
          </div>
        )}

        {autoSaveIssue && !(saveFailedToast && librarySaveError) ? (
          <div className="save-error-notice" role="alert" data-testid="auto-save-error">
            <span>{t(autoSaveIssue === 'too-large' ? 'notices.autoSaveTooLarge' : 'notices.autoSaveFailed')}</span>
            <button type="button" className="undo-toast-btn" onClick={handleDownloadPgn}>
              {t(exportFailureKey === 'download-pgn' ? 'notices.downloadFailedTryAgain' : 'notices.downloadPgn')}
            </button>
            <button type="button" className="undo-toast-btn" onClick={retryAutoSave}>{t('notices.retryAutoSave')}</button>
          </div>
        ) : null}
        {emptySavedStudy && <div className="study-empty-notice" role="status" data-testid="empty-study-save-notice">
          <span id="empty-study-save-help">{t('notices.emptyStudy')}</span>
          <button type="button" className="chip-btn" onClick={openLibraryPanel}>{t('notices.openLibrary')}</button>
        </div>}
      </div>
    </>
  );
}
