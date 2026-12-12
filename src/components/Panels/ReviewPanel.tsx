import { isComposingKey } from '../../utils/keyboard';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { rovingIndexForKey, rovingTabStopIndex } from '../../utils/rovingFocus';
import type { ReviewStatus } from '../../hooks/useGameReview';
import type { PhaseAccuracySummary, ReviewKeyMoment, ReviewSide, ReviewSummary } from '../../utils/review';
import { filterKeyMoments } from '../../utils/reviewArtifacts';
import type { GamePhase } from '../../utils/gamePhase';
import { type NarrativeTag, narrativeTagToneClass } from '../../utils/narrativeTags';
import {
    describeReviewEngineSummary,
    formatWinPercentLoss,
    formatWinPercentLossLabel,
    formatReviewNoteForDisplay,
    formatReviewEngineSummary,
    formatReviewQuality,
    formatReviewQualityCount,
    formatAverageCentipawnLoss,
    formatReviewProgressDetail,
    getWinPercentLossForMove,
    getMoveQualityClassName,
    isFiniteNumber,
} from '../../utils/review';
import { formatEvaluationText, type EvaluationScoreKind } from '../../utils/engineEvalReading';
import { isBestLineWorthShowing } from '../../utils/engineBestLine';
import { formatUciMove } from '../../utils/moveNotation';
import { REVIEW_MOVE_LABELS, formatReviewLabel, type ReviewMoveLabel } from '../../utils/reviewLabels';
import { describeReviewLabel, renderReviewWhy } from '../../utils/reviewText';

/** The published method: budgets, thresholds, labels and the accuracy formula. */
export const GRADING_DOC_URL = 'https://github.com/Sir-Teo/web-xiangqi/blob/main/docs/grading.md';

const LABEL_QUALITY_CLASS: Record<ReviewMoveLabel, string> = {
    'only-move': 'quality-best',
    'missed-win': 'quality-blunder',
    'slower-mate': 'quality-good',
};

