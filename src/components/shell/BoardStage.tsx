import type { EngineNotice, ExportFailureKey, MistakeDrillState, ShareLinkNotice, WorkspaceMode } from '../../utils/appUiTypes';
import type { AiStrength } from '../../utils/aiOpponent';
import type { PieceCode } from '../../utils/material';
import type { GameMode } from '../../utils/gameModes';
import type { BoardSquare } from '../../utils/boardArrows';
import { createBoardArrowSelector } from '../../utils/boardArrows';
import type { LiveAnalysisSource } from '../../hooks/useLiveAnalysis';
import type { EvalDisplayContext } from '../../utils/liveAnalysis';
import { LiveArrowBoard, LiveBoardDetail, LiveEvalBar, LiveEvalChip, LivePhoneEngineStrip, MobileEngineStatus, type BoardArrowContext } from './LiveAnalysisViews';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { PieceStyle } from '../../utils/pieceStyle';
import type { BoardState } from '../../utils/xiangqi';
import type { BoardOrientation } from '../Board/Board';
import type { Side } from '../../utils/xiangqi';
import { pieceLabel } from '../../utils/pieceStyle';
import type { Dispatch, MouseEvent, MutableRefObject, ReactNode, RefObject, SetStateAction } from 'react';
import { IconRefresh, IconLibrary, IconPlay, IconPause, IconMore, IconSkipBack, IconBot, IconChevronLeft, IconChevronRight, IconSkipForward } from '../icons';
import { isComposingKey } from '../../utils/keyboard';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { LazyBoardActionMenu as BoardActionMenu } from '../LazyComponents';
import { DeferredBoardClock, DeferredExerciseRunner, DeferredPlayerBar, DeferredPhoneMoveStrip, DeferredReturnToGame, type ExerciseRunnerProps } from '../DeferredAnalysisPanels';
import type { GameClockView } from '../../hooks/useGameClock';
import { formatMaterialValue, formatCapturedTrayLabel } from '../../utils/material';
import type { MessageKey } from '../../i18n/core';
import { formatRepetitionHeadline, formatRepetitionRule } from '../../utils/repetition';
import { CLOUD_BOOK_SITE_NAME } from '../../utils/cloudBook';
import { formatCaptureFreeHeadline, formatCaptureFreeRule } from '../../utils/captureFreeRule';
import { openingName, type OpeningEntry } from '../../utils/openings';
import type { GameResult, MoveRecord } from '../../hooks/useXiangqi';
import type { MaterialSummary } from '../../utils/material';
import type { RepetitionReport } from '../../utils/repetition';
import type { CloudRuleState } from '../../utils/cloudRule';
import type { CaptureFreeReport } from '../../utils/captureFreeRule';
import { useI18n } from '../../i18n/react';
import { lazy, Suspense, useEffect, useMemo } from 'react';
import type { BoardImageRequest } from '../../utils/boardImageCommand';

// The menu's picture items, out of the startup bundle; phones fetch them once the board is up.
const loadMenuItems = () => import('./MobileBoardMenuItems');
const MobileBoardMenuItems = lazy(() => loadMenuItems().then(module => ({ default: module.MobileBoardMenuItems })));
const MobileRequestNotice = lazy(() => import('./MobileRequestNotice').then(module => ({ default: module.MobileRequestNotice })));
import '../../i18n/messages/en/appStartup';
import '../../i18n/messages/en/shell';
import '../../i18n/messages/en/panelsStartup';
import '../../i18n/messages/en/studyStartup';
import '../../i18n/messages/en/utilsTextStartup';
import '../../i18n/messages/en/dialogsStartup';

