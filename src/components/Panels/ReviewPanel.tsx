import { isComposingKey } from '../../utils/keyboard';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { rovingIndexForKey, rovingTabStopIndex } from '../../utils/rovingFocus';
import type { ReviewStatus } from '../../hooks/useGameReview';
import type { PhaseAccuracySummary, ReviewKeyMoment, ReviewSide, ReviewSummary } from '../../utils/review';
import type { MoveTreePathNode } from '../../utils/moveTreePath';
import type { MoveRecord } from '../../hooks/useXiangqi';
import { ReviewGraph } from './ReviewGraph';
import { useTemptingMistakes } from '../../hooks/useTemptingMistakes';
import type { PlayedSide } from '../../utils/playerSide';
import { filterKeyMoments } from '../../utils/reviewArtifacts';
import type { GamePhase } from '../../utils/gamePhase';
import { narrativeTags as tagsForGame, narrativeTagText, narrativeTagToneClass, type NarrativeGameResult } from '../../utils/narrativeTags';
import {
    formatWinPercentLoss,
    formatAverageCentipawnLoss,
    moveNumberOf,
    getWinPercentLossForMove,
    getMoveQualityClassName,
    isFiniteNumber,
    type ReviewMoveQuality,
} from '../../utils/review';
import { formatEvaluationText, type EvaluationScoreKind } from '../../utils/engineEvalReading';
import { isBestLineWorthShowing } from '../../utils/engineBestLine';
import { formatUciMove } from '../../utils/moveNotation';
import { REVIEW_MOVE_LABELS, formatReviewLabel, type ReviewMoveLabel } from '../../utils/reviewLabels';
import {
    describeReviewLabel,
    renderReviewWhy,
    reviewChanceDropText,
    reviewEngineDetailText,
    reviewEngineSummaryText,
    reviewNoteText,
    reviewProgressDetailText,
    reviewQualityCountText,
} from '../../utils/reviewText';
import type { MessageKey, Translate } from '../../i18n/core';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/review';
import '../../i18n/messages/en/utilsTextStartup';

/** The published method: budgets, thresholds, labels and the accuracy formula. */
export const GRADING_DOC_URL = 'https://github.com/Sir-Teo/web-xiangqi/blob/main/docs/grading.md';

const LABEL_QUALITY_CLASS: Record<ReviewMoveLabel, string> = {
    'only-move': 'quality-best',
    'missed-win': 'quality-blunder',
    'slower-mate': 'quality-good',
};

const QUALITY_KEYS: Record<ReviewMoveQuality, MessageKey> = {
    best: 'quality.best',
    good: 'quality.good',
    inaccuracy: 'quality.inaccuracy',
    mistake: 'quality.mistake',
    blunder: 'quality.blunder',
};

const PHASE_KEYS: Record<GamePhase, { name: MessageKey; inSentence: MessageKey }> = {
    opening: { name: 'review.phase.opening', inSentence: 'review.phaseIn.opening' },
    middleGame: { name: 'review.phase.middleGame', inSentence: 'review.phaseIn.middleGame' },
    endgame: { name: 'review.phase.endgame', inSentence: 'review.phaseIn.endgame' },
};

const sideName = (side: ReviewSide, t: Translate) => t(side === 'red' ? 'side.red' : 'side.black');

