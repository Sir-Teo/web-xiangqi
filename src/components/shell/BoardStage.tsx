import type { EngineNotice, ExportFailureKey, MistakeDrillState, ShareLinkNotice, WorkspaceMode } from '../../utils/appUiTypes';
import type { PieceCode } from '../../utils/material';
import type { GameMode } from '../../utils/gameModes';
import type { BoardArrow } from '../../utils/boardArrows';
import type { BoardSquare } from '../../utils/boardArrows';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { PieceStyle } from '../../utils/pieceStyle';
import type { BoardState } from '../../utils/xiangqi';
import type { BoardOrientation } from '../Board/Board';
import type { Side } from '../../utils/xiangqi';
import { pieceLabel } from '../../utils/pieceStyle';
import type { ComponentProps, Dispatch, MouseEvent, MutableRefObject, ReactNode, RefObject, SetStateAction } from 'react';
import { IconRefresh, IconLibrary, IconPlay, IconPause, IconMore, IconNote, IconSkipBack, IconSpark, IconX, IconCheck, IconCopy, IconSave, IconDownload, IconLink, IconArrow, IconFlip, IconSearch, IconSettings, IconBot, IconChevronLeft, IconChevronRight, IconSkipForward } from '../icons';
import { isComposingKey } from '../../utils/keyboard';
import { LazyBoardActionMenu as BoardActionMenu } from '../LazyComponents';
import { EvalBar } from '../Board/EvalBar';
import { Board } from '../Board/Board';
import { DeferredBoardClock, DeferredPhoneEngineStrip, DeferredPhoneMoveStrip, DeferredPuzzleRunner } from '../DeferredAnalysisPanels';
import type { PuzzleStart } from '../Puzzles/puzzleStore';
import type { GameClockView } from '../../hooks/useGameClock';
import { formatMaterialValue, formatCapturedTrayLabel, PIECE_NAMES } from '../../utils/material';
import { formatRepetitionHeadline, formatRepetitionRule } from '../../utils/repetition';
import { CLOUD_BOOK_SITE_NAME } from '../../utils/cloudBook';
import { formatCaptureFreeHeadline, formatCaptureFreeRule } from '../../utils/captureFreeRule';
import type { OpeningEntry } from '../../utils/openings';
import type { GameResult, MoveRecord } from '../../hooks/useXiangqi';
import type { CloudPvReading } from '../../utils/cloudPv';
import type { MaterialSummary } from '../../utils/material';
import type { RepetitionReport } from '../../utils/repetition';
import type { CloudRuleState } from '../../utils/cloudRule';
import type { CaptureFreeReport } from '../../utils/captureFreeRule';
import { useI18n } from '../../i18n/react';
import { lazy, Suspense, useEffect } from 'react';
import type { BoardImageRequest } from '../../utils/boardImageCommand';
import { LazyPanelBoundary } from '../LazyPanelBoundary';

// The menu's picture items, out of the startup bundle; phones fetch them once the board is up.
const loadImageItems = () => import('./BoardImageMenuItems');
const BoardImageMenuItems = lazy(() => loadImageItems().then(module => ({ default: module.BoardImageMenuItems })));
import '../../i18n/messages/en/shell';

