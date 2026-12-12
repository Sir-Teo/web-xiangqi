/**
 * The parts of the board stage that show the engine's streaming output. Each reads the
 * line store itself (`useLiveAnalysis`), so a batch of engine output re-renders only the
 * view whose reading changed, not App or the rest of the stage.
 */
import { useMemo } from 'react';
import type { ComponentProps } from 'react';
import type { EngineNotice } from '../../utils/appUiTypes';
import type { BoardArrow, BoardArrowInput } from '../../utils/boardArrows';
import type { AssistMode } from '../../utils/preferences';
import type { BoardOrientation } from '../Board/Board';
import type { BoardState } from '../../utils/xiangqi';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { EvalDisplayContext } from '../../utils/liveAnalysis';
import { useEvalDisplay, useLiveAnalysis, type LiveAnalysisSource } from '../../hooks/useLiveAnalysis';
import { useI18n } from '../../i18n/react';
import { Board } from '../Board/Board';
import { EvalBar } from '../Board/EvalBar';
import { DeferredPhoneEngineStrip } from '../DeferredAnalysisPanels';
import '../../i18n/messages/en/shell';
import '../../i18n/messages/en/panelsStartup';
import '../../i18n/messages/en/utilsTextStartup';

/** What the board's arrows depend on besides the engine's lines. */
export interface BoardArrowContext {
  showArrows: boolean;
  lastMove: BoardArrowInput['lastMove'];
  hintMove: string | null;
  /** A drill or puzzle question is waiting for an answer. */
  drillAsking: boolean;
  openingCandidates: readonly { move: string }[];
  assistMode: AssistMode;
  userArrows: readonly BoardArrow[];
  /** A piece is picked up: only the last move and the reader's own arrows stay. */
  pieceSelected: boolean;
}

export type BoardArrowSelector = (input: BoardArrowInput) => BoardArrow[];

/** The board's arrows; `select` is the board's `createBoardArrowSelector`, shared by its readers. */
function useBoardArrows(live: LiveAnalysisSource, context: BoardArrowContext, select: BoardArrowSelector): BoardArrow[] | undefined {
  const all = useLiveAnalysis(live, (reading) => !context.showArrows ? undefined : select({
    showArrows: context.showArrows,
    lastMove: context.lastMove,
    threatMove: reading.threatMove,
    hintMove: context.hintMove,
    drillAsking: context.drillAsking,
    engineEnabled: live.engineEnabled,
    analysisPvLines: reading.analysisLines,
    spotlightPvIndex: live.spotlightPvIndex,
    spotlightPvLine: reading.spotlight,
    openingCandidates: context.openingCandidates,
    assistMode: context.assistMode,
    userArrows: context.userArrows,
  }));
  return useMemo(() => context.pieceSelected
    ? all?.filter((arrow) => arrow.kind === 'last' || arrow.kind === 'user')
    : all, [all, context.pieceSelected]);
}

/** The board, with the arrows read from the engine's lines here rather than by its parent. */
export function LiveArrowBoard({ live, arrowContext, selectArrows, ...props }: Omit<ComponentProps<typeof Board>, 'arrows'> & {
  live: LiveAnalysisSource;
  arrowContext: BoardArrowContext;
  selectArrows: BoardArrowSelector;
}) {
  const arrows = useBoardArrows(live, arrowContext, selectArrows);
  return <Board {...props} arrows={arrows} />;
}

/** The selection card's detail line: a rule hint, the legal moves, or what the arrows mean. */
export function LiveBoardDetail({ live, arrowContext, selectArrows, moveRuleHint, pieceSelected, legalMoveText }: {
  live: LiveAnalysisSource;
  arrowContext: BoardArrowContext;
  selectArrows: BoardArrowSelector;
  moveRuleHint: string | null;
  pieceSelected: boolean;
  legalMoveText: string;
}) {
  const { t } = useI18n();
  const boardArrows = useBoardArrows(live, arrowContext, selectArrows);
  const hintMove = arrowContext.hintMove;
  const boardArrowHint = hintMove && boardArrows?.some((arrow) => arrow.kind === 'engine-focus')
    ? t('arrows.hint')
    : boardArrows?.some((arrow) => arrow.kind === 'engine-focus')
    ? t('arrows.focus')
    : boardArrows?.some((arrow) => arrow.kind === 'engine')
      ? t('arrows.engine')
      : boardArrows?.some((arrow) => arrow.kind === 'book')
        ? t('arrows.book')
        : boardArrows?.some((arrow) => arrow.kind === 'last')
          ? t('arrows.last')
          : null;
  const boardDetailText = moveRuleHint ?? (pieceSelected ? legalMoveText : boardArrowHint ?? legalMoveText);
  return (
    <em
      className={moveRuleHint ? 'position-warning' : undefined}
      title={boardDetailText}
    >
      {boardDetailText}
    </em>
  );
}

