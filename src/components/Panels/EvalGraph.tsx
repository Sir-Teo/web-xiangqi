import { isComposingKey } from '../../utils/keyboard';
import { describeAdvantage } from '../../utils/plainEval';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MoveRecord } from '../../hooks/useXiangqi';
import {
    clampWinPercentLoss,
    formatWinPercentLoss,
    getMoveQualityClassName,
    isCriticalReviewQuality,
    isFiniteNumber,
    type ReviewMoveQuality,
    moveNumberOf,
} from '../../utils/review';
import { useI18n } from '../../i18n/react';
import type { Translate } from '../../i18n/core';
import { formatEvaluationText, type EvaluationScoreKind } from '../../utils/engineEvalReading';
import { compareEvaluationScores } from '../../utils/evalReadingCompare';
import { formatUciMove } from '../../utils/moveNotation';
import { boardBeforeRecord, formatMoveInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import {
    describeAnalysisActivity,
    formatAnalysisActivity,
    isAnalysisActivityStalled,
    type AnalysisActivity,
} from '../../utils/analysisActivity';
import '../../i18n/messages/en/panels';
import { reviewNoteText } from '../../utils/reviewSummaryText';

interface EvalGraphProps {
    history: MoveRecord[];
    currentMoveIndex: number;
    currentEval: number | null;
    currentEvalKind?: EvaluationScoreKind;
    /** Red-perspective qualifier for a live score that is only a bound. */
    currentEvalBoundText?: string;
    isSearching?: boolean;
    activity?: AnalysisActivity;
    notationStyle?: XiangqiNotationStyle;
    branchCounts?: Record<number, number>;
    rootBranchCount?: number;
    loadSweepToken?: number;
    onNavigate?: (index: number) => void;
    /** Coach mode: the position in words, without swing, branches or peaks. */
    plain?: boolean;
}

// `left` is the y-axis label gutter: labels are right-aligned at `left - 8` and
// the widest (`R+10`) must fit across system UI fonts.
const PADDING = { top: 18, right: 20, bottom: 44, left: 50 } as const;
const MIN_POINT_MARKER_GAP_PX = 7;

/**
 * Ring size encodes severity so it does not rely on colour alone (same ramp as the
 * move tree's dots). Stroke width ramps in App.css: the stylesheet beats an attribute.
 */
const REVIEW_MARKER_RADIUS: Record<string, number> = {
    inaccuracy: 5,
    mistake: 5.7,
    blunder: 6.4,
};


type EvalPoint = {
    moveIndex: number;
    eval: number | null;
    evalKind?: EvaluationScoreKind;
    boundText?: string;
    ply: number;
    uci: string | null;
    /** In the reader's chosen notation style. */
    notation: string | null;
    bestMoveNotation: string | null;
    mover: 'red' | 'black' | 'start';
    branchCount: number;
    quality?: MoveRecord['quality'];
    swing?: MoveRecord['swing'];
    winPercentLoss?: MoveRecord['winPercentLoss'];
    reviewNote?: MoveRecord['reviewNote'];
    bestMove?: MoveRecord['bestMove'];
};

function getMoveRecordMover(move: MoveRecord, index: number): EvalPoint['mover'] {
    if (move.piece) {
        return move.piece === move.piece.toUpperCase() ? 'red' : 'black';
    }
    return index % 2 === 0 ? 'red' : 'black';
}

/** Rejects NaN: one NaN in `d` makes SVG drop the whole path, and it poisons the axis extent. */
const isFiniteEval = isFiniteNumber;

/** Only exact readings define peaks; keep each source point's score kind. */
function extremePoint(points: EvalPoint[], direction: 1 | -1): EvalPoint | undefined {
    let best: EvalPoint | undefined;
    for (const point of points) {
        if (point.boundText || !isFiniteEval(point.eval)) continue;
        if (!best || best.eval === null || direction * compareEvaluationScores(point.eval, best.eval, point.evalKind, best.evalKind) > 0) best = point;
    }
    return best;
}

export const EvalGraph = React.memo(function EvalGraph({
    history,
    currentMoveIndex,
    currentEval,
    currentEvalKind,
    currentEvalBoundText,
    isSearching = false,
    activity = 'idle',
    notationStyle = 'uci',
    branchCounts = {},
    rootBranchCount = 0,
    loadSweepToken = 0,
    onNavigate,
    plain = false,
}: EvalGraphProps) {
    const { t } = useI18n();
    const [hoverPointIndex, setHoverPointIndex] = useState<number | null>(null);
    const [viewportWidth, setViewportWidth] = useState(420);
    const [shortViewport, setShortViewport] = useState(false);
    const [isSweepingLoad, setIsSweepingLoad] = useState(false);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const sweepTimerRef = useRef<number | null>(null);
    const sweepFrameRef = useRef<number | null>(null);
    const touchStartRef = useRef<{ x: number; y: number } | null>(null);

    // Historical labels depend on the study, not the cursor or a live score.
    const historicalPoints = useMemo<EvalPoint[]>(() => {
        const next: EvalPoint[] = [{
            moveIndex: -1,
            eval: null,
            ply: 0,
            uci: null,
            notation: null,
            bestMoveNotation: null,
            mover: 'start',
            branchCount: rootBranchCount,
        }];
        history.forEach((move, index) => {
            const before = notationStyle === 'uci' ? null : boardBeforeRecord(move);
            next.push({
                moveIndex: index,
                eval: isFiniteEval(move.evalScore) ? move.evalScore : null,
                evalKind: move.evalScoreKind,
                ply: index + 1,
                uci: move.uci,
                notation: before ? formatMoveInStyle(before, move.uci, notationStyle) : formatUciMove(move.uci),
                bestMoveNotation: move.bestMove
                    ? (before ? formatMoveInStyle(before, move.bestMove, notationStyle) : formatUciMove(move.bestMove))
                    : null,
                mover: getMoveRecordMover(move, index),
                branchCount: branchCounts[index] ?? 0,
                quality: move.quality,
                swing: move.swing,
                winPercentLoss: move.winPercentLoss,
                reviewNote: move.reviewNote,
                bestMove: move.bestMove,
            });
        });

        return next;
    }, [history, branchCounts, rootBranchCount, notationStyle]);

    const points = useMemo<EvalPoint[]>(() => {
        const activePointIndex = Math.max(0, Math.min(historicalPoints.length - 1, currentMoveIndex + 1));
        const currentMove = currentMoveIndex >= 0 ? history[currentMoveIndex] : undefined;
        const currentPlyHasStoredEval = isFiniteEval(currentMove?.evalScore);
        // A bound can fill an unknown point, but cannot replace a stored
        // exact reading. Its qualifier belongs only to this live projection.
        const shouldProjectLiveEval = isFiniteEval(currentEval) && (isSearching || !currentPlyHasStoredEval)
            && (!currentEvalBoundText || !currentPlyHasStoredEval);
        if (!shouldProjectLiveEval) return historicalPoints;
        const point = historicalPoints[activePointIndex];
        if (point.eval === currentEval && point.evalKind === currentEvalKind && point.boundText === currentEvalBoundText) return historicalPoints;
        const next = [...historicalPoints];
        next[activePointIndex] = { ...point, eval: currentEval, evalKind: currentEvalKind, boundText: currentEvalBoundText };
        return next;
    }, [historicalPoints, history, currentMoveIndex, currentEval, currentEvalKind, currentEvalBoundText, isSearching]);

    const maxEvalClamp = 1200;
    const chartHeight = shortViewport ? 184 : 248;
    // Low floor keeps the viewBox equal to the rendered width, so the overlay
    // tooltip shares the points' coordinate space.
    const chartWidth = Math.max(200, viewportWidth);
    const plotWidth = chartWidth - PADDING.left - PADDING.right;
    const plotHeight = chartHeight - PADDING.top - PADDING.bottom;
    const pixelsPerPoint = points.length <= 1 ? plotWidth : plotWidth / (points.length - 1);

    const xFor = useCallback((pointIndex: number) => {
        if (points.length <= 1) return PADDING.left;
        return PADDING.left + (pointIndex / (points.length - 1)) * plotWidth;
    }, [points.length, plotWidth]);

    const clampToPlot = useCallback((evalScore: number) => {
        if (!isFiniteEval(evalScore)) return 0;
        return Math.max(-maxEvalClamp, Math.min(maxEvalClamp, evalScore));
    }, [maxEvalClamp]);

    const yFor = useCallback((evalScore: number | null) => {
        // The clamp alone would pass NaN through.
        const finite = isFiniteEval(evalScore) ? evalScore : 0;
        const clamped = Math.max(-maxEvalClamp, Math.min(maxEvalClamp, finite));
        return PADDING.top + ((maxEvalClamp - clamped) / (maxEvalClamp * 2)) * plotHeight;
    }, [maxEvalClamp, plotHeight]);

    const baselineY = yFor(0);

    const computedPoints = useMemo(
        () => points.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.eval) })),
        [points, xFor, yFor]
    );

    const { linePath, fillPath } = useMemo(() => {
        const line: string[] = [], fill: string[] = [];
        let firstX: number | null = null, lastX = 0;
        const closeSegment = () => {
            if (firstX !== null) fill.push(`L ${lastX.toFixed(2)} ${baselineY.toFixed(2)} L ${firstX.toFixed(2)} ${baselineY.toFixed(2)} Z`);
            firstX = null;
        };
        for (const point of computedPoints) {
            // Neither a connecting line nor shading may imply scores for the
            // unsearched positions between two genuine readings.
            if (point.eval === null) { closeSegment(); continue; }
            const part = `${firstX === null ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
            firstX ??= point.x; lastX = point.x;
            line.push(part); fill.push(part);
        }
        closeSegment();
        return { linePath: line.join(' '), fillPath: fill.join(' ') };
    }, [computedPoints, baselineY]);

    // points[0] is the start position, so a move index maps one slot to its right.
    const pointIndexForMove = (moveIndex: number) => Math.max(0, Math.min(points.length - 1, moveIndex + 1));
    const currentPointIndex = pointIndexForMove(currentMoveIndex);
    const currentPoint = points[currentPointIndex];
    const currentRedPovEval = formatRedPovEval(currentPoint?.eval ?? null, currentPoint?.evalKind, t);
    const currentPerspectiveDisplay = currentPoint?.boundText
        ? t('panels.graph.withBound', { eval: currentRedPovEval })
        : currentRedPovEval;
    // Coach mode: the sentence first, then the number; a bound says it is approximate.
    const currentAdvantage = describeAdvantage(currentPoint?.eval ?? null, currentPoint?.evalKind, t);
    const currentPlainNumber = currentPoint?.eval == null ? null : formatEval(currentPoint.eval, t, currentPoint.evalKind);
    const currentPlainDisplay = currentAdvantage
        ? currentPoint?.boundText ? t('panels.graph.approximate', { advantage: currentAdvantage }) : currentAdvantage
        : t('panels.graph.notEvaluatedYet');
    const currentValueText = currentPoint ? formatGraphValueText(currentPoint, t) : t('panels.graph.noMoves');
    const hoveredPoint = hoverPointIndex == null ? null : points[hoverPointIndex];
    const pointRenderStep = pixelsPerPoint >= MIN_POINT_MARKER_GAP_PX
        ? 1
        : Math.max(1, Math.ceil(MIN_POINT_MARKER_GAP_PX / Math.max(0.01, pixelsPerPoint)));
    const visiblePointIndexes = useMemo(() => {
        const indexes = new Set<number>([0, currentPointIndex, points.length - 1]);

        computedPoints.forEach((pt, pointIndex) => {
            const mustRender =
                pointIndex === currentPointIndex ||
                pointIndex === hoverPointIndex ||
                pointIndex % pointRenderStep === 0 ||
                pt.branchCount > 1 ||
                Boolean(pt.quality && isCriticalReviewQuality(pt.quality));
            if (mustRender) indexes.add(pointIndex);
        });

        return Array.from(indexes).sort((left, right) => left - right);
    }, [computedPoints, currentPointIndex, hoverPointIndex, pointRenderStep, points.length]);
    const xTickStep = Math.max(1, Math.ceil(64 / pixelsPerPoint));
    const xTickIndexes = useMemo(() => {
        // Reserve the endpoints, then show the current ply only when its
        // label fits. Its exact value is always available in the legend.
        const indexes = [0];
        if (points.length > 1) indexes.push(points.length - 1);
        const addIfSeparated = (index: number) => {
            // Both plies of a move share its number, so only one of them is labelled.
            if (indexes.every(other => Math.abs(index - other) >= xTickStep && Math.ceil(index / 2) !== Math.ceil(other / 2))) indexes.push(index);
        };
        addIfSeparated(currentPointIndex);
        for (let index = xTickStep; index < points.length - 1; index += xTickStep) {
            addIfSeparated(index);
        }
        return indexes.sort((left, right) => left - right);
    }, [currentPointIndex, points.length, xTickStep]);
    const highestPoint = useMemo(() => extremePoint(points, 1), [points]);
    const lowestPoint = useMemo(() => extremePoint(points, -1), [points]);
    const highestEval = highestPoint?.eval ?? null;
    const lowestEval = lowestPoint?.eval ?? null;
    const highestKind = highestPoint?.evalKind;
    const lowestKind = lowestPoint?.evalKind;
    const currentBranchCount = currentPoint?.branchCount ?? 0;
    // A distance, not an evaluation (so never mate notation), measured over the
    // clamped extremes so it matches what the plot shows.
    const swing = highestEval === null || lowestEval === null ? null : clampToPlot(highestEval) - clampToPlot(lowestEval);
    const shouldCompressBadges = pixelsPerPoint < 26;

    const nearestPointForClientX = useCallback((clientX: number, element: SVGSVGElement) => {
        if (computedPoints.length === 0) return 0;
        const rect = element.getBoundingClientRect();
        const scaleX = chartWidth / rect.width;
        const x = (clientX - rect.left) * scaleX;
        // computedPoints are ordered by ascending x.
        let lo = 0;
        let hi = computedPoints.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (computedPoints[mid].x < x) lo = mid + 1;
            else hi = mid;
        }
        if (lo > 0 && Math.abs(computedPoints[lo - 1].x - x) <= Math.abs(computedPoints[lo].x - x)) {
            return lo - 1;
        }
        return lo;
    }, [computedPoints, chartWidth]);

    // On short viewports shrink the chart so the opening book below stays above the fold.
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const mq = window.matchMedia('(max-height: 820px)');
        const apply = () => setShortViewport(mq.matches);
        apply();
        mq.addEventListener('change', apply);
        return () => mq.removeEventListener('change', apply);
    }, []);
    const nearestPointForEvent = useCallback((event: React.MouseEvent<SVGSVGElement>) => (
        nearestPointForClientX(event.clientX, event.currentTarget)
    ), [nearestPointForClientX]);

    useEffect(() => {
        const element = viewportRef.current;
        if (!element) return;

        const updateWidth = () => {
            setViewportWidth(Math.max(200, Math.floor(element.clientWidth)));
        };

        updateWidth();

        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateWidth);
            return () => window.removeEventListener('resize', updateWidth);
        }

        const observer = new ResizeObserver(() => updateWidth());
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (loadSweepToken <= 0 || points.length <= 1 || typeof window === 'undefined') {
            return;
        }

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setIsSweepingLoad(false);
            return;
        }

        if (sweepTimerRef.current != null) {
            window.clearTimeout(sweepTimerRef.current);
        }
        if (sweepFrameRef.current != null) {
            window.cancelAnimationFrame(sweepFrameRef.current);
        }

        setIsSweepingLoad(false);
        sweepFrameRef.current = window.requestAnimationFrame(() => {
            setIsSweepingLoad(true);
            sweepTimerRef.current = window.setTimeout(() => {
                setIsSweepingLoad(false);
                sweepTimerRef.current = null;
            }, 650);
        });

        return () => {
            if (sweepTimerRef.current != null) {
                window.clearTimeout(sweepTimerRef.current);
                sweepTimerRef.current = null;
            }
            if (sweepFrameRef.current != null) {
                window.cancelAnimationFrame(sweepFrameRef.current);
                sweepFrameRef.current = null;
            }
        };
    }, [loadSweepToken, points.length]);

    const onChartClick = (event: React.MouseEvent<SVGSVGElement>) => {
        if (!onNavigate || points.length === 0) return;
        const nearest = nearestPointForEvent(event);
        onNavigate(points[nearest].moveIndex);
    };

    const onChartKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
        if (!onNavigate) return;

        if (event.key === 'Enter' || event.key === ' ') {
            if (hoverPointIndex != null) {
                event.preventDefault();
                onNavigate(points[hoverPointIndex].moveIndex);
            }
            return;
        }

        let targetIndex: number | null = null;
        switch (event.key) {
            case 'ArrowLeft':
            case 'ArrowDown':
            case 'PageUp':
                targetIndex = Math.max(-1, currentMoveIndex - 1);
                break;
            case 'ArrowRight':
            case 'ArrowUp':
            case 'PageDown':
                targetIndex = Math.min(history.length - 1, currentMoveIndex + 1);
                break;
            case 'Home':
                targetIndex = -1;
                break;
            case 'End':
                targetIndex = history.length - 1;
                break;
            default:
                break;
        }

        if (targetIndex == null) return;
        event.preventDefault();
        event.stopPropagation();
        setHoverPointIndex(pointIndexForMove(targetIndex));
        onNavigate(targetIndex);
    };

    const onTouchStart = (event: React.TouchEvent<SVGSVGElement>) => {
        const touch = event.touches[0];
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        setHoverPointIndex(nearestPointForClientX(touch.clientX, event.currentTarget));
    };

    const onTouchEnd = (event: React.TouchEvent<SVGSVGElement>) => {
        if (!onNavigate || !touchStartRef.current) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - touchStartRef.current.x;
        const dy = Math.abs(touch.clientY - touchStartRef.current.y);
        touchStartRef.current = null;
        if (Math.abs(dx) < 30 || dy > 60) return;
        setHoverPointIndex(null);
        const delta = dx < 0 ? 1 : -1;
        const target = Math.max(-1, Math.min(history.length - 1, currentMoveIndex + delta));
        onNavigate(target);
    };

    const tooltipRef = useRef<HTMLDivElement>(null);
    const [tooltipSize, setTooltipSize] = useState({ width: 150, height: 52 });
    const tooltipPoint = hoveredPoint;
    // Boolean dep: the measuring effect re-runs only when the tooltip mounts or unmounts.
    const tooltipVisible = tooltipPoint != null;
    const tooltipIndex = hoverPointIndex ?? currentPointIndex;
    const tooltipBranchCount = tooltipPoint?.branchCount ?? 0;
    const tooltipQualityClass = tooltipPoint?.quality ? getMoveQualityClassName(tooltipPoint.quality) : '';

    // Clamp against the measured box (review notes make it tall) and flip it
    // below the point when it will not fit above.
    const anchorX = computedPoints[tooltipIndex]?.x ?? xFor(tooltipIndex);
    const anchorY = computedPoints[tooltipIndex]?.y ?? yFor(tooltipPoint?.eval ?? 0);
    const halfTooltipWidth = tooltipSize.width / 2;
    // Right edge of the y-axis labels; the tooltip must stay clear of them.
    const gutterRight = PADDING.left - 8;
    const minTooltipX = gutterRight + halfTooltipWidth;
    const maxTooltipX = chartWidth - halfTooltipWidth - 4;
    // Too wide for the track: pin to the gutter rather than centring over the labels.
    const tooltipX = minTooltipX <= maxTooltipX
        ? Math.min(Math.max(anchorX, minTooltipX), maxTooltipX)
        : minTooltipX;
    const tooltipBelow = anchorY - tooltipSize.height - 14 < 4;
    const tooltipY = tooltipBelow
        ? Math.min(anchorY + 14, Math.max(4, chartHeight - tooltipSize.height - 4))
        : Math.max(tooltipSize.height + 4, anchorY - 14);

    // Measure once before first paint when the tooltip appears, then let a
    // ResizeObserver report changes: streaming evals rebuild the point several
    // times a second, and re-measuring on each forced a layout.
    useLayoutEffect(() => {
        const element = tooltipRef.current;
        if (!element) return;

        const measure = () => {
            const { width, height } = element.getBoundingClientRect();
            setTooltipSize(previous => (
                Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
                    ? previous
                    : { width, height }
            ));
        };

        measure();

        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [tooltipVisible]);

    const stalled = isAnalysisActivityStalled(activity);
    // A backgrounded tab pauses search; say so, since nothing else on screen shows it.
    const stateCard = (
        <div
            className={`graph-summary-card${stalled ? ' graph-summary-card-stalled' : ''}`}
            title={describeAnalysisActivity(activity, t)}
        >
            <span>{t('panels.graph.state')}</span>
            <strong>{formatAnalysisActivity(activity, t)}</strong>
            {stalled ? (
                <em className="graph-summary-hint">{t('panels.graph.tabInBackground')}</em>
            ) : null}
        </div>
    );
    return (
        <div className="graph-wrap">
            {/* Coach keeps the graph first: its State and Position cards fold under it, except a stall. */}
            {plain && stalled ? <div className="graph-summary graph-summary-plain">{stateCard}</div> : null}
            {plain ? null : (
                <div className="graph-summary">
                    {stateCard}
                    <div className="graph-summary-card">
                        <span>{t('panels.graph.current')}</span>
                        <strong title={currentPoint?.boundText}>{currentPerspectiveDisplay}</strong>
                    </div>
                    <div className="graph-summary-card">
                        <span>{t('panels.graph.swing')}</span>
                        <strong>{formatEval(swing, t, 'cp')}</strong>
                    </div>
                    <div className="graph-summary-card">
                        <span>{t('panels.graph.branches')}</span>
                        {/* Continuations leaving the current move, not whether it is the main line. */}
                        <strong>{currentBranchCount > 1 ? t('panels.graph.branchLines', { count: currentBranchCount }) : t('panels.graph.none')}</strong>
                    </div>
                </div>
            )}
            <div className="graph-scroll" ref={viewportRef}>
                <div className="graph-scroll-inner">
                    <div className={`graph-svg-stage ${isSweepingLoad ? 'graph-svg-stage-sweeping' : ''}`}>
                        <p id="evaluation-graph-instructions" className="sr-only">
                            {t('panels.graph.instructions')}
                        </p>
                        <svg
                            className="winrate-graph"
                            width={chartWidth}
                            height={chartHeight}
                            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                            onClick={onChartClick}
                            onMouseMove={(event) => setHoverPointIndex(nearestPointForEvent(event))}
                            onMouseLeave={() => setHoverPointIndex(null)}
                            onFocus={() => setHoverPointIndex(currentPointIndex)}
                            onBlur={() => setHoverPointIndex(null)}
                            onKeyDown={onChartKeyDown}
                            onTouchStart={onTouchStart}
                            onTouchEnd={onTouchEnd}
                            onTouchCancel={() => setHoverPointIndex(null)}
                            style={{ cursor: onNavigate ? 'pointer' : 'default' }}
                            aria-label={t('panels.graph.navigatorLabel')}
                            aria-describedby="evaluation-graph-instructions"
                            role="slider"
                            aria-orientation="horizontal"
                            aria-valuemin={0}
                            aria-valuemax={Math.max(0, points.length - 1)}
                            aria-valuenow={currentPointIndex}
                            aria-valuetext={currentValueText}
                            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown PageUp PageDown Home End Enter Space"
                            data-rendered-points={visiblePointIndexes.length}
                            data-total-points={points.length}
                            tabIndex={0}
                        >
                            <defs>
                                <linearGradient id="graph-gradient" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="rgba(16, 185, 129, 0.35)" />
                                    <stop offset="100%" stopColor="rgba(16, 185, 129, 0.03)" />
                                </linearGradient>
                            </defs>
                            <g aria-hidden="true" focusable="false">
                                <rect
                                    className="graph-zone graph-zone-positive"
                                    x={PADDING.left}
                                    y={PADDING.top}
                                    width={plotWidth}
                                    height={baselineY - PADDING.top}
                                />
                                <rect
                                    className="graph-zone graph-zone-negative"
                                    x={PADDING.left}
                                    y={baselineY}
                                    width={plotWidth}
                                    height={chartHeight - PADDING.bottom - baselineY}
                                />
                                {[1000, 500, 0, -500, -1000].map((score) => {
                                    const y = yFor(score);
                                    return (
                                        <g key={`grid-${score}`}>
                                            <line
                                                className={`graph-grid-line ${score === 0 ? 'graph-grid-line-zero' : ''}`}
                                                x1={PADDING.left}
                                                x2={chartWidth - PADDING.right}
                                                y1={y}
                                                y2={y}
                                            />
                                            <text className="graph-grid-text" x={PADDING.left - 8} y={y + 4} textAnchor="end">
                                                {score === 0 ? '=' : score > 0 ? t('panels.graph.axisRed', { n: score / 100 }) : t('panels.graph.axisBlack', { n: Math.abs(score) / 100 })}
                                            </text>
                                        </g>
                                    );
                                })}
                                {xTickIndexes.map((pointIndex) => {
                                    const pt = computedPoints[pointIndex];
                                    return (
                                        <g key={`tick-${pointIndex}`}>
                                            <line
                                                className="graph-axis-tick"
                                                x1={pt.x}
                                                x2={pt.x}
                                                y1={chartHeight - PADDING.bottom}
                                                y2={chartHeight - PADDING.bottom + 6}
                                            />
                                            <text className="graph-axis-text" x={pt.x} y={chartHeight - PADDING.bottom + 18} textAnchor="middle">
                                                {pt.moveIndex === -1 ? t('panels.graph.start') : pointMove(pt)}
                                            </text>
                                        </g>
                                    );
                                })}
                                <path className="graph-area" d={fillPath} fill="url(#graph-gradient)" />
                                <path className="graph-line" d={linePath} />
                                <line
                                    x1={computedPoints[currentPointIndex]?.x ?? 0}
                                    x2={computedPoints[currentPointIndex]?.x ?? 0}
                                    y1={PADDING.top}
                                    y2={chartHeight - PADDING.bottom}
                                    className="graph-current-line"
                                    strokeWidth="1.5"
                                    strokeDasharray="4 4"
                                />
                                {hoverPointIndex != null ? (
                                    <line
                                        x1={computedPoints[hoverPointIndex]?.x ?? 0}
                                        x2={computedPoints[hoverPointIndex]?.x ?? 0}
                                        y1={PADDING.top}
                                        y2={chartHeight - PADDING.bottom}
                                        className="graph-hover-line"
                                        strokeWidth="1"
                                        strokeDasharray="3 4"
                                    />
                                ) : null}
                                {visiblePointIndexes.map((pointIndex) => {
                                    const pt = computedPoints[pointIndex];
                                    return (
                                        <g key={`point-${pointIndex}-${pt.ply}`}>
                                            {pt.quality && isCriticalReviewQuality(pt.quality) ? (
                                                <circle
                                                    className={`graph-review-marker ${getMoveQualityClassName(pt.quality)}`}
                                                    cx={pt.x}
                                                    cy={pt.y}
                                                    r={REVIEW_MARKER_RADIUS[pt.quality] ?? 6.4}
                                                />
                                            ) : null}
                                            <circle
                                                className={`graph-point ${pt.eval === null ? 'graph-point-unknown' : ''} ${pt.boundText ? 'graph-point-bound' : ''} ${pointIndex === currentPointIndex ? 'graph-point-active' : ''} ${pointIndex === hoverPointIndex ? 'graph-point-hover' : ''}`}
                                                cx={pt.x}
                                                cy={pt.y}
                                                r={pointIndex === currentPointIndex ? 4.4 : pointIndex === hoverPointIndex ? 4 : 2.9}
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    onNavigate?.(pt.moveIndex);
                                                }}
                                            />
                                            {pt.branchCount > 1 && (!shouldCompressBadges || pointIndex === currentPointIndex || pointIndex === hoverPointIndex) ? (
                                                <g
                                                    className="graph-branch-badge"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        onNavigate?.(pt.moveIndex);
                                                    }}
                                                >
                                                    <rect
                                                        x={pt.x + 6}
                                                        y={pt.y - 19}
                                                        width={18}
                                                        height={12}
                                                        rx={6}
                                                    />
                                                    <text
                                                        x={pt.x + 15}
                                                        y={pt.y - 10}
                                                        textAnchor="middle"
                                                    >
                                                        {pt.branchCount}
                                                    </text>
                                                </g>
                                            ) : null}
                                        </g>
                                    );
                                })}
                            </g>
                        </svg>
                        {isSweepingLoad ? <div className="graph-load-sweep-overlay" aria-hidden="true" data-testid="graph-load-sweep" /> : null}
                    </div>
                    {tooltipPoint ? (
                        <div
                            ref={tooltipRef}
                            className={`graph-tooltip${tooltipBelow ? ' graph-tooltip-below' : ''}`}
                            style={{
                                left: `${tooltipX}px`,
                                top: `${tooltipY}px`,
                            }}
                        >
                            <strong>{formatPointLabel(tooltipPoint, t)}</strong>
                            <span>{formatRedPovEval(tooltipPoint.eval, tooltipPoint.evalKind, t)}</span>
                            {tooltipPoint.boundText && <em>{tooltipPoint.boundText}</em>}
                            {tooltipPoint?.quality ? (
                                <em className={`graph-tooltip-quality ${tooltipQualityClass}`}>
                                    {formatQuality(tooltipPoint.quality, t)}
                                    {typeof tooltipPoint.swing === 'number' ? ` · −${(tooltipPoint.swing / 100).toFixed(1)}` : ''}
                                </em>
                            ) : null}
                            {typeof tooltipPoint?.winPercentLoss === 'number' && tooltipPoint.mover !== 'start' ? (
                                <em
                                    className="graph-tooltip-chance"
                                    aria-label={formatChanceDrop(tooltipPoint.winPercentLoss, tooltipPoint.mover, t)}
                                >
                                    {t('panels.graph.chance', { loss: formatWinPercentLoss(tooltipPoint.winPercentLoss) })}
                                </em>
                            ) : null}
                            {tooltipPoint?.reviewNote ? (
                                <span>{reviewNoteText(tooltipPoint.reviewNote, tooltipPoint.bestMove, t)}</span>
                            ) : null}
                            {tooltipPoint?.bestMove && tooltipPoint.bestMove !== tooltipPoint.uci ? (
                                <em>{t('panels.graph.engineMove', { move: tooltipPoint.bestMoveNotation ?? formatUciMove(tooltipPoint.bestMove) })}</em>
                            ) : null}
                            {tooltipBranchCount > 1 ? <em>{t('panels.graph.branchCount', { count: tooltipBranchCount })}</em> : null}
                        </div>
                    ) : null}
                </div>
            </div>
            <div className="graph-legend">
                <span data-testid="graph-current-point">{currentPoint?.moveIndex === -1 ? t('panels.graph.startPosition') : t('panels.graph.pointPly', { point: formatPointLabel(currentPoint, t), move: pointMove(currentPoint) })}</span>
                <strong title={currentPoint?.boundText} data-empty={currentPoint?.eval == null || undefined}>{plain ? currentPlainNumber ?? t('panels.graph.notEvaluated') : currentPerspectiveDisplay}</strong>
            </div>
            {plain ? (
                <details className="graph-summary-disclosure" data-testid="graph-summary-disclosure">
                    <summary>{t('panels.graph.summaryDisclosure')}</summary>
                    <div className="graph-summary graph-summary-plain">
                        {stalled ? null : stateCard}
                        <div className="graph-summary-card" data-testid="graph-plain-position">
                            <span>{t('panels.graph.position')}</span>
                            <strong title={currentPoint?.boundText ?? currentPerspectiveDisplay}>{currentPlainDisplay}</strong>
                            {currentPlainNumber && currentAdvantage ? <em className="graph-summary-number">{currentPlainNumber}</em> : null}
                        </div>
                    </div>
                </details>
            ) : (
                <div className="graph-extrema">
                    <span>{t('panels.graph.peakRed', { eval: formatEval(highestEval, t, highestKind) })}</span>
                    <span>{t('panels.graph.peakBlack', { eval: formatEval(lowestEval === null ? null : -lowestEval, t, lowestKind) })}</span>
                </div>
            )}
            {currentPoint?.boundText && !plain && <p className="graph-bound-note" data-testid="graph-bound-note">{t('panels.graph.boundNote')}</p>}
        </div>
    );
});

EvalGraph.displayName = 'EvalGraph';

function formatEval(score: number | null, t: Translate, kind?: EvaluationScoreKind): string {
    return score === null ? t('panels.graph.na') : formatEvaluationText(score, 2, kind) ?? t('panels.graph.na');
}

function formatRedPovEval(score: number | null, kind: EvaluationScoreKind | undefined, t: Translate): string {
    return score === null ? t('panels.graph.notEvaluated') : t('panels.graph.redPov', { eval: formatEval(score, t, kind) });
}

function formatQuality(quality: ReviewMoveQuality, t: Translate): string {
    return t(`quality.${quality}`);
}

/** The mover's lost share of the advantage indicator, in percentage points. */
function formatChanceDrop(loss: number, mover: 'red' | 'black', t: Translate): string {
    const normalized = clampWinPercentLoss(loss);
    const precision = normalized < 10 ? 1 : 0;
    return t('panels.graph.chanceDrop', {
        side: t(mover === 'red' ? 'side.red' : 'side.black'),
        points: Number(normalized.toFixed(precision)),
    });
}

/** The move number, counting a move of each side as one, as the move list does. */
function pointMove(point: EvalPoint): number {
    return point.mover === 'start' ? 0 : moveNumberOf(point.ply, point.mover);
}

function formatPointLabel(point: EvalPoint, t: Translate): string {
    if (point.moveIndex === -1) return t('panels.graph.start');
    const side = t(point.mover === 'red' ? 'side.red' : 'side.black');
    const move = point.notation ?? (point.uci ? formatUciMove(point.uci) : '');
    return t('panels.graph.pointLabel', { side, move }).trim();
}

function formatGraphValueText(point: EvalPoint, t: Translate): string {
    const parts = [
        point.moveIndex === -1 ? t('panels.graph.startPositionLower') : t('panels.graph.pointPlyValue', { point: formatPointLabel(point, t), move: pointMove(point) }),
        point.eval === null ? t('panels.graph.notEvaluated') : t('panels.graph.redPovEvaluation', { eval: formatEval(point.eval, t, point.evalKind) }),
        point.boundText ?? '',
        point.quality ? formatQuality(point.quality, t) : '',
        typeof point.winPercentLoss === 'number' && point.mover !== 'start'
            ? formatChanceDrop(point.winPercentLoss, point.mover, t)
            : '',
        point.bestMove && point.bestMove !== point.uci
            ? t('panels.graph.engineSuggests', { move: point.bestMoveNotation ?? formatUciMove(point.bestMove) })
            : '',
        point.branchCount > 1 ? t('panels.graph.branchCount', { count: point.branchCount }) : '',
    ].filter(Boolean);
    return parts.join(t('panels.graph.valueSeparator'));
}