export interface BoardStageProps {
  isMobile: boolean;
  mobileView: "board" | "analysis";
  sideToMove: Side;
  sideToMoveText: string;
  engineRequired: boolean;
  workspaceMode: WorkspaceMode;
  handleStartBoardAnalysis: () => void;
  engineEnabled: boolean;
  evalBarScore: number | null;
  displayEvalClass: "" | "eval-positive" | "eval-negative";
  liveEvalLabel: string | undefined;
  evalBarText: string | null;
  displayEvalBoundText: string | undefined;
  evalBarSource: "Cloud" | undefined;
  engineNotice: EngineNotice;
  mobileEngineLoading: boolean;
  engineDownloadShortText: string | null;
  engineDownloadText: string | null;
  toggleNewGameMenu: () => void;
  showNewGameMenu: boolean;
  openLibraryPanel: () => void;
  aiPlayActive: boolean;
  paused: boolean;
  resume: () => void;
  pause: () => void;
  mobileMoreActionsButtonRef: MutableRefObject<HTMLButtonElement | null>;
  showMobileBoardActionMenu: boolean;
  mobileActionMenuInitialFocus: MutableRefObject<"first" | "last">;
  setShowMobileBoardActionMenu: Dispatch<SetStateAction<boolean>>;
  importNotice: { text: string; label: string; } | null;
  shareLinkNotice: ShareLinkNotice;
  detectedOpening: OpeningEntry | null;
  openMoveCommentEditor: () => void;
  moveCommentTarget: string | null;
  isAiTurn: boolean;
  canPlayFromHere: boolean;
  playFromHere: () => void;
  handleTakeBack: () => void;
  canTakeBack: boolean;
  runHint: () => void;
  canHint: boolean;
  showMobilePgnAction: boolean;
  copiedToast: boolean;
  exportFailureKey: ExportFailureKey | null;
  handleCopyPgn: () => Promise<void>;
  canExportCurrentLine: boolean;
  savedToast: boolean;
  saveFailedToast: boolean;
  handleSaveGame: () => Promise<void>;
  canSaveCurrentPosition: boolean;
  savingWouldDropTheReview: boolean;
  recoveryDraftControl: ReactNode | null;
  downloadedPgnToast: boolean;
  handleDownloadPgn: () => void;
  showMobileShareAction: boolean;
  copiedShareToast: boolean;
  handleCopyShareLink: () => Promise<void>;
  canShareCurrentPosition: boolean;
  copiedFenToast: boolean;
  handleCopyFen: () => Promise<void>;
  /** The board as shown, for a PNG saved or copied from the menu. */
  boardImage: BoardImageRequest;
  showArrows: boolean;
  setShowArrows: Dispatch<SetStateAction<boolean>>;
  setOrientation: Dispatch<SetStateAction<BoardOrientation>>;
  setShowCommandPalette: Dispatch<SetStateAction<boolean>>;
  toggleSettings: () => void;
  showSettings: boolean;
  beginnerGuide: ReactNode | null;
  drill: MistakeDrillState | null;
  hintText: string | null;
  showEvalBar: boolean;
  orientation: BoardOrientation;
  boardAiStatusText: string;
  aiMoveError: string | null;
  board: BoardState;
  selected: { file: number; rank: number; } | null;
  validTargets: { file: number; rank: number; capture: boolean; }[];
  handleSquareClick: (file: number, rank: number) => void;
  handleCancelBoardSelection: () => void;
  gameResult: GameResult;
  pieceStyle: PieceStyle;
  notationStyle: XiangqiNotationStyle;
  userHighlights: BoardSquare[];
  handleToggleHighlight: (square: BoardSquare) => void;
  handleAddUserArrow: (from: BoardSquare, to: BoardSquare) => void;
  boardArrows: BoardArrow[] | undefined;
  inCheck: boolean;
  drillCopy: { headline: string; detail: string; } | null;
  drillVerdictKind: "best" | "good" | "finished" | "wrong" | "repeat" | "unavailable" | "shown" | "pending" | "asking" | null;
  puzzleSession: { cardIds: string[]; index: number; found: number; } | null;
  retryDrillAnalysis: () => void;
  canRetryDrillAnalysis: boolean;
  retryDrillMoment: () => void;
  showDrillAnswer: (event: MouseEvent<HTMLButtonElement>) => void;
  stopMistakeDrill: () => void;
  advanceDrill: () => void;
  drillIsLast: boolean;
  showPhoneEngineStrip: boolean;
  drillAsking: boolean;
  /** The puzzle being solved, from the Train tab; its runner drives the board. */
  puzzleRunner: { puzzle: PuzzleStart; props: Omit<ComponentProps<typeof DeferredPuzzleRunner>, 'puzzle'> } | null;
  phoneStripPv: string[] | null;
  cloudStandIn: CloudPvReading | null;
  handlePlayPvLine: (moves: string[], count: number) => void;
  openPhoneEngineLines: () => void;
  /** The active line for the phone's move strip. */
  moveHistory: readonly MoveRecord[];
  currentMoveIndex: number;
  rootFen: string;
  jumpToMove: (index: number) => void;
  gameMode: GameMode;
  /** A timed game's clocks, shown above and below the board; null without a clock. */
  gameClock?: GameClockView | null;
  selectedPiece: PieceCode | null;
  selectedSquareText: string;
  selectedPieceText: string;
  moveRuleHint: string | null;
  boardDetailText: string;
  materialText: string;
  materialSummary: MaterialSummary;
  visibleRepetition: RepetitionReport | null;
  repetitionNoticeRef: RefObject<HTMLDivElement>;
  cloudRuleText: string | null;
  canAskCloudAboutChase: boolean;
  setCloudBookEnabled: Dispatch<SetStateAction<boolean>>;
  cloudRule: CloudRuleState & { retry: () => void; };
  captureFree: CaptureFreeReport | null;
  boardAnnouncement: string;
  goToFirstMove: () => void;
  canGoBack: boolean;
  goToPreviousMove: () => void;
  timelineA11yText: string;
  timelineCompactText: string;
  goToNextMove: () => void;
  canGoForward: boolean;
  goToLatestMove: () => void;
}

