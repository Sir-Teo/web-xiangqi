import type { HistoricalGame } from '../../utils/historicalGames';
import type { LibrarySearchFocusRequest } from '../Library/LibraryPanel';
import type { LibraryViewState } from '../Library/LibraryPanel';
import type { SavedGame } from '../../utils/savedGameFormat';
import type { Side } from '../../utils/xiangqi';
import type { BoardState } from '../../utils/xiangqi';
import type { AssistMode } from '../../utils/preferences';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { EvaluationScoreKind } from '../../utils/engineEvalReading';
import type { MoveRecord } from '../../hooks/useXiangqi';
import type { AiStrength } from '../../utils/aiOpponent';
import type { ClassicEndgame } from '../../utils/classicEndgames';
import type { MistakeCard } from '../../utils/mistakeQueue';
import type { Dispatch, KeyboardEvent, MutableRefObject, PointerEvent, SetStateAction } from 'react';
import { initialPanelWidth, PANEL_MAX_WIDTH } from '../../utils/panelWidth';
import { IconBarChart, IconLibrary, IconTarget, IconSkipBack, IconChevronLeft, IconChevronRight, IconSkipForward } from '../icons';
import type { PuzzleStart } from '../Puzzles/puzzleStore';
import { DeferredTrainPanel, DeferredPlayOpponentCard, DeferredEvalGraph as EvalGraph } from '../DeferredAnalysisPanels';
import { WdlBar } from '../Panels/WdlBar';
import { formatLineInStyle } from '../../utils/xiangqiNotation';
import { CLOUD_BOOK_SITE_NAME, formatCloudBookScore, readCloudForcedResult, describeCloudForcedResult } from '../../utils/cloudBook';
import { MoveLineStrip } from '../Controls/MoveLineStrip';
import { formatExplorerRecord } from '../../utils/positionExplorer';
import { LibraryMatches } from '../Library/LibraryMatches';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { QaForcedRenderError } from '../QaForcedRenderError';
import React from 'react';
import type { GameResult } from '../../hooks/useXiangqi';
import type { WdlStats } from '../../hooks/useEngine';
import type { AnalysisActivity } from '../../utils/analysisActivity';
import type { OpeningCandidate } from '../../utils/openings';
import type { CloudBookState } from '../../hooks/useCloudBook';
import type { CloudPvState } from '../../hooks/useCloudPv';
import type { LibraryPositionReport } from '../../utils/positionExplorer';
import type { LibraryState } from '../../utils/gameLibrary';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';
import { DEFAULT_PANEL_WIDTH } from '../../utils/panelWidth';

const LazyLibraryPanel = React.lazy(() =>
  import('../Library/LibraryPanel').then((module) => ({ default: module.LibraryPanel }))
);

/**
 * DEV only: `?qa-panel-boundary` makes the lazy panel boundary throw, so containment
 * can be checked (the board should survive while the panel fails).
 */
const qaForcePanelError = import.meta.env.DEV
  && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).has('qa-panel-boundary');

