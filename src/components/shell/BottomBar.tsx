import type { Dispatch, SetStateAction } from 'react';
import { IconRefresh, IconX, IconCheck, IconSave, IconDownload, IconLink, IconPlay, IconSpark, IconSkipBack, IconBot, IconCopy } from '../icons';
import { formatReviewProgressDetail, formatAverageCentipawnLoss, formatReviewCount } from '../../utils/review';
import { WatchControls } from '../Controls/WatchControls';
import type { ReviewStatus } from '../../hooks/useGameReview';
import type { ReviewSummary } from '../../utils/review';
import type { OpeningEntry } from '../../utils/openings';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import type { Side } from '../../utils/xiangqi';
import type { MoveRecord } from '../../hooks/useXiangqi';
import type { GameMode } from '../../utils/gameModes';
import type { AiSpeed } from '../Controls/WatchControls';
import type { WorkspaceMode } from '../../utils/appUiTypes';
import { useI18n } from '../../i18n/react';

export interface BottomBarProps {
  bottomPanelOpen: boolean;
  setBottomPanelOpen: Dispatch<SetStateAction<boolean>>;
  engineEnabled: boolean;
  isSearching: boolean;
  isSearchQueued: boolean;
  canExportCurrentLine: boolean;
  toggleNewGameMenu: () => void;
  showNewGameMenu: boolean;
  saveFailedToast: boolean;
  handleSaveGame: () => Promise<void>;
  canSaveCurrentPosition: boolean;
  savingWouldDropTheReview: boolean;
  savedToast: boolean;
  exportFailureKey: ExportFailureKey | null;
  handleCopyPgn: () => Promise<void>;
  copiedToast: boolean;
  handleDownloadPgn: () => void;
  downloadedPgnToast: boolean;
  handleCopyShareLink: () => Promise<void>;
  canShareCurrentPosition: boolean;
  copiedShareToast: boolean;
  canPlayFromHere: boolean;
  playFromHere: () => void;
  sideToMove: Side;
  aiPlayActive: boolean;
  hintMove: string | null;
  runHint: () => void;
  canHint: boolean;
  isAiTurn: boolean;
  hintPending: boolean;
  handleTakeBack: () => void;
  canTakeBack: boolean;
  takeBackPlies: 2 | 1;
  moveHistory: MoveRecord[];
  reviewStatus: ReviewStatus;
  startGameReview: () => void;
  reviewStartTitle: string;
  canStartReview: boolean;
  reviewStartLabel: "Run Review" | "Analysis Off" | "No Moves Yet" | "Engine Paused" | "Recovering Engine" | "Engine Loading" | "AI Thinking";
  reviewCompletedSteps: number;
  reviewTotalSteps: number;
  reviewProgress: number;
  handleCancelReview: () => void;
  reviewSummary: ReviewSummary | null;
  completedReviewSummaryLabel: string;
  setAnalysisTab: Dispatch<SetStateAction<"engine" | "review" | "tree">>;
  setMobileAnalysisTab: Dispatch<SetStateAction<"engine" | "moves" | "review" | "graph" | "library" | "train">>;
  clearCompletedReview: () => void;
  isAiMode: boolean;
  gameMode: GameMode;
  detectedOpening: OpeningEntry | null;
  canGoBack: boolean;
  canGoForward: boolean;
  goToFirstMove: () => void;
  goToPreviousMove: () => void;
  goToNextMove: () => void;
  goToLatestMove: () => void;
  paused: boolean;
  pause: () => void;
  resume: () => void;
  step: () => void;
  aiSpeed: AiSpeed;
  handleSpeedChange: (s: AiSpeed) => void;
  currentMoveIndex: number;
  jumpToMove: (index: number) => void;
  aDialogIsOpen: boolean;
  showMobileBoardActionMenu: boolean;
  bottomEngineStatus: string;
  inCheck: boolean;
  hintText: string | null;
  workspaceMode: WorkspaceMode;
  currentFen: string;
  handleCopyFen: () => Promise<void>;
  copiedFenToast: boolean;
}