export function BoardStage({
  isMobile,
  mobileView,
  sideToMove,
  sideToMoveText,
  engineRequired,
  workspaceMode,
  handleStartBoardAnalysis,
  engineEnabled,
  evalBarScore,
  displayEvalClass,
  liveEvalLabel,
  evalBarText,
  displayEvalBoundText,
  evalBarSource,
  engineNotice,
  mobileEngineLoading,
  engineDownloadShortText,
  engineDownloadText,
  toggleNewGameMenu,
  showNewGameMenu,
  openLibraryPanel,
  aiPlayActive,
  paused,
  resume,
  pause,
  mobileMoreActionsButtonRef,
  showMobileBoardActionMenu,
  mobileActionMenuInitialFocus,
  setShowMobileBoardActionMenu,
  importNotice,
  shareLinkNotice,
  detectedOpening,
  openMoveCommentEditor,
  moveCommentTarget,
  isAiTurn,
  canPlayFromHere,
  playFromHere,
  handleTakeBack,
  canTakeBack,
  runHint,
  canHint,
  showMobilePgnAction,
  copiedToast,
  exportFailureKey,
  handleCopyPgn,
  canExportCurrentLine,
  savedToast,
  saveFailedToast,
  handleSaveGame,
  canSaveCurrentPosition,
  savingWouldDropTheReview,
  recoveryDraftControl,
  downloadedPgnToast,
  handleDownloadPgn,
  showMobileShareAction,
  copiedShareToast,
  handleCopyShareLink,
  canShareCurrentPosition,
  copiedFenToast,
  handleCopyFen,
  boardImage,
  showArrows,
  setShowArrows,
  setOrientation,
  setShowCommandPalette,
  toggleSettings,
  showSettings,
  beginnerGuide,
  drill,
  hintText,
  showEvalBar,
  orientation,
  boardAiStatusText,
  aiMoveError,
  board,
  selected,
  validTargets,
  handleSquareClick,
  handleCancelBoardSelection,
  gameResult,
  pieceStyle,
  notationStyle,
  userHighlights,
  handleToggleHighlight,
  handleAddUserArrow,
  boardArrows,
  inCheck,
  drillCopy,
  drillVerdictKind,
  puzzleSession,
  retryDrillAnalysis,
  canRetryDrillAnalysis,
  retryDrillMoment,
  showDrillAnswer,
  stopMistakeDrill,
  advanceDrill,
  drillIsLast,
  showPhoneEngineStrip,
  drillAsking,
  puzzleRunner,
  phoneStripPv,
  cloudStandIn,
  handlePlayPvLine,
  openPhoneEngineLines,
  moveHistory,
  currentMoveIndex,
  rootFen,
  jumpToMove,
  gameMode,
  gameClock = null,
  selectedPiece,
  selectedSquareText,
  selectedPieceText,
  moveRuleHint,
  boardDetailText,
  materialText,
  materialSummary,
  visibleRepetition,
  repetitionNoticeRef,
  cloudRuleText,
  canAskCloudAboutChase,
  setCloudBookEnabled,
  cloudRule,
  captureFree,
  boardAnnouncement,
  goToFirstMove,
  canGoBack,
  goToPreviousMove,
  timelineA11yText,
  timelineCompactText,
  goToNextMove,
  canGoForward,
  goToLatestMove,
}: BoardStageProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (isMobile) loadImageItems().catch(() => undefined);
  }, [isMobile]);
  const clockAtTop = orientation === 'black' ? 'w' : 'b';
  const yourClockSide = gameMode === 'PvAI-Black' ? 'w' : gameMode === 'PvAI-Red' ? 'b' : null;
  return (
    <>
      {/* Board stage */}
      <section className="board-stage" aria-label="Xiangqi board">
        {/* No stage header: mode, turn, eval and opening are shown elsewhere. */}
        {isMobile && mobileView === 'board' && (
          <div className="mobile-board-header">
            <div className="mobile-board-turn-info">
              <span className={`turn-dot turn-dot-${sideToMove === 'w' ? 'red' : 'black'}`} />
              <span className="mobile-turn-label">{sideToMoveText}</span>
              {!engineRequired && workspaceMode === 'analysis' && (
                <button type="button" className="gc-pill" data-testid="start-engine-analysis" onClick={handleStartBoardAnalysis}
                  aria-label={t('mobile.analyzeLabel')} title={t('engine.startTitle')}>{t('mobile.analyze')}</button>
              )}
              {/* Phone stand-in for the eval bar; same value, including the stored fallback. */}
              {engineEnabled && evalBarScore !== null && (
                <span
                  className={`mobile-eval-chip ${displayEvalClass}`}
                  aria-label={liveEvalLabel}
                  title={liveEvalLabel}
                >
                  {evalBarText}
                  {displayEvalBoundText && <span className="board-eval-bound" data-testid="board-eval-bound" aria-hidden="true">Bound</span>}
                  {evalBarSource && <span className="board-eval-bound" data-testid="board-eval-source" aria-hidden="true">{evalBarSource}</span>}
                </span>
              )}
              {/* Phones hide both engine-status panels; a dead engine shows no eval chip, so the notice
                 uses that slot. */}
              {engineNotice ? (
                <span
                  className={`mobile-engine-notice mobile-engine-notice-${engineNotice.tone}`}
                  role="status"
                  title={engineNotice.text}
                >
                  {engineNotice.text}
                </span>
              ) : mobileEngineLoading ? (
                // Same slot while the engine downloads. "Loading" not "Loading engine": the longer text
                // wraps the header and shifts the board; the label has the full phrase.
                <span
                  className="mobile-engine-notice"
                  role="status"
                  aria-label={engineDownloadShortText
                    ? `Loading engine, ${engineDownloadShortText} of the weights downloaded`
                    : 'Loading engine'}
                  title={engineDownloadText ? `Loading engine · ${engineDownloadText}` : 'Loading engine'}
                >
                  {/* The percentage replaces the word so the header does not wrap; the label and title
                     carry the meaning. */}
                  {engineDownloadShortText ?? 'Loading'}
                </span>
              ) : null}
            </div>
            <div className="mobile-board-actions" role="group" aria-label="Board actions">
              <button
                className="mobile-action-btn"
                type="button"
                onClick={toggleNewGameMenu}
                title="New game"
                aria-label="Open new game menu"
                aria-haspopup="dialog"
                aria-expanded={showNewGameMenu}
                aria-controls="new-game-menu-dialog"
              >
                <IconRefresh />
              </button>
              <button
                className="mobile-action-btn"
                type="button"
                onClick={openLibraryPanel}
                title="Game library"
                aria-label="Open game library"
                data-testid="mobile-open-library-btn"
              >
                <IconLibrary />
              </button>
              {aiPlayActive && (
                <button className={`mobile-action-btn ${paused ? 'mobile-action-btn-warn' : ''}`} type="button" onClick={() => paused ? resume() : pause()} title={paused ? 'Resume AI' : 'Pause AI'} aria-label={paused ? 'Resume AI' : 'Pause AI'}>
                  {paused ? <IconPlay /> : <IconPause />}
                </button>
              )}
              <button
                ref={mobileMoreActionsButtonRef}
                className={`mobile-action-btn ${showMobileBoardActionMenu ? 'mobile-action-btn-active' : ''}`}
                type="button"
                onClick={() => {
                  mobileActionMenuInitialFocus.current = 'first';
                  setShowMobileBoardActionMenu(open => !open);
                }}
                onKeyDown={event => {
                  if (event.defaultPrevented || isComposingKey(event.nativeEvent)
                    || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  mobileActionMenuInitialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
                  setShowMobileBoardActionMenu(true);
                }}
                title="More board actions"
                aria-label="More board actions"
                aria-haspopup="menu"
                aria-expanded={showMobileBoardActionMenu}
                aria-controls="mobile-board-action-menu"
                data-testid="mobile-more-actions-btn"
              >
                <IconMore />
              </button>
            </div>
            {(importNotice || shareLinkNotice) ? (
              <div
                className={`mobile-request-notice mobile-request-notice-${shareLinkNotice?.tone ?? 'warning'}`}
                data-testid="mobile-request-notice"
                title={importNotice?.label
                  ?? (shareLinkNotice ? `${shareLinkNotice.text}. ${shareLinkNotice.detail}` : undefined)}
                aria-hidden="true"
              >
                <span className={`status-dot ${shareLinkNotice?.tone ?? 'warning'}`} />
                <span>{importNotice?.text ?? shareLinkNotice?.text}</span>
              </div>
            ) : null}
            {/* Own row: the opening name would push the header controls onto a second row. */}
            {detectedOpening && (
              <span className="mobile-opening-pill" title={detectedOpening.name}>
                {detectedOpening.name}
              </span>
            )}
          </div>
        )}
        {isMobile && mobileView === 'board' && showMobileBoardActionMenu ? (
          // One boundary for the whole menu, so it opens with its picture items in place.
          <Suspense fallback={null}>
            <div
              className="mobile-board-action-backdrop"
              onClick={() => setShowMobileBoardActionMenu(false)}
              aria-hidden="true"
            />
            <BoardActionMenu initialFocus={mobileActionMenuInitialFocus.current}
              openerRef={mobileMoreActionsButtonRef}
              onClose={() => setShowMobileBoardActionMenu(false)}>
              <button className="mobile-action-menu-btn" type="button" role="menuitem" tabIndex={-1}
                onClick={openMoveCommentEditor} disabled={!moveCommentTarget}
                title={!moveCommentTarget ? t('shell.notes.hiddenInPlay') : isAiTurn && !paused ? 'Pause AI and write a note at this position' : `Write a note on ${moveCommentTarget}`}
                data-testid="mobile-write-note-btn">
                <IconNote /><span>Write note</span>
              </button>
              {/* The desktop bar this mirrors is hidden here; otherwise only the palette reaches it. */}
              {engineEnabled && canPlayFromHere ? (
                <button
                  className="mobile-action-menu-btn"
                  type="button"
                  onClick={() => { setShowMobileBoardActionMenu(false); playFromHere(); }}
                  role="menuitem" tabIndex={-1}
                  title={`Keep this position and play on as ${sideToMove === 'w' ? 'Red' : 'Black'}`}
                  aria-label={`Play from here against the engine as ${sideToMove === 'w' ? 'Red' : 'Black'}`}
                  data-testid="mobile-play-from-here-btn"
                >
                  <IconPlay />
                  <span>Play from here</span>
                </button>
              ) : null}
              {aiPlayActive ? (
                <button
                  className="mobile-action-menu-btn"
                  type="button"
                  onClick={() => { setShowMobileBoardActionMenu(false); handleTakeBack(); }}
                  disabled={!canTakeBack}
                  role="menuitem" tabIndex={-1}
                  title={canTakeBack ? 'Take back your last move' : 'Nothing to take back'}
                  data-testid="mobile-take-back-btn"
                >
                  <IconSkipBack />
                  <span>{t('game.takeBack')}</span>
                </button>
              ) : null}
              {/* The bottom bar's Hint is hidden on phones. */}
              {aiPlayActive ? (
                <button
                  className="mobile-action-menu-btn"
                  type="button"
                  onClick={() => { setShowMobileBoardActionMenu(false); runHint(); }}
                  disabled={!canHint}
                  role="menuitem" tabIndex={-1}
                  title={canHint ? 'Ask the engine what it would play for you' : isAiTurn ? 'Wait for your turn' : 'No hint right now'}
                  data-testid="mobile-hint-btn"
                >
                  <IconSpark />
                  <span>{t('game.hint')}</span>
                </button>
              ) : null}
              {/* Copy matters most on phones, where a downloaded file is hard to reuse. */}
              {showMobilePgnAction ? (
                <button
                  className={`mobile-action-menu-btn ${copiedToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-pgn' ? 'mobile-action-menu-btn-warn' : ''}`}
                  type="button"
                  onClick={handleCopyPgn}
                  disabled={!canExportCurrentLine}
                  role="menuitem" tabIndex={-1}
                  title={exportFailureKey === 'copy-pgn' ? 'Could not copy PGN to clipboard' : copiedToast ? 'PGN copied' : 'Copy PGN to clipboard'}
                  aria-label={exportFailureKey === 'copy-pgn' ? 'PGN copy failed' : copiedToast ? 'PGN copied' : 'Copy PGN to clipboard'}
                  data-testid="mobile-copy-pgn-btn"
                >
                  {exportFailureKey === 'copy-pgn' ? <IconX /> : copiedToast ? <IconCheck /> : <IconCopy />}
                  <span>{exportFailureKey === 'copy-pgn' ? 'Copy failed' : copiedToast ? 'Copied' : 'Copy PGN'}</span>
                </button>
              ) : null}
              <button
                className={`mobile-action-menu-btn ${savedToast ? 'mobile-action-menu-btn-active' : ''} ${saveFailedToast ? 'mobile-action-menu-btn-warn' : ''}`}
                type="button"
                onClick={handleSaveGame}
                disabled={!canSaveCurrentPosition}
                role="menuitem" tabIndex={-1}
                title={saveFailedToast ? 'Save failed' : savedToast ? 'Saved' : savingWouldDropTheReview ? 'Save current game. The review covers a different line, so it is not saved with it.' : 'Save current game'}
                aria-label={saveFailedToast ? 'Current game save failed' : savedToast ? 'Saved game in this browser' : 'Save game in this browser'}
                data-testid="mobile-save-game-btn"
              >
                {saveFailedToast ? <IconX /> : savedToast ? <IconCheck /> : <IconSave />}
                <span>{saveFailedToast ? 'Save failed' : savedToast ? 'Saved game' : 'Save game'}</span>
              </button>
              {recoveryDraftControl}
              {showMobilePgnAction ? (
                <button
                  className={`mobile-action-menu-btn ${downloadedPgnToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'download-pgn' ? 'mobile-action-menu-btn-warn' : ''}`}
                  type="button"
                  onClick={handleDownloadPgn}
                  disabled={!canExportCurrentLine}
                  role="menuitem" tabIndex={-1}
                  title={exportFailureKey === 'download-pgn' ? 'PGN export failed' : downloadedPgnToast ? 'PGN downloaded' : 'Download PGN'}
                  aria-label={exportFailureKey === 'download-pgn' ? 'PGN export failed' : downloadedPgnToast ? 'PGN exported' : 'Export PGN'}
                  data-testid="mobile-download-pgn-btn"
                >
                  {exportFailureKey === 'download-pgn' ? <IconX /> : downloadedPgnToast ? <IconCheck /> : <IconDownload />}
                  <span>{exportFailureKey === 'download-pgn' ? 'Export failed' : downloadedPgnToast ? 'Exported' : 'Export PGN'}</span>
                </button>
              ) : null}
              {showMobileShareAction ? (
                <button
                  className={`mobile-action-menu-btn ${copiedShareToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-share' ? 'mobile-action-menu-btn-warn' : ''}`}
                  type="button"
                  onClick={handleCopyShareLink}
                  disabled={!canShareCurrentPosition}
                  role="menuitem" tabIndex={-1}
                  title={exportFailureKey === 'copy-share' ? 'Copy link failed' : copiedShareToast ? 'Link copied' : 'Copy share link'}
                  aria-label={exportFailureKey === 'copy-share' ? 'Share link copy failed' : copiedShareToast ? 'Copied link to this position' : 'Copy link to this position'}
                  data-testid="mobile-copy-share-link-btn"
                >
                  {exportFailureKey === 'copy-share' ? <IconX /> : copiedShareToast ? <IconCheck /> : <IconLink />}
                  <span>{exportFailureKey === 'copy-share' ? 'Copy failed' : copiedShareToast ? 'Copied link' : 'Copy link'}</span>
                </button>
              ) : null}
              <button
                className={`mobile-action-menu-btn ${copiedFenToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-fen' ? 'mobile-action-menu-btn-warn' : ''}`}
                type="button"
                onClick={handleCopyFen}
                role="menuitem" tabIndex={-1}
                title={exportFailureKey === 'copy-fen' ? 'Copy FEN failed' : copiedFenToast ? 'FEN copied' : 'Copy FEN'}
                aria-label={exportFailureKey === 'copy-fen' ? 'FEN copy failed' : copiedFenToast ? 'Copied FEN for this position' : 'Copy FEN for this position'}
                data-testid="mobile-copy-fen-btn"
              >
                {exportFailureKey === 'copy-fen' ? <IconX /> : copiedFenToast ? <IconCheck /> : <IconCopy />}
                <span>{exportFailureKey === 'copy-fen' ? 'Copy failed' : copiedFenToast ? 'Copied FEN' : 'Copy FEN'}</span>
              </button>
              <LazyPanelBoundary><BoardImageMenuItems request={boardImage} /></LazyPanelBoundary>
              <button
                className={`mobile-action-menu-btn ${showArrows ? 'mobile-action-menu-btn-active' : ''}`}
                type="button"
                onClick={() => setShowArrows(v => !v)}
                role="menuitem" tabIndex={-1}
                title="Toggle arrows and markers"
                // No aria-label: the visible text names the action and its state.
              >
                <IconArrow />
                <span>{showArrows ? 'Hide arrows' : 'Show arrows'}</span>
              </button>
              <button
                className="mobile-action-menu-btn"
                type="button"
                onClick={() => setOrientation(o => o === 'red' ? 'black' : 'red')}
                role="menuitem" tabIndex={-1}
                title="Flip board"
                aria-label="Flip board"
              >
                <IconFlip />
                <span>Flip board</span>
              </button>
              {/* Keep this compact label short; the palette lists shortcuts. */}
              <button
                className="mobile-action-menu-btn"
                type="button"
                onClick={() => {
                  setShowMobileBoardActionMenu(false);
                  setShowCommandPalette(true);
                }}
                role="menuitem" tabIndex={-1}
                title="Commands"
                aria-label="Open commands"
                data-testid="mobile-command-palette-btn"
              >
                <IconSearch />
                <span>Commands</span>
              </button>
              <button
                className="mobile-action-menu-btn"
                type="button"
                onClick={() => {
                  mobileMoreActionsButtonRef.current?.focus({ preventScroll: true });
                  toggleSettings();
                }}
                role="menuitem" tabIndex={-1}
                aria-label="Open settings"
                aria-haspopup="dialog"
                aria-expanded={showSettings}
                aria-controls="settings-dialog"
                data-testid="mobile-open-settings-btn"
              >
                <IconSettings />
                <span>Settings</span>
              </button>
            </BoardActionMenu>
          </Suspense>
        ) : null}
        {isMobile && beginnerGuide}
        <div className="mobile-board-center">
          <div className={`board-workspace${drill || puzzleRunner ? ' board-workspace-drill' : ''}${isMobile && aiPlayActive && hintText ? ' board-workspace-hint' : ''}`}>
            <div className="board-wrap" data-clocked={gameClock ? 'true' : undefined}>
              {/* Positioned against .board-wrap, which stays board-shaped, so the bar is board-height. */}
              {showEvalBar ? (
                <EvalBar
                  evalScore={evalBarScore}
                  evalText={evalBarText}
                  boundText={displayEvalBoundText}
                  sourceLabel={evalBarSource}
                  orientation={orientation}
                />
              ) : null}
              {aiPlayActive && (
                <div
                  className="board-ai-status"
                  role={boardAiStatusText ? 'status' : undefined}
                  aria-live={boardAiStatusText ? 'polite' : undefined}
                  aria-label={boardAiStatusText || undefined}
                >
                  {/* Keep the live region mounted, but show nothing until there is something to say. */}
                  {boardAiStatusText ? <IconBot /> : null}
                  {aiMoveError ? (
                    <span className="ai-status-paused"><IconPause /> {aiMoveError}</span>
                  ) : paused ? (
                    <span className="ai-status-paused"><IconPause /> AI Paused</span>
                  ) : boardAiStatusText === 'AI thinking' ? (
                    <span className="ai-status-thinking">
                      <span className="thinking-dots">
                        <span /><span /><span />
                      </span>
                      Thinking…
                    </span>
                  ) : boardAiStatusText ? (
                    <span className="ai-status-waiting">{boardAiStatusText}</span>
                  ) : null}
                </div>
              )}
              {gameClock ? (
                <DeferredBoardClock
                  clock={gameClock}
                  side={clockAtTop}
                  placement="top"
                  player={yourClockSide === clockAtTop ? t('play.you') : undefined}
                />
              ) : null}
              <Board
                board={board}
                selected={selected}
                validTargets={validTargets}
                onSquareClick={handleSquareClick}
                onCancelSelection={handleCancelBoardSelection}
                // Offer dragging only for pieces a click could move.
                draggableSide={!gameResult && !isAiTurn ? sideToMove : null}
                pieceStyle={pieceStyle}
                notationStyle={notationStyle}
                orientation={orientation}
                highlights={showArrows ? userHighlights : undefined}
                onToggleHighlight={showArrows ? handleToggleHighlight : undefined}
                onAddArrow={showArrows ? handleAddUserArrow : undefined}
                arrows={boardArrows}
                inCheck={inCheck}
              />
              {gameClock ? (
                <DeferredBoardClock
                  clock={gameClock}
                  side={clockAtTop === 'w' ? 'b' : 'w'}
                  placement="bottom"
                  player={yourClockSide && yourClockSide !== clockAtTop ? t('play.you') : undefined}
                />
              ) : null}
            </div>

            {drill && drillCopy && drillVerdictKind ? (
              <div
                className={`drill-banner drill-banner-${drillVerdictKind}`}
                role="status"
                data-testid="mistake-drill"
                data-verdict={drillVerdictKind}
              >
                <div className="drill-banner-copy">
                  <span className="drill-banner-kicker">
                    {drill.source === 'queue' && puzzleSession
                      ? t('drill.kickerQueue', { index: Math.min(puzzleSession.index + 1, puzzleSession.cardIds.length), total: puzzleSession.cardIds.length })
                      : t('drill.kickerReview', { index: Math.min(drill.index + 1, drill.moments.length), total: drill.moments.length })}
                  </span>
                  <strong>{drillCopy.headline}</strong>
                  {drillCopy.detail ? <em>{drillCopy.detail}</em> : null}
                </div>
                <div className="drill-banner-actions">
                  {drillVerdictKind === 'unavailable' && (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={retryDrillAnalysis} disabled={!canRetryDrillAnalysis} data-testid="drill-reanalyze-btn">{t('drill.retryAnalysis')}</button>
                  )}
                  {(drillVerdictKind === 'wrong' || drillVerdictKind === 'repeat' || drillVerdictKind === 'unavailable') ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={retryDrillMoment} data-testid="drill-retry-btn">{t('drill.tryAgain')}</button>
                  ) : null}
                  {(drillVerdictKind === 'asking' || drillVerdictKind === 'pending' || drillVerdictKind === 'wrong' || drillVerdictKind === 'repeat' || drillVerdictKind === 'unavailable') ? (
                    <button type="button" className="chip-btn" onClick={showDrillAnswer} data-testid="drill-show-btn">{t('drill.showAnswer')}</button>
                  ) : null}
                  {/* Preserve the primary action's focus when Finish becomes Close. */}
                  <button
                    type="button"
                    className={`chip-btn ${drillVerdictKind === 'best' || drillVerdictKind === 'good' || drillVerdictKind === 'shown' || drillVerdictKind === 'finished' ? 'chip-btn-primary' : ''}`}
                    onClick={drillVerdictKind === 'finished' ? stopMistakeDrill : advanceDrill}
                    data-testid={drillVerdictKind === 'finished' ? 'drill-close-btn' : 'drill-next-btn'}
                  >
                    {drillVerdictKind === 'finished' ? t('drill.close') : drillVerdictKind === 'asking' || drillVerdictKind === 'pending' || drillVerdictKind === 'unavailable' ? t('drill.skip') : drillIsLast ? t('drill.finish') : t('drill.next')}
                  </button>
                  {drillVerdictKind !== 'finished' && (
                    <button type="button" className="chip-btn" onClick={stopMistakeDrill} aria-label={t('drill.stopLabel')} data-testid="drill-stop-btn">{t('drill.stop')}</button>
                  )}
                </div>
              </div>
            ) : null}

            {puzzleRunner ? <DeferredPuzzleRunner puzzle={puzzleRunner.puzzle} {...puzzleRunner.props} /> : null}

            {/* The best line is the answer while a mistake is being asked. */}
            {showPhoneEngineStrip && !drillAsking ? (
              <DeferredPhoneEngineStrip
                evalScore={evalBarScore}
                evalText={evalBarText}
                boundText={displayEvalBoundText}
                board={board}
                pvMoves={phoneStripPv ?? cloudStandIn?.moves ?? null}
                label={cloudStandIn && !phoneStripPv ? t('strip.cloud') : t('strip.best')}
                notationStyle={notationStyle}
                disabled={Boolean(gameResult) || isAiTurn}
                onPlay={(count) => {
                  const line = phoneStripPv ?? cloudStandIn?.moves;
                  if (line) handlePlayPvLine([...line], count);
                }}
                onOpenLines={openPhoneEngineLines}
              />
            ) : null}
            <div className="position-dock" role="region" aria-label={t('dock.label')} tabIndex={isMobile ? 0 : undefined}>
              {/* Coach phones show this card only to say check or what the AI is doing (see App.css). */}
              <div className="position-stat position-stat-turn"
                data-alert={inCheck || (isMobile && aiPlayActive && boardAiStatusText) ? 'true' : undefined}>
                <span>{t('dock.turn')}</span>
                <strong>{sideToMoveText}</strong>
                {/* On phones the floating pill would cover the header, so the AI state goes here. */}
                <em data-live-state={isMobile && aiPlayActive && !inCheck && boardAiStatusText ? 'ai' : undefined}>
                  {inCheck ? t('dock.check') : (isMobile && aiPlayActive && boardAiStatusText) || t(`gameMode.${gameMode}`)}
                </em>
              </div>
              <div className="position-stat position-stat-selection">
                <span>{selectedPiece ? selectedSquareText : t('dock.selection')}</span>
                <strong>{selectedPieceText}</strong>
                <em
                  className={moveRuleHint ? 'position-warning' : undefined}
                  title={boardDetailText}
                >
                  {boardDetailText}
                </em>
              </div>
              {/* Desktop only (see App.css): the bottom bar's badge truncates the opening name. */}
              {detectedOpening ? (
                <div className="position-stat position-stat-opening" title={`${detectedOpening.chinese} ${detectedOpening.name}`}>
                  <span>{t('dock.opening')}</span>
                  <strong><span lang="zh-Hans">{detectedOpening.chinese}</span> {detectedOpening.name}</strong>
                </div>
              ) : null}
              <div className="position-stat position-stat-material">
                <span>{t('dock.material')}</span>
                <strong>{materialText}</strong>
                <em>{t('dock.materialDetail', { red: formatMaterialValue(materialSummary.redMaterialTenths), black: formatMaterialValue(materialSummary.blackMaterialTenths) })}</em>
              </div>
              {/* Xiangqi repetition is not automatically a draw; warn before the rules decide the game. */}
              {visibleRepetition ? (
                <div
                  className={`position-stat position-stat-repetition${visibleRepetition.mustVary ? ' position-stat-repetition-binding' : ''}`}
                  role="status"
                  ref={repetitionNoticeRef}
                  tabIndex={-1}
                  data-testid="repetition-notice"
                  data-verdict={visibleRepetition.verdict}
                >
                  <span>Repetition</span>
                  <strong>{formatRepetitionHeadline(visibleRepetition)}</strong>
                  <em title={formatRepetitionRule(visibleRepetition)}>
                    {formatRepetitionRule(visibleRepetition)}
                  </em>
                  {cloudRuleText ? (
                    <em className="position-stat-cloud-rule" title={cloudRuleText} data-testid="repetition-cloud-rule">
                      {cloudRuleText}
                    </em>
                  ) : canAskCloudAboutChase ? (
                    <button
                      type="button"
                      className="position-stat-cloud-ask"
                      onClick={() => setCloudBookEnabled(true)}
                      data-testid="repetition-ask-cloud"
                      title={`Look this repetition up on ${CLOUD_BOOK_SITE_NAME}. The position and the moves that reached it leave this machine, and the cloud book stays on until you turn it off.`}
                    >
                      Ask {CLOUD_BOOK_SITE_NAME} whether this is a chase
                    </button>
                  ) : null}
                  {cloudRule.status === 'error' && <button type="button" className="position-stat-cloud-ask"
                    data-testid="repetition-cloud-retry" onClick={event => {
                      if (document.activeElement === event.currentTarget) repetitionNoticeRef.current?.focus({ preventScroll: true });
                      cloudRule.retry();
                    }}>Retry cloud ruling</button>}
                </div>
              ) : null}
              {/* Pikafish can draw at sixty capture-free moves and discounts its eval toward it; say
                 why a ground-out ending reads flat. */}
              {captureFree ? (
                <div
                  className={`position-stat position-stat-repetition${captureFree.reached ? ' position-stat-repetition-binding' : ''}`}
                  role="status"
                  data-testid="capture-free-notice"
                  data-reached={captureFree.reached ? 'true' : 'false'}
                >
                  <span>60-move rule</span>
                  <strong>{formatCaptureFreeHeadline(captureFree)}</strong>
                  <em title={formatCaptureFreeRule(captureFree)}>
                    {formatCaptureFreeRule(captureFree)}
                  </em>
                </div>
              ) : null}
              {isMobile && aiPlayActive ? (
                <div
                  className={hintText ? 'mobile-hint-status' : 'sr-only'}
                  data-testid="mobile-hint-status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {hintText}
                </div>
              ) : null}
              <div className="capture-trays">
                <div className="capture-tray">
                  <span>Red took</span>
                  <div className="captured-pieces" role="group" aria-label={formatCapturedTrayLabel('Red', materialSummary.redCaptured)}>
                    {materialSummary.redCaptured.length > 0 ? materialSummary.redCaptured.map(({ piece, count }) => (
                      <span key={piece} className="captured-piece captured-piece-black" title={PIECE_NAMES[piece]}>
                        {pieceLabel(piece, 'traditional')}{count > 1 ? <sup>{count}</sup> : null}
                      </span>
                    )) : <em>None</em>}
                  </div>
                </div>
                <div className="capture-tray">
                  <span>Black took</span>
                  <div className="captured-pieces" role="group" aria-label={formatCapturedTrayLabel('Black', materialSummary.blackCaptured)}>
                    {materialSummary.blackCaptured.length > 0 ? materialSummary.blackCaptured.map(({ piece, count }) => (
                      <span key={piece} className="captured-piece captured-piece-red" title={PIECE_NAMES[piece]}>
                        {pieceLabel(piece, 'traditional')}{count > 1 ? <sup>{count}</sup> : null}
                      </span>
                    )) : <em>None</em>}
                  </div>
                </div>
              </div>
            </div>

            {isMobile && mobileView === 'board' && moveHistory.length > 0 && !drillAsking ? (
              <DeferredPhoneMoveStrip
                moves={moveHistory}
                currentMoveIndex={currentMoveIndex}
                rootFen={rootFen}
                notationStyle={notationStyle}
                onJump={jumpToMove}
              />
            ) : null}
            <div className="sr-only" role="status" aria-live="polite">{boardAnnouncement}</div>
          </div>
        </div>
        {isMobile && (
          <div className="mobile-board-nav">
            <button className="mobile-nav-btn" type="button" onClick={goToFirstMove} disabled={!canGoBack} aria-label="Go to first position"><IconSkipBack /></button>
            <button className="mobile-nav-btn" type="button" onClick={goToPreviousMove} disabled={!canGoBack} aria-label="Go to previous move"><IconChevronLeft /></button>
            <span className="mobile-nav-label" aria-label={timelineA11yText}>
              {timelineCompactText}
            </span>
            <button className="mobile-nav-btn" type="button" onClick={goToNextMove} disabled={!canGoForward} aria-label="Go to next move"><IconChevronRight /></button>
            <button className="mobile-nav-btn" type="button" onClick={goToLatestMove} disabled={!canGoForward} aria-label="Go to latest move"><IconSkipForward /></button>
          </div>
        )}
      </section>
    </>
  );
}