export interface LeftPanelProps {
  startLeftResize: (event: PointerEvent<HTMLElement>) => void;
  leftWidth: number;
  setLeftWidth: Dispatch<SetStateAction<number>>;
  handleLeftResizeKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  leftPanelOpen: boolean;
  isMobile: boolean;
  handleTablistKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  leftPanelTab: "graph" | "library" | "train";
  setLeftPanelTab: Dispatch<SetStateAction<"graph" | "library" | "train">>;
  focusedPlay: boolean;
  /** Two people playing: no book continuations, cloud book or library explorer. */
  bookHelpHidden?: boolean;
  dueMistakeCount: number;
  mistakeCards: MistakeCard[];
  nextMistakeDueAt: number | null;
  queueClock: number;
  startPuzzleSession: () => void;
  playClassicEndgame: (endgame: ClassicEndgame) => void;
  startPuzzle: (puzzle: PuzzleStart) => void;
  playerSide: "red" | "black";
  aiStrength: AiStrength;
  isAiTurn: boolean;
  paused: boolean;
  gameResult: GameResult;
  currentMoveIndex: number;
  dismissGameOverForReview: () => void;
  shouldShowWdlBar: boolean;
  displayWdl: WdlStats | null;
  isSearching: boolean;
  graphVisible: boolean;
  moveHistory: MoveRecord[];
  displayEvalScore: number | null;
  displayEvalScoreKind: EvaluationScoreKind | undefined;
  displayEvalBoundText: string | undefined;
  analysisActivity: AnalysisActivity;
  notationStyle: XiangqiNotationStyle;
  graphBranchCounts: Record<number, number>;
  rootGraphBranchCount: number;
  graphLoadSweepToken: number;
  jumpToMove: (index: number) => void;
  assistMode: AssistMode;
  openingCandidates: OpeningCandidate[];
  handlePlayBookMove: (uci: string) => void;
  board: BoardState;
  cloudBook: (CloudBookState & { retry: () => void; }) | { status: "loading"; moves: never[]; fen: string; };
  cloudBookEnabled: boolean;
  setCloudBookEnabled: Dispatch<SetStateAction<boolean>>;
  cloudBookMoveLimit: 4 | 6;
  sideToMove: Side;
  sideToMoveLabel: "Red" | "Black";
  cloudBookReading: CloudBookState & { retry: () => void; };
  cloudPv: (CloudPvState & { retry: () => void; }) | { status: "loading"; line: null; fen: string; };
  cloudPvReading: CloudPvState & { retry: () => void; };
  cloudPvTokens: { tokens: string[]; remaining: number; } | null;
  handlePlayPvLine: (moves: string[], count: number) => void;
  goToFirstMove: () => void;
  canGoBack: boolean;
  goToPreviousMove: () => void;
  goToNextMove: () => void;
  canGoForward: boolean;
  goToLatestMove: () => void;
  viewedPly: number;
  libraryExplorerStatus: string;
  libraryExplorerSkipped: number;
  retryLibraryExplorer: () => void;
  libraryPositionReport: LibraryPositionReport;
  openLibraryPanel: () => void;
  savedGames: SavedGame[];
  handleLoadGame: (game: SavedGame, initialPly?: number, openPrimaryLine?: boolean, selectedMoves?: string[], selectedPath?: number[]) => boolean;
  setAnalysisTab: Dispatch<SetStateAction<"tree" | "review" | "engine">>;
  setMobileAnalysisTab: Dispatch<SetStateAction<"graph" | "library" | "train" | "review" | "engine" | "moves">>;
  setMobileView: Dispatch<SetStateAction<"analysis" | "board">>;
  libraryLoading: boolean;
  libraryViewState: MutableRefObject<LibraryViewState | undefined>;
  rememberLibraryViewState: (filters: LibraryViewState) => void;
  librarySearchRequest: LibrarySearchFocusRequest | undefined;
  handleLibrarySearchFocused: (request: LibrarySearchFocusRequest) => void;
  handleDeleteSavedGame: (id: string) => Promise<boolean>;
  renameGameInLibrary: (id: string, label: string) => Promise<boolean>;
  loadedSavedStudy: SavedGame | null;
  canSaveCurrentPosition: boolean;
  savingWouldDropTheReview: boolean;
  savedToast: boolean;
  lastSaveWasUpdate: boolean;
  handleUpdateSavedStudy: () => Promise<void>;
  isAiMode: boolean;
  stepPendingRef: MutableRefObject<boolean>;
  pause: () => void;
  stopAnalysis: () => void;
  setPracticeStudy: Dispatch<SetStateAction<SavedGame | null>>;
  libraryState: LibraryState;
  refreshGameLibrary: () => void;
  handleLoadHistoricalGame: (game: HistoricalGame) => void;
}