const CHIP_FIELDS = ['evalBarScore', 'displayEvalClass', 'liveEvalLabel', 'evalBarText', 'displayEvalBoundText', 'evalBarSource'] as const;

/** Phone stand-in for the eval bar; same value, including the stored fallback. */
export function LiveEvalChip({ live, evalDisplay }: { live: LiveAnalysisSource; evalDisplay: EvalDisplayContext }) {
  const { t } = useI18n();
  const { evalBarScore, displayEvalClass, liveEvalLabel, evalBarText, displayEvalBoundText, evalBarSource } = useEvalDisplay(live, evalDisplay, CHIP_FIELDS);
  if (!evalDisplay.engineEnabled || evalBarScore === null) return null;
  return (
    <span
      className={`mobile-eval-chip ${displayEvalClass}`}
      aria-label={liveEvalLabel}
      title={liveEvalLabel}
    >
      {evalBarText}
      {displayEvalBoundText && <span className="board-eval-bound" data-testid="board-eval-bound" aria-hidden="true">{t('panels.evalBar.bound')}</span>}
      {evalBarSource && <span className="board-eval-bound" data-testid="board-eval-source" aria-hidden="true">{evalBarSource}</span>}
    </span>
  );
}

const LOADING_FIELDS = ['mobileEngineLoading'] as const;

/**
 * Phones hide both engine-status panels; a dead engine shows no eval chip, so the notice
 * uses that slot.
 */
export function MobileEngineStatus({ live, evalDisplay, engineNotice, engineDownloadShortText, engineDownloadText }: {
  live: LiveAnalysisSource;
  evalDisplay: EvalDisplayContext;
  engineNotice: EngineNotice;
  engineDownloadShortText: string | null;
  engineDownloadText: string | null;
}) {
  const { t } = useI18n();
  const { mobileEngineLoading } = useEvalDisplay(live, evalDisplay, LOADING_FIELDS);
  return engineNotice ? (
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
        ? t('shell.engineLoadingLabel', { size: engineDownloadShortText })
        : t('ut.activity.loading')}
      title={engineDownloadText ? t('shell.engineLoadingTitle', { progress: engineDownloadText }) : t('ut.activity.loading')}
    >
      {/* The percentage replaces the word so the header does not wrap; the label and title
         carry the meaning. */}
      {engineDownloadShortText ?? t('shell.engineLoadingShort')}
    </span>
  ) : null;
}

const BAR_FIELDS = ['evalBarScore', 'evalBarText', 'displayEvalBoundText', 'evalBarSource'] as const;

export function LiveEvalBar({ live, evalDisplay, orientation }: { live: LiveAnalysisSource; evalDisplay: EvalDisplayContext; orientation: BoardOrientation }) {
  const { evalBarScore, evalBarText, displayEvalBoundText, evalBarSource } = useEvalDisplay(live, evalDisplay, BAR_FIELDS);
  return (
    <EvalBar
      evalScore={evalBarScore}
      evalText={evalBarText}
      boundText={displayEvalBoundText}
      sourceLabel={evalBarSource}
      orientation={orientation}
    />
  );
}

const STRIP_FIELDS = ['evalBarScore', 'evalBarText', 'displayEvalBoundText', 'phoneStripPv', 'cloudStandIn'] as const;

/** The phone's best line under the board. */
export function LivePhoneEngineStrip({ live, evalDisplay, board, notationStyle, disabled, onPlayLine, onOpenLines }: {
  live: LiveAnalysisSource;
  evalDisplay: EvalDisplayContext;
  board: BoardState;
  notationStyle: XiangqiNotationStyle;
  disabled: boolean;
  onPlayLine: (moves: string[], count: number) => void;
  onOpenLines: () => void;
}) {
  const { t } = useI18n();
  const { evalBarScore, evalBarText, displayEvalBoundText, phoneStripPv, cloudStandIn } = useEvalDisplay(live, evalDisplay, STRIP_FIELDS);
  return (
    <DeferredPhoneEngineStrip
      evalScore={evalBarScore}
      evalText={evalBarText}
      boundText={displayEvalBoundText}
      board={board}
      pvMoves={phoneStripPv ?? cloudStandIn?.moves ?? null}
      label={cloudStandIn && !phoneStripPv ? t('strip.cloud') : t('strip.best')}
      notationStyle={notationStyle}
      disabled={disabled}
      onPlay={(count) => {
        const line = phoneStripPv ?? cloudStandIn?.moves;
        if (line) onPlayLine([...line], count);
      }}
      onOpenLines={onOpenLines}
    />
  );
}
