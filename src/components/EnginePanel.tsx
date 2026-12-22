import type React from 'react';
import { IconPieceValues } from './lazyIcons';
import { IconPause, IconSearch, IconTarget, IconBarChart, IconRefresh, IconCheck, IconPlay, IconX, IconCopy, IconSave } from './icons';
import { DeferredCandidatePanel as CandidatePanel } from './DeferredAnalysisPanels';
import { hasMoveTreeLine } from '../utils/appendMoveTreeLine';
import { formatRedPovEngineScore, normalizeEvalForSide, normalizeWdlForSide } from '../utils/engineScore';
import { formatLineInStyle, formatLineTokensInStyle, type XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { parseFenBoard, type BoardState, type Side } from '../utils/xiangqi';
import { describePvStanding, localizePvStanding } from '../utils/pvStanding';
import { describeStandingPlain } from '../utils/plainEval';
import { MoveLineStrip } from './Controls/MoveLineStrip';
import { EngineSearchTelemetry, EngineOutput } from './EngineTelemetry';
import { describeAnalysisActivity, formatAnalysisActivity } from '../utils/analysisActivity';
import { type CandidateSearch } from '../utils/candidateSearch';
import { type AnalysisEngineMode, type AssistMode, type DeepSearchMode, type PvLineCount } from '../utils/preferences';
import type { EngineNotice, EngineHashFeedback, ExportFailureKey } from '../utils/appUiTypes';
import type { EngineTelemetryStore } from '../utils/engineTelemetryStore';
import type { SelectorStore } from '../utils/selectorStore';
import type { PvLine } from '../hooks/useEngine';
import { useStoreSelector } from '../hooks/useStoreSelector';
import { parseAnalysisTag, parseThreatTag } from '../utils/engineTags';
import { pieceValueCommands } from '../utils/pieceValues';
import { parseCandidateTag } from '../utils/candidateSearch';
import { useI18n } from '../i18n/react';
import type { MessageKey, Translate } from '../i18n/core';
import type { DeviceTier } from '../utils/analysisProfile';
import '../i18n/messages/en/panels';
type SearchBudget = ReturnType<typeof import('../utils/analysisProfile').resolveDeepDiveBudget>;

const PV_LINE_OPTIONS: PvLineCount[] = [1, 3, 5];
const PV_LINE_CONTROL_COPY: Record<PvLineCount, { ariaLabel: MessageKey; title: MessageKey }> = {
  1: { ariaLabel: 'panels.engine.pvLines1Label', title: 'panels.engine.pvLines1Title' },
  3: { ariaLabel: 'panels.engine.pvLines3Label', title: 'panels.engine.pvLines3Title' },
  5: { ariaLabel: 'panels.engine.pvLines5Label', title: 'panels.engine.pvLines5Title' },
};
const ENGINE_MODE_NAMES: Record<AnalysisEngineMode, MessageKey> = {
  stable: 'panels.engine.modeStable',
  optimized: 'panels.engine.modeOptimized',
};
const DEVICE_TIER_NAMES: Record<DeviceTier, MessageKey> = {
  low: 'panels.engine.tierLow',
  mid: 'panels.engine.tierMid',
  high: 'panels.engine.tierHigh',
};
const sideName = (side: Side, t: Translate) => t(side === 'w' ? 'side.red' : 'side.black');

export interface EnginePanelProps {
  enginePvLineCount: PvLineCount;
  setEnginePvLineCount: React.Dispatch<React.SetStateAction<PvLineCount>>;
  deepDiveActive: boolean;
  stopDeepDive: () => void;
  runDeepDive: () => void;
  canDeepDive: boolean;
  deepSearchMode: DeepSearchMode;
  deepDiveBudget: SearchBudget;
  /** Unused: the panel words the limit itself from `deepSearchMode` and `deepDiveBudget`. */
  deepSearchLimitText: string;
  setDeepSearchMode: React.Dispatch<React.SetStateAction<DeepSearchMode>>;
  threatActive: boolean;
  stopThreat: () => void;
  runThreatSearch: () => void;
  canShowThreat: boolean;
  threatFen: string | null;
  /** Unused: the panel names the side from `sideToMove` in the reader's language. */
  sideToMove: Side;
  candidateButtonRef: React.RefObject<HTMLButtonElement>;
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
  /** What to do about a stopped engine, already translated. */
  engineRecoveryHint: string;
  currentPositionCommand: string;
  board: BoardState;
  notationStyle: XiangqiNotationStyle;
  candidateActive: boolean;
  candidateSearch: CandidateSearch | null;
  gameResult: import("../hooks/useXiangqi").GameResult;
  isAiTurn: boolean;
  reviewStatus: import("../hooks/useGameReview").ReviewStatus;
  candidateBudgetLabel: string;
  compareCandidateMoves: (moves: string[], deep?: boolean) => void;
  leaveCandidateSearch: () => void;
  handlePlayPvLine: (moves: string[], count: number) => void;
  handleKeepPvLine: (moves: string[]) => void;
  isAnalysisLineKept: (moves: string[]) => boolean;
  treeNodes: Record<string, import("../hooks/useXiangqi").MoveTreeNode>;
  currentNodeId: string;
  currentFen: string;
  exportFailureKey: ExportFailureKey | null;
  copiedPvIndex: number | null;
  spotlightPvIndex: number | null;
  setSpotlightPvIndex: React.Dispatch<React.SetStateAction<number | null>>;
  handlePlayPvMove: (uci: string | undefined) => void;
  handleCopyPvLine: (lineIndex: number, moves: string[]) => Promise<void>;
  engineCoreDetail: string;
  engineVariant: string;
  engineBootConfig: import("../utils/analysisProfile").EngineBootConfig;
  analysisEngineMode: AnalysisEngineMode;
  telemetry: EngineTelemetryStore;
  analysisIsStalled: boolean;
  analysisActivity: import("../utils/analysisActivity").AnalysisActivity;
  analysisMultiPv: PvLineCount;
  analysisWdlEnabled: boolean;
  assistMode: AssistMode;
  liveAnalysisPolicy: import("../utils/analysisProfile").LiveAnalysisPolicy;
  recommendations: SelectorStore<PvLine[]>;
  analysisRequestKey: string;
  engineEnabled: boolean;
}

export function EnginePanel({
  enginePvLineCount,
  setEnginePvLineCount,
  deepDiveActive,
  stopDeepDive,
  runDeepDive,
  canDeepDive,
  deepSearchMode,
  deepDiveBudget,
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
  notationStyle,
  candidateActive,
  candidateSearch,
  gameResult,
  isAiTurn,
  reviewStatus,
  candidateBudgetLabel,
  compareCandidateMoves,
  leaveCandidateSearch,
  handlePlayPvLine,
  handleKeepPvLine,
  isAnalysisLineKept,
  treeNodes,
  currentNodeId,
  currentFen,
  exportFailureKey,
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
  liveAnalysisPolicy,
  recommendations,
  analysisRequestKey,
  engineEnabled
}: EnginePanelProps) {
  const { t } = useI18n();
  const lines = useStoreSelector(recommendations, value => value);
  const currentAnalysisPvLines = engineEnabled ? lines.filter(pv => parseAnalysisTag(pv.searchTag)?.requestKey === analysisRequestKey) : [];
  const candidatePvLines = candidateActive && candidateSearch ? lines.filter(pv => parseCandidateTag(pv.searchTag) === candidateSearch.key && candidateSearch.moves.includes(pv.moves[0])) : [];
  const threatPv = threatActive ? lines.find(pv => parseThreatTag(pv.searchTag)?.requestKey === analysisRequestKey) ?? null : null;
  const topAnalysisPv = currentAnalysisPvLines[0] ?? null;
  const coachBestMoveText = topAnalysisPv?.moves[0] ? formatLineInStyle(board, [topAnalysisPv.moves[0]], notationStyle, 1) : t(isSearchQueued || isSearching ? 'panels.engine.waitingForEngine' : 'panels.engine.noEngineMove');
  const coachLineText = topAnalysisPv?.moves.length ? formatLineInStyle(board, topAnalysisPv.moves, notationStyle, 5) : t(isSearchQueued || isSearching ? 'panels.engine.waitingForLine' : 'panels.engine.noEngineLine');
  const deepSeconds = Math.round(deepDiveBudget.moveTimeMs / 1000);
  const recoveryHint = engineRecoveryHint;
  // The side that moves in the threat search: the opponent of the side to move.
  const passSide = sideName(sideToMove === 'w' ? 'b' : 'w', t);
  return (
                <>
                  <div className="engine-pv-controls" role="group" aria-label={t('panels.engine.pvLinesGroup')}>
                    <span>{t('panels.engine.pvLines')}</span>
                    <div className="engine-pv-buttons">
                      {PV_LINE_OPTIONS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={`engine-pv-btn ${enginePvLineCount === count ? 'engine-pv-btn-active' : ''}`}
                          onClick={() => setEnginePvLineCount(count)}
                          aria-pressed={enginePvLineCount === count}
                          aria-label={t(PV_LINE_CONTROL_COPY[count].ariaLabel)}
                          title={t(PV_LINE_CONTROL_COPY[count].title)}
                          data-testid={`engine-pv-lines-${count}`}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="engine-pv-controls engine-runtime-controls" role="group" aria-label={t('panels.engine.runtimeGroup')}>
                    <span>{t('panels.engine.runtime')}</span>
                    <div className="engine-runtime-buttons">
                      {/* Search this position as deep as the machine allows; bounded, and stoppable. */}
                      <button
                        type="button"
                        className={`engine-cache-btn ${deepDiveActive ? 'engine-pv-btn-active' : ''}`}
                        onClick={deepDiveActive ? stopDeepDive : runDeepDive}
                        disabled={!deepDiveActive && !canDeepDive}
                        title={deepDiveActive
                          ? t('panels.engine.deepStopTitle')
                          : deepSearchMode === 'infinite'
                            ? t('panels.engine.deepInfiniteTitle')
                            : t('panels.engine.deepBoundedTitle', { depth: deepDiveBudget.depth, seconds: deepSeconds })}
                        aria-keyshortcuts="D"
                        aria-label={deepDiveActive
                          ? t('panels.engine.deepStopLabel')
                          : deepSearchMode === 'infinite'
                            ? t('panels.engine.deepInfiniteLabel')
                            : t('panels.engine.deepBoundedLabel', { seconds: deepSeconds })}
                        data-testid="deep-dive-btn"
                      >
                        {deepDiveActive
                          ? <><IconPause aria-hidden="true" focusable="false" /> {t('panels.engine.stop')}</>
                          : <><IconSearch aria-hidden="true" focusable="false" /> {t('panels.engine.goDeep')}</>}
                      </button>
                      {/* Infinite mode: Go Deep sends `go infinite` until Stop or a new position. Per position,
                         so a toggle rather than a setting. */}
                      <button
                        type="button"
                        className={`engine-cache-btn engine-infinite-btn ${deepSearchMode === 'infinite' ? 'engine-pv-btn-active' : ''}`}
                        onClick={() => setDeepSearchMode((mode) => (mode === 'infinite' ? 'bounded' : 'infinite'))}
                        aria-pressed={deepSearchMode === 'infinite'}
                        title={deepSearchMode === 'infinite'
                          ? t('panels.engine.infiniteOnTitle', { seconds: deepSeconds })
                          : t('panels.engine.infiniteOffTitle', { seconds: deepSeconds })}
                        aria-label={t('panels.engine.infiniteLabel')}
                        data-testid="deep-infinite-toggle"
                      >
                        ∞
                      </button>
                      {/* Explain why the threat is unavailable (usually check) instead of a bare disabled button. */}
                      <button
                        type="button"
                        className={`engine-cache-btn ${threatActive ? 'engine-pv-btn-active' : ''}`}
                        onClick={threatActive ? stopThreat : runThreatSearch}
                        disabled={!threatActive && !canShowThreat}
                        title={threatActive
                          ? t('panels.engine.threatStopTitle')
                          : !threatFen
                            ? t('panels.engine.threatInCheckTitle', { side: sideName(sideToMove, t) })
                            : t('panels.engine.threatTitle', { side: passSide })}
                        aria-keyshortcuts="X"
                        aria-label={threatActive
                          ? t('panels.engine.threatOnLabel')
                          : t('panels.engine.threatLabel')}
                        data-testid="show-threat-btn"
                      >
                        <IconTarget aria-hidden="true" focusable="false" /> {threatActive ? t('panels.engine.threatOn') : t('panels.engine.threat')}
                      </button>
                      <button
                        type="button"
                        ref={candidateButtonRef}
                        className={`engine-cache-btn ${candidatePickerOpen ? 'engine-pv-btn-active' : ''}`}
                        onClick={candidatePickerOpen ? closeCandidatePicker : openCandidatePicker}
                        disabled={!candidatePickerOpen && !canCompareCandidates}
                        aria-expanded={candidatePickerOpen}
                        aria-controls={candidatePickerOpen ? 'candidate-comparison' : undefined}
                        title={t('panels.engine.compareTitle')}
                        data-testid="open-candidate-comparison"
                      >
                        <IconBarChart aria-hidden="true" /> {t('panels.engine.compare')}
                      </button>
                      <button
                        type="button"
                        className={`engine-cache-btn ${pieceValuesOn ? 'engine-pv-btn-active' : ''}`}
                        onClick={() => setPieceValuesOn((on) => !on)}
                        disabled={!engineEnabled && !pieceValuesOn}
                        aria-pressed={pieceValuesOn}
                        title={t('panels.engine.valuesTitle')}
                        data-testid="piece-values-btn"
                      >
                        <IconPieceValues aria-hidden="true" /> {t('panels.engine.values')}
                      </button>
                      {pieceValuesOn && engineEnabled ? (
                        <p className="engine-values-note" data-testid="piece-values-note">
                          {pieceValueCommands(currentFen)
                            ? t('panels.engine.valuesNote')
                            : t('panels.engine.valuesInCheck', { side: sideName(sideToMove, t) })}
                        </p>
                      ) : null}
                      <details className="engine-advanced" data-testid="advanced-engine-maintenance">
                        <summary>{t('panels.engine.maintenance')}</summary>
                        <p>{t('panels.engine.maintenanceHint')}</p>
                        <div className="engine-advanced-actions">
                      <button
                        type="button"
                        className="engine-cache-btn"
                        onClick={handleRestartEngine}
                        disabled={!engineRequired}
                        title={t('panels.engine.restartTitle')}
                        aria-label={t('panels.engine.restartLabel')}
                        data-testid="restart-engine-btn"
                      >
                        <IconRefresh aria-hidden="true" focusable="false" /> {t('panels.engine.restart')}
                      </button>
                      <button
                        type="button"
                        className={`engine-cache-btn ${engineHashFeedback ? 'engine-pv-btn-active' : ''}`}
                        onClick={handleClearEngineHash}
                        disabled={!isReady}
                        title={t(engineHashFeedback === 'queued' ? 'panels.engine.hashQueuedTitle' : isSearching || isSearchQueued ? 'panels.engine.hashQueueTitle' : 'panels.engine.hashClearTitle')}
                        aria-label={t(engineHashFeedback === 'queued' ? 'panels.engine.hashQueuedLabel' : engineHashFeedback === 'cleared' ? 'panels.engine.hashClearedLabel' : 'panels.engine.hashClearLabel')}
                        data-testid="clear-engine-hash-btn"
                      >
                        {engineHashFeedback === 'queued' ? <><IconRefresh aria-hidden="true" focusable="false" /> {t('panels.engine.hashQueued')}</> : engineHashFeedback === 'cleared' ? <><IconCheck aria-hidden="true" focusable="false" /> {t('panels.engine.hashCleared')}</> : t('panels.engine.clearHash')}
                      </button>
                        </div>
                      </details>
                    </div>
                  </div>
                  {engineRecoveryNotice ? (
                    <div
                      className={`engine-recovery-notice engine-recovery-notice-${engineRecoveryNotice.tone}`}
                      role="status"
                      data-testid="engine-recovery-notice"
                    >
                      <strong>{engineRecoveryNotice.text}</strong>
                      <span>{recoveryHint}</span>
                    </div>
                  ) : null}
                  {candidatePickerOpen ? (
                    <CandidatePanel
                      key={currentPositionCommand}
                      board={board} side={sideToMove} notation={notationStyle}
                      active={candidateActive} completed={candidateSearch?.completed ?? false}
                      searching={candidateActive && (isSearching || isSearchQueued)}
                      canCompare={canCompareCandidates}
                      canPlay={isReady && !gameResult && !isAiTurn && reviewStatus !== 'running'}
                      budgetLabel={candidateActive ? candidateSearch!.budgetLabel : candidateBudgetLabel}
                      lines={candidatePvLines}
                      onCompare={compareCandidateMoves} onEdit={leaveCandidateSearch} onClose={closeCandidatePicker}
                      onStop={stopDeepDive}
                      onPlay={handlePlayPvLine} onKeep={handleKeepPvLine}
                      isKept={isAnalysisLineKept} hasLine={moves => hasMoveTreeLine(treeNodes, currentNodeId, moves)}
                    />
                  ) : null}
                  {/* The threat replaces the candidate list: they evaluate different positions. */}
                  {candidateActive ? null : threatActive ? (
                    <div className="pv-lines-container">
                      <div className="pv-line premium-card threat-card" data-testid="threat-card">
                        <div className="pv-line-heading">
                          <span className="pv-line-rank">
                            {t('panels.engine.threatIfMoved', { side: passSide })}
                          </span>
                          {/* Red POV and labelled, since it scores a position not on screen; the opponent is to move
                             in the searched position. */}
                          {threatPv ? (
                            <span
                              className="pv-line-standing"
                              title={t('panels.common.redPovScore', { score: formatRedPovEngineScore(threatPv, sideToMove === 'w' ? 'b' : 'w') })}
                            >
                              {t('panels.common.scoreRedPov', { score: formatRedPovEngineScore(threatPv, sideToMove === 'w' ? 'b' : 'w') })}
                            </span>
                          ) : null}
                        </div>
                        <div className="pv-line-moves" data-testid="threat-line">
                          {threatPv
                            ? formatLineInStyle(
                                parseFenBoard((threatFen ?? currentFen).split(' ')[0]),
                                threatPv.moves,
                                notationStyle,
                                6,
                              )
                            : t('panels.engine.searching')}
                        </div>
                        <div className="pv-empty">
                          {t('panels.engine.threatNote')}
                        </div>
                      </div>
                    </div>
                  ) : (
                  <div className="pv-lines-container">
                    {currentAnalysisPvLines.length === 0 ? (
                      <div className="pv-empty">{t('panels.engine.noPv')}</div>
                    ) : currentAnalysisPvLines.map((pv, i) => {
                      const bestReading = currentAnalysisPvLines[0] ?? pv;
                      // English, for the logic below; the reader sees `lineStanding`.
                      const exactStanding = describePvStanding(bestReading, pv, i);
                      // Coach and Pro word it differently; styling keys off the exact reading.
                      const lineStanding = assistMode === 'pro' ? localizePvStanding(exactStanding, t) : describeStandingPlain(exactStanding, t);
                      const normalizedScore = normalizeEvalForSide(pv.score, sideToMove);
                      // One decimal like every other eval; whole numbers showed "+0"/"-0" for most positions.
                      const pvScoreText = formatRedPovEngineScore(pv, sideToMove, 1);
                      const pvScoreLabel = t('panels.common.redPovScore', { score: pvScoreText });
                      const pvScoreClass = normalizedScore > 0 ? 'positive' : normalizedScore < 0 ? 'negative' : '';
                      const firstMove = pv.moves[0];
                      const lineExists = hasMoveTreeLine(treeNodes, currentNodeId, pv.moves);
                      const lineKept = isAnalysisLineKept(pv.moves);
                      const depthLabel = pv.depth ? t('panels.engine.depthLower', { depth: pv.depth }) : t('panels.engine.depthPending');
                      const pvLineText = pv.moves.length ? formatLineInStyle(board, pv.moves, notationStyle, 7) : t('panels.engine.noMovesYet');
                      const pvTokens = formatLineTokensInStyle(board, pv.moves, notationStyle, 7);
                      const pvLineLabel = pv.moves.length ? t('panels.engine.movesLabel', { moves: pvLineText }) : t('panels.engine.noMovesLabel');
                      const firstMoveText = firstMove ? formatLineInStyle(board, [firstMove], notationStyle, 1) : '';
                      // The clipboard gets raw UCI, so the tooltip shows that.
                      const pvRawLine = pv.moves.join(' ');
                      const lineActionContext = t('panels.engine.lineContext', { n: i + 1, depth: depthLabel, moves: pvLineLabel });
                      // Red's chances; the engine's WDL is for the side to move.
                      const lineWdl = pv.wdl ? normalizeWdlForSide(pv.wdl, sideToMove) : null;
                      const lineWdlText = lineWdl
                        ? t('panels.engine.lineWdl', { red: Math.round(lineWdl.win / 10), draw: Math.round(lineWdl.draw / 10), black: Math.round(lineWdl.loss / 10) })
                        : null;
                      const playPvLabel = firstMove
                        ? t('panels.engine.playLabel', { move: firstMoveText, n: i + 1 })
                        : t('panels.engine.playUnavailableLabel', { n: i + 1 });
                      const copyPvLabel = t(exportFailureKey === `copy-pv-${i}`
                        ? 'panels.engine.copyFailedLabel'
                        : copiedPvIndex === i
                          ? 'panels.engine.copiedLabel'
                          : 'panels.engine.copyLabel', { n: i + 1, moves: pvLineText });
                      return (
                        <div
                          key={i}
                          className={`pv-line premium-card ${spotlightPvIndex === i ? 'pv-line-spotlight' : ''}`}
                          role="group"
                          tabIndex={0}
                          aria-label={t(lineWdlText ? 'panels.engine.lineGroupLabelWdl' : 'panels.engine.lineGroupLabel', {
                            n: i + 1, standing: lineStanding, score: pvScoreLabel, depth: depthLabel, wdl: lineWdlText ?? '', moves: pvLineLabel,
                          })}
                          onMouseEnter={() => setSpotlightPvIndex(i)}
                          onMouseLeave={() => setSpotlightPvIndex(null)}
                          onFocus={() => setSpotlightPvIndex(i)}
                          onBlur={(event) => {
                            const nextFocus = event.relatedTarget;
                            if (nextFocus instanceof Node && event.currentTarget.contains(nextFocus)) return;
                            setSpotlightPvIndex(null);
                          }}
                          data-testid={`engine-pv-line-${i}`}
                          data-spotlight={spotlightPvIndex === i ? 'true' : undefined}
                        >
                          <div
                            className={['pv-score', pvScoreClass].filter(Boolean).join(' ')}
                            aria-label={pvScoreLabel}
                            title={pvScoreLabel}
                            data-testid={`engine-pv-score-${i}`}
                          >
                            <strong>{pvScoreText}</strong>
                            <span>{t('panels.common.redPov')}</span>
                          </div>
                          <div className="pv-moves">
                            <div className="pv-line-heading">
                              <span className="pv-line-rank">{t('panels.engine.lineRank', { n: i + 1 })}</span>
                              <span
                                className={`pv-line-standing ${exactStanding === 'Best' ? 'pv-line-standing-best' : ''}`}
                                title={t(exactStanding === 'Not exact'
                                  ? i === 0
                                    ? 'panels.common.boundTitle'
                                    : 'panels.engine.boundCompareTitle'
                                  : i === 0 ? 'panels.engine.firstPvTitle'
                                  : 'panels.engine.comparedTitle')}
                              >
                                {lineStanding}
                              </span>
                            </div>
                            <span className="turnNum">
                              {t('panels.engine.depth', { depth: pv.depth })}
                              {lineWdlText ? <span className="pv-line-wdl" title={lineWdlText} data-testid={`engine-pv-wdl-${i}`}> · {lineWdlText}</span> : null}
                            </span>
                            <span className="move">
                              {/* One control per move: play the line up to it. */}
                              <MoveLineStrip
                                tokens={pvTokens.tokens}
                                remaining={pvTokens.remaining}
                                disabled={Boolean(gameResult)}
                                onPlay={(count) => handlePlayPvLine(pv.moves, count)}
                                title={(_, token) => t('panels.engine.playUpToTitle', { move: token })}
                                ariaLabel={(moveIndex, token) => t('panels.engine.playUpToLabel', { n: i + 1, index: moveIndex + 1, move: token })}
                                testId={(moveIndex) => `engine-pv-${i}-move-${moveIndex}`}
                                emptyText={t('panels.engine.noMovesYet')}
                              />
                            </span>
                          </div>
                          <div className="pv-line-actions" role="group" aria-label={t('panels.engine.actionsLabel', { context: lineActionContext })}>
                            <button
                              type="button"
                              className="pv-action-btn"
                              onClick={() => handlePlayPvMove(firstMove)}
                              disabled={!firstMove || Boolean(gameResult)}
                              title={firstMove ? t('panels.engine.playTitle', { move: firstMoveText }) : t('panels.engine.noMoveTitle')}
                              aria-label={playPvLabel}
                              data-testid={`play-engine-pv-${i}`}
                            >
                              <IconPlay />
                              <span>{t('panels.engine.play')}</span>
                            </button>
                            <button
                              type="button"
                              className={`pv-action-btn ${copiedPvIndex === i ? 'pv-action-btn-active' : ''} ${exportFailureKey === `copy-pv-${i}` ? 'pv-action-btn-warning' : ''}`}
                              onClick={() => handleCopyPvLine(i, pv.moves)}
                              disabled={pv.moves.length === 0}
                              title={exportFailureKey === `copy-pv-${i}` ? t('panels.engine.copyFailedTitle', { moves: pvLineText }) : t('panels.engine.copyTitle', { moves: pvRawLine })}
                              aria-label={copyPvLabel}
                              data-testid={`copy-engine-pv-${i}`}
                            >
                              {exportFailureKey === `copy-pv-${i}` ? <IconX /> : copiedPvIndex === i ? <IconCheck /> : <IconCopy />}
                              <span>{t(exportFailureKey === `copy-pv-${i}` ? 'panels.engine.failed' : copiedPvIndex === i ? 'panels.common.copied' : 'panels.engine.copy')}</span>
                            </button>
                            <button
                              type="button"
                              className="pv-action-btn"
                              onClick={() => handleKeepPvLine(pv.moves)}
                              disabled={!isReady || lineKept || !pv.moves.length || Boolean(gameResult) || isAiTurn || reviewStatus === 'running'}
                              title={t(lineKept ? 'panels.engine.keptTitle' : 'panels.engine.keepTitle')}
                              aria-label={t(lineKept ? 'panels.engine.keptLabel' : lineExists ? 'panels.engine.updateLabel' : 'panels.engine.keepLabel', { n: i + 1 })}
                              data-testid={`keep-engine-pv-${i}`}
                            >
                              {lineKept ? <IconCheck /> : <IconSave />}
                              <span>{t(lineKept ? 'panels.common.kept' : lineExists ? 'panels.common.updateAnalysis' : 'panels.common.keepLine')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
                  {/* Diagnostics last: the lines are what the panel is for. */}
                  <EngineDiagnosticsFrame pro={assistMode === 'pro'} summary={t('panels.engine.details')}>
                  <div className="engine-dashboard" role="group" aria-label={t('panels.engine.diagnosticsGroup')}>
                    <div className="engine-stat" title={engineCoreDetail} aria-label={engineCoreDetail}>
                      <span>{t('panels.engine.core')}</span>
                      <strong>{engineVariant === 'unknown' ? t('panels.engine.coreLoading') : engineVariant}</strong>
                      <em>{t('panels.engine.coreResources', { threads: engineBootConfig.threads, hash: engineBootConfig.hashMB })}</em>
                    </div>
                    <div className="engine-stat">
                      <span>{t('panels.engine.profile')}</span>
                      <strong>{t(ENGINE_MODE_NAMES[analysisEngineMode])}</strong>
                      <em>{engineBootConfig.saferBoot
                        ? t('panels.engine.tierSafeBoot', { tier: t(DEVICE_TIER_NAMES[engineBootConfig.tier]) })
                        : t(DEVICE_TIER_NAMES[engineBootConfig.tier])}</em>
                    </div>
                    <EngineSearchTelemetry store={telemetry} ready={isReady} queued={isSearchQueued} searching={isSearching} stalled={analysisIsStalled}
                      detail={engineRecoveryNotice ? t('panels.engine.noticeDetail', { notice: engineRecoveryNotice.text, hint: recoveryHint }) : analysisIsStalled ? describeAnalysisActivity(analysisActivity, t) : undefined}
                      label={engineRecoveryNotice?.text ?? (analysisIsStalled ? formatAnalysisActivity(analysisActivity, t) : undefined)}
                      secondary={engineRecoveryNotice ? recoveryHint : candidateActive ? candidateSearch!.budgetLabel : analysisIsStalled ? t('panels.engine.tabInBackground') : undefined}
                    />
                    <div className="engine-stat">
                      <span>{t('panels.engine.detail')}</span>
                      <strong>{`MultiPV ${candidateActive ? candidateSearch!.moves.length : analysisMultiPv}`}</strong>
                      <em>{t(candidateActive ? 'panels.engine.selectedWdlOff' : analysisWdlEnabled ? 'panels.engine.wdlOn' : 'panels.engine.wdlOff')}</em>
                    </div>
                  </div>
                  </EngineDiagnosticsFrame>
                  {assistMode === 'pro' ? (
                    <EngineOutput store={telemetry} />
                  ) : candidateActive ? null : (
                    <div className="engine-coach-summary">
                      <div className="engine-coach-item">
                        <span>{t('panels.engine.coachBest')}</span>
                        <strong>{coachBestMoveText}</strong>
                      </div>
                      <div className="engine-coach-item">
                        <span>{t('panels.engine.coachDepth')}</span>
                        <strong>{!isReady ? '—' : topAnalysisPv?.depth ? `D${topAnalysisPv.depth}` : isSearchQueued ? t('panels.engine.queued') : isSearching ? t('panels.engine.pending') : `D${liveAnalysisPolicy.primary.depth}`}</strong>
                      </div>
                      <div className="engine-coach-item engine-coach-line">
                        <span>{t('panels.engine.coachLine')}</span>
                        <strong>{coachLineText}</strong>
                      </div>
                    </div>
                  )}
                </>
  );
}

/** Engine diagnostics: always shown in Pro, folded into "Engine details" in Coach. */
function EngineDiagnosticsFrame({ pro, summary, children }: { pro: boolean; summary: string; children: React.ReactNode }) {
  if (pro) return <>{children}</>;
  return (
    <details className="engine-diagnostics-disclosure" data-testid="engine-diagnostics-disclosure">
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
