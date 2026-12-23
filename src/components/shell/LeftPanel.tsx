import type { HistoricalGame } from '../../utils/historicalGames';
import type { LibrarySearchFocusRequest } from '../Library/LibraryPanel';
import type { LibraryViewState } from '../Library/LibraryPanel';
import type { SavedGame } from '../../utils/savedGameFormat';
import type { Side } from '../../utils/xiangqi';
import type { BoardState } from '../../utils/xiangqi';
import type { AssistMode } from '../../utils/preferences';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { EvalDisplayContext } from '../../utils/liveAnalysis';
import { useEvalDisplay, type LiveAnalysisSource } from '../../hooks/useLiveAnalysis';
import type { MoveRecord } from '../../hooks/useXiangqi';
import type { AiStrength } from '../../utils/aiOpponent';
import type { ClassicEndgame } from '../../utils/classicEndgames';
import type { MistakeCard } from '../../utils/mistakeQueue';
import type { ComponentProps, Dispatch, KeyboardEvent, MutableRefObject, PointerEvent, SetStateAction } from 'react';
import { initialPanelWidth, PANEL_MAX_WIDTH } from '../../utils/panelWidth';
import { IconBarChart, IconLibrary, IconTarget, IconSkipBack, IconChevronLeft, IconChevronRight, IconSkipForward } from '../icons';
import type { ExerciseStart } from '../../hooks/useTrainingQueue';
import type { PlayedSide } from '../../utils/playerSide';
import { START_POSITION_FEN } from '../../utils/xiangqi';
import { DeferredTrainPanel, DeferredPlayOpponentCard, DeferredEvalGraph as EvalGraph, DeferredOpeningBookCards, DeferredLibraryExplorerCards } from '../DeferredAnalysisPanels';
import { WdlBar } from '../Panels/WdlBar';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { QaForcedRenderError } from '../QaForcedRenderError';
import React from 'react';
import type { GameResult } from '../../hooks/useXiangqi';
import type { AnalysisActivity } from '../../utils/analysisActivity';
import type { OpeningCandidate } from '../../utils/openings';
import type { CloudBookState } from '../../hooks/useCloudBook';
import type { CloudPvState } from '../../hooks/useCloudPv';
import type { LibraryPositionReport } from '../../utils/positionExplorer';
import type { LibraryState } from '../../utils/gameLibrary';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';
import '../../i18n/messages/en/studyStartup';
import '../../i18n/messages/en/libraryStartup';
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
  /** An exercise waits for its answer, which the books could give. */
  answerHidden: boolean;
  dueMistakeCount: number;
  mistakeCards: MistakeCard[];
  mistakeSaveFailed: boolean;
  nextMistakeDueAt: number | null;
  queueClock: number;
  startPuzzleSession: (cardIds?: readonly string[]) => void;
  playClassicEndgame: (endgame: ClassicEndgame) => void;
  startPuzzle: (exercise: ExerciseStart) => void;
  runToday: () => void;
  playerSide: "red" | "black";
  aiStrength: AiStrength;
  aiPlaysHuman: boolean;
  isAiTurn: boolean;
  paused: boolean;
  gameResult: GameResult;
  currentMoveIndex: number;
  dismissGameOverForReview: () => void;
  /** The engine's lines and the search on screen; the WDL bar and graph read them themselves. */
  liveAnalysis: LiveAnalysisSource;
  evalDisplay: EvalDisplayContext;
  isSearching: boolean;
  graphVisible: boolean;
  moveHistory: MoveRecord[];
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
  rootFen: string;
  currentLineMoves: string[];
  playedSide: PlayedSide | null;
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

const GRAPH_FIELDS = ['shouldShowWdlBar', 'displayWdl', 'displayEvalScore', 'displayEvalScoreKind', 'displayEvalBoundText'] as const;

