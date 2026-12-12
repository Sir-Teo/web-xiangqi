import type { Dispatch, SetStateAction } from 'react';
import { IconRefresh, IconX, IconCheck, IconSave, IconDownload, IconLink, IconPlay, IconSpark, IconSkipBack, IconBot, IconCopy } from '../icons';
import { formatReviewProgressDetail, formatAverageCentipawnLoss } from '../../utils/review';
import { WatchControls } from '../Controls/WatchControls';
import type { ReviewStatus } from '../../hooks/useGameReview';
import type { ReviewSummary } from '../../utils/review';
import { openingName, type OpeningEntry } from '../../utils/openings';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import type { Side } from '../../utils/xiangqi';
import type { MoveRecord } from '../../hooks/useXiangqi';
import type { GameMode } from '../../utils/gameModes';
import type { AiSpeed } from '../Controls/WatchControls';
import type { WorkspaceMode } from '../../utils/appUiTypes';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/controlsStartup';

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
  /** Why a review cannot start yet, or the start label, already translated. */
  reviewStartLabel: string;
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
  const { t, locale } = useI18n();
  return (
    <>
      {/* Bottom bar */}
      <section className={`panel bottom ${bottomPanelOpen ? '' : 'hidden'}`}>
        <button
          type="button"
          className="resize-handle resize-handle-top"
          onClick={() => setBottomPanelOpen(o => !o)}
          title={bottomPanelOpen ? t('bar.collapse') : t('bar.expand')}
          aria-label={bottomPanelOpen ? t('bar.collapse') : t('bar.expand')}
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
                  ? t('bar.saveFailedTitle')
                  : savingWouldDropTheReview
                    ? t('bar.saveWithoutReviewTitle')
                    : t('bar.saveTitle')}
                data-testid="save-game-btn"
              >
                {saveFailedToast ? <><IconX /> {t('game.saveFailed')}</> : savedToast ? <><IconCheck /> {t('game.saved')}</> : <><IconSave /> {t('game.save')}</>}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'copy-pgn' ? 'gc-btn-warning' : ''}`}
                onClick={handleCopyPgn}
                disabled={!canExportCurrentLine}
                title={exportFailureKey === 'copy-pgn' ? t('bar.copyPgnFailedTitle') : t('game.copyPgnLabel')}
                aria-label={exportFailureKey === 'copy-pgn' ? t('game.pgnCopyFailed') : copiedToast ? t('game.pgnCopied') : t('game.copyPgnLabel')}
                data-testid="copy-pgn-btn"
              >
                {exportFailureKey === 'copy-pgn' ? <><IconX /> {t('game.copyFailed')}</> : copiedToast ? <><IconCheck /> {t('game.copied')}</> : t('game.copyPgn')}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'download-pgn' ? 'gc-btn-warning' : ''}`}
                onClick={handleDownloadPgn}
                disabled={!canExportCurrentLine}
                title={exportFailureKey === 'download-pgn' ? t('bar.exportPgnFailedTitle') : t('bar.exportPgnTitle')}
                aria-label={exportFailureKey === 'download-pgn' ? t('game.pgnExportFailed') : downloadedPgnToast ? t('game.pgnExported') : t('game.exportPgn')}
                data-testid="download-pgn-btn"
              >
                {exportFailureKey === 'download-pgn' ? <><IconX /> {t('game.exportFailed')}</> : downloadedPgnToast ? <><IconCheck /> {t('game.exported')}</> : <><IconDownload /> {t('game.exportPgn')}</>}
              </button>
              <button
                className={`gc-btn ${exportFailureKey === 'copy-share' ? 'gc-btn-warning' : ''}`}
                onClick={handleCopyShareLink}
                disabled={!canShareCurrentPosition}
                title={exportFailureKey === 'copy-share' ? t('bar.copyLinkFailedTitle') : t('bar.copyLinkTitle')}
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
                  title={t('bar.playFromHereTitle', { side: t(sideToMove === 'w' ? 'side.red' : 'side.black') })}
                  aria-label={t('bar.playFromHereLabel', { side: t(sideToMove === 'w' ? 'side.red' : 'side.black') })}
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
                  title={canHint ? t('bar.hintTitle') : isAiTurn ? t('bar.hintWait') : hintPending ? t('bar.hintThinking') : t('bar.hintNone')}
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
                    ? (takeBackPlies === 1 ? t('bar.takeBackOne') : t('bar.takeBackTwo'))
                    : t('bar.takeBackNone')}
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
                  aria-label={canStartReview ? undefined : t('bar.reviewUnavailable', { reason: reviewStartTitle })}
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
                  {t('bar.reviewing', { percent: Math.round(reviewProgress * 100) })}
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={handleCancelReview}
                    title={t('bar.cancelReview')}
                    aria-label={t('bar.cancelReview')}
                    data-testid="cancel-review-bottom-btn"
                  >
                    {t('bar.cancel')}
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
                  <strong>{reviewSummary.accuracy}%</strong> {t('bar.accuracy')}
                  {typeof reviewSummary.averageCentipawnLoss === 'number' ? (
                    <span
                      className="review-summary-loss"
                      aria-label={t('bar.averageLossLabel', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
                      title={t('bar.averageLossLabel', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
                      data-testid="bottom-review-average-loss"
                    >
                      {t('bar.averageLoss', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
                    </span>
                  ) : null}
                  {typeof reviewSummary.redAccuracy === 'number' ? (
                    <span
                      className="review-summary-side review-summary-side-red"
                      aria-label={t('bar.redAccuracyLabel', { percent: reviewSummary.redAccuracy })}
                      title={t('bar.redAccuracyLabel', { percent: reviewSummary.redAccuracy })}
                      data-testid="bottom-review-red-accuracy"
                    >
                      {t('bar.redAccuracy', { percent: reviewSummary.redAccuracy })}
                    </span>
                  ) : null}
                  {typeof reviewSummary.blackAccuracy === 'number' ? (
                    <span
                      className="review-summary-side review-summary-side-black"
                      aria-label={t('bar.blackAccuracyLabel', { percent: reviewSummary.blackAccuracy })}
                      title={t('bar.blackAccuracyLabel', { percent: reviewSummary.blackAccuracy })}
                      data-testid="bottom-review-black-accuracy"
                    >
                      {t('bar.blackAccuracy', { percent: reviewSummary.blackAccuracy })}
                    </span>
                  ) : null}
                  <span className="review-summary-issue quality-blunder">
                    {t(reviewSummary.blunderCount === 1 ? 'bar.blundersOne' : 'bar.blundersMany', { count: reviewSummary.blunderCount })}
                  </span>
                  <span className="review-summary-issue quality-mistake">
                    {t(reviewSummary.mistakeCount === 1 ? 'bar.mistakesOne' : 'bar.mistakesMany', { count: reviewSummary.mistakeCount })}
                  </span>
                  <span className="review-summary-issue quality-inaccuracy">
                    {t(reviewSummary.inaccuracyCount === 1 ? 'bar.inaccuraciesOne' : 'bar.inaccuraciesMany', { count: reviewSummary.inaccuracyCount })}
                  </span>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => {
                      setAnalysisTab('review');
                      setMobileAnalysisTab('review');
                    }}
                    title={t('bar.openReviewTitle')}
                    aria-label={t('bar.viewReviewLabel')}
                    data-testid="view-completed-review-btn"
                  >
                    {t('bar.view')}
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={clearCompletedReview}
                    title={t('bar.clearReview')}
                    aria-label={t('bar.clearReview')}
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
                // A Chinese reader gets the opening's name in their script alone; others get the
                // original (traditional characters) beside the name in their language.
                <span className="opening-badge" title={openingName(detectedOpening, t)}>
                  {/* Wrapped so it can have its own flex-shrink. */}
                  {locale.startsWith('zh')
                    ? <span className="opening-badge-chinese">{openingName(detectedOpening, t)}</span>
                    : <>
                      <span className="opening-badge-chinese" lang="zh-Hant">{detectedOpening.chinese}</span>
                      <span className="opening-badge-name">{openingName(detectedOpening, t)}</span>
                    </>}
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
                {inCheck ? <span className="check-badge">{t('bar.check')}</span> : null}
              </div>
            ) : (
              <div className="bottom-engine-info" data-testid="play-status">
                {hintText ?? (workspaceMode === 'analysis' ? t('bar.engineNotStarted') : t('bar.playMode'))}
                {inCheck ? <span className="check-badge">{t('bar.check')}</span> : null}
              </div>
            )}
            <div className="bottombar-fen-group">
              <div className="bottombar-fen" title={currentFen}>FEN: {currentFen}</div>
              <button
                type="button"
                className={`bottombar-fen-copy ${exportFailureKey === 'copy-fen' ? 'bottombar-fen-copy-warning' : ''}`}
                onClick={handleCopyFen}
                aria-label={exportFailureKey === 'copy-fen' ? t('bar.fenCopyFailed') : copiedFenToast ? t('bar.fenCopied') : t('bar.copyFen')}
                title={exportFailureKey === 'copy-fen' ? t('bar.fenCopyFailedTitle') : t('bar.copyFen')}
                data-testid="copy-fen-btn"
              >
                {exportFailureKey === 'copy-fen' ? <><IconX /> {t('bar.failed')}</> : copiedFenToast ? <><IconCheck /> {t('game.copied')}</> : <><IconCopy /> {t('bar.copy')}</>}
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
