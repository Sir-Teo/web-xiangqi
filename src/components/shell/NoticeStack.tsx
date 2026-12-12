import type { Dispatch, FocusEvent, RefObject, SetStateAction } from 'react';
import { downloadRecoveryGame } from '../../utils/recoveryDownload';
import { IconX } from '../icons';
import { downloadTextFile } from '../../utils/fileOutput';
import type { RecoveryProblem } from '../../utils/autoSaveDrafts';
import type { RecoveryState } from '../../utils/autoSaveDrafts';
import type { SavedMoveTreeNode } from '../../utils/gameLibrary';
import type { LibrarySource } from '../../utils/librarySource';
import type { GameMetadata } from '../../utils/gameMetadata';
import type { RecordedResult } from '../../utils/recordedResult';
import type { AutoSavedGame } from '../../utils/autoSave';
import type { SavedGame } from '../../utils/gameLibrary';
import type { MoveTreeSnapshot } from '../../hooks/useXiangqi';
import type { RecoveryDraft } from '../../utils/autoSaveDrafts';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import type { AutoSaveInput } from '../../utils/autoSave';
import type { ReviewEngineSummary } from '../../utils/review';
import type { ReviewKeyMoment } from '../../utils/review';
import type { EvaluationScoreKind } from '../../utils/engineEvalReading';
import type { ReviewMoveQuality } from '../../utils/review';
import type { GameMode } from '../../utils/gameModes';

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
  persistAutoSave: (snapshot: AutoSaveInput) => void;
  snapshotForStorage: (snapshot: { opening: string | undefined; startFen: string | undefined; result: SavedGame["result"]; moveTree: SavedMoveTreeNode[] | undefined; review: { summary: { lineSignature: string; totalMoves: number; accuracy: number; averageCentipawnLoss?: number; redAccuracy?: number; blackAccuracy?: number; redAverageCentipawnLoss?: number; blackAverageCentipawnLoss?: number; bestCount: number; goodCount: number; inaccuracyCount: number; mistakeCount: number; blunderCount: number; reviewedAt: number; engine?: ReviewEngineSummary; keyMoments: ReviewKeyMoment[]; }; annotations: { moveIndex: number; evalScore: number | undefined; evalScoreKind: EvaluationScoreKind | undefined; bestMove: string | undefined; bestLine: string[] | undefined; quality: ReviewMoveQuality | undefined; swing: number | undefined; winPercentLoss: number | undefined; reviewNote: string | undefined; }[]; } | undefined; moveTreePath?: number[] | undefined; gameMode: GameMode; sourceLibrary: LibrarySource | undefined; metadata: GameMetadata | undefined; rootComment: string | undefined; rootResult: RecordedResult | undefined; mainLinePinned: true | undefined; moves: string[]; cursorPly: number; }) => { finalEval: number | undefined; finalEvalKind: EvaluationScoreKind | undefined; opening: string | undefined; startFen: string | undefined; result: SavedGame["result"]; moveTree: SavedMoveTreeNode[] | undefined; review: { summary: { lineSignature: string; totalMoves: number; accuracy: number; averageCentipawnLoss?: number; redAccuracy?: number; blackAccuracy?: number; redAverageCentipawnLoss?: number; blackAverageCentipawnLoss?: number; bestCount: number; goodCount: number; inaccuracyCount: number; mistakeCount: number; blunderCount: number; reviewedAt: number; engine?: ReviewEngineSummary; keyMoments: ReviewKeyMoment[]; }; annotations: { moveIndex: number; evalScore: number | undefined; evalScoreKind: EvaluationScoreKind | undefined; bestMove: string | undefined; bestLine: string[] | undefined; quality: ReviewMoveQuality | undefined; swing: number | undefined; winPercentLoss: number | undefined; reviewNote: string | undefined; }[]; } | undefined; moveTreePath?: number[] | undefined; gameMode: GameMode; sourceLibrary: LibrarySource | undefined; metadata: GameMetadata | undefined; rootComment: string | undefined; rootResult: RecordedResult | undefined; mainLinePinned: true | undefined; moves: string[]; cursorPly: number; };
  currentGameSnapshot: { opening: string | undefined; startFen: string | undefined; result: SavedGame["result"]; moveTree: SavedMoveTreeNode[] | undefined; review: { summary: { lineSignature: string; totalMoves: number; accuracy: number; averageCentipawnLoss?: number; redAccuracy?: number; blackAccuracy?: number; redAverageCentipawnLoss?: number; blackAverageCentipawnLoss?: number; bestCount: number; goodCount: number; inaccuracyCount: number; mistakeCount: number; blunderCount: number; reviewedAt: number; engine?: ReviewEngineSummary; keyMoments: ReviewKeyMoment[]; }; annotations: { moveIndex: number; evalScore: number | undefined; evalScoreKind: EvaluationScoreKind | undefined; bestMove: string | undefined; bestLine: string[] | undefined; quality: ReviewMoveQuality | undefined; swing: number | undefined; winPercentLoss: number | undefined; reviewNote: string | undefined; }[]; } | undefined; moveTreePath?: number[] | undefined; gameMode: GameMode; sourceLibrary: LibrarySource | undefined; metadata: GameMetadata | undefined; rootComment: string | undefined; rootResult: RecordedResult | undefined; mainLinePinned: true | undefined; moves: string[]; cursorPly: number; };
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
  persistAutoSave,
  snapshotForStorage,
  currentGameSnapshot,
  emptySavedStudy,
}: NoticeStackProps) {
  return (
    <>
      {/* Notices take their own row so a persistent warning leaves the board usable. */}
      <div className="app-notice-stack">
        {discardedAutoSave ? (
          <div {...discardedAutoSaveTimeout.bindings} className={`undo-toast ${discardedAutoSave.failed ? 'undo-toast-failed' : ''}`} role="status" data-testid="discard-undo-toast">
            <span>
              {discardedAutoSave.failed
                ? 'Could not put the game back on the board. Download its data for repair.'
                : `Discarded the unfinished game${discardedAutoSave.snapshot.game.moves.length === 1
                  ? ' (1 move)' : ` (${discardedAutoSave.snapshot.game.moves.length} moves)`}`}
            </span>
            {discardedAutoSave.failed ? (
              <button type="button" className="undo-toast-btn" data-testid="discard-undo-download"
                aria-label={discardedAutoSave.downloadFailed ? 'Download failed — retry for unfinished game' : 'Download data for unfinished game'}
                onClick={() => {
                  const snapshot = discardedAutoSave.snapshot;
                  const ok = downloadRecoveryGame(snapshot.game, 'xiangqi-unfinished-game.json');
                  setDiscardedAutoSave(current => current?.snapshot === snapshot ? { ...current, downloadFailed: !ok } : current);
                }}>{discardedAutoSave.downloadFailed ? 'Download failed — retry' : 'Download data'}</button>
            ) : (
              <button type="button" className="undo-toast-btn" onClick={undoDiscardedAutoSave} data-testid="discard-undo-btn">Undo</button>
            )}
            <button type="button" className="undo-toast-dismiss" onClick={dismissDiscardedAutoSave} aria-label="Dismiss">
              <IconX />
            </button>
          </div>
        ) : null}
        {libraryUndo ? (
          <div {...libraryUndoTimeout.bindings} className={`undo-toast ${libraryUndo.failed ? 'undo-toast-failed' : ''}`} role="status" data-testid="library-undo-toast">
            <span>
              {libraryUndo.pending ? 'Restoring the saved game…' : libraryUndo.failed
                ? 'Could not put it back. Browser storage may be full, blocked, or busy. Retry when it is available, or download its data.'
                : libraryUndo.game.label
                  ? `Deleted “${libraryUndo.game.label}”`
                  : 'Deleted that saved game'}
            </span>
            <button type="button" className="undo-toast-btn" ref={libraryUndoButtonRef} onClick={handleUndoLibraryDelete}
              disabled={libraryUndo.pending} data-testid={libraryUndo.failed ? 'library-retry-undo-btn' : 'library-undo-btn'}>
              {libraryUndo.pending ? 'Restoring…' : libraryUndo.failed ? 'Retry restore' : 'Undo'}
            </button>
            {libraryUndo.failed && <button type="button" className="undo-toast-btn" data-testid="library-undo-download"
              aria-label={libraryUndo.downloadFailed ? 'Download failed — retry for deleted game' : 'Download data for deleted game'}
              onClick={() => {
                const game = libraryUndo.game;
                const ok = downloadRecoveryGame(game, 'xiangqi-deleted-game.json');
                setLibraryUndo(current => current?.game === game ? { ...current, downloadFailed: !ok } : current);
              }}>{libraryUndo.downloadFailed ? 'Download failed — retry' : 'Download data'}</button>}
            <button type="button" className="undo-toast-dismiss" onClick={dismissLibraryUndo} aria-label="Dismiss">
              <IconX />
            </button>
          </div>
        ) : null}
        {deleteUndo ? (
          <div {...deleteUndoTimeout.bindings} className="undo-toast" role="status" data-testid="delete-undo-toast">
            <span>Removed {deleteUndo.removed === 1 ? '1 move' : `${deleteUndo.removed} moves`}</span>
            <button type="button" className="undo-toast-btn" onClick={handleUndoDelete} data-testid="delete-undo-btn">Undo</button>
            <button type="button" className="undo-toast-dismiss" onClick={dismissDeleteUndo} aria-label="Dismiss">
              <IconX />
            </button>
          </div>
        ) : null}

        {moveCapacityError && (
          <div className="save-error-notice" role="alert" data-testid="study-capacity-error">
            <span>{moveCapacityError}</span>
            <button type="button" className="undo-toast-dismiss" onClick={dismissMoveCapacityError} aria-label="Dismiss study limit"><IconX /></button>
          </div>
        )}

        {saveFailedToast && librarySaveError ? (
          <div className="save-error-notice" role="alert" data-testid="save-game-error">
            <span>{librarySaveError}</span>
            <button type="button" className="undo-toast-btn" onClick={() => { setSaveFailedToast(false); openLibraryPanel(); }}>Open library</button>
            <button type="button" className="undo-toast-dismiss" onClick={() => setSaveFailedToast(false)} aria-label="Dismiss save error"><IconX /></button>
          </div>
        ) : null}

        {recoveryProblems.length > 0 && !autoSaveRecovery && (
          <div className="save-error-notice" role="alert" data-testid="recovery-data-error">
            <span>{recoveryProblems.length} unreadable recovery {recoveryProblems.length === 1 ? 'copy is' : 'copies are'} preserved. Download the original data for repair.</span>
            <button type="button" className="undo-toast-btn" onClick={() => {
              const ok = downloadTextFile('xiangqi-recovery-data.json', JSON.stringify(recoveryProblems, null, 2), 'application/json');
              setRecoveryDownloadFailed(!ok);
            }}>{recoveryDownloadFailed ? 'Download failed — retry' : 'Download recovery data'}</button>
            <button type="button" className="undo-toast-dismiss" onClick={() => setRecoveryState(state => ({ ...state, problems: [] }))} aria-label="Dismiss recovery data notice"><IconX /></button>
          </div>
        )}

        {autoSaveIssue && !(saveFailedToast && librarySaveError) ? (
          <div className="save-error-notice" role="alert" data-testid="auto-save-error">
            <span>{autoSaveIssue === 'too-large'
              ? 'This study is too large for automatic recovery. Your last successful snapshot is kept. Download a PGN for your latest changes.'
              : 'Automatic recovery could not save your latest changes. Your last successful snapshot is kept. Download a PGN before leaving.'}</span>
            <button type="button" className="undo-toast-btn" onClick={handleDownloadPgn}>
              {exportFailureKey === 'download-pgn' ? 'Download failed — try again' : 'Download PGN'}
            </button>
            <button type="button" className="undo-toast-btn" onClick={() => persistAutoSave(snapshotForStorage(currentGameSnapshot))}>Retry autosave</button>
          </div>
        ) : null}
        {emptySavedStudy && <div className="study-empty-notice" role="status" data-testid="empty-study-save-notice">
          <span id="empty-study-save-help">Add content to update the saved copy.</span>
          <button type="button" className="chip-btn" onClick={openLibraryPanel}>Open library</button>
        </div>}
      </div>
    </>
  );
}