type Props = {
    status: ReviewStatus;
    error?: string | null;
    progress: number;
    /** Progress in positions searched. */
    progressCompleted?: number;
    progressTotal?: number;
    summary: ReviewSummary | null;
    /** Describes the shape of the game; empty when there is nothing to say. */
    /** The reviewed line's evaluations and the game's result, from which the story tags are read. */
    narrativeSource?: { evalScores: Array<number | undefined>; result: NarrativeGameResult } | null;
    /** Accuracy per phase; empty when the game never left one. */
    phaseAccuracy?: PhaseAccuracySummary[];
    /** The phase each move belongs to, by move index. Empty before a review. */
    phaseByMoveIndex?: Array<GamePhase | null>;
    currentNodeId: string;
    /**
     * Whether the board is on the reviewed line. The figures stay when it is not, but must
     * say they describe the reviewed game.
     */
    onReviewedLine?: boolean;
    canStart: boolean;
    startLabel?: string;
    startTitle?: string;
    onStart: () => void;
    onCancel: () => void;
    onClear: () => void;
    onNavigateNode: (nodeId: string) => void;
    onPlayBestMove?: (nodeId: string, bestMove: string) => void;
    onPracticeMoment?: (nodeId: string) => void;
    /** Walk the key moments as questions; see `utils/mistakeDrill`. */
    onStartDrill?: () => void;
    drillAvailable?: boolean;
    /** The side the reader played, null until known; their mistakes are saved under it. */
    playedSide?: PlayedSide | null;
    /** The reviewed line, for a small graph where the full one is on another tab. */
    graph?: { moves: MoveRecord[]; currentMoveIndex: number; onJump: (moveIndex: number) => void } | null;
    onChoosePlayedSide?: (side: PlayedSide) => void;
    /**
     * Formats a move of the reviewed line in the reader's notation; the caller holds the
     * tree needed for WXF/Chinese. Defaults to coordinates.
     */
    formatMoveText?: (nodeId: string, uci: string) => string;
    /** The reviewed game, to ask how many people would have made its mistakes. */
    treeNodes?: Record<string, MoveTreePathNode | undefined>;
    rootFen?: string;
    /** The engine's line from the position before a move, in one string. */
    formatLineText?: (nodeId: string, moves: string[]) => string;
};

type ReviewMomentSideFilter = 'all' | 'red' | 'black';
type ReviewMomentQualityFilter = 'all' | 'inaccuracy' | 'mistake' | 'blunder';

