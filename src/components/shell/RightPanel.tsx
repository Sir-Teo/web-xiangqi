import type { SearchBudget } from '../../utils/analysisProfile';
import type { RootPosition } from '../../hooks/useXiangqi';
import { DEFAULT_PANEL_WIDTH } from '../../utils/panelWidth';
import { nodeLabel } from '../../utils/moveBreadcrumb';
import type { AssistMode } from '../../utils/preferences';
import type { AnalysisEngineMode } from '../../utils/preferences';
import type { CandidateSearch } from '../../utils/candidateSearch';
import type { BoardState } from '../../utils/xiangqi';
import type { EngineNotice } from '../../utils/appUiTypes';
import type { EngineHashFeedback } from '../../utils/appUiTypes';
import type { Side } from '../../utils/xiangqi';
import type { DeepSearchMode } from '../../utils/preferences';
import type { PvLineCount } from '../../utils/preferences';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import type { StudyNotesViewState } from '../StudyNotes';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { WorkspaceMode } from '../../utils/appUiTypes';
import type { Dispatch, KeyboardEvent, MutableRefObject, PointerEvent, ReactNode, RefObject, SetStateAction } from 'react';
import { initialPanelWidth, PANEL_MAX_WIDTH } from '../../utils/panelWidth';
import { IconTree, IconBarChart, IconBot, IconX, IconCheck, IconCopy } from '../icons';
import { TreeBreadcrumb } from '../Controls/TreeBreadcrumb';
import { MoveListTree } from '../Controls/MoveListTree';
import { RESULT_TAG } from '../../utils/recordedResult';
import { LazyGameMetadataEditor as GameMetadataEditor, LazyPositionResultEditor as PositionResultEditor } from '../LazyComponents';
import { DeferredImportedGlyphs as ImportedGlyphs, DeferredEnginePanel as EnginePanel, DeferredEngineLinesStrip } from '../DeferredAnalysisPanels';
import { LazyStudyAnalysisCard as StudyAnalysisCard, LazyStudyMainLineControls as StudyMainLineControls, LazyStudyNotes as StudyNotes } from '../LazyComponents';
import { isComposingKey } from '../../utils/keyboard';
import { MAX_MOVE_COMMENT_LENGTH } from '../../utils/moveComment';
import { NOTATION_STYLE_LABELS } from '../../utils/xiangqiNotation';
import type { PlayedSide } from '../../utils/playerSide';
import { DeferredReviewPanel } from '../Panels/DeferredReviewPanel';
import type { MoveRecord, MoveTreeNode } from '../../hooks/useXiangqi';
import type { MoveTreeStructure } from '../../hooks/useXiangqi';
import type { RecordedResult } from '../../utils/recordedResult';
import type { GameMetadata } from '../../utils/gameMetadata';
import type { GameResult } from '../../hooks/useXiangqi';
import type { StudyNote } from '../../utils/studyNotes';
import type { ReviewStatus } from '../../hooks/useGameReview';
import type { ReviewSummary } from '../../utils/review';
import type { NarrativeGameResult } from '../../utils/narrativeTags';
import type { PhaseAccuracySummary } from '../../utils/review';
import type { GamePhase } from '../../utils/gamePhase';
import type { EngineBootConfig } from '../../utils/analysisProfile';
import type { EngineSearchStats } from '../../hooks/useEngine';
import type { AnalysisActivity } from '../../utils/analysisActivity';
import type { PvLine } from '../../hooks/useEngine';
import type { StoreUpdate } from '../../utils/selectorStore';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';
import '../../i18n/messages/en/studyStartup';