export function LeftPanel({
  startLeftResize,
  leftWidth,
  setLeftWidth,
  handleLeftResizeKeyDown,
  leftPanelOpen,
  isMobile,
  handleTablistKeyDown,
  leftPanelTab,
  setLeftPanelTab,
  focusedPlay,
  bookHelpHidden = false,
  dueMistakeCount,
  mistakeCards,
  nextMistakeDueAt,
  queueClock,
  startPuzzleSession,
  playClassicEndgame,
  startPuzzle,
  playerSide,
  aiStrength,
  isAiTurn,
  paused,
  gameResult,
  currentMoveIndex,
  dismissGameOverForReview,
  shouldShowWdlBar,
  displayWdl,
  isSearching,
  graphVisible,
  moveHistory,
  displayEvalScore,
  displayEvalScoreKind,
  displayEvalBoundText,
  analysisActivity,
  notationStyle,
  graphBranchCounts,
  rootGraphBranchCount,
  graphLoadSweepToken,
  jumpToMove,
  assistMode,
  openingCandidates,
  handlePlayBookMove,
  board,
  cloudBook,
  cloudBookEnabled,
  setCloudBookEnabled,
  cloudBookMoveLimit,
  sideToMove,
  sideToMoveLabel,
  cloudBookReading,
  cloudPv,
  cloudPvReading,
  cloudPvTokens,
  handlePlayPvLine,
  goToFirstMove,
  canGoBack,
  goToPreviousMove,
  goToNextMove,
  canGoForward,
  goToLatestMove,
  viewedPly,
  libraryExplorerStatus,
  libraryExplorerSkipped,
  retryLibraryExplorer,
  libraryPositionReport,
  openLibraryPanel,
  savedGames,
  handleLoadGame,
  setAnalysisTab,
  setMobileAnalysisTab,
  setMobileView,
  libraryLoading,
  libraryViewState,
  rememberLibraryViewState,
  librarySearchRequest,
  handleLibrarySearchFocused,
  handleDeleteSavedGame,
  renameGameInLibrary,
  loadedSavedStudy,
  canSaveCurrentPosition,
  savingWouldDropTheReview,
  savedToast,
  lastSaveWasUpdate,
  handleUpdateSavedStudy,
  isAiMode,
  stepPendingRef,
  pause,
  stopAnalysis,
  setPracticeStudy,
  libraryState,
  refreshGameLibrary,
  handleLoadHistoricalGame,
}: LeftPanelProps) {
  const { t } = useI18n();
  return (
    <>
      {/* Left panel: graph and library */}
      {/* Named so it is a region landmark, like its <aside> twin. */}
      <section className="panel left" aria-label="Graph and library">
        <div
          className="resize-handle resize-handle-right"
          role="separator"
          tabIndex={0}
          onPointerDown={startLeftResize}
          onClick={() => { if (leftWidth === 0) setLeftWidth(initialPanelWidth(DEFAULT_PANEL_WIDTH)); }}
          onKeyDown={handleLeftResizeKeyDown}
          aria-label={leftPanelOpen ? `Resize left graph and library panel, ${Math.round(leftWidth)} pixels wide` : 'Expand left graph and library panel'}
          aria-orientation="vertical"
          aria-controls="left-panel-content"
          aria-valuemin={0}
          aria-valuemax={PANEL_MAX_WIDTH}
          aria-valuenow={Math.round(leftWidth)}
          title={leftPanelOpen ? 'Drag to resize. Press arrow keys to adjust, Home to collapse, End to restore.' : 'Click, press Enter, or press End to expand the left panel.'}
          /* The grip is the only way back to a collapsed panel; `aria-expanded` is not
             allowed on a valued separator, so the state is exposed to CSS here. */
          data-collapsed={leftPanelOpen ? undefined : 'true'}
          data-testid="left-panel-resize-handle"
        >
          <span className="resize-pill" />
        </div>
        <div className="panel-inner" style={{ opacity: (!isMobile && leftWidth === 0) ? 0 : 1 }}>
          <header className="panel-header panel-header-tabs">
            <div className="analysis-tab-strip" role="tablist" aria-label={t('tabs.left')} onKeyDown={handleTablistKeyDown}>
              <button
                type="button"
                role="tab"
                id="left-panel-tab-graph"
                className={`analysis-tab-btn ${leftPanelTab === 'graph' ? 'active' : ''}`}
                onClick={() => setLeftPanelTab('graph')}
                aria-selected={leftPanelTab === 'graph'}
                aria-controls="left-panel-content"
                data-testid="left-panel-tab-graph"
              >
                <IconBarChart />{focusedPlay ? t('tab.game') : t('tab.graph')}
              </button>
              <button
                type="button"
                role="tab"
                id="left-panel-tab-library"
                className={`analysis-tab-btn ${leftPanelTab === 'library' ? 'active' : ''}`}
                onClick={() => setLeftPanelTab('library')}
                aria-selected={leftPanelTab === 'library'}
                aria-controls="left-panel-content"
                data-testid="left-panel-tab-library"
              >
                <IconLibrary />{t('tab.library')}
              </button>
              <button
                type="button"
                role="tab"
                id="left-panel-tab-train"
                className={`analysis-tab-btn ${leftPanelTab === 'train' ? 'active' : ''}`}
                onClick={() => setLeftPanelTab('train')}
                aria-selected={leftPanelTab === 'train'}
                aria-controls="left-panel-content"
                data-testid="left-panel-tab-train"
              >
                <IconTarget />{t('tab.train')}
                {dueMistakeCount > 0 ? <span className="tab-count" aria-label={t('tab.trainDue', { count: dueMistakeCount })}>{dueMistakeCount}</span> : null}
              </button>
            </div>
          </header>
          <div
            className="panel-content"
            role="tabpanel"
            id="left-panel-content"
            aria-labelledby={`left-panel-tab-${leftPanelTab}`}
          >
            {leftPanelTab === 'train' ? (
              <DeferredTrainPanel
                dueCount={dueMistakeCount}
                totalCount={mistakeCards.length}
                nextDueAt={nextMistakeDueAt}
                now={queueClock}
                onPractise={startPuzzleSession}
                onPlayEndgame={playClassicEndgame}
                onStartPuzzle={startPuzzle}
              />
            ) : leftPanelTab === 'graph' && focusedPlay ? (
              <DeferredPlayOpponentCard
                playerSide={playerSide}
                aiStrength={aiStrength}
                aiToMove={isAiTurn}
                paused={paused}
                gameResult={gameResult}
                moveNumber={Math.ceil((currentMoveIndex + 1) / 2)}
                onReview={dismissGameOverForReview}
              />
            ) : leftPanelTab === 'graph' ? (
              <>
                {shouldShowWdlBar && <WdlBar wdl={displayWdl} isSearching={isSearching} />}
                {graphVisible && <EvalGraph
                  history={moveHistory}
                  currentMoveIndex={currentMoveIndex}
                  currentEval={displayEvalScore}
                  currentEvalKind={displayEvalScoreKind}
                  currentEvalBoundText={displayEvalBoundText}
                  isSearching={isSearching}
                  activity={analysisActivity}
                  notationStyle={notationStyle}
                  branchCounts={graphBranchCounts}
                  rootBranchCount={rootGraphBranchCount}
                  loadSweepToken={graphLoadSweepToken}
                  onNavigate={jumpToMove}
                  plain={assistMode === 'coach'}
                />}
                {bookHelpHidden ? (
                  <p className="library-explorer-note" data-testid="book-help-hidden">{t('shell.book.hiddenInTwoPlayer')}</p>
                ) : null}
                {!bookHelpHidden && openingCandidates.length > 0 ? (
                  <div className="opening-candidates-card">
                    <div className="opening-candidates-head">
                      <span>Book continuations</span>
                      <strong>{openingCandidates.length}</strong>
                    </div>
                    <div className="opening-candidates-list">
                      {openingCandidates.map((candidate) => (
                        <button
                          key={candidate.move}
                          type="button"
                          className="opening-candidate-btn"
                          onClick={() => handlePlayBookMove(candidate.move)}
                          disabled={Boolean(gameResult) || isAiTurn}
                          title={isAiTurn ? 'Wait for the AI move to finish' : candidate.names.join(' · ')}
                          data-testid={`book-candidate-${candidate.move}`}
                        >
                          <strong>{formatLineInStyle(board, [candidate.move], notationStyle, 1)}</strong>
                          <span className="opening-candidate-main">
                            <span>{candidate.names[0] ?? candidate.chinese[0]}</span>
                            {candidate.names[0] && candidate.chinese[0] ? <small>{candidate.chinese[0]}</small> : null}
                          </span>
                          <em>{candidate.count} line{candidate.count === 1 ? '' : 's'}</em>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {bookHelpHidden ? null : <div className="opening-candidates-card cloud-book-card" data-testid="cloud-book-card" data-status={cloudBook.status} data-fen={cloudBook.fen}>
                  <div className="opening-candidates-head">
                    <span>Cloud book</span>
                    <strong>
                      {cloudBook.status === 'ok'
                        ? cloudBook.moves.length
                        : cloudBook.status === 'loading'
                          ? '…'
                          : ''}
                    </strong>
                  </div>
                  {!cloudBookEnabled ? (
                    <>
                      {/* Coach folds the explanation into a disclosure; the button still carries it. */}
                      {(() => {
                        const about = <p className="library-explorer-note" id="cloud-book-about">
                          What is played here, from the {CLOUD_BOOK_SITE_NAME} database, and its ruling on a repetition. Sends this position -- and, once a position repeats, the moves that led to it -- and nothing else, to {CLOUD_BOOK_SITE_NAME}.
                        </p>;
                        return assistMode === 'pro' ? about : (
                          <details className="cloud-book-about" data-testid="cloud-book-about">
                            <summary>{t('shell.cloudBookAbout')}</summary>
                            {about}
                          </details>
                        );
                      })()}
                      <button
                        type="button"
                        className="chip-btn cloud-book-toggle"
                        onClick={() => setCloudBookEnabled(true)}
                        aria-describedby="cloud-book-about"
                        data-testid="cloud-book-enable"
                      >
                        Turn on
                      </button>
                    </>
                  ) : cloudBook.status === 'ok' && cloudBook.moves.length > 0 ? (
                    <div className="opening-candidates-list">
                      {cloudBook.moves.slice(0, cloudBookMoveLimit).map((move) => {
                        const moveText = formatLineInStyle(board, [move.uci], notationStyle, 1);
                        const scoreText = formatCloudBookScore(move.score, sideToMove, move.note);
                        const forced = readCloudForcedResult(move.score, move.note);
                        const winrateText = forced ? describeCloudForcedResult(forced, sideToMove) : move.winrate === null ? '' : `${move.winrate.toFixed(1)}% for ${sideToMoveLabel}`;
                        return (
                          <button
                            key={move.uci}
                            type="button"
                            className={`opening-candidate-btn cloud-book-move cloud-book-rank-${move.rank}`}
                            onClick={() => handlePlayBookMove(move.uci)}
                            disabled={Boolean(gameResult) || isAiTurn}
                            title={isAiTurn ? 'Wait for the AI move to finish' : `${CLOUD_BOOK_SITE_NAME} ${move.note ? `note ${move.note}, ` : ''}score ${scoreText} Red POV${winrateText ? `, ${forced ? '' : 'win rate '}${winrateText}` : ''}`}
                            aria-label={`Play cloud book move ${moveText}, score ${scoreText} Red POV${winrateText ? `, ${forced ? '' : 'win rate '}${winrateText}` : ''}`}
                            data-testid={`cloud-book-move-${move.uci}`}
                          >
                            <strong>{moveText}</strong>
                            <span className="opening-candidate-main">
                              <span>{winrateText || move.note || 'Known move'}</span>
                              {move.note && winrateText && !forced ? <small>{move.note}</small> : null}
                            </span>
                            <em>{scoreText}</em>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="library-explorer-note" role="status">
                      {cloudBook.status === 'loading'
                        ? `Asking ${CLOUD_BOOK_SITE_NAME}…`
                        : cloudBook.status === 'error'
                          ? `${CLOUD_BOOK_SITE_NAME} did not answer.`
                          : 'Not in the cloud book.'}
                    </p>
                  )}
                  {cloudBookEnabled && cloudBook.status === 'error' ? (
                    <button type="button" className="chip-btn cloud-book-toggle" onClick={cloudBookReading.retry} data-testid="cloud-book-retry">
                      Retry cloud book
                    </button>
                  ) : null}
                  {cloudBookEnabled && (cloudPv.status === 'loading' || cloudPv.status === 'error' || cloudPv.status === 'unknown') ? (
                    <p className="library-explorer-note" role="status" data-testid="cloud-pv-status">
                      {cloudPv.status === 'loading'
                        ? 'Loading cloud line…'
                        : cloudPv.status === 'error'
                          ? 'Cloud line unavailable.'
                          : 'No cloud line for this position.'}
                    </p>
                  ) : null}
                  {cloudBookEnabled && cloudPv.status === 'error' ? (
                    <button type="button" className="chip-btn cloud-book-toggle" onClick={cloudPvReading.retry} data-testid="cloud-pv-retry">
                      Retry cloud line
                    </button>
                  ) : null}
                  {cloudBookEnabled && cloudPv.status === 'ok' && cloudPv.line && cloudPvTokens ? (
                    <div className="cloud-pv" data-testid="cloud-pv" data-depth={cloudPv.line.depth}>
                      <div className="cloud-pv-head">
                        <span>Cloud line</span>
                        <em title={`${CLOUD_BOOK_SITE_NAME} searched this position to depth ${cloudPv.line.depth}`}>
                          depth {cloudPv.line.depth} · {formatCloudBookScore(cloudPv.line.score, sideToMove)}
                        </em>
                      </div>
                      {/* Each move plays the line up to it, like an engine line. */}
                      <div className="cloud-pv-moves">
                        <MoveLineStrip
                          tokens={cloudPvTokens.tokens}
                          remaining={cloudPvTokens.remaining}
                          disabled={Boolean(gameResult) || isAiTurn}
                          onPlay={(count) => handlePlayPvLine(cloudPv.line!.moves, count)}
                          title={(_, token) => `Play the cloud line up to ${token}`}
                          ariaLabel={(moveIndex, token) => `Play the cloud line up to move ${moveIndex + 1}, ${token}`}
                          testId={(moveIndex) => `cloud-pv-move-${moveIndex}`}
                        />
                      </div>
                    </div>
                  ) : null}
                  {cloudBookEnabled ? (
                    <button
                      type="button"
                      className="chip-btn cloud-book-toggle"
                      onClick={() => setCloudBookEnabled(false)}
                      title={`Stop sending positions to ${CLOUD_BOOK_SITE_NAME}`}
                      data-testid="cloud-book-disable"
                    >
                      Turn off
                    </button>
                  ) : null}
                </div>}
                <div className="graph-jump-controls">
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToFirstMove} disabled={!canGoBack} title="Go to first position" aria-label="Go to first position">
                    <IconSkipBack aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToPreviousMove} disabled={!canGoBack} title="Go to previous move" aria-label="Go to previous move">
                    <IconChevronLeft aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToNextMove} disabled={!canGoForward} title="Go to next move" aria-label="Go to next move">
                    <IconChevronRight aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToLatestMove} disabled={!canGoForward} title="Go to latest move" aria-label="Go to latest move">
                    <IconSkipForward aria-hidden="true" focusable="false" />
                  </button>
                </div>
                <p className="panel-copy small">
                  Active ply: <strong>{viewedPly}</strong> / {moveHistory.length}
                </p>
                {!bookHelpHidden && (libraryExplorerStatus !== 'ready' || libraryExplorerSkipped > 0) ? (
                  <p className="library-explorer-note" role="status" data-testid="library-explorer-status">
                    {libraryExplorerStatus === 'loading' ? 'Checking your saved games…'
                      : libraryExplorerStatus === 'error' ? 'Library explorer unavailable. Try again; your saved games are unchanged.'
                        : `${libraryExplorerSkipped} saved ${libraryExplorerSkipped === 1 ? 'game contains' : 'games contain'} invalid moves. Only reachable positions are shown.`}
                  </p>
                ) : null}
                {!bookHelpHidden && libraryExplorerStatus === 'error' ? (
                  <button type="button" className="chip-btn library-explorer-retry" onClick={retryLibraryExplorer} data-testid="library-explorer-retry">
                    Retry library explorer
                  </button>
                ) : null}
                {!bookHelpHidden && libraryPositionReport.games > 0 ? (
                  <div className="opening-candidates-card library-explorer-card">
                    <div className="opening-candidates-head">
                      <span>From your library</span>
                      <strong>{libraryPositionReport.games}</strong>
                    </div>
                    {libraryPositionReport.moves.length > 0 ? (
                      <div className="opening-candidates-list">
                        {libraryPositionReport.moves.slice(0, assistMode === 'pro' ? 6 : 4).map((move) => (
                          <button
                            key={move.uci}
                            type="button"
                            className="opening-candidate-btn"
                            onClick={() => handlePlayBookMove(move.uci)}
                            disabled={Boolean(gameResult) || isAiTurn}
                            title={isAiTurn ? 'Wait for the AI move to finish' : `In the primary line of ${move.games} saved games; other variations are excluded`}
                            aria-label={`Play ${formatLineInStyle(board, [move.uci], notationStyle, 1)}, in ${move.games} saved primary lines, record ${formatExplorerRecord(move)}`}
                            data-testid={`library-continuation-${move.uci}`}
                          >
                            <strong>{formatLineInStyle(board, [move.uci], notationStyle, 1)}</strong>
                            <span className="opening-candidate-main">
                              <span>{move.games} {move.games === 1 ? 'game' : 'games'}</span>
                              <small>{formatExplorerRecord(move)}</small>
                            </span>
                            <em>{Math.round((move.games / libraryPositionReport.games) * 100)}%</em>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="library-explorer-note">
                        {libraryPositionReport.games === 1 ? 'One saved game ends here.' : `${libraryPositionReport.games} saved games end here.`}
                      </p>
                    )}
                    <LibraryMatches
                      hits={libraryPositionReport.hits}
                      total={libraryPositionReport.games}
                      onOpenLibrary={openLibraryPanel}
                      onOpen={(hit) => {
                        const game = savedGames.find(game => game.id === hit.gameId);
                        if (!game || !handleLoadGame(game, hit.ply, true)) return false;
                        setAnalysisTab('tree');
                        setMobileAnalysisTab('moves');
                        if (isMobile) setMobileView('board');
                        return true;
                      }}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <LazyPanelBoundary>
              {qaForcePanelError ? <QaForcedRenderError /> : (
              <React.Suspense fallback={<div className="library-loading" data-testid="library-loading">Loading library…</div>}>
                {libraryLoading ? <p role="status">Loading saved games…</p> : <LazyLibraryPanel
                  initialViewState={libraryViewState.current}
                  onViewStateChange={rememberLibraryViewState}
                  searchFocusRequest={librarySearchRequest}
                  onSearchFocusHandled={handleLibrarySearchFocused}
                  savedGames={savedGames}
                  onLoadSavedGame={(game, moves, path) => handleLoadGame(game, moves?.length, false, moves, path)}
                  onDeleteSavedGame={handleDeleteSavedGame}
                  onRenameSavedGame={renameGameInLibrary}
                  loadedStudy={loadedSavedStudy ? {
                    id: loadedSavedStudy.id, canUpdate: canSaveCurrentPosition,
                    dropsReview: savingWouldDropTheReview,
                    updated: savedToast && lastSaveWasUpdate, update: handleUpdateSavedStudy,
                  } : undefined}
                  onPracticeSavedGame={game => {
                    if (isAiMode) { stepPendingRef.current = false; pause(); stopAnalysis(); }
                    setPracticeStudy(game);
                  }}
                  libraryState={libraryState}
                  onLibraryChange={refreshGameLibrary}
                  onLoadHistorical={handleLoadHistoricalGame}
                />}
              </React.Suspense>
              )}
              </LazyPanelBoundary>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