/** The WDL bar and the graph's live point, read from the engine's lines here rather than through App. */
function LiveGraphEval({ live, evalDisplay, isSearching, graphVisible, graph }: {
  live: LiveAnalysisSource;
  evalDisplay: EvalDisplayContext;
  isSearching: boolean;
  graphVisible: boolean;
  graph: Omit<ComponentProps<typeof EvalGraph>, 'currentEval' | 'currentEvalKind' | 'currentEvalBoundText' | 'isSearching'>;
}) {
  const { shouldShowWdlBar, displayWdl, displayEvalScore, displayEvalScoreKind, displayEvalBoundText } = useEvalDisplay(live, evalDisplay, GRAPH_FIELDS);
  return (
    <>
      {shouldShowWdlBar && <WdlBar wdl={displayWdl} isSearching={isSearching} />}
      {graphVisible && <EvalGraph
        {...graph}
        currentEval={displayEvalScore}
        currentEvalKind={displayEvalScoreKind}
        currentEvalBoundText={displayEvalBoundText}
        isSearching={isSearching}
      />}
    </>
  );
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
  bookHelpHidden: bookHelpOff = false,
  answerHidden,
  dueMistakeCount,
  mistakeCards,
  mistakeSaveFailed,
  nextMistakeDueAt,
  queueClock,
  startPuzzleSession,
  runToday,
  playClassicEndgame,
  startPuzzle,
  playerSide,
  aiStrength,
  aiPlaysHuman,
  isAiTurn,
  paused,
  gameResult,
  currentMoveIndex,
  dismissGameOverForReview,
  liveAnalysis,
  evalDisplay,
  isSearching,
  graphVisible,
  moveHistory,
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
  rootFen,
  currentLineMoves,
  playedSide,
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
  const bookHelpHidden = bookHelpOff || answerHidden;
  const { t } = useI18n();
  const openLibraryMatch = (game: SavedGame, ply: number) => {
    if (!handleLoadGame(game, ply, true)) return false;
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
    if (isMobile) setMobileView('board');
    return true;
  };

  return (
    <>
      {/* Left panel: graph and library */}
      {/* Named so it is a region landmark, like its <aside> twin. */}
      <section className="panel left" aria-label={t('shell.leftRegion')}>
        <div
          className="resize-handle resize-handle-right"
          role="separator"
          tabIndex={0}
          onPointerDown={startLeftResize}
          onClick={() => { if (leftWidth === 0) setLeftWidth(initialPanelWidth(DEFAULT_PANEL_WIDTH)); }}
          onKeyDown={handleLeftResizeKeyDown}
          aria-label={leftPanelOpen ? t('shell.resizeLeft', { width: Math.round(leftWidth) }) : t('shell.expandLeft')}
          aria-orientation="vertical"
          aria-controls="left-panel-content"
          aria-valuemin={0}
          aria-valuemax={PANEL_MAX_WIDTH}
          aria-valuenow={Math.round(leftWidth)}
          title={leftPanelOpen ? t('shell.resizeTitle') : t('shell.expandLeftTitle')}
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
                // One name for the tab and its count, so it reads "Train, 3 due".
                aria-label={dueMistakeCount > 0 ? t('tab.train') + t('tab.trainDue', { count: dueMistakeCount }) : undefined}
              >
                <IconTarget />{t('tab.train')}
                {dueMistakeCount > 0 ? <span className="tab-count" aria-hidden="true">{dueMistakeCount}</span> : null}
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
                mistakeCards={mistakeCards}
                saveFailed={mistakeSaveFailed}
                nextDueAt={nextMistakeDueAt}
                now={queueClock}
                onPractise={startPuzzleSession}
                onPlayEndgame={playClassicEndgame}
                onStartPuzzle={startPuzzle}
                onStartToday={runToday}
                openings={{ savedGames, boardMoves: rootFen === START_POSITION_FEN ? currentLineMoves : null, playedSide, onStart: startPuzzle }}
              />
            ) : leftPanelTab === 'graph' && focusedPlay ? (
              <DeferredPlayOpponentCard
                playerSide={playerSide}
                aiStrength={aiStrength}
                playsHuman={aiPlaysHuman && aiStrength !== 6}
                aiToMove={isAiTurn}
                paused={paused}
                gameResult={gameResult}
                moveNumber={Math.ceil((currentMoveIndex + 1) / 2)}
                onReview={dismissGameOverForReview}
              />
            ) : leftPanelTab === 'graph' ? (
              <>
                <LiveGraphEval live={liveAnalysis} evalDisplay={evalDisplay} isSearching={isSearching} graphVisible={graphVisible} graph={{
                  history: moveHistory,
                  currentMoveIndex,
                  activity: analysisActivity,
                  notationStyle,
                  branchCounts: graphBranchCounts,
                  rootBranchCount: rootGraphBranchCount,
                  loadSweepToken: graphLoadSweepToken,
                  onNavigate: jumpToMove,
                  plain: assistMode === 'coach',
                }} />
                {bookHelpHidden ? (
                  <p className="library-explorer-note" data-testid="book-help-hidden">{t(answerHidden ? 'shell.answerHidden' : 'shell.book.hiddenInTwoPlayer')}</p>
                ) : null}
                {bookHelpHidden ? null : <DeferredOpeningBookCards
                  openingCandidates={openingCandidates}
                  handlePlayBookMove={handlePlayBookMove}
                  playBlocked={Boolean(gameResult) || isAiTurn}
                  isAiTurn={isAiTurn}
                  board={board}
                  notationStyle={notationStyle}
                  assistMode={assistMode}
                  cloudBook={cloudBook}
                  cloudBookEnabled={cloudBookEnabled}
                  setCloudBookEnabled={setCloudBookEnabled}
                  cloudBookMoveLimit={cloudBookMoveLimit}
                  sideToMove={sideToMove}
                  cloudBookReading={cloudBookReading}
                  cloudPv={cloudPv}
                  cloudPvReading={cloudPvReading}
                  cloudPvTokens={cloudPvTokens}
                  handlePlayPvLine={handlePlayPvLine}
                />}
                <div className="graph-jump-controls">
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToFirstMove} disabled={!canGoBack} title={t('studyUi.watch.firstLabel')} aria-label={t('studyUi.watch.firstLabel')}>
                    <IconSkipBack aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToPreviousMove} disabled={!canGoBack} title={t('studyUi.watch.previousLabel')} aria-label={t('studyUi.watch.previousLabel')}>
                    <IconChevronLeft aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToNextMove} disabled={!canGoForward} title={t('studyUi.watch.nextLabel')} aria-label={t('studyUi.watch.nextLabel')}>
                    <IconChevronRight aria-hidden="true" focusable="false" />
                  </button>
                  <button type="button" className="chip-btn graph-jump-btn" onClick={goToLatestMove} disabled={!canGoForward} title={t('studyUi.watch.latestLabel')} aria-label={t('studyUi.watch.latestLabel')}>
                    <IconSkipForward aria-hidden="true" focusable="false" />
                  </button>
                </div>
                <p className="panel-copy small">
                  {t('shell.activePly')} <strong>{viewedPly}</strong> / {moveHistory.length}
                </p>
                {bookHelpHidden ? null : <DeferredLibraryExplorerCards
                  libraryExplorerStatus={libraryExplorerStatus}
                  libraryExplorerSkipped={libraryExplorerSkipped}
                  retryLibraryExplorer={retryLibraryExplorer}
                  libraryPositionReport={libraryPositionReport}
                  handlePlayBookMove={handlePlayBookMove}
                  playBlocked={Boolean(gameResult) || isAiTurn}
                  isAiTurn={isAiTurn}
                  board={board}
                  notationStyle={notationStyle}
                  assistMode={assistMode}
                  openLibraryPanel={openLibraryPanel}
                  savedGames={savedGames}
                  openMatch={openLibraryMatch}
                />}
              </>
            ) : (
              <LazyPanelBoundary>
              {qaForcePanelError ? <QaForcedRenderError /> : (
              <React.Suspense fallback={<div className="library-loading" data-testid="library-loading">{t('library.loadingLibrary')}</div>}>
                {libraryLoading ? <p role="status">{t('library.loadingSavedGames')}</p> : <LazyLibraryPanel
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