export interface RightPanelProps {
  startRightResize: (event: PointerEvent<HTMLElement>) => void;
  rightWidth: number;
  setRightWidth: Dispatch<SetStateAction<number>>;
  handleRightResizeKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  rightPanelOpen: boolean;
  isMobile: boolean;
  /** The full graph is on another tab, so Review shows a small one. */
  graphElsewhere: boolean;
  jumpToMove: (index: number) => void;
  handleTablistKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  analysisTab: "tree" | "review" | "engine";
  setAnalysisTab: Dispatch<SetStateAction<"tree" | "review" | "engine">>;
  setMobileAnalysisTab: Dispatch<SetStateAction<"review" | "engine" | "moves" | "graph" | "library" | "train">>;
  workspaceMode: WorkspaceMode;
  startEngineAnalysis: () => void;
  breadcrumbVisible: boolean;
  treeNodes: Record<string, MoveTreeNode>;
  rootNodeId: string;
  rootFen: string;
  currentNodeId: string;
  currentMoveIndex: number;
  activeLineNodeIds: string[];
  notationStyle: XiangqiNotationStyle;
  jumpToNode: (nodeId: string) => void;
  playedSide: PlayedSide | null;
  onChoosePlayedSide: (side: PlayedSide) => void;
  beginnerGuide: ReactNode | null;
  moveTreeVisible: boolean;
  moveStructure: MoveTreeStructure;
  handleDeleteNode: (nodeId: string) => void;
  showMobileBoard: () => void;
  openLibraryPanel: () => void;
  lineRecordedResult: RecordedResult | undefined;
  hasMoveTreeMoves: boolean;
  hasStudyBranches: boolean;
  mainLinePinned: true | undefined;
  viewingStudyMainLine: boolean;
  studyControlsDisabled: boolean;
  pinActiveStudyLine: () => void;
  openStudyMainLine: () => void;
  unpinMainLine: () => void;
  gameMetadata: GameMetadata | undefined;
  setGameMetadata: Dispatch<SetStateAction<GameMetadata | undefined>>;
  selectedRecordedResult: RecordedResult | undefined;
  automaticPositionResult: "red-wins" | "black-wins" | undefined;
  moveCommentTarget: string | null;
  /** A game is being played: notes, game details and the result editor wait until it ends. */
  noteEditorsHidden?: boolean;
  setNodeRecordedResult: (nodeId: string, value: unknown) => void;
  setGameResult: Dispatch<SetStateAction<GameResult>>;
  studyNotes: StudyNote[];
  gameIdentity: RootPosition;
  studyNotesViewRef: MutableRefObject<{ identity: object; state: StudyNotesViewState; } | null>;
  rememberStudyNotesView: (identity: object, state: StudyNotesViewState) => void;
  setNodeGlyphs: (nodeId: string, value: number[] | undefined) => void;
  moveCommentDraft: string;
  handleMoveCommentChange: (value: string) => void;
  commitMoveComment: () => void;
  canCopyRecord: boolean;
  exportFailureKey: ExportFailureKey | null;
  handleCopyRecord: () => Promise<void>;
  copiedRecordToast: boolean;
  reviewStatus: ReviewStatus;
  reviewError: string | null;
  reviewProgress: number;
  reviewCompletedSteps: number;
  reviewTotalSteps: number;
  reviewMatchesActiveLine: boolean;
  reviewSummary: ReviewSummary | null;
  reviewNarrativeSource: { evalScores: Array<number | undefined>; result: NarrativeGameResult } | null;
  reviewPhaseAccuracy: PhaseAccuracySummary[];
  reviewPhaseByMoveIndex: (GamePhase | null)[];
  canStartReview: boolean;
  /** Why a review cannot start yet, or the start label, already translated. */
  reviewStartLabel: string;
  reviewStartTitle: string;
  startGameReview: () => void;
  handleCancelReview: () => void;
  clearCompletedReview: () => void;
  handlePlayReviewBestMove: (nodeId: string, bestMove: string) => void;
  handlePracticeReviewMoment: (nodeId: string) => void;
  startMistakeDrill: () => void;
  canStartDrill: boolean;
  formatReviewMoveText: (nodeId: string, uci: string) => string;
  formatReviewLineText: (nodeId: string, moves: string[]) => string;
  enginePvLineCount: PvLineCount;
  setEnginePvLineCount: Dispatch<SetStateAction<PvLineCount>>;
  deepDiveActive: boolean;
  stopDeepDive: () => void;
  runDeepDive: () => void;
  canDeepDive: boolean;
  deepSearchMode: DeepSearchMode;
  deepDiveBudget: SearchBudget;
  deepSearchLimitText: string;
  setDeepSearchMode: Dispatch<SetStateAction<DeepSearchMode>>;
  threatActive: boolean;
  stopThreat: () => void;
  runThreatSearch: () => void;
  canShowThreat: boolean;
  threatFen: string | null;
  sideToMove: Side;
  candidateButtonRef: RefObject<HTMLButtonElement>;
  candidatePickerOpen: boolean;
  closeCandidatePicker: () => void;
  openCandidatePicker: () => void;
  canCompareCandidates: boolean;
  pieceValuesOn: boolean;
  setPieceValuesOn: React.Dispatch<React.SetStateAction<boolean>>;
  handleRestartEngine: () => void;
  engineRequired: boolean;
  engineHashFeedback: EngineHashFeedback;
  handleClearEngineHash: () => void;
  isReady: boolean;
  isSearching: boolean;
  isSearchQueued: boolean;
  engineRecoveryNotice: EngineNotice;
  engineRecoveryHint: string;
  currentPositionCommand: string;
  board: BoardState;
  candidateActive: boolean;
  candidateSearch: CandidateSearch | null;
  gameResult: GameResult;
  isAiTurn: boolean;
  candidateBudgetLabel: string;
  compareCandidateMoves: (moves: string[], deep?: boolean) => void;
  leaveCandidateSearch: () => void;
  handlePlayPvLine: (moves: string[], count: number) => void;
  handleKeepPvLine: (moves: string[]) => void;
  isAnalysisLineKept: (moves: string[]) => boolean;
  currentFen: string;
  copiedPvIndex: number | null;
  spotlightPvIndex: number | null;
  setSpotlightPvIndex: Dispatch<SetStateAction<number | null>>;
  handlePlayPvMove: (uci: string | undefined) => void;
  handleCopyPvLine: (lineIndex: number, moves: string[]) => Promise<void>;
  engineCoreDetail: string;
  engineVariant: string;
  engineBootConfig: EngineBootConfig;
  analysisEngineMode: AnalysisEngineMode;
  telemetry: { subscribe: (listener: () => void) => () => void; getStats: () => EngineSearchStats | null; getOutput: () => string[]; setStats: (next: EngineSearchStats | null | ((previous: EngineSearchStats | null) => EngineSearchStats | null)) => void; setOutput: (next: string[]) => void; };
  analysisIsStalled: boolean;
  analysisActivity: AnalysisActivity;
  analysisMultiPv: PvLineCount;
  analysisWdlEnabled: boolean;
  assistMode: AssistMode;
  recommendations: { getSnapshot: () => PvLine[]; subscribe(listener: () => void): () => void; set(update: StoreUpdate<PvLine[]>): void; };
  analysisRequestKey: string;
  engineEnabled: boolean;
  /** An exercise waits for its answer; see App. */
  answerHidden: boolean;
  /** The exercise needs the engine off, so its tab cannot open. */
  engineTabDisabled: boolean;
}