export const ReviewPanel = memo(function ReviewPanel({
    status,
    error,
    progress,
    progressCompleted = 0,
    progressTotal = 0,
    narrativeSource = null,
    phaseAccuracy = [],
    phaseByMoveIndex = [],
    summary,
    currentNodeId,
    onReviewedLine = true,
    canStart,
    startLabel,
    startTitle,
    onStart,
    onCancel,
    onClear,
    onNavigateNode,
    onPlayBestMove,
    onPracticeMoment,
    onStartDrill,
    drillAvailable = false,
    playedSide = null,
    graph = null,
    onChoosePlayedSide,
    treeNodes,
    rootFen,
    formatMoveText = (_nodeId, uci) => formatUciMove(uci),
    formatLineText = (_nodeId, moves) => moves.map((uci) => formatUciMove(uci)).join(' '),
}: Props) {
    const narrativeTags = useMemo(() => narrativeSource ? tagsForGame(narrativeSource.evalScores, narrativeSource.result) : [], [narrativeSource]);
    const { t, locale } = useI18n();
    const tempting = useTemptingMistakes(summary, treeNodes, rootFen);
    const reviewActionRef = useRef<HTMLButtonElement>(null);
    const reviewTitleRef = useRef<HTMLHeadingElement>(null);
    const reviewActionText = status === 'running' ? t('review.cancel') : status === 'done' ? t('review.rerun') : startLabel ?? (canStart ? t('review.run') : t('review.engineLoading'));
    // Each name starts with the visible text, so voice control can say what it sees (WCAG 2.5.3).
    const unavailableReason = startTitle ?? t('review.notReady');
    const reviewActionAriaLabel = status === 'running' ? t('review.cancelLabel')
        : status === 'done'
            ? (canStart ? t('review.rerunLabel') : t('review.rerunUnavailable', { reason: unavailableReason }))
            : (canStart ? undefined : t('review.startUnavailable', { action: reviewActionText, reason: unavailableReason }));
    useEffect(() => {
        const target = document.activeElement;
        if (target !== reviewActionRef.current && target !== reviewTitleRef.current) return;
        const frame = requestAnimationFrame(() => {
            if (target === document.activeElement) target?.scrollIntoView({ block: 'nearest' });
        });
        return () => cancelAnimationFrame(frame);
    }, [status]);
    const [momentSideFilter, setMomentSideFilter] = useState<ReviewMomentSideFilter>('all');
    const [momentQualityFilter, setMomentQualityFilter] = useState<ReviewMomentQualityFilter>('all');
    const [momentPhaseFilter, setMomentPhaseFilter] = useState<GamePhase | 'all'>('all');
    useEffect(() => {
        setMomentSideFilter(playedSide === 'red' || playedSide === 'black' ? playedSide : 'all');
        setMomentQualityFilter('all');
        setMomentPhaseFilter('all');
    }, [playedSide, status, summary?.lineSignature, summary?.reviewedAt]);

    const progressPercent = Math.max(0, Math.min(100, Math.round(progress * 100)));
    const progressDetail = reviewProgressDetailText(progressCompleted, progressTotal, t);
    const progressText = t('review.percentComplete', { percent: progressPercent });
    const focusMoment = summary?.keyMoments[0] ?? null;
    const reviewEngineLabel = reviewEngineSummaryText(summary?.engine, t);
    const reviewEngineDetail = t('review.engineLabel', { engine: reviewEngineDetailText(summary?.engine, t) });
    const averageLossLabel = isFiniteNumber(summary?.averageCentipawnLoss)
        ? t('review.avgLossLabel', { loss: formatLoss(summary.averageCentipawnLoss, t) })
        : '';
    const sideAccuracyBreakdown = summary ? [
        { key: 'red', label: t('side.red'), value: summary.redAccuracy, loss: summary.redAverageCentipawnLoss },
        { key: 'black', label: t('side.black'), value: summary.blackAccuracy, loss: summary.blackAverageCentipawnLoss },
    // Reject NaN, not just non-numbers.
    ].filter((item): item is { key: 'red' | 'black'; label: string; value: number; loss: number | undefined } => isFiniteNumber(item.value)) : [];
    const sideAccuracyLabel = (item: { label: string; value: number; loss: number | undefined }) => isFiniteNumber(item.loss)
        ? t('review.sideAccuracyLoss', { side: item.label, accuracy: formatAccuracyPercent(item.value, t), loss: formatLoss(item.loss, t) })
        : t('review.sideAccuracy', { side: item.label, accuracy: formatAccuracyPercent(item.value, t) });
    const qualityBreakdown = summary ? [
        { key: 'best', count: summary.bestCount },
        { key: 'good', count: summary.goodCount },
        { key: 'inaccuracy', count: summary.inaccuracyCount },
        { key: 'mistake', count: summary.mistakeCount },
        { key: 'blunder', count: summary.blunderCount },
    ] as const : [];
    const labelBreakdown = REVIEW_MOVE_LABELS.flatMap((label) => {
        const count = summary?.labelCounts?.[label] ?? 0;
        return count > 0 ? [{ label, count }] : [];
    });
    /** Why a mistake was one, with the engine's move in the reader's notation; the grading note otherwise. */
    const explainMoment = (moment: ReviewKeyMoment) => moment.why
        ? renderReviewWhy(moment.why, (uci) => formatMoveText(moment.nodeId, uci), t)
        : reviewNoteText(moment.note, moment.bestMove, t);
    /**
     * Roving tab stop over the moment list: Up/Down between cards, Home/End to the ends;
     * only the stop card's actions are tabbable.
     */
    const [rovingMomentIndex, setRovingMomentIndex] = useState<number | null>(null);
    const momentListRef = useRef<HTMLDivElement | null>(null);
    const filteredKeyMoments = useMemo(() => {
        if (!summary) return [];
        return filterKeyMoments(
            summary.keyMoments,
            { side: momentSideFilter, quality: momentQualityFilter, phase: momentPhaseFilter },
            phaseByMoveIndex,
        );
    }, [momentQualityFilter, momentSideFilter, momentPhaseFilter, phaseByMoveIndex, summary]);
    const totalKeyMoments = summary?.keyMoments.length ?? 0;

    const currentMomentIndex = filteredKeyMoments.findIndex((moment) => moment.nodeId === currentNodeId);
    const momentStopIndex = rovingTabStopIndex(
        filteredKeyMoments.length,
        rovingMomentIndex,
        currentMomentIndex >= 0 ? currentMomentIndex : 0
    );
    const handleMomentKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.classList.contains('review-moment-card')) return;
        const from = Number(target.dataset.momentIndex);
        if (!Number.isInteger(from)) return;
        // Left/Right are left to the page's move stepping.
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') return;
        const key = event.key === 'ArrowUp' ? 'ArrowLeft' : event.key === 'ArrowDown' ? 'ArrowRight' : event.key;
        const next = rovingIndexForKey(key, filteredKeyMoments.length, from);
        if (next === null) return;
        event.preventDefault();
        setRovingMomentIndex(next);
        const cards = momentListRef.current?.querySelectorAll<HTMLButtonElement>('.review-moment-card');
        cards?.[next]?.focus();
    }, [filteredKeyMoments.length]);

    return (
        <div className="review-panel">
            <div className="review-panel-header">
                <div>
                    <h3 ref={reviewTitleRef} tabIndex={-1}>{t('review.title')}</h3>
                    <p>{t('review.intro')}</p>
                </div>
                <div className="review-panel-actions">
                    {status === 'done' && onStartDrill ? (
                        <button
                            type="button"
                            className="chip-btn chip-btn-primary"
                            onClick={onStartDrill}
                            disabled={!drillAvailable}
                            title={drillAvailable ? t('review.drillTitle') : t('review.drillNone')}
                            data-testid="learn-from-mistakes-btn"
                        >
                            {t('review.drill')}
                        </button>
                    ) : null}
                    {/* Keep Run/Cancel/Re-run mounted so completion retains focus. */}
                    <button
                        type="button"
                        ref={reviewActionRef}
                        className={`chip-btn${status === 'idle' ? ' chip-btn-primary' : ''}`}
                        onClick={status === 'running' ? onCancel : onStart}
                        disabled={status !== 'running' && !canStart}
                        title={status === 'running' ? t('review.cancelLabel') : startTitle}
                        aria-label={reviewActionAriaLabel}
                        data-testid={status === 'running' ? 'cancel-review-btn' : status === 'done' ? 'rerun-review-btn' : 'start-review-btn'}
                    >
                        {reviewActionText}
                    </button>
                    {status === 'done' ? (
                        <button
                            type="button"
                            className="chip-btn"
                            onClick={() => {
                                const action = reviewActionRef.current;
                                const target = action && !action.disabled ? action : reviewTitleRef.current;
                                target?.focus({ preventScroll: true });
                                onClear();
                            }}
                            title={t('review.clearLabel')}
                            aria-label={t('review.clearLabel')}
                            data-testid="clear-review-btn"
                        >
                            {t('review.clear')}
                        </button>
                    ) : null}
                </div>
            </div>

            {onChoosePlayedSide && (canStart || status !== 'idle') ? (
                <div className={`review-your-side${playedSide ? '' : ' review-your-side-ask'}`} role="group" aria-label={t('review.yourSide')} data-testid="review-your-side">
                    <span>{t('review.yourSide')}</span>
                    <div>
                        {(['red', 'black', 'none'] as const).map((side) => (
                            <button key={side} type="button" className={`chip-btn${playedSide === side ? ' chip-btn-primary' : ''}`}
                                aria-pressed={playedSide === side} onClick={() => onChoosePlayedSide(side)} data-testid={`review-your-side-${side}`}>
                                {side === 'none' ? t('review.yourSideNone') : t(`side.${side}`)}
                            </button>
                        ))}
                    </div>
                    {playedSide ? null : <small>{t('review.yourSideWhy')}</small>}
                </div>
            ) : null}

            {error && <p className="review-off-line" role="alert" data-testid="review-error">{error}</p>}

            {status === 'running' ? (
                <div className="review-progress-card">
                    <div className="review-progress-copy">
                        <strong>{t('review.reviewing')}</strong>
                        <span>
                            {progressText}
                            {progressDetail ? <span className="review-progress-detail"> · {progressDetail}</span> : null}
                        </span>
                    </div>
                    <div
                        className="review-progress-track"
                        role="progressbar"
                        aria-label={t('review.progressLabel')}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPercent}
                        aria-valuetext={progressDetail ? t('review.percentCompleteDetail', { percent: progressPercent, detail: progressDetail }) : progressText}
                    >
                        <div className="review-progress-fill" style={{ width: `${progressPercent}%` }} />
                    </div>
                    <small>{t('review.progressNote')}</small>
                </div>
            ) : null}

            {status === 'done' && summary ? (
                <>
                    {onReviewedLine ? null : (
                        <p className="review-off-line" data-testid="review-off-line">{t('review.offLine')}</p>
                    )}
                    <div className="review-summary-grid">
                        <div className="review-summary-card">
                            <span title={t('review.accuracyTitle')}>{t('review.accuracy')}</span>
                            <strong>{formatAccuracyPercent(summary.accuracy, t)}</strong>
                        </div>
                        {isFiniteNumber(summary.averageCentipawnLoss) ? (
                            <div
                                className="review-summary-card"
                                data-testid="review-average-loss"
                                aria-label={averageLossLabel}
                                title={averageLossLabel}
                            >
                                <span>{t('review.avgLoss')}</span>
                                <strong>{formatLoss(summary.averageCentipawnLoss, t)}</strong>
                            </div>
                        ) : null}
                        {sideAccuracyBreakdown.map((item) => (
                            <div
                                key={item.key}
                                className="review-summary-card"
                                data-testid={`review-${item.key}-accuracy`}
                                aria-label={sideAccuracyLabel(item)}
                                title={sideAccuracyLabel(item)}
                            >
                                <span>{item.key === playedSide ? t('review.sideYou', { side: item.label }) : item.label}</span>
                                <strong>{item.value}%</strong>
                                {isFiniteNumber(item.loss) ? (
                                    <em>{t('review.sideLoss', { loss: formatLoss(item.loss, t) })}</em>
                                ) : null}
                            </div>
                        ))}
                    </div>

                    {graph ? <ReviewGraph {...graph} /> : null}

                    <div className="review-focus-card" data-testid="review-focus-card">
                        <span>{t('review.focus')}</span>
                        {focusMoment ? (
                            <>
                                <strong>{t('review.gradeAtPly', { grade: formatMomentGrade(focusMoment, t), move: moveNumberOf(focusMoment.ply, focusMoment.side), side: sideName(focusMoment.side, t) })}</strong>
                                <div
                                    className="review-eval-transition"
                                    data-testid="review-focus-eval"
                                    aria-label={formatReviewEvalChangeLabel(focusMoment, t)}
                                    title={formatReviewEvalTitle(focusMoment, t)}
                                >
                                    <span>{t('review.pov', { side: sideName(focusMoment.side, t) })}</span>
                                    <strong>{formatReviewEvalScoreForSide(focusMoment.evalBefore, focusMoment.side, t, focusMoment.evalBeforeKind)}</strong>
                                    <em aria-hidden="true">→</em>
                                    <strong>{formatReviewEvalScoreForSide(focusMoment.evalAfter, focusMoment.side, t, focusMoment.evalAfterKind)}</strong>
                                </div>
                                <div
                                    className="review-chance-loss"
                                    data-testid="review-focus-chance"
                                    aria-label={formatReviewChanceLossLabel(focusMoment, t)}
                                    title={formatReviewChanceLossLabel(focusMoment, t)}
                                >
                                    <span>{t('review.chance')}</span>
                                    <strong>{formatReviewChanceLoss(focusMoment)}</strong>
                                </div>
                                {focusMoment.bestMove ? (
                                    <em>{t('review.tryMove', { move: formatMoveText(focusMoment.nodeId, focusMoment.bestMove) })}</em>
                                ) : null}
                                {/* What the better move prepares: the engine's line, which arrives free with `bestmove`. */}
                                {isBestLineWorthShowing(focusMoment.bestLine) ? (
                                    <em
                                        className="review-best-line"
                                        data-testid="review-focus-best-line"
                                        title={formatLineText(focusMoment.nodeId, focusMoment.bestLine)}
                                    >
                                        {formatLineText(focusMoment.nodeId, focusMoment.bestLine)}
                                    </em>
                                ) : null}
                                <p data-testid="review-focus-why">{explainMoment(focusMoment)}</p>
                            </>
                        ) : (
                            <>
                                <strong>{t('review.cleanLine')}</strong>
                                <p>{t('review.cleanLineDetail')}</p>
                            </>
                        )}
                    </div>

                    <div className="review-moment-header">
                        <div className="review-moment-heading">
                            <span>{t('review.keyMoments')}</span>
                            <strong data-testid="review-moment-count">{filteredKeyMoments.length}/{totalKeyMoments}</strong>
                        </div>
                        {totalKeyMoments > 0 ? (
                            <div className="review-moment-filters" role="group" aria-label={t('review.filters')}>
                                <select
                                    className="review-moment-filter app-select"
                                    value={momentSideFilter}
                                    onChange={(event) => setMomentSideFilter(event.target.value as ReviewMomentSideFilter)}
                                    aria-label={t('review.filterSide')}
                                    data-testid="review-moment-side-filter"
                                >
                                    <option value="all">{t('review.allSides')}</option>
                                    <option value="red">{t('side.red')}</option>
                                    <option value="black">{t('side.black')}</option>
                                </select>
                                <select
                                    className="review-moment-filter app-select"
                                    value={momentQualityFilter}
                                    onChange={(event) => setMomentQualityFilter(event.target.value as ReviewMomentQualityFilter)}
                                    aria-label={t('review.filterSeverity')}
                                    data-testid="review-moment-quality-filter"
                                >
                                    <option value="all">{t('review.allIssues')}</option>
                                    <option value="blunder">{t('review.blunders')}</option>
                                    <option value="mistake">{t('review.mistakes')}</option>
                                    <option value="inaccuracy">{t('review.inaccuracies')}</option>
                                </select>
                            </div>
                        ) : null}
                    </div>

                    {filteredKeyMoments.length > 0 ? (
                        <div className="review-moment-list" ref={momentListRef} onKeyDown={handleMomentKeyDown}>
                            {filteredKeyMoments.map((moment, momentIndex) => (
                                <div key={`${moment.moveIndex}-${moment.nodeId}`} className="review-moment-entry">
                                    <button
                                        type="button"
                                        className={[
                                            'review-moment-card',
                                            getMoveQualityClassName(moment.quality),
                                            currentNodeId === moment.nodeId ? 'review-moment-card-active' : '',
                                        ].join(' ')}
                                        onClick={() => onNavigateNode(moment.nodeId)}
                                        onFocus={() => setRovingMomentIndex(momentIndex)}
                                        tabIndex={momentIndex === momentStopIndex ? 0 : -1}
                                        data-moment-index={momentIndex}
                                        aria-keyshortcuts="ArrowUp ArrowDown Home End"
                                        data-testid={`review-moment-${moment.moveIndex}`}
                                        aria-current={currentNodeId === moment.nodeId ? 'true' : undefined}
                                    >
                                        <div className="review-moment-topline">
                                            <span>{formatMomentGrade(moment, t)}</span>
                                            <strong>{t('review.sidePly', {
                                                side: t(moment.side === 'red' ? 'review.momentSide.red' : 'review.momentSide.black'),
                                                move: moveNumberOf(moment.ply, moment.side),
                                            })}</strong>
                                        </div>
                                        <div className="review-moment-main">
                                            <span>{formatMoveText(moment.nodeId, moment.playedMove)}</span>
                                            <strong>{formatSwing(moment.swing, t)}</strong>
                                        </div>
                                        <div
                                            className="review-moment-eval"
                                            data-testid={`review-moment-eval-${moment.moveIndex}`}
                                            aria-label={formatReviewEvalChangeLabel(moment, t)}
                                            title={formatReviewEvalTitle(moment, t)}
                                        >
                                            <span>{t('review.pov', { side: sideName(moment.side, t) })}</span>
                                            <strong>{formatReviewEvalScoreForSide(moment.evalBefore, moment.side, t, moment.evalBeforeKind)}</strong>
                                            <em aria-hidden="true">→</em>
                                            <strong>{formatReviewEvalScoreForSide(moment.evalAfter, moment.side, t, moment.evalAfterKind)}</strong>
                                        </div>
                                        <div
                                            className="review-chance-loss"
                                            data-testid={`review-moment-chance-${moment.moveIndex}`}
                                            aria-label={formatReviewChanceLossLabel(moment, t)}
                                            title={formatReviewChanceLossLabel(moment, t)}
                                        >
                                            <span>{t('review.chance')}</span>
                                            <strong>{formatReviewChanceLoss(moment)}</strong>
                                        </div>
                                        <p>{explainMoment(moment)}</p>
                                        {tempting.has(moment.moveIndex) ? (
                                            <p className="review-tempting" data-testid={`review-tempting-${moment.moveIndex}`}>{t('review.tempting', { percent: tempting.get(moment.moveIndex)! })}</p>
                                        ) : null}
                                        {moment.bestMove ? (
                                            <em>{t('review.bestMove', { move: formatMoveText(moment.nodeId, moment.bestMove) })}</em>
                                        ) : null}
                                        {isBestLineWorthShowing(moment.bestLine) ? (
                                            <em
                                                className="review-best-line"
                                                title={formatLineText(moment.nodeId, moment.bestLine)}
                                            >
                                                {formatLineText(moment.nodeId, moment.bestLine)}
                                            </em>
                                        ) : null}
                                    </button>
                                    {(onPracticeMoment || (moment.bestMove && onPlayBestMove)) ? (
                                        <div className="review-moment-actions">
                                            {onPracticeMoment ? (
                                                <button
                                                    type="button"
                                                    className="review-best-move-btn review-practice-btn"
                                                    onClick={() => onPracticeMoment(moment.nodeId)}
                                                    tabIndex={momentIndex === momentStopIndex ? 0 : -1}
                                                    data-testid={`review-practice-${moment.moveIndex}`}
                                                    aria-label={t('review.practiceLabel', { move: formatMoveText(moment.nodeId, moment.playedMove) })}
                                                    title={t('review.practiceTitle')}
                                                >
                                                    {t('review.practice')}
                                                </button>
                                            ) : null}
                                            {moment.bestMove && onPlayBestMove ? (
                                                <button
                                                    type="button"
                                                    className="review-best-move-btn"
                                                    onClick={() => onPlayBestMove(moment.nodeId, moment.bestMove!)}
                                                    tabIndex={momentIndex === momentStopIndex ? 0 : -1}
                                                    data-testid={`review-try-best-${moment.moveIndex}`}
                                                    aria-label={t('review.tryBestLabel', {
                                                        best: formatMoveText(moment.nodeId, moment.bestMove),
                                                        played: formatMoveText(moment.nodeId, moment.playedMove),
                                                    })}
                                                    title={t('review.tryBestTitle')}
                                                >
                                                    {t('review.tryBest')} <strong>{formatMoveText(moment.nodeId, moment.bestMove)}</strong>
                                                </button>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="empty-state">
                            <p>{totalKeyMoments > 0 ? t('review.noMatch') : t('review.noMoments')}</p>
                        </div>
                    )}

                    {phaseAccuracy.length > 1 ? (
                        <div className="review-phase-accuracy" aria-label={t('review.byPhase')}>
                            {phaseAccuracy.map((phase) => {
                                const name = t(PHASE_KEYS[phase.phase].name);
                                const inSentence = t(PHASE_KEYS[phase.phase].inSentence);
                                return (
                                    <button
                                        key={phase.phase}
                                        type="button"
                                        className={`review-phase-row${momentPhaseFilter === phase.phase ? ' selected' : ''}`}
                                        aria-pressed={momentPhaseFilter === phase.phase}
                                        title={momentPhaseFilter === phase.phase
                                            ? t('review.phaseAll')
                                            : t('review.phaseOnly', { phase: inSentence })}
                                        onClick={() => setMomentPhaseFilter(
                                            momentPhaseFilter === phase.phase ? 'all' : phase.phase
                                        )}
                                    >
                                        <span className="review-phase-label">{name}</span>
                                        <span className="review-phase-scores">
                                            {isFiniteNumber(phase.redAccuracy) ? (
                                                <span aria-label={t('review.phaseRedAccuracy', { phase: inSentence, accuracy: phase.redAccuracy })}>
                                                    <i aria-hidden="true">{t('review.redShort')}</i> <strong>{phase.redAccuracy}%</strong>
                                                </span>
                                            ) : null}
                                            {isFiniteNumber(phase.blackAccuracy) ? (
                                                <span aria-label={t('review.phaseBlackAccuracy', { phase: inSentence, accuracy: phase.blackAccuracy })}>
                                                    <i aria-hidden="true">{t('review.blackShort')}</i> <strong>{phase.blackAccuracy}%</strong>
                                                </span>
                                            ) : null}
                                        </span>
                                        <span className="review-phase-count">
                                            {t(phase.moves === 1 ? 'review.movesOne' : 'review.movesMany', { count: phase.moves })}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    ) : null}

                    {narrativeTags.length > 0 ? (
                        <div className="review-narratives" role="group" aria-label={t('review.gameSummary')}>
                            {narrativeTags.map(tag => {
                                const text = narrativeTagText(tag, t);
                                return (
                                    <span key={tag.id} className={narrativeTagToneClass(tag.tone)} title={text.title}>
                                        {text.label}
                                    </span>
                                );
                            })}
                        </div>
                    ) : null}

                    <div className="review-quality-breakdown" role="group" aria-label={t('review.breakdown')}>
                        {labelBreakdown.map((item) => (
                            <div
                                key={item.label}
                                className={`review-quality-chip ${LABEL_QUALITY_CLASS[item.label]}`}
                                data-testid={`review-label-${item.label}`}
                                aria-label={t('review.labelCount', { label: formatReviewLabel(item.label, t), count: item.count })}
                                title={describeReviewLabel(item.label, t)}
                            >
                                <span>{formatReviewLabel(item.label, t)}</span>
                                <strong>{item.count}</strong>
                            </div>
                        ))}
                        {qualityBreakdown.map((item) => {
                            const countLabel = reviewQualityCountText(item.key, item.count, t);
                            return (
                                <div
                                    key={item.key}
                                    className={`review-quality-chip ${getMoveQualityClassName(item.key)}`}
                                    data-testid={`review-quality-${item.key}`}
                                    aria-label={countLabel}
                                    title={countLabel}
                                >
                                    <span>{t(QUALITY_KEYS[item.key])}</span>
                                    <strong>{item.count}</strong>
                                </div>
                            );
                        })}
                    </div>
                    <a
                        className="chip-btn"
                        href={GRADING_DOC_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t('review.gradingTitle')}
                        style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                        data-testid="review-grading-link"
                    >
                        {t('review.grading')}
                    </a>

                    <div className="review-summary-grid">
                        {/* Counts are in the quality breakdown above; the run date sits with the engine settings. */}
                        <div
                            className="review-summary-card review-summary-card-wide"
                            data-testid="review-engine-summary"
                            aria-label={reviewEngineDetail}
                            title={reviewEngineDetail}
                        >
                            <span>{t('review.engine')}</span>
                            <strong>{reviewEngineLabel}</strong>
                            <em>{t('review.reviewedOn', {
                                // English keeps the host's date format; other languages write dates in their own.
                                date: new Date(summary.reviewedAt).toLocaleDateString(locale === 'en' ? undefined : locale, {
                                    year: 'numeric', month: 'short', day: 'numeric',
                                }),
                            })}</em>
                        </div>
                    </div>
                </>
            ) : null}

            {status === 'idle' ? (
                <div className="empty-state">
                    <p>{t('review.idle')}</p>
                </div>
            ) : null}
        </div>
    );
});

ReviewPanel.displayName = 'ReviewPanel';

function formatMomentGrade(moment: ReviewKeyMoment, t: Translate) {
    const grade = t(QUALITY_KEYS[moment.quality]);
    return moment.label ? t('review.gradeWithLabel', { grade, label: formatReviewLabel(moment.label, t) }) : grade;
}

function formatSwing(swing: number, t: Translate) {
    if (!Number.isFinite(swing)) return t('review.na');
    return t('review.lossShort', { pawns: (swing / 100).toFixed(1) });
}

function formatAccuracyPercent(accuracy: number, t: Translate): string {
    if (!Number.isFinite(accuracy)) return t('review.na');
    return `${accuracy}%`;
}

/** `formatAverageCentipawnLoss`, with its "n/a" in the reader's language. */
function formatLoss(value: number, t: Translate): string {
    return Number.isFinite(value) ? formatAverageCentipawnLoss(value) : t('review.na');
}

function formatReviewEvalScore(score: number, t: Translate, kind?: EvaluationScoreKind) {
    return formatEvaluationText(score, 2, kind) ?? t('review.na');
}

function getSidePerspectiveEval(score: number, side: ReviewSide) {
    return side === 'red' ? score : -score;
}

function formatReviewEvalScoreForSide(score: number, side: ReviewSide, t: Translate, kind?: EvaluationScoreKind) {
    return formatReviewEvalScore(getSidePerspectiveEval(score, side), t, kind);
}

function evalChangeParams(moment: ReviewKeyMoment, t: Translate) {
    return {
        side: sideName(moment.side, t),
        before: formatReviewEvalScoreForSide(moment.evalBefore, moment.side, t, moment.evalBeforeKind),
        after: formatReviewEvalScoreForSide(moment.evalAfter, moment.side, t, moment.evalAfterKind),
    };
}

function formatReviewEvalChangeLabel(moment: ReviewKeyMoment, t: Translate) {
    return t('review.evalChanged', evalChangeParams(moment, t));
}

function formatReviewEvalTitle(moment: ReviewKeyMoment, t: Translate) {
    return t('review.povTransition', evalChangeParams(moment, t));
}

function getMomentWinPercentLoss(moment: ReviewKeyMoment) {
    return isFiniteNumber(moment.winPercentLoss)
        ? Math.max(0, Math.min(100, moment.winPercentLoss))
        : getWinPercentLossForMove(moment.evalBefore, moment.evalAfter, moment.side);
}

function formatReviewChanceLoss(moment: ReviewKeyMoment) {
    return formatWinPercentLoss(getMomentWinPercentLoss(moment));
}

function formatReviewChanceLossLabel(moment: ReviewKeyMoment, t: Translate) {
    return reviewChanceDropText(getMomentWinPercentLoss(moment), moment.side, t);
}