type Props = {
    status: ReviewStatus;
    error?: string | null;
    progress: number;
    /** Progress in positions searched. */
    progressCompleted?: number;
    progressTotal?: number;
    summary: ReviewSummary | null;
    /** Describes the shape of the game; empty when there is nothing to say. */
    narrativeTags?: NarrativeTag[];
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
    /**
     * Formats a move of the reviewed line in the reader's notation; the caller holds the
     * tree needed for WXF/Chinese. Defaults to coordinates.
     */
    formatMoveText?: (nodeId: string, uci: string) => string;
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
    narrativeTags = [],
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
    formatMoveText = (_nodeId, uci) => formatUciMove(uci),
    formatLineText = (_nodeId, moves) => moves.map((uci) => formatUciMove(uci)).join(' '),
}: Props) {
    const reviewActionRef = useRef<HTMLButtonElement>(null);
    const reviewTitleRef = useRef<HTMLHeadingElement>(null);
    const reviewActionText = status === 'running' ? 'Cancel' : status === 'done' ? 'Re-run' : startLabel ?? (canStart ? 'Run Review' : 'Engine Loading');
    // Each name starts with the visible text, so voice control can say what it sees (WCAG 2.5.3).
    const reviewActionAriaLabel = status === 'running' ? 'Cancel running game review'
        : status === 'done'
            ? (canStart ? 'Re-run game review' : `Re-run game review unavailable: ${startTitle ?? 'not ready'}`)
            : (canStart ? undefined : `${reviewActionText}, game review unavailable: ${startTitle ?? 'not ready'}`);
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
        setMomentSideFilter('all');
        setMomentQualityFilter('all');
        setMomentPhaseFilter('all');
    }, [status, summary?.lineSignature, summary?.reviewedAt]);

    const progressPercent = Math.max(0, Math.min(100, Math.round(progress * 100)));
    const progressDetail = formatReviewProgressDetail(progressCompleted, progressTotal);
    const focusMoment = summary?.keyMoments[0] ?? null;
    const reviewEngineLabel = formatReviewEngineSummary(summary?.engine);
    const reviewEngineDetail = `Review engine: ${describeReviewEngineSummary(summary?.engine)}`;
    const averageLossLabel = isFiniteNumber(summary?.averageCentipawnLoss)
        ? `Average centipawn loss ${formatAverageCentipawnLoss(summary.averageCentipawnLoss)}`
        : '';
    const sideAccuracyBreakdown = summary ? [
        { key: 'red', label: 'Red', value: summary.redAccuracy, loss: summary.redAverageCentipawnLoss },
        { key: 'black', label: 'Black', value: summary.blackAccuracy, loss: summary.blackAverageCentipawnLoss },
    // Reject NaN, not just non-numbers.
    ].filter((item): item is { key: 'red' | 'black'; label: string; value: number; loss: number | undefined } => isFiniteNumber(item.value)) : [];
    const qualityBreakdown = summary ? [
        { key: 'best', label: 'Best', count: summary.bestCount },
        { key: 'good', label: 'Good', count: summary.goodCount },
        { key: 'inaccuracy', label: 'Inaccuracy', count: summary.inaccuracyCount },
        { key: 'mistake', label: 'Mistake', count: summary.mistakeCount },
        { key: 'blunder', label: 'Blunder', count: summary.blunderCount },
    ] as const : [];
    const labelBreakdown = REVIEW_MOVE_LABELS.flatMap((label) => {
        const count = summary?.labelCounts?.[label] ?? 0;
        return count > 0 ? [{ label, count }] : [];
    });
    /** Why a mistake was one, with the engine's move in the reader's notation; the grading note otherwise. */
    const explainMoment = (moment: ReviewKeyMoment) => moment.why
        ? renderReviewWhy(moment.why, (uci) => formatMoveText(moment.nodeId, uci))
        : formatReviewNoteForDisplay(moment.note, moment.bestMove);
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
                    <h3 ref={reviewTitleRef} tabIndex={-1}>Game Review</h3>
                    <p>Critical moments, engine alternatives, and replay jump points.</p>
                </div>
                <div className="review-panel-actions">
                    {status === 'done' && onStartDrill ? (
                        <button
                            type="button"
                            className="chip-btn chip-btn-primary"
                            onClick={onStartDrill}
                            disabled={!drillAvailable}
                            title={drillAvailable
                                ? 'Replay each key moment as a question: find a better move than the one played'
                                : 'Nothing to learn from: the review found no key moment with a better move'}
                            data-testid="learn-from-mistakes-btn"
                        >
                            Learn from mistakes
                        </button>
                    ) : null}
                    {/* Keep Run/Cancel/Re-run mounted so completion retains focus. */}
                    <button
                        type="button"
                        ref={reviewActionRef}
                        className={`chip-btn${status === 'idle' ? ' chip-btn-primary' : ''}`}
                        onClick={status === 'running' ? onCancel : onStart}
                        disabled={status !== 'running' && !canStart}
                        title={status === 'running' ? 'Cancel running game review' : startTitle}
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
                            title="Clear completed game review"
                            aria-label="Clear completed game review"
                            data-testid="clear-review-btn"
                        >
                            Clear
                        </button>
                    ) : null}
                </div>
            </div>

            {error && <p className="review-off-line" role="alert" data-testid="review-error">{error}</p>}

            {status === 'running' ? (
                <div className="review-progress-card">
                    <div className="review-progress-copy">
                        <strong>Reviewing line…</strong>
                        <span>
                            {progressPercent}% complete
                            {progressDetail ? <span className="review-progress-detail"> · {progressDetail}</span> : null}
                        </span>
                    </div>
                    <div
                        className="review-progress-track"
                        role="progressbar"
                        aria-label="Game review progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPercent}
                        aria-valuetext={progressDetail ? `${progressPercent}% complete, ${progressDetail}` : `${progressPercent}% complete`}
                    >
                        <div className="review-progress-fill" style={{ width: `${progressPercent}%` }} />
                    </div>
                    <small>Scores update when the review finishes. Cancel keeps your existing annotations.</small>
                </div>
            ) : null}

            {status === 'done' && summary ? (
                <>
                    {onReviewedLine ? null : (
                        <p className="review-off-line" data-testid="review-off-line">
                            The board has left the line this review covers. Everything below is still
                            the reviewed game's — re-run the review to score the line you are on now.
                            Saving from here keeps the moves, not the review.
                        </p>
                    )}
                    <div className="review-summary-grid">
                        <div className="review-summary-card">
                            <span title="Heuristic move quality based on engine advantage changes, not a win probability">Accuracy</span>
                            <strong>{formatAccuracyPercent(summary.accuracy)}</strong>
                        </div>
                        {isFiniteNumber(summary.averageCentipawnLoss) ? (
                            <div
                                className="review-summary-card"
                                data-testid="review-average-loss"
                                aria-label={averageLossLabel}
                                title={averageLossLabel}
                            >
                                <span>Avg loss</span>
                                <strong>{formatAverageCentipawnLoss(summary.averageCentipawnLoss)}</strong>
                            </div>
                        ) : null}
                        {sideAccuracyBreakdown.map((item) => (
                            <div
                                key={item.key}
                                className="review-summary-card"
                                data-testid={`review-${item.key}-accuracy`}
                                aria-label={`${item.label} accuracy ${formatAccuracyPercent(item.value)}${isFiniteNumber(item.loss) ? `, average centipawn loss ${formatAverageCentipawnLoss(item.loss)}` : ''}`}
                                title={`${item.label} accuracy ${formatAccuracyPercent(item.value)}${isFiniteNumber(item.loss) ? `, average centipawn loss ${formatAverageCentipawnLoss(item.loss)}` : ''}`}
                            >
                                <span>{item.label}</span>
                                <strong>{item.value}%</strong>
                                {isFiniteNumber(item.loss) ? (
                                    <em>{formatAverageCentipawnLoss(item.loss)} loss</em>
                                ) : null}
                            </div>
                        ))}
                        {/* Counts are in the quality breakdown below; the run date sits with the engine settings. */}
                        <div
                            className="review-summary-card review-summary-card-wide"
                            data-testid="review-engine-summary"
                            aria-label={reviewEngineDetail}
                            title={reviewEngineDetail}
                        >
                            <span>Engine</span>
                            <strong>{reviewEngineLabel}</strong>
                            <em>Reviewed {new Date(summary.reviewedAt).toLocaleDateString(undefined, {
                                year: 'numeric', month: 'short', day: 'numeric',
                            })}</em>
                        </div>
                    </div>

                    {phaseAccuracy.length > 1 ? (
                        <div className="review-phase-accuracy" aria-label="Accuracy by phase">
                            {phaseAccuracy.map((phase) => (
                                <button
                                    key={phase.phase}
                                    type="button"
                                    className={`review-phase-row${momentPhaseFilter === phase.phase ? ' selected' : ''}`}
                                    aria-pressed={momentPhaseFilter === phase.phase}
                                    title={momentPhaseFilter === phase.phase
                                        ? 'Show key moments from the whole game again'
                                        : `Show only key moments from the ${phase.label.toLowerCase()}`}
                                    onClick={() => setMomentPhaseFilter(
                                        momentPhaseFilter === phase.phase ? 'all' : phase.phase
                                    )}
                                >
                                    <span className="review-phase-label">{phase.label}</span>
                                    <span className="review-phase-scores">
                                        {isFiniteNumber(phase.redAccuracy) ? (
                                            <span aria-label={`Red accuracy in the ${phase.label.toLowerCase()} ${phase.redAccuracy}%`}>
                                                <i aria-hidden="true">R</i> <strong>{phase.redAccuracy}%</strong>
                                            </span>
                                        ) : null}
                                        {isFiniteNumber(phase.blackAccuracy) ? (
                                            <span aria-label={`Black accuracy in the ${phase.label.toLowerCase()} ${phase.blackAccuracy}%`}>
                                                <i aria-hidden="true">B</i> <strong>{phase.blackAccuracy}%</strong>
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className="review-phase-count">
                                        {phase.moves} {phase.moves === 1 ? 'move' : 'moves'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    ) : null}

                    {narrativeTags.length > 0 ? (
                        <div className="review-narratives" role="group" aria-label="Game summary">
                            {narrativeTags.map(tag => (
                                <span key={tag.id} className={narrativeTagToneClass(tag.tone)} title={tag.title}>
                                    {tag.label}
                                </span>
                            ))}
                        </div>
                    ) : null}

                    <div className="review-quality-breakdown" role="group" aria-label="Review quality breakdown">
                        {labelBreakdown.map((item) => (
                            <div
                                key={item.label}
                                className={`review-quality-chip ${LABEL_QUALITY_CLASS[item.label]}`}
                                data-testid={`review-label-${item.label}`}
                                aria-label={`${formatReviewLabel(item.label)}: ${item.count}`}
                                title={describeReviewLabel(item.label)}
                            >
                                <span>{formatReviewLabel(item.label)}</span>
                                <strong>{item.count}</strong>
                            </div>
                        ))}
                        {qualityBreakdown.map((item) => {
                            const countLabel = formatReviewQualityCount(item.key, item.count);
                            return (
                                <div
                                    key={item.key}
                                    className={`review-quality-chip ${getMoveQualityClassName(item.key)}`}
                                    data-testid={`review-quality-${item.key}`}
                                    aria-label={countLabel}
                                    title={countLabel}
                                >
                                    <span>{item.label}</span>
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
                        title="Budgets, thresholds, labels and the accuracy formula"
                        style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                        data-testid="review-grading-link"
                    >
                        How grading works
                    </a>

                    <div className="review-focus-card" data-testid="review-focus-card">
                        <span>Study focus</span>
                        {focusMoment ? (
                            <>
                                <strong>{formatMomentGrade(focusMoment)} at ply {focusMoment.ply}</strong>
                                <div
                                    className="review-eval-transition"
                                    data-testid="review-focus-eval"
                                    aria-label={formatReviewEvalChangeLabel(focusMoment)}
                                    title={formatReviewEvalTitle(focusMoment)}
                                >
                                    <span>{formatReviewSide(focusMoment.side)} POV</span>
                                    <strong>{formatReviewEvalScoreForSide(focusMoment.evalBefore, focusMoment.side, focusMoment.evalBeforeKind)}</strong>
                                    <em aria-hidden="true">→</em>
                                    <strong>{formatReviewEvalScoreForSide(focusMoment.evalAfter, focusMoment.side, focusMoment.evalAfterKind)}</strong>
                                </div>
                                <div
                                    className="review-chance-loss"
                                    data-testid="review-focus-chance"
                                    aria-label={formatReviewChanceLossLabel(focusMoment)}
                                    title={formatReviewChanceLossLabel(focusMoment)}
                                >
                                    <span>Chance</span>
                                    <strong>{formatReviewChanceLoss(focusMoment)}</strong>
                                </div>
                                {focusMoment.bestMove ? (
                                    <em>Try {formatMoveText(focusMoment.nodeId, focusMoment.bestMove)}</em>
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
                                <strong>Clean main line</strong>
                                <p>No critical swings found in this review.</p>
                            </>
                        )}
                    </div>

                    <div className="review-moment-header">
                        <div className="review-moment-heading">
                            <span>Key moments</span>
                            <strong data-testid="review-moment-count">{filteredKeyMoments.length}/{totalKeyMoments}</strong>
                        </div>
                        {totalKeyMoments > 0 ? (
                            <div className="review-moment-filters" role="group" aria-label="Filter review key moments">
                                <select
                                    className="review-moment-filter app-select"
                                    value={momentSideFilter}
                                    onChange={(event) => setMomentSideFilter(event.target.value as ReviewMomentSideFilter)}
                                    aria-label="Filter review moments by side"
                                    data-testid="review-moment-side-filter"
                                >
                                    <option value="all">All sides</option>
                                    <option value="red">Red</option>
                                    <option value="black">Black</option>
                                </select>
                                <select
                                    className="review-moment-filter app-select"
                                    value={momentQualityFilter}
                                    onChange={(event) => setMomentQualityFilter(event.target.value as ReviewMomentQualityFilter)}
                                    aria-label="Filter review moments by severity"
                                    data-testid="review-moment-quality-filter"
                                >
                                    <option value="all">All issues</option>
                                    <option value="blunder">Blunders</option>
                                    <option value="mistake">Mistakes</option>
                                    <option value="inaccuracy">Inaccuracies</option>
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
                                            <span>{formatMomentGrade(moment)}</span>
                                            <strong>{moment.side} · ply {moment.ply}</strong>
                                        </div>
                                        <div className="review-moment-main">
                                            <span>{formatMoveText(moment.nodeId, moment.playedMove)}</span>
                                            <strong>{formatSwing(moment.swing)}</strong>
                                        </div>
                                        <div
                                            className="review-moment-eval"
                                            data-testid={`review-moment-eval-${moment.moveIndex}`}
                                            aria-label={formatReviewEvalChangeLabel(moment)}
                                            title={formatReviewEvalTitle(moment)}
                                        >
                                            <span>{formatReviewSide(moment.side)} POV</span>
                                            <strong>{formatReviewEvalScoreForSide(moment.evalBefore, moment.side, moment.evalBeforeKind)}</strong>
                                            <em aria-hidden="true">→</em>
                                            <strong>{formatReviewEvalScoreForSide(moment.evalAfter, moment.side, moment.evalAfterKind)}</strong>
                                        </div>
                                        <div
                                            className="review-chance-loss"
                                            data-testid={`review-moment-chance-${moment.moveIndex}`}
                                            aria-label={formatReviewChanceLossLabel(moment)}
                                            title={formatReviewChanceLossLabel(moment)}
                                        >
                                            <span>Chance</span>
                                            <strong>{formatReviewChanceLoss(moment)}</strong>
                                        </div>
                                        <p>{explainMoment(moment)}</p>
                                        {moment.bestMove ? (
                                            <em>Best: {formatMoveText(moment.nodeId, moment.bestMove)}</em>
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
                                                    aria-label={`Practice position before ${formatMoveText(moment.nodeId, moment.playedMove)} against the engine`}
                                                    title="Start a new engine game from before this move"
                                                >
                                                    Practice position
                                                </button>
                                            ) : null}
                                            {moment.bestMove && onPlayBestMove ? (
                                                <button
                                                    type="button"
                                                    className="review-best-move-btn"
                                                    onClick={() => onPlayBestMove(moment.nodeId, moment.bestMove!)}
                                                    tabIndex={momentIndex === momentStopIndex ? 0 : -1}
                                                    data-testid={`review-try-best-${moment.moveIndex}`}
                                                    aria-label={`Try best ${formatMoveText(moment.nodeId, moment.bestMove)}, the engine suggestion, instead of ${formatMoveText(moment.nodeId, moment.playedMove)}`}
                                                    title="Play the engine's suggestion as a variation"
                                                >
                                                    Try best <strong>{formatMoveText(moment.nodeId, moment.bestMove)}</strong>
                                                </button>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="empty-state">
                            <p>{totalKeyMoments > 0 ? 'No moments match these filters.' : 'No critical moments in this line. That review came back clean.'}</p>
                        </div>
                    )}
                </>
            ) : null}

            {status === 'idle' ? (
                <div className="empty-state">
                    <p>Run Review analyses every move in the current line.</p>
                </div>
            ) : null}
        </div>
    );
});

ReviewPanel.displayName = 'ReviewPanel';

function formatMomentGrade(moment: ReviewKeyMoment) {
    const grade = formatReviewQuality(moment.quality);
    return moment.label ? `${grade} · ${formatReviewLabel(moment.label)}` : grade;
}

function formatSwing(swing: number) {
    if (!Number.isFinite(swing)) return 'n/a';
    return `${Math.round(swing)}cp`;
}

function formatAccuracyPercent(accuracy: number): string {
    if (!Number.isFinite(accuracy)) return 'n/a';
    return `${accuracy}%`;
}

function formatReviewEvalScore(score: number, kind?: EvaluationScoreKind) {
    return formatEvaluationText(score, 2, kind) ?? 'n/a';
}

function formatReviewSide(side: ReviewSide) {
    return side === 'red' ? 'Red' : 'Black';
}

function getSidePerspectiveEval(score: number, side: ReviewSide) {
    return side === 'red' ? score : -score;
}

function formatReviewEvalScoreForSide(score: number, side: ReviewSide, kind?: EvaluationScoreKind) {
    return formatReviewEvalScore(getSidePerspectiveEval(score, side), kind);
}

function formatReviewEvalTransition(moment: ReviewKeyMoment) {
    return `${formatReviewEvalScoreForSide(moment.evalBefore, moment.side, moment.evalBeforeKind)} → ${formatReviewEvalScoreForSide(moment.evalAfter, moment.side, moment.evalAfterKind)}`;
}

function formatReviewEvalChangeLabel(moment: ReviewKeyMoment) {
    return `${formatReviewSide(moment.side)} evaluation changed from ${formatReviewEvalScoreForSide(moment.evalBefore, moment.side, moment.evalBeforeKind)} to ${formatReviewEvalScoreForSide(moment.evalAfter, moment.side, moment.evalAfterKind)}`;
}

function formatReviewEvalTitle(moment: ReviewKeyMoment) {
    return `${formatReviewSide(moment.side)} POV: ${formatReviewEvalTransition(moment)}`;
}

function getMomentWinPercentLoss(moment: ReviewKeyMoment) {
    return isFiniteNumber(moment.winPercentLoss)
        ? Math.max(0, Math.min(100, moment.winPercentLoss))
        : getWinPercentLossForMove(moment.evalBefore, moment.evalAfter, moment.side);
}

function formatReviewChanceLoss(moment: ReviewKeyMoment) {
    return formatWinPercentLoss(getMomentWinPercentLoss(moment));
}

function formatReviewChanceLossLabel(moment: ReviewKeyMoment) {
    return formatWinPercentLossLabel(getMomentWinPercentLoss(moment), moment.side);
}