/** The moves of the line on the board, in order. */
function lineRecords(ids: string[], nodes: Record<string, MoveTreeNode>): MoveRecord[] {
  return ids.flatMap(id => nodes[id]?.record ?? []);
}

export function RightPanel({
  startRightResize,
  rightWidth,
  setRightWidth,
  handleRightResizeKeyDown,
  rightPanelOpen,
  isMobile,
  graphElsewhere,
  jumpToMove,
  handleTablistKeyDown,
  analysisTab,
  setAnalysisTab,
  setMobileAnalysisTab,
  workspaceMode,
  startEngineAnalysis,
  breadcrumbVisible,
  treeNodes,
  rootNodeId,
  rootFen,
  currentNodeId,
  currentMoveIndex,
  activeLineNodeIds,
  notationStyle,
  jumpToNode,
  playedSide,
  onChoosePlayedSide,
  beginnerGuide,
  moveTreeVisible,
  moveStructure,
  handleDeleteNode,
  showMobileBoard,
  openLibraryPanel,
  lineRecordedResult,
  hasMoveTreeMoves,
  hasStudyBranches,
  mainLinePinned,
  viewingStudyMainLine,
  studyControlsDisabled,
  pinActiveStudyLine,
  openStudyMainLine,
  unpinMainLine,
  gameMetadata,
  setGameMetadata,
  selectedRecordedResult,
  automaticPositionResult,
  moveCommentTarget,
  noteEditorsHidden = false,
  setNodeRecordedResult,
  setGameResult,
  studyNotes,
  gameIdentity,
  studyNotesViewRef,
  rememberStudyNotesView,
  setNodeGlyphs,
  moveCommentDraft,
  handleMoveCommentChange,
  commitMoveComment,
  canCopyRecord,
  exportFailureKey,
  handleCopyRecord,
  copiedRecordToast,
  reviewStatus,
  reviewError,
  reviewProgress,
  reviewCompletedSteps,
  reviewTotalSteps,
  reviewMatchesActiveLine,
  reviewSummary,
  reviewNarrativeSource,
  reviewPhaseAccuracy,
  reviewPhaseByMoveIndex,
  canStartReview,
  reviewStartLabel,
  reviewStartTitle,
  startGameReview,
  handleCancelReview,
  clearCompletedReview,
  handlePlayReviewBestMove,
  handlePracticeReviewMoment,
  startMistakeDrill,
  canStartDrill,
  formatReviewMoveText,
  formatReviewLineText,
  enginePvLineCount,
  setEnginePvLineCount,
  deepDiveActive,
  stopDeepDive,
  runDeepDive,
  canDeepDive,
  deepSearchMode,
  deepDiveBudget,
  deepSearchLimitText,
  setDeepSearchMode,
  threatActive,
  stopThreat,
  runThreatSearch,
  canShowThreat,
  threatFen,
  sideToMove,
  candidateButtonRef,
  candidatePickerOpen,
  closeCandidatePicker,
  openCandidatePicker,
  canCompareCandidates,
  pieceValuesOn,
  setPieceValuesOn,
  handleRestartEngine,
  engineRequired,
  engineHashFeedback,
  handleClearEngineHash,
  isReady,
  isSearching,
  isSearchQueued,
  engineRecoveryNotice,
  engineRecoveryHint,
  currentPositionCommand,
  board,
  candidateActive,
  candidateSearch,
  gameResult,
  isAiTurn,
  candidateBudgetLabel,
  compareCandidateMoves,
  leaveCandidateSearch,
  handlePlayPvLine,
  handleKeepPvLine,
  isAnalysisLineKept,
  currentFen,
  copiedPvIndex,
  spotlightPvIndex,
  setSpotlightPvIndex,
  handlePlayPvMove,
  handleCopyPvLine,
  engineCoreDetail,
  engineVariant,
  engineBootConfig,
  analysisEngineMode,
  telemetry,
  analysisIsStalled,
  analysisActivity,
  analysisMultiPv,
  analysisWdlEnabled,
  assistMode,
  recommendations,
  analysisRequestKey,
  engineEnabled,
  answerHidden,
  engineTabDisabled,
}: RightPanelProps) {
  const { t } = useI18n();
  return (
    <>
      {/* Right panel: move tree and engine */}
      <aside className="panel right" aria-labelledby="right-panel-heading">
        <div
          className="resize-handle resize-handle-left"
          role="separator"
          tabIndex={0}
          onPointerDown={startRightResize}
          onClick={() => { if (rightWidth === 0) setRightWidth(initialPanelWidth(DEFAULT_PANEL_WIDTH)); }}
          onKeyDown={handleRightResizeKeyDown}
          aria-label={rightPanelOpen ? t('shell.resizeRight', { width: Math.round(rightWidth) }) : t('shell.expandRight')}
          aria-orientation="vertical"
          aria-controls="right-analysis-content"
          aria-valuemin={0}
          aria-valuemax={PANEL_MAX_WIDTH}
          aria-valuenow={Math.round(rightWidth)}
          title={rightPanelOpen ? t('shell.resizeTitle') : t('shell.expandRightTitle')}
          /* Same as its twin: the grip is the way back when collapsed. */
          data-collapsed={rightPanelOpen ? undefined : 'true'}
          data-testid="right-panel-resize-handle"
        >
          <span className="resize-pill" />
        </div>
        <div className="panel-inner" style={{ opacity: (!isMobile && rightWidth === 0) ? 0 : 1 }}>
          <header className="panel-header panel-header-tabs">
            <h2 id="right-panel-heading">{t('mode.analysis')}</h2>
            <div className="analysis-tab-strip" role="tablist" aria-label={t('shell.analysisPanels')} onKeyDown={handleTablistKeyDown}>
              {/* Announce the T/R/E shortcuts, as the other shortcut buttons do. */}
              <button
                type="button"
                role="tab"
                id="analysis-tab-tree-tab"
                className={`analysis-tab-btn ${analysisTab === 'tree' ? 'active' : ''}`}
                onClick={() => {
                  setAnalysisTab('tree');
                  setMobileAnalysisTab('moves');
                }}
                title={t('tab.treeTitle')}
                aria-label={t('tab.treeLabel')}
                aria-keyshortcuts="T"
                aria-selected={analysisTab === 'tree'}
                aria-controls="right-analysis-content"
                data-testid="analysis-tab-tree"
              >
                <IconTree />{t('tab.tree')}
              </button>
              <button
                type="button"
                role="tab"
                id="analysis-tab-review-tab"
                className={`analysis-tab-btn ${analysisTab === 'review' ? 'active' : ''}`}
                onClick={() => {
                  setAnalysisTab('review');
                  setMobileAnalysisTab('review');
                }}
                title={t('tab.reviewTitle')}
                aria-label={t('tab.reviewLabel')}
                aria-keyshortcuts="R"
                aria-selected={analysisTab === 'review'}
                aria-controls="right-analysis-content"
                data-testid="analysis-tab-review"
              >
                <IconBarChart />{t('tab.review')}
              </button>
              {workspaceMode === 'analysis' ? (
                <button
                  type="button"
                  role="tab"
                  id="analysis-tab-engine-tab"
                  className={`analysis-tab-btn ${analysisTab === 'engine' ? 'active' : ''}`}
                  onClick={() => {
                    startEngineAnalysis();
                    setAnalysisTab('engine');
                    setMobileAnalysisTab('engine');
                  }}
                  disabled={engineTabDisabled}
                  title={t(engineTabDisabled ? 'shell.answerFirst' : 'tab.engineTitle')}
                  aria-label={t('tab.engineLabel')}
                  aria-keyshortcuts="E"
                  aria-selected={analysisTab === 'engine'}
                  aria-controls="right-analysis-content"
                  data-testid="analysis-tab-engine"
                >
                  <IconBot />{t('tab.engine')}
                </button>
              ) : null}
            </div>
          </header>
          <div
            className="panel-content"
            role="tabpanel"
            id="right-analysis-content"
            aria-labelledby={`analysis-tab-${analysisTab}-tab`}
          >
            {answerHidden && analysisTab !== 'tree' ? (
              <p className="library-explorer-note" data-testid="answer-hidden">{t('shell.answerHidden')}</p>
            ) : analysisTab === 'tree' ? (
              <>
                {/* The top engine lines above the moves, both in view (phones have the strip under the board). */}
                {!isMobile && moveTreeVisible && workspaceMode === 'analysis' && engineEnabled && !answerHidden && engineRecoveryNotice?.tone !== 'danger' ? <DeferredEngineLinesStrip
                  recommendations={recommendations} analysisRequestKey={analysisRequestKey}
                  board={board} sideToMove={sideToMove} notationStyle={notationStyle} assistMode={assistMode}
                  searching={isSearching || isSearchQueued} disabled={Boolean(gameResult) || isAiTurn}
                  onPlayLine={handlePlayPvLine} onSpotlight={setSpotlightPvIndex} /> : null}
                {/* One tab stop with arrow keys inside, like the board; the list grows with the game. */}
                {breadcrumbVisible && <TreeBreadcrumb treeNodes={treeNodes} rootNodeId={rootNodeId}
                  rootFen={rootFen} currentNodeId={currentNodeId} currentMoveIndex={currentMoveIndex}
                  activeLineNodeIds={activeLineNodeIds} notationStyle={notationStyle} onNavigate={jumpToNode} />}
                {!isMobile && beginnerGuide ? beginnerGuide : moveTreeVisible && <MoveListTree
                  treeNodes={treeNodes}
                  moveStructure={moveStructure}
                  rootNodeId={rootNodeId}
                  rootFen={rootFen}
                  currentNodeId={currentNodeId}
                  activeLineNodeIds={activeLineNodeIds}
                  notationStyle={notationStyle}
                  onNavigateNode={jumpToNode}
                  onDeleteNode={handleDeleteNode}
                  onShowBoard={isMobile ? showMobileBoard : undefined}
                  onOpenLibrary={openLibraryPanel}
                />}
                {lineRecordedResult && <p className="recorded-line-result" data-testid="recorded-line-result">
                  {t('shell.recordedLineResult', { result: t(lineRecordedResult === 'draw' ? 'studyUi.result.draw' : lineRecordedResult === 'red-wins' ? 'studyUi.result.redWins' : 'studyUi.result.blackWins'), tag: RESULT_TAG[lineRecordedResult] })}
                </p>}
                {hasMoveTreeMoves && (hasStudyBranches || mainLinePinned || Boolean(treeNodes[rootNodeId]?.mainLineRevision)) && <StudyMainLineControls
                  pinned={Boolean(mainLinePinned)} viewingMainLine={viewingStudyMainLine} disabled={studyControlsDisabled}
                  onPin={pinActiveStudyLine} onOpen={openStudyMainLine} onUnpin={unpinMainLine} />}
                {noteEditorsHidden ? (
                  <p className="recorded-line-result" data-testid="note-editors-hidden">{t('shell.notes.hiddenInPlay')}</p>
                ) : <>
                {/* The reader's own note, separate from the engine-written review note. */}
                <GameMetadataEditor metadata={gameMetadata} onChange={setGameMetadata}>
                  <PositionResultEditor value={selectedRecordedResult} automaticResult={automaticPositionResult}
                    target={moveCommentTarget ?? t('shell.selectedPosition')} disabled={studyControlsDisabled}
                    onChange={result => {
                      setNodeRecordedResult(currentNodeId, result);
                      // A resignation/draw result is metadata; replacing it also releases the game-wide
                      // fallback.
                      setGameResult(automaticPositionResult ?? null);
                    }} />
                </GameMetadataEditor>
                <StudyNotes notes={studyNotes} treeNodes={treeNodes} rootId={rootNodeId} rootFen={rootFen}
                  notationStyle={notationStyle} currentNodeId={currentNodeId} gameIdentity={gameIdentity}
                  initialViewState={studyNotesViewRef.current?.identity === gameIdentity ? studyNotesViewRef.current?.state : undefined}
                  onViewStateChange={rememberStudyNotesView}
                  disabled={studyControlsDisabled} onNavigate={jumpToNode} />
                {treeNodes[currentNodeId]?.record && <ImportedGlyphs nodeId={currentNodeId} gameIdentity={gameIdentity}
                  nags={treeNodes[currentNodeId]?.record?.nags} disabled={studyControlsDisabled}
                  onChange={nags => setNodeGlyphs(currentNodeId, nags)} />}
                </>}
                {[currentNodeId, ...(treeNodes[currentNodeId]?.childrenIds ?? [])].map(id => {
                  const node = treeNodes[id];
                  const analysis = node?.record?.analysis;
                  return analysis ? <StudyAnalysisCard key={id} analysis={analysis}
                    move={nodeLabel(id, rootNodeId, treeNodes, notationStyle, rootFen)}
                    onSource={() => jumpToNode(node.parentId!)} /> : null;
                })}
                {noteEditorsHidden ? null : <div className="move-comment">
                  <label className="move-comment-label" htmlFor="move-comment-input">
                    <span>{t('shell.note')}</span>
                    <em>{moveCommentTarget ?? t('shell.noteStepToMove')}</em>
                  </label>
                  <textarea
                    id="move-comment-input"
                    className="move-comment-input"
                    data-testid="move-comment-input"
                    aria-describedby="move-comment-limit"
                    value={moveCommentDraft}
                    onChange={(event) => handleMoveCommentChange(event.target.value)}
                    onBlur={commitMoveComment}
                    onKeyDown={(event) => {
                      // Escape or Ctrl/Cmd+Enter leaves the note (blur saves) so single-key shortcuts work
                      // again; not mid-composition, where IMEs use Escape.
                      if (isComposingKey(event.nativeEvent)) return;
                      if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                    disabled={!moveCommentTarget}
                    maxLength={MAX_MOVE_COMMENT_LENGTH}
                    rows={2}
                    spellCheck
                    placeholder={currentNodeId === rootNodeId ? t('shell.notePlaceholderRoot') : moveCommentTarget ? t('shell.notePlaceholderMove') : ''}
                    aria-label={moveCommentTarget ? t('shell.noteOn', { target: moveCommentTarget }) : t('shell.noteOnCurrent')}
                  />
                  <p id="move-comment-limit" className="move-comment-count" data-at-limit={moveCommentDraft.length >= MAX_MOVE_COMMENT_LENGTH || undefined}>
                    {t('shell.noteCount', { count: moveCommentDraft.length, max: MAX_MOVE_COMMENT_LENGTH })}{moveCommentDraft.length >= MAX_MOVE_COMMENT_LENGTH ? t('shell.noteLimitReached') : ''}
                  </p>
                </div>}
                {canCopyRecord ? (
                  <div className="tree-actions">
                    {/* The record in the list's notation, for people; Copy PGN is for programs. */}
                    <button
                      type="button"
                      className={`chip-btn ${exportFailureKey === 'copy-record' ? 'chip-btn-warning' : ''}`}
                      onClick={handleCopyRecord}
                      title={exportFailureKey === 'copy-record' ? t('shell.copyRecordFailedTitle') : t('shell.copyRecordTitle', { style: NOTATION_STYLE_LABELS[notationStyle] })}
                      aria-label={exportFailureKey === 'copy-record' ? t('shell.copyRecordFailed') : copiedRecordToast ? t('shell.recordCopied') : t('shell.copyRecordLabel', { style: NOTATION_STYLE_LABELS[notationStyle] })}
                      data-testid="copy-record-btn"
                    >
                      {exportFailureKey === 'copy-record' ? <><IconX /> {t('shell.copyFailed')}</> : copiedRecordToast ? <><IconCheck /> {t('game.copied')}</> : <><IconCopy /> {t('shell.copyRecord')}</>}
                    </button>
                  </div>
                ) : null}
              </>
            ) : analysisTab === 'review' ? (
              <DeferredReviewPanel
                status={reviewStatus}
                error={reviewError}
                progress={reviewProgress}
                progressCompleted={reviewCompletedSteps}
                progressTotal={reviewTotalSteps}
                onReviewedLine={reviewMatchesActiveLine}
                summary={reviewSummary}
                treeNodes={treeNodes}
                rootFen={rootFen}
                narrativeSource={reviewNarrativeSource}
                phaseAccuracy={reviewPhaseAccuracy}
                phaseByMoveIndex={reviewPhaseByMoveIndex}
                currentNodeId={currentNodeId}
                canStart={canStartReview}
                startLabel={reviewStartLabel}
                startTitle={reviewStartTitle}
                onStart={startGameReview}
                onCancel={handleCancelReview}
                onClear={clearCompletedReview}
                onNavigateNode={jumpToNode}
                onPlayBestMove={handlePlayReviewBestMove}
                onPracticeMoment={handlePracticeReviewMoment}
                graph={graphElsewhere && reviewMatchesActiveLine ? {
                  moves: lineRecords(activeLineNodeIds, treeNodes), currentMoveIndex, onJump: jumpToMove,
                } : null}
                playedSide={playedSide}
                onChoosePlayedSide={onChoosePlayedSide}
                onStartDrill={startMistakeDrill}
                drillAvailable={canStartDrill}
                formatMoveText={formatReviewMoveText}
                formatLineText={formatReviewLineText}
              />
            ) : (
              <EnginePanel
                enginePvLineCount={enginePvLineCount}
                setEnginePvLineCount={setEnginePvLineCount}
                deepDiveActive={deepDiveActive}
                stopDeepDive={stopDeepDive}
                runDeepDive={runDeepDive}
                canDeepDive={canDeepDive}
                deepSearchMode={deepSearchMode}
                deepDiveBudget={deepDiveBudget}
                deepSearchLimitText={deepSearchLimitText}
                setDeepSearchMode={setDeepSearchMode}
                threatActive={threatActive}
                stopThreat={stopThreat}
                runThreatSearch={runThreatSearch}
                canShowThreat={canShowThreat}
                threatFen={threatFen}
                sideToMove={sideToMove}
                candidateButtonRef={candidateButtonRef}
                candidatePickerOpen={candidatePickerOpen}
                closeCandidatePicker={closeCandidatePicker}
                openCandidatePicker={openCandidatePicker}
                canCompareCandidates={canCompareCandidates}
                pieceValuesOn={pieceValuesOn}
                setPieceValuesOn={setPieceValuesOn}
                handleRestartEngine={handleRestartEngine}
                engineRequired={engineRequired}
                engineHashFeedback={engineHashFeedback}
                handleClearEngineHash={handleClearEngineHash}
                isReady={isReady}
                isSearching={isSearching}
                isSearchQueued={isSearchQueued}
                engineRecoveryNotice={engineRecoveryNotice}
                engineRecoveryHint={engineRecoveryHint}
                currentPositionCommand={currentPositionCommand}
                board={board}
                notationStyle={notationStyle}
                candidateActive={candidateActive}
                candidateSearch={candidateSearch}
                gameResult={gameResult}
                isAiTurn={isAiTurn}
                reviewStatus={reviewStatus}
                candidateBudgetLabel={candidateBudgetLabel}
                compareCandidateMoves={compareCandidateMoves}
                leaveCandidateSearch={leaveCandidateSearch}
                handlePlayPvLine={handlePlayPvLine}
                handleKeepPvLine={handleKeepPvLine}
                isAnalysisLineKept={isAnalysisLineKept}
                treeNodes={treeNodes}
                currentNodeId={currentNodeId}
                currentFen={currentFen}
                exportFailureKey={exportFailureKey}
                copiedPvIndex={copiedPvIndex}
                spotlightPvIndex={spotlightPvIndex}
                setSpotlightPvIndex={setSpotlightPvIndex}
                handlePlayPvMove={handlePlayPvMove}
                handleCopyPvLine={handleCopyPvLine}
                engineCoreDetail={engineCoreDetail}
                engineVariant={engineVariant}
                engineBootConfig={engineBootConfig}
                analysisEngineMode={analysisEngineMode}
                telemetry={telemetry}
                analysisIsStalled={analysisIsStalled}
                analysisActivity={analysisActivity}
                analysisMultiPv={analysisMultiPv}
                analysisWdlEnabled={analysisWdlEnabled}
                assistMode={assistMode}
                recommendations={recommendations}
                analysisRequestKey={analysisRequestKey}
                engineEnabled={engineEnabled}
              />
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