export interface BoardStageProps {
  boardOverlay?: ReactNode;
  isMobile: boolean;
  mobileView: "board" | "analysis";
  sideToMove: Side;
  sideToMoveText: string;
  engineRequired: boolean;
  workspaceMode: WorkspaceMode;
  handleStartBoardAnalysis: () => void;
  engineEnabled: boolean;
  /** The engine's lines and the search on screen; the eval views read them themselves. */
  liveAnalysis: LiveAnalysisSource;
  evalDisplay: EvalDisplayContext;
  engineNotice: EngineNotice;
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
  boardArrowContext: BoardArrowContext;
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
  /** An exercise waits for its answer, so nothing may offer the engine's. */
  answerHidden: boolean;
  handleRestartEngine: () => void;
  aiStrength: AiStrength;
  /** The puzzle or opening line being asked, from the Train tab; its runner drives the board. */
  exerciseRunner: ExerciseRunnerProps | null;
  /** Set while an endgame has the board and the reader's own game waits. */
  onLeaveExercise: (() => void) | null;
  /** Set in a drill over saved mistakes: takes the card out of the queue. */
  onDiscardCard: (() => void) | null;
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
  legalMoveText: string;
  materialText: string;
  materialSummary: MaterialSummary;
  visibleRepetition: RepetitionReport | null;
  repetitionNoticeRef: RefObject<HTMLDivElement>;
  cloudRuleText: string | null;
  /** The engine's ruling at a third occurrence, and what it is (hooks/useEngineRuling.ts). */
  engineRuleText: string | null;
  engineRuleTitle: string | null;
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
  boardOverlay,
  isMobile,
  mobileView,
  sideToMove,
  sideToMoveText,
  engineRequired,
  workspaceMode,
  handleStartBoardAnalysis,
  engineEnabled,
  liveAnalysis,
  evalDisplay,
  engineNotice,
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
  boardArrowContext,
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
  answerHidden,
  handleRestartEngine,
  aiStrength,
  exerciseRunner,
  onLeaveExercise,
  onDiscardCard,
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
  legalMoveText,
  materialText,
  materialSummary,
  visibleRepetition,
  repetitionNoticeRef,
  cloudRuleText,
  engineRuleText,
  engineRuleTitle,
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
  const { t, locale } = useI18n();
  useEffect(() => {
    if (isMobile) loadMenuItems().catch(() => undefined);
  }, [isMobile]);
  const clockAtTop = orientation === 'black' ? 'w' : 'b';
  // One arrow cache for the board and the detail line, so both read the same arrows.
  const selectArrows = useMemo(createBoardArrowSelector, []);
  const yourClockSide = gameMode === 'PvAI-Black' ? 'w' : gameMode === 'PvAI-Red' ? 'b' : null;
  const clockAtBottom = clockAtTop === 'w' ? 'b' : 'w';
  /** Who plays a side against the computer; undefined in other games. */
  const playerOf = (side: 'w' | 'b') => !yourClockSide ? undefined : side === yourClockSide ? 'you' : aiStrength;
  const showPlayerBars = isMobile && aiPlayActive && yourClockSide !== null;
  const engineFailed = engineNotice?.tone === 'danger' && engineRequired;
  return (
    <>
      {/* Board stage */}
      <section className="board-stage" aria-label={t('shell.boardRegion')}>
        {/* No stage header: mode, turn, eval and opening are shown elsewhere. */}
        {isMobile && mobileView === 'board' && (
          <div className="mobile-board-header">
            <div className="mobile-board-turn-info">
              <span className={`turn-dot turn-dot-${sideToMove === 'w' ? 'red' : 'black'}`} />
              <span className="mobile-turn-label">{sideToMoveText}</span>
              {!engineRequired && !answerHidden && workspaceMode === 'analysis' && (
                <button type="button" className="gc-pill" data-testid="start-engine-analysis" onClick={handleStartBoardAnalysis}
                  aria-label={t('mobile.analyzeLabel')} title={t('engine.startTitle')}>{t('mobile.analyze')}</button>
              )}
              <LiveEvalChip live={liveAnalysis} evalDisplay={evalDisplay} />
              {engineFailed ? null : <MobileEngineStatus live={liveAnalysis} evalDisplay={evalDisplay} engineNotice={engineNotice}
                engineDownloadShortText={engineDownloadShortText} engineDownloadText={engineDownloadText} />}
            </div>
            <div className="mobile-board-actions" role="group" aria-label={t('shell.boardActions')}>
              <button
                className="mobile-action-btn"
                type="button"
                onClick={toggleNewGameMenu}
                title={t('top.newTitle')}
                aria-label={t('shell.openNewGameMenu')}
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
                title={t('top.libraryTitle')}
                aria-label={t('top.libraryLabel')}
                data-testid="mobile-open-library-btn"
              >
                <IconLibrary />
              </button>
              {aiPlayActive && (
                <button className={`mobile-action-btn ${paused ? 'mobile-action-btn-warn' : ''}`} type="button" onClick={() => paused ? resume() : pause()} title={paused ? t('studyUi.watch.resumeTitle') : t('shell.pauseAi')} aria-label={paused ? t('studyUi.watch.resumeTitle') : t('shell.pauseAi')}>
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
                title={t('dlg.boardMenu.label')}
                aria-label={t('dlg.boardMenu.label')}
                aria-haspopup="menu"
                aria-expanded={showMobileBoardActionMenu}
                aria-controls="mobile-board-action-menu"
                data-testid="mobile-more-actions-btn"
              >
                <IconMore />
              </button>
            </div>
            {(importNotice || shareLinkNotice) ? (
              <LazyPanelBoundary><Suspense fallback={null}>
                <MobileRequestNotice key={importNotice?.label ?? shareLinkNotice?.detail} tone={shareLinkNotice?.tone ?? 'warning'}
                  text={importNotice?.text ?? shareLinkNotice?.text ?? ''}
                  detail={importNotice?.label ?? (shareLinkNotice ? `${shareLinkNotice.text}. ${shareLinkNotice.detail}` : '')} />
              </Suspense></LazyPanelBoundary>
            ) : null}
            {showPlayerBars && yourClockSide ? <DeferredPlayerBar side={yourClockSide === 'w' ? 'b' : 'w'} placement="header" player={aiStrength} /> : null}
            {/* Own row: the opening name would push the header controls onto a second row. */}
            {detectedOpening && (
              <span className="mobile-opening-pill" title={openingName(detectedOpening, t)}>
                {openingName(detectedOpening, t)}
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
              <MobileBoardMenuItems
                openMoveCommentEditor={openMoveCommentEditor} moveCommentTarget={moveCommentTarget} isAiTurn={isAiTurn}
                paused={paused} engineEnabled={engineEnabled} canPlayFromHere={canPlayFromHere}
                setShowMobileBoardActionMenu={setShowMobileBoardActionMenu} playFromHere={playFromHere} sideToMove={sideToMove}
                aiPlayActive={aiPlayActive} handleTakeBack={handleTakeBack} canTakeBack={canTakeBack} runHint={runHint}
                canHint={canHint} showMobilePgnAction={showMobilePgnAction} copiedToast={copiedToast}
                exportFailureKey={exportFailureKey} handleCopyPgn={handleCopyPgn} canExportCurrentLine={canExportCurrentLine}
                savedToast={savedToast} saveFailedToast={saveFailedToast} handleSaveGame={handleSaveGame}
                canSaveCurrentPosition={canSaveCurrentPosition} savingWouldDropTheReview={savingWouldDropTheReview}
                recoveryDraftControl={recoveryDraftControl} downloadedPgnToast={downloadedPgnToast}
                handleDownloadPgn={handleDownloadPgn} showMobileShareAction={showMobileShareAction}
                copiedShareToast={copiedShareToast} handleCopyShareLink={handleCopyShareLink}
                canShareCurrentPosition={canShareCurrentPosition} copiedFenToast={copiedFenToast} handleCopyFen={handleCopyFen}
                boardImage={boardImage} showArrows={showArrows} setShowArrows={setShowArrows} setOrientation={setOrientation}
                setShowCommandPalette={setShowCommandPalette} mobileMoreActionsButtonRef={mobileMoreActionsButtonRef}
                toggleSettings={toggleSettings} showSettings={showSettings} />
            </BoardActionMenu>
          </Suspense>
        ) : null}
        {isMobile && beginnerGuide}
        <div className="mobile-board-center">
          <div className={`board-workspace${drill || exerciseRunner || onLeaveExercise ? ' board-workspace-drill' : ''}${isMobile && aiPlayActive && hintText ? ' board-workspace-hint' : ''}`}>
            <div className="board-wrap" data-clocked={gameClock ? 'true' : showPlayerBars ? 'names' : undefined}>
              {/* Positioned against .board-wrap, which stays board-shaped, so the bar is board-height. */}
              {showEvalBar ? (
                <LiveEvalBar live={liveAnalysis} evalDisplay={evalDisplay} orientation={orientation} />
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
                  player={playerOf(clockAtTop)}
                />
              ) : showPlayerBars ? <DeferredPlayerBar side={clockAtTop} placement="top" player={playerOf(clockAtTop) ?? 'you'} /> : null}
              <LiveArrowBoard
                live={liveAnalysis}
                arrowContext={boardArrowContext}
                selectArrows={selectArrows}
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
                inCheck={inCheck}
                overlay={boardOverlay}
              />
              {gameClock ? (
                <DeferredBoardClock
                  clock={gameClock}
                  side={clockAtBottom}
                  placement="bottom"
                  player={playerOf(clockAtBottom)}
                />
              ) : showPlayerBars ? <DeferredPlayerBar side={clockAtBottom} placement="bottom" player={playerOf(clockAtBottom) ?? 'you'} /> : null}
            </div>

            {engineFailed ? (
              <div className="engine-failure" role="alert" data-testid="engine-failure">
                <span>{engineNotice?.text}</span>
                <button type="button" className="chip-btn chip-btn-primary" onClick={handleRestartEngine} data-testid="engine-retry-btn">{t('app.engineRetry')}</button>
              </div>
            ) : null}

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
                    onClick={drillVerdictKind === 'finished' ? drill.onContinue ?? stopMistakeDrill : advanceDrill}
                    data-testid={drillVerdictKind === 'finished' ? 'drill-close-btn' : 'drill-next-btn'}
                  >
                    {drillVerdictKind === 'finished' ? t(drill.onContinue ? 'drill.continue' : 'drill.close') : drillVerdictKind === 'asking' || drillVerdictKind === 'pending' || drillVerdictKind === 'unavailable' ? t('drill.skip') : drillIsLast ? t('drill.finish') : t('drill.next')}
                  </button>
                  {onDiscardCard && drillVerdictKind !== 'finished' ? (
                    <button type="button" className="chip-btn" onClick={onDiscardCard} title={t('drill.removeTitle')} data-testid="drill-remove-btn">{t('drill.remove')}</button>
                  ) : null}
                  {drillVerdictKind !== 'finished' && (
                    <button type="button" className="chip-btn" onClick={stopMistakeDrill} aria-label={t('drill.stopLabel')} data-testid="drill-stop-btn">{t('drill.stop')}</button>
                  )}
                </div>
              </div>
            ) : null}

            {exerciseRunner ? <DeferredExerciseRunner {...exerciseRunner} /> : null}

            {onLeaveExercise ? <DeferredReturnToGame onReturn={onLeaveExercise} /> : null}

            {/* The best line is the answer while a mistake is being asked. */}
            {showPhoneEngineStrip && !drillAsking && !answerHidden && !engineFailed ? (
              <LivePhoneEngineStrip
                live={liveAnalysis}
                evalDisplay={evalDisplay}
                board={board}
                notationStyle={notationStyle}
                disabled={Boolean(gameResult) || isAiTurn}
                onPlayLine={handlePlayPvLine}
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
                <LiveBoardDetail live={liveAnalysis} arrowContext={boardArrowContext} selectArrows={selectArrows}
                  moveRuleHint={moveRuleHint} pieceSelected={Boolean(selectedPiece)} legalMoveText={legalMoveText} />
              </div>
              {/* Desktop only (see App.css): the bottom bar's badge truncates the opening name. */}
              {detectedOpening ? (
                <div className="position-stat position-stat-opening"
                  title={locale.startsWith('zh') ? openingName(detectedOpening, t) : `${detectedOpening.chinese} ${openingName(detectedOpening, t)}`}>
                  <span>{t('dock.opening')}</span>
                  <strong>{locale.startsWith('zh')
                    ? openingName(detectedOpening, t)
                    : <><span lang="zh-Hant">{detectedOpening.chinese}</span> {openingName(detectedOpening, t)}</>}</strong>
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
                  <span>{t('shell.repetition')}</span>
                  <strong>{formatRepetitionHeadline(visibleRepetition, t)}</strong>
                  <em title={formatRepetitionRule(visibleRepetition, t)}>
                    {formatRepetitionRule(visibleRepetition, t)}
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
                      title={t('shell.askCloudChaseTitle', { site: CLOUD_BOOK_SITE_NAME })}
                    >
                      {t('shell.askCloudChase', { site: CLOUD_BOOK_SITE_NAME })}
                    </button>
                  ) : null}
                  {engineRuleText ? (
                    <em className="position-stat-cloud-rule" title={engineRuleTitle ?? engineRuleText} data-testid="repetition-engine-rule">
                      {engineRuleText}
                    </em>
                  ) : null}
                  {cloudRule.status === 'error' && <button type="button" className="position-stat-cloud-ask"
                    data-testid="repetition-cloud-retry" onClick={event => {
                      if (document.activeElement === event.currentTarget) repetitionNoticeRef.current?.focus({ preventScroll: true });
                      cloudRule.retry();
                    }}>{t('shell.retryCloudRuling')}</button>}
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
                  <span>{t('shell.sixtyMoveRule')}</span>
                  <strong>{formatCaptureFreeHeadline(captureFree, t)}</strong>
                  <em title={formatCaptureFreeRule(captureFree, t)}>
                    {formatCaptureFreeRule(captureFree, t)}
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
                  <span>{t('shell.redTook')}</span>
                  <div className="captured-pieces" role="group" aria-label={formatCapturedTrayLabel('Red', materialSummary.redCaptured, t)}>
                    {materialSummary.redCaptured.length > 0 ? materialSummary.redCaptured.map(({ piece, count }) => (
                      <span key={piece} className="captured-piece captured-piece-black" title={t(`ut.piece.${piece}` as MessageKey)}>
                        {pieceLabel(piece, 'traditional')}{count > 1 ? <sup>{count}</sup> : null}
                      </span>
                    )) : <em>{t('shell.noneTaken')}</em>}
                  </div>
                </div>
                <div className="capture-tray">
                  <span>{t('shell.blackTook')}</span>
                  <div className="captured-pieces" role="group" aria-label={formatCapturedTrayLabel('Black', materialSummary.blackCaptured, t)}>
                    {materialSummary.blackCaptured.length > 0 ? materialSummary.blackCaptured.map(({ piece, count }) => (
                      <span key={piece} className="captured-piece captured-piece-red" title={t(`ut.piece.${piece}` as MessageKey)}>
                        {pieceLabel(piece, 'traditional')}{count > 1 ? <sup>{count}</sup> : null}
                      </span>
                    )) : <em>{t('shell.noneTaken')}</em>}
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
            <button className="mobile-nav-btn" type="button" onClick={goToFirstMove} disabled={!canGoBack} aria-label={t('studyUi.watch.firstLabel')}><IconSkipBack /></button>
            <button className="mobile-nav-btn" type="button" onClick={goToPreviousMove} disabled={!canGoBack} aria-label={t('studyUi.watch.previousLabel')}><IconChevronLeft /></button>
            <span className="mobile-nav-label" aria-label={timelineA11yText}>
              {timelineCompactText}
            </span>
            <button className="mobile-nav-btn" type="button" onClick={goToNextMove} disabled={!canGoForward} aria-label={t('studyUi.watch.nextLabel')}><IconChevronRight /></button>
            <button className="mobile-nav-btn" type="button" onClick={goToLatestMove} disabled={!canGoForward} aria-label={t('studyUi.watch.latestLabel')}><IconSkipForward /></button>
          </div>
        )}
      </section>
    </>
  );
}