export function BottomBar({
  bottomPanelOpen,
  setBottomPanelOpen,
  engineEnabled,
  isSearching,
  isSearchQueued,
  canExportCurrentLine,
  toggleNewGameMenu,
  showNewGameMenu,
  saveFailedToast,
  handleSaveGame,
  canSaveCurrentPosition,
  savingWouldDropTheReview,
  savedToast,
  exportFailureKey,
  handleCopyPgn,
  copiedToast,
  handleDownloadPgn,
  downloadedPgnToast,
  handleCopyShareLink,
  canShareCurrentPosition,
  copiedShareToast,
  canPlayFromHere,
  playFromHere,
  sideToMove,
  aiPlayActive,
  hintMove,
  runHint,
  canHint,
  isAiTurn,
  hintPending,
  handleTakeBack,
  canTakeBack,
  takeBackPlies,
  moveHistory,
  reviewStatus,
  startGameReview,
  reviewStartTitle,
  canStartReview,
  reviewStartLabel,
  reviewCompletedSteps,
  reviewTotalSteps,
  reviewProgress,
  handleCancelReview,
  reviewSummary,
  completedReviewSummaryLabel,
  setAnalysisTab,
  setMobileAnalysisTab,
  clearCompletedReview,
  isAiMode,
  gameMode,
  detectedOpening,
  canGoBack,
  canGoForward,
  goToFirstMove,
  goToPreviousMove,
  goToNextMove,
  goToLatestMove,
  paused,
  pause,
  resume,
  step,
  aiSpeed,
  handleSpeedChange,
  currentMoveIndex,
  jumpToMove,
  aDialogIsOpen,
  showMobileBoardActionMenu,
  bottomEngineStatus,
  inCheck,
  hintText,
  workspaceMode,
  currentFen,
  handleCopyFen,
  copiedFenToast,
}: BottomBarProps) {
  const { t } = useI18n();
  return (
    <>
      {/* Bottom bar */}
      <section className={`panel bottom ${bottomPanelOpen ? '' : 'hidden'}`}>
        <button
          type="button"
          className="resize-handle resize-handle-top"
          onClick={() => setBottomPanelOpen(o => !o)}
          title={bottomPanelOpen ? 'Collapse bottom command bar' : 'Expand bottom command bar'}
          aria-label={bottomPanelOpen ? 'Collapse bottom command bar' : 'Expand bottom command bar'}
          aria-expanded={bottomPanelOpen}
          data-testid="bottom-bar-toggle-handle"
        >
          <span className="resize-pill horizontal" />
        </button>
        <div className="panel-inner">
          {engineEnabled ? <div className={`analyzing-bar ${isSearching || isSearchQueued ? 'active' : ''}`} /> : null}
          <div className="panel-content bottom-main">
            <div className="game-controls" data-empty-game={canExportCurrentLine ? undefined : ''}>
              <button
                className="gc-btn"
                type="button"
                onClick={toggleNewGameMenu}
                aria-haspopup="dialog"
                aria-expanded={showNewGameMenu}
                aria-controls="new-game-menu-dialog"
              >
                <IconRefresh /> {t('game.newGame')}
              </button>
              <button
                className={`gc-btn ${saveFailedToast ? 'gc-btn-warning' : ''}`}
                onClick={handleSaveGame}
                disabled={!canSaveCurrentPosition}
                title={saveFailedToast
                  ? 'Could not save to local storage'
                  : savingWouldDropTheReview
                    ? 'Save current game or custom position to library. The review covers a different line, so the moves are saved without it.'
                    : 'Save current game or custom position to library'}
                data-testid="save-game-btn"
              >
                {saveFailedToast ? <><IconX /> {t('game.saveFailed')}</> : savedToast ? <><IconCheck /> {t('game.saved')}</> : <><IconSave /> {t('game.save')}</>}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'copy-pgn' ? 'gc-btn-warning' : ''}`}
                onClick={handleCopyPgn}
                disabled={!canExportCurrentLine}
                title={exportFailureKey === 'copy-pgn' ? 'Could not copy PGN to clipboard' : t('game.copyPgnLabel')}
                aria-label={exportFailureKey === 'copy-pgn' ? t('game.pgnCopyFailed') : copiedToast ? t('game.pgnCopied') : t('game.copyPgnLabel')}
                data-testid="copy-pgn-btn"
              >
                {exportFailureKey === 'copy-pgn' ? <><IconX /> {t('game.copyFailed')}</> : copiedToast ? <><IconCheck /> {t('game.copied')}</> : t('game.copyPgn')}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'download-pgn' ? 'gc-btn-warning' : ''}`}
                onClick={handleDownloadPgn}
                disabled={!canExportCurrentLine}
                title={exportFailureKey === 'download-pgn' ? 'Could not export PGN file' : 'Download current line as a PGN file'}
                aria-label={exportFailureKey === 'download-pgn' ? t('game.pgnExportFailed') : downloadedPgnToast ? t('game.pgnExported') : t('game.exportPgn')}
                data-testid="download-pgn-btn"
              >
                {exportFailureKey === 'download-pgn' ? <><IconX /> {t('game.exportFailed')}</> : downloadedPgnToast ? <><IconCheck /> {t('game.exported')}</> : <><IconDownload /> {t('game.exportPgn')}</>}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'copy-share' ? 'gc-btn-warning' : ''}`}
                onClick={handleCopyShareLink}
                disabled={!canShareCurrentPosition}
                title={exportFailureKey === 'copy-share' ? 'Could not copy share link' : 'Copy a link to this position'}
                aria-label={exportFailureKey === 'copy-share' ? t('game.linkCopyFailed') : copiedShareToast ? t('game.linkCopied') : t('game.copyLinkLabel')}
                data-testid="copy-share-link-btn"
              >
                {exportFailureKey === 'copy-share' ? <><IconX /> {t('game.copyFailed')}</> : copiedShareToast ? <><IconCheck /> {t('game.copied')}</> : <><IconLink /> {t('game.copyLink')}</>}
              </button>
              {/* Next to Review Game: the review finds the mistake, this replays the position.
                 Analysis workspace only. */}
              {engineEnabled && canPlayFromHere && (
                <button
                  type="button"
                  className="gc-btn"
                  onClick={playFromHere}
                  title={`Keep this position and play on against the engine as ${sideToMove === 'w' ? 'Red' : 'Black'}`}
                  aria-label={`Play from here against the engine as ${sideToMove === 'w' ? 'Red' : 'Black'}`}
                  data-testid="play-from-here-btn"
                >
                  <IconPlay aria-hidden="true" focusable="false" /> {t('game.playFromHere')}
                </button>
              )}
              {aiPlayActive && (
                <button
                  type="button"
                  className={`gc-btn ${hintMove ? 'gc-btn-active' : ''}`}
                  onClick={runHint}
                  disabled={!canHint}
                  title={canHint ? 'Ask the engine what it would play for you (H)' : isAiTurn ? 'Wait for your turn' : hintPending ? 'Thinking of a hint' : 'No hint right now'}
                  aria-keyshortcuts="H"
                  data-testid="hint-btn"
                >
                  <IconSpark aria-hidden="true" focusable="false" /> {t('game.hint')}
                </button>
              )}
              {aiPlayActive && (
                <button
                  type="button"
                  className="gc-btn"
                  onClick={handleTakeBack}
                  disabled={!canTakeBack}
                  title={canTakeBack
                    ? (takeBackPlies === 1 ? 'Take back your last move before the engine answers it' : 'Take back your last move and the engine\'s reply')
                    : 'Nothing to take back'}
                  data-testid="take-back-btn"
                >
                  <IconSkipBack aria-hidden="true" focusable="false" /> {t('game.takeBack')}
                </button>
              )}
              {engineEnabled && moveHistory.length > 0 && reviewStatus === 'idle' && (
                <button
                  type="button"
                  className="gc-btn"
                  onClick={startGameReview}
                  title={reviewStartTitle}
                  // When enabled the visible text is the name (keeps voice control matching).
                  aria-label={canStartReview ? undefined : `Game review unavailable: ${reviewStartTitle}`}
                  disabled={!canStartReview}
                  data-testid="start-review-bottom-btn"
                >
                  {canStartReview ? t('game.reviewGame') : reviewStartLabel}
                </button>
              )}
              {reviewStatus === 'running' && (
                // No room for a step count on phones; the title carries it.
                <span
                  className="review-progress"
                  title={formatReviewProgressDetail(reviewCompletedSteps, reviewTotalSteps) ?? undefined}
                >
                  Reviewing… {Math.round(reviewProgress * 100)}%
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={handleCancelReview}
                    title="Cancel running game review"
                    aria-label="Cancel running game review"
                    data-testid="cancel-review-bottom-btn"
                  >
                    Cancel
                  </button>
                </span>
              )}
              {reviewStatus === 'done' && reviewSummary && (
                <span
                  className="review-summary"
                  aria-label={completedReviewSummaryLabel}
                  title={completedReviewSummaryLabel}
                  data-testid="bottom-review-summary"
                >
                  <strong>{reviewSummary.accuracy}%</strong> accuracy
                  {typeof reviewSummary.averageCentipawnLoss === 'number' ? (
                    <span
                      className="review-summary-loss"
                      aria-label={`Average centipawn loss ${formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss)}`}
                      title={`Average centipawn loss ${formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss)}`}
                      data-testid="bottom-review-average-loss"
                    >
                      Avg loss {formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss)}
                    </span>
                  ) : null}
                  {typeof reviewSummary.redAccuracy === 'number' ? (
                    <span
                      className="review-summary-side review-summary-side-red"
                      aria-label={`Red accuracy ${reviewSummary.redAccuracy}%`}
                      title={`Red accuracy ${reviewSummary.redAccuracy}%`}
                      data-testid="bottom-review-red-accuracy"
                    >
                      Red {reviewSummary.redAccuracy}%
                    </span>
                  ) : null}
                  {typeof reviewSummary.blackAccuracy === 'number' ? (
                    <span
                      className="review-summary-side review-summary-side-black"
                      aria-label={`Black accuracy ${reviewSummary.blackAccuracy}%`}
                      title={`Black accuracy ${reviewSummary.blackAccuracy}%`}
                      data-testid="bottom-review-black-accuracy"
                    >
                      Black {reviewSummary.blackAccuracy}%
                    </span>
                  ) : null}
                  <span className="review-summary-issue quality-blunder">
                    {formatReviewCount(reviewSummary.blunderCount, 'blunder')}
                  </span>
                  <span className="review-summary-issue quality-mistake">
                    {formatReviewCount(reviewSummary.mistakeCount, 'mistake')}
                  </span>
                  <span className="review-summary-issue quality-inaccuracy">
                    {formatReviewCount(reviewSummary.inaccuracyCount, 'inaccuracy', 'inaccuracies')}
                  </span>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => {
                      setAnalysisTab('review');
                      setMobileAnalysisTab('review');
                    }}
                    title="Open completed game review"
                    aria-label="View completed game review"
                    data-testid="view-completed-review-btn"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={clearCompletedReview}
                    title="Clear completed game review"
                    aria-label="Clear completed game review"
                    data-testid="clear-review-bottom-btn"
                  >
                    <IconX />
                  </button>
                </span>
              )}
              <span className="game-mode-badge">
                {isAiMode && <IconBot />}
                {t(`gameModeLong.${gameMode}`)}
              </span>
              {detectedOpening && (
                <span className="opening-badge" title={detectedOpening.name}>
                  {/* Wrapped so it can have its own flex-shrink. */}
                  <span className="opening-badge-chinese">{detectedOpening.chinese}</span>
                  <span className="opening-badge-name">{detectedOpening.name}</span>
                </span>
              )}
            </div>

            <WatchControls
              canGoBack={canGoBack}
              canGoForward={canGoForward}
              onFirst={goToFirstMove}
              onPrev={goToPreviousMove}
              onNext={goToNextMove}
              onLast={goToLatestMove}
              gameMode={aiPlayActive ? gameMode : 'PvP'}
              paused={paused}
              onPause={pause}
              onResume={resume}
              onStep={step}
              aiSpeed={aiSpeed}
              onSpeedChange={handleSpeedChange}
              currentMoveIndex={currentMoveIndex}
              totalMoves={moveHistory.length}
              onScrub={jumpToMove}
              shortcutsEnabled={!aDialogIsOpen && !showMobileBoardActionMenu}
            />
          </div>

          <div className="bottom-status-row">
            {engineEnabled ? (
              <div className="bottom-engine-info">
                {bottomEngineStatus}
                {inCheck ? <span className="check-badge">CHECK</span> : null}
              </div>
            ) : (
              <div className="bottom-engine-info" data-testid="play-status">
                {hintText ?? (workspaceMode === 'analysis' ? 'Engine not started' : 'Play mode')}
                {inCheck ? <span className="check-badge">CHECK</span> : null}
              </div>
            )}
            <div className="bottombar-fen-group">
              <div className="bottombar-fen" title={currentFen}>FEN: {currentFen}</div>
              <button
                type="button"
                className={`bottombar-fen-copy ${exportFailureKey === 'copy-fen' ? 'bottombar-fen-copy-warning' : ''}`}
                onClick={handleCopyFen}
                aria-label={exportFailureKey === 'copy-fen' ? 'FEN copy failed' : copiedFenToast ? 'FEN copied' : 'Copy current FEN'}
                title={exportFailureKey === 'copy-fen' ? 'Could not copy FEN' : 'Copy current FEN'}
                data-testid="copy-fen-btn"
              >
                {exportFailureKey === 'copy-fen' ? <><IconX /> Failed</> : copiedFenToast ? <><IconCheck /> Copied</> : <><IconCopy /> Copy</>}
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
