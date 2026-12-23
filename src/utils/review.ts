import type { EvaluationScoreKind } from './engineEvalReading';
import { GAME_PHASES, type GamePhase, getMovePhaseForRecord } from './gamePhase';
import { MIN_WEIGHT, aggregateAccuracy, volatilityWeights } from './accuracyAggregate';
import type { BoardState } from './xiangqi';
import type { ReviewMoveLabel } from './reviewLabels';
import type { ReviewWhy } from './reviewWhy';

export const REVIEW_THRESHOLDS = {
    best: 40,
    good: 90,
    inaccuracy: 180,
    mistake: 320,
} as const;
export const REVIEW_WIN_PERCENT_LOSS_THRESHOLDS = {
    best: 2,
    good: 5,
    inaccuracy: 20,
    mistake: 30,
} as const;
export const REVIEW_DECISIVE_ADVANTAGE_CP = 600;

export type ReviewMoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type ReviewCriticalQuality = Extract<ReviewMoveQuality, 'inaccuracy' | 'mistake' | 'blunder'>;
export type ReviewSide = 'red' | 'black';
export type ReviewEngineTier = 'low' | 'mid' | 'high';

export interface ReviewRecordLike {
    uci: string;
    piece?: string;
    ply: number;
    evalScore?: number;
    evalScoreKind?: EvaluationScoreKind;
    bestMove?: string;
    /** The engine's line from the parent position; see `utils/engineBestLine`. */
    bestLine?: string[];
    /** The board after the move, for reading the reply line's captures. */
    board?: BoardState;
}

export interface ReviewTreeNodeLike {
    parentId: string | null;
    record?: ReviewRecordLike;
}

export interface ReviewKeyMoment {
    nodeId: string;
    moveIndex: number;
    jumpTarget: number;
    ply: number;
    side: ReviewSide;
    quality: ReviewCriticalQuality;
    swing: number;
    winPercentLoss?: number;
    evalBefore: number;
    evalBeforeKind?: EvaluationScoreKind;
    evalAfter: number;
    evalAfterKind?: EvaluationScoreKind;
    bestMove?: string;
    /** What the engine would have played on, starting with `bestMove`. */
    bestLine?: string[];
    playedMove: string;
    note: string;
    label?: ReviewMoveLabel;
    /** Why a mistake or blunder was one; see `utils/reviewWhy`. */
    why?: ReviewWhy;
}

export interface ReviewEngineSummary {
    tier: ReviewEngineTier;
    baseDepth: number;
    /** For a reproducible review, the safety cap rather than a time budget. */
    baseMoveTimeMs: number;
    revisitDepth?: number;
    revisitMoveTimeMs?: number;
    /** One thread and a cleared table per position at a fixed depth: the same grades on any device. */
    reproducible?: boolean;
    threads?: number;
    hashMB?: number;
    /** Positions the safety cap stopped short of the depth; their readings depend on the device. */
    cappedPositions?: number;
}

export interface ReviewSummary {
    totalMoves: number;
    accuracy: number;
    averageCentipawnLoss?: number;
    redAccuracy?: number;
    blackAccuracy?: number;
    redAverageCentipawnLoss?: number;
    blackAverageCentipawnLoss?: number;
    bestCount: number;
    goodCount: number;
    inaccuracyCount: number;
    mistakeCount: number;
    blunderCount: number;
    reviewedAt: number;
    lineSignature: string;
    engine?: ReviewEngineSummary;
    keyMoments: ReviewKeyMoment[];
    /**
     * The reading before the first graded move (the root's, when every move was graded). It
     * seeds the winning-chances series, so accuracy rebuilt from saved annotations matches.
     */
    rootEval?: number;
    labelCounts?: Partial<Record<ReviewMoveLabel, number>>;
}

export interface ReviewAnnotation {
    nodeId: string;
    moveIndex: number;
    evalScore: number;
    evalScoreKind?: EvaluationScoreKind;
    bestMove?: string;
    bestLine?: string[];
    quality: ReviewMoveQuality;
    swing: number;
    winPercentLoss?: number;
    reviewNote: string;
    reviewLabel?: ReviewMoveLabel;
}

export interface SavedReviewAnnotation {
    moveIndex: number;
    evalScore?: number;
    evalScoreKind?: EvaluationScoreKind;
    bestMove?: string;
    bestLine?: string[];
    quality?: ReviewMoveQuality;
    swing?: number;
    winPercentLoss?: number;
    reviewNote?: string;
    reviewLabel?: ReviewMoveLabel;
}

export interface SavedReviewSnapshot {
    summary: ReviewSummary;
    annotations: SavedReviewAnnotation[];
}

export type EvalOverrides = Map<string, number> | Record<string, number> | null | undefined;
const REVIEW_QUALITY_PRIORITY: Record<ReviewMoveQuality, number> = {
    best: 0,
    good: 1,
    inaccuracy: 2,
    mistake: 3,
    blunder: 4,
};
const WIN_PERCENT_EVAL_SLOPE = 0.00368208;
const WIN_PERCENT_EVAL_LIMIT = 3000;
const MOVE_ACCURACY_SCALE = 103.1668;
const MOVE_ACCURACY_DECAY = 0.04354;
const MOVE_ACCURACY_OFFSET = 3.1669;

export function getEvalOverride(nodeId: string, evalOverrides: EvalOverrides) {
    if (!evalOverrides) return undefined;
    if (evalOverrides instanceof Map) {
        return evalOverrides.get(nodeId);
    }
    return evalOverrides[nodeId];
}

export function classifyMoveQuality(delta: number): ReviewMoveQuality {
    if (delta <= REVIEW_THRESHOLDS.best) return 'best';
    if (delta <= REVIEW_THRESHOLDS.good) return 'good';
    if (delta <= REVIEW_THRESHOLDS.inaccuracy) return 'inaccuracy';
    if (delta <= REVIEW_THRESHOLDS.mistake) return 'mistake';
    return 'blunder';
}

export function classifyWinPercentLoss(loss: number): ReviewMoveQuality {
    if (loss <= REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.best) return 'best';
    if (loss <= REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.good) return 'good';
    if (loss <= REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.inaccuracy) return 'inaccuracy';
    if (loss <= REVIEW_WIN_PERCENT_LOSS_THRESHOLDS.mistake) return 'mistake';
    return 'blunder';
}

export function getEvalForReviewSide(evalScore: number, side: ReviewSide): number {
    return side === 'red' ? evalScore : -evalScore;
}

export function hasDecisiveAdvantageAfterMove(evalAfter: number, side: ReviewSide): boolean {
    return getEvalForReviewSide(evalAfter, side) >= REVIEW_DECISIVE_ADVANTAGE_CP;
}

export function getWinningChancePercent(evalScore: number, side: ReviewSide): number {
    const sideEval = getEvalForReviewSide(evalScore, side);
    const boundedEval = Math.max(-WIN_PERCENT_EVAL_LIMIT, Math.min(WIN_PERCENT_EVAL_LIMIT, sideEval));
    return 100 / (1 + Math.exp(-WIN_PERCENT_EVAL_SLOPE * boundedEval));
}

export function getWinPercentLossForMove(evalBefore: number, evalAfter: number, side: ReviewSide): number {
    const loss = getWinningChancePercent(evalBefore, side) - getWinningChancePercent(evalAfter, side);
    return Math.max(0, loss);
}

/** `Number.isFinite` that also narrows the type. */
export function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

export function clampWinPercentLoss(loss: number): number {
    if (!Number.isFinite(loss)) return 0;
    return Math.max(0, Math.min(100, loss));
}

export function formatWinPercentLoss(loss: number): string {
    const normalized = clampWinPercentLoss(loss);
    if (normalized < 0.05) return '0%';
    const precision = normalized < 10 ? 1 : 0;
    return `-${Number(normalized.toFixed(precision))}%`;
}

export function formatWinPercentLossLabel(loss: number, side: ReviewSide): string {
    const normalized = clampWinPercentLoss(loss);
    const precision = normalized < 10 ? 1 : 0;
    const formattedLoss = `${Number(normalized.toFixed(precision))} percentage points`;
    return `${side === 'red' ? 'Red' : 'Black'} advantage indicator dropped by ${formattedLoss}`;
}

export function getMoveAccuracyForWinPercentLoss(loss: number): number {
    const normalized = clampWinPercentLoss(loss);
    const accuracy = MOVE_ACCURACY_SCALE * Math.exp(-MOVE_ACCURACY_DECAY * normalized) - MOVE_ACCURACY_OFFSET;
    return Math.max(0, Math.min(100, accuracy));
}

function getLessSevereReviewQuality(left: ReviewMoveQuality, right: ReviewMoveQuality): ReviewMoveQuality {
    return REVIEW_QUALITY_PRIORITY[left] <= REVIEW_QUALITY_PRIORITY[right] ? left : right;
}

export function classifyMoveQualityForEval(
    delta: number,
    evalBefore: number,
    evalAfter: number,
    side: ReviewSide
): ReviewMoveQuality {
    const rawQuality = classifyMoveQuality(delta);
    if (!Number.isFinite(evalBefore) || !Number.isFinite(evalAfter)) return rawQuality;
    const practicalLoss = getWinPercentLossForMove(evalBefore, evalAfter, side);
    return getLessSevereReviewQuality(classifyWinPercentLoss(practicalLoss), rawQuality);
}

export function getReviewSideForRecord(record: ReviewRecordLike, moveIndex: number): ReviewSide {
    if (record.piece) {
        return record.piece === record.piece.toUpperCase() ? 'red' : 'black';
    }
    if (Number.isFinite(record.ply)) {
        return record.ply % 2 === 1 ? 'red' : 'black';
    }
    return moveIndex % 2 === 0 ? 'red' : 'black';
}

/**
 * Caps reported loss so a mate sentinel score doesn't dominate averages (as Lichess does). The raw
 * swing is left unbounded.
 */
export const MAX_REPORTED_CENTIPAWN_LOSS = 1000;

export function reportedCentipawnLoss(swing: number): number {
    if (!Number.isFinite(swing)) return 0;
    return Math.min(MAX_REPORTED_CENTIPAWN_LOSS, Math.max(0, swing));
}

export function getEvalLossForMove(evalBefore: number, evalAfter: number, side: ReviewSide): number {
    const loss = side === 'red'
        ? evalBefore - evalAfter
        : evalAfter - evalBefore;
    return Math.max(0, loss);
}

export function getMoveQualityClassName(quality?: ReviewMoveQuality): string {
    return quality ? `quality-${quality}` : 'quality-pending';
}

/** "an inaccuracy", "a mistake": a letter test is enough for this closed set of words. */
export function formatReviewQualityWithArticle(quality: ReviewMoveQuality): string {
    const word = formatReviewQuality(quality).toLowerCase();
    return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
}

export function formatReviewQuality(quality: ReviewMoveQuality): string {
    switch (quality) {
        case 'best':
            return 'Best';
        case 'good':
            return 'Good';
        case 'inaccuracy':
            return 'Inaccuracy';
        case 'mistake':
            return 'Mistake';
        case 'blunder':
            return 'Blunder';
    }
}

export function formatReviewCount(count: number, singular: string, plural = `${singular}s`): string {
    const normalized = Math.max(0, Math.trunc(count));
    return `${normalized} ${normalized === 1 ? singular : plural}`;
}

export function formatReviewQualityCount(quality: ReviewMoveQuality, count: number): string {
    switch (quality) {
        case 'best':
            return formatReviewCount(count, 'best move');
        case 'good':
            return formatReviewCount(count, 'good move');
        case 'inaccuracy':
            return formatReviewCount(count, 'inaccuracy', 'inaccuracies');
        case 'mistake':
            return formatReviewCount(count, 'mistake');
        case 'blunder':
            return formatReviewCount(count, 'blunder');
    }
}

/** The full-move number of a half-move, also when Black moves first. */
export function moveNumberOf(ply: number, side: ReviewSide): number {
    const redFirst = (side === 'red') === (ply % 2 === 1);
    return side === 'red' && !redFirst ? ply / 2 + 1 : Math.ceil(ply / 2);
}

export function formatAverageCentipawnLoss(value: number): string {
    if (!Number.isFinite(value)) return 'n/a';
    return (Math.max(0, value) / 100).toFixed(2);
}

export function formatReviewEngineMoveTime(moveTimeMs: number): string {
    if (!Number.isFinite(moveTimeMs) || moveTimeMs <= 0) return 'unknown time';
    if (moveTimeMs < 1000) return `${Math.trunc(moveTimeMs)}ms`;
    const seconds = moveTimeMs / 1000;
    return `${Number(seconds.toFixed(Number.isInteger(seconds) ? 0 : 1))}s`;
}

function formatCappedPositions(count: number | undefined): string {
    return count ? `${count} ${count === 1 ? 'position' : 'positions'}` : '';
}

export function formatReviewEngineSummary(engine?: ReviewEngineSummary): string {
    if (!engine) return 'Previous review';
    if (engine.reproducible) {
        const threads = engine.threads ?? 1;
        const capped = engine.cappedPositions ? ` · ${engine.cappedPositions} capped` : '';
        return `Depth ${engine.baseDepth} · ${threads} thread${threads === 1 ? '' : 's'}${capped}`;
    }
    const base = `D${engine.baseDepth}/${formatReviewEngineMoveTime(engine.baseMoveTimeMs)}`;
    const revisit = typeof engine.revisitDepth === 'number'
        ? ` · revisit D${engine.revisitDepth}/${formatReviewEngineMoveTime(engine.revisitMoveTimeMs ?? 0)}`
        : '';
    return `${engine.tier} · ${base}${revisit}`;
}

export function describeReviewEngineSummary(engine?: ReviewEngineSummary): string {
    if (!engine) return 'Review engine details unavailable for this saved review';
    if (engine.reproducible) {
        const table = engine.hashMB ? ` and a ${engine.hashMB} MB table` : '';
        const capped = engine.cappedPositions
            ? `; ${formatCappedPositions(engine.cappedPositions)} stopped at the ${formatReviewEngineMoveTime(engine.baseMoveTimeMs)} safety limit, so their readings depend on this device`
            : '';
        return `Depth ${engine.baseDepth} on ${engine.threads ?? 1} thread${table} cleared before each position, the same on every device${capped}`;
    }
    const base = `${engine.tier} tier engine, base depth ${engine.baseDepth} for ${formatReviewEngineMoveTime(engine.baseMoveTimeMs)}`;
    if (typeof engine.revisitDepth === 'number') {
        return `${base}, revisit depth ${engine.revisitDepth} for ${formatReviewEngineMoveTime(engine.revisitMoveTimeMs ?? 0)}`;
    }
    return base;
}

export function isCriticalReviewQuality(quality: ReviewMoveQuality): quality is ReviewCriticalQuality {
    return quality === 'inaccuracy' || quality === 'mistake' || quality === 'blunder';
}

export function getReviewQualityPriority(quality: ReviewMoveQuality): number {
    return REVIEW_QUALITY_PRIORITY[quality];
}

/**
 * Excludes the root position: every root-changing path must call `resetReview()`, or a review could
 * be reused for the same moves from another root.
 */
export function makeReviewLineSignatureFromMoves(moves: string[]): string {
    return moves.join(' ');
}

export function makeReviewLineSignature(
    activeLineNodeIds: string[],
    treeNodes: Record<string, ReviewTreeNodeLike>
): string {
    const moves = activeLineNodeIds
        .map((nodeId) => treeNodes[nodeId]?.record?.uci)
        .filter((uci): uci is string => Boolean(uci));
    return makeReviewLineSignatureFromMoves(moves);
}

/** Rewrites two older note shapes that embedded the coordinate move, which is now shown separately. */
export function formatReviewNoteForDisplay(note: string, bestMove?: string): string {
    // Reviews saved before this wording called even a large loss a small slip.
    note = note.replace(/^Small slip\. /, 'Not the best move. ');
    if (!bestMove || !/^[a-i][0-9][a-i][0-9]$/i.test(bestMove)) return note;
    const from = bestMove.slice(0, 2);
    const to = bestMove.slice(2, 4);
    const move = `${from}\\s*(?:→|->|[-–—])?\\s*${to}`;
    return note
        .replace(new RegExp(`Still winning, but\\s+${move}\\s+kept`, 'i'), 'Still winning, but the engine line kept')
        .replace(new RegExp(`${move}\\s+was stronger`, 'i'), 'The engine move was stronger');
}

/** One phase's share of a review, in the same terms as the overall summary. */
export interface PhaseAccuracySummary {
    phase: GamePhase;
    label: string;
    accuracy: number;
    redAccuracy?: number;
    blackAccuracy?: number;
    moves: number;
}

/** A record carrying enough to place a move in a phase and score it. */
export interface PhaseAccuracyRecordLike extends ReviewRecordLike {
    board?: BoardState;
    captured?: string;
    winPercentLoss?: number;
}

/** Accuracy per phase on the overall summary's curve; phases with no scored move are omitted. */
export function summarizeAccuracyByPhase(
    records: PhaseAccuracyRecordLike[],
    /** Plies before the line began. */
    plyOffset = 0
): PhaseAccuracySummary[] {
    const totals = new Map<GamePhase, { sum: number; count: number; red: { sum: number; count: number }; black: { sum: number; count: number } }>();

    for (const [moveIndex, record] of records.entries()) {
        if (!record?.board || typeof record.winPercentLoss !== 'number') continue;
        const phase = getMovePhaseForRecord({ board: record.board, captured: record.captured }, record.ply + plyOffset);
        const accuracy = getMoveAccuracyForWinPercentLoss(record.winPercentLoss);
        const side = getReviewSideForRecord(record, moveIndex);
        const bucket = totals.get(phase)
            ?? { sum: 0, count: 0, red: { sum: 0, count: 0 }, black: { sum: 0, count: 0 } };
        bucket.sum += accuracy;
        bucket.count += 1;
        bucket[side].sum += accuracy;
        bucket[side].count += 1;
        totals.set(phase, bucket);
    }

    return GAME_PHASES.flatMap(({ key, label }) => {
        const bucket = totals.get(key);
        if (!bucket || bucket.count === 0) return [];
        return [{
            phase: key,
            label,
            accuracy: Math.round(bucket.sum / bucket.count),
            redAccuracy: bucket.red.count > 0 ? Math.round(bucket.red.sum / bucket.red.count) : undefined,
            blackAccuracy: bucket.black.count > 0 ? Math.round(bucket.black.sum / bucket.black.count) : undefined,
            moves: bucket.count,
        }];
    });
}

export function remapReviewSummaryToLine(
    summary: ReviewSummary,
    activeLineNodeIds: string[]
): ReviewSummary {
    return {
        ...summary,
        keyMoments: summary.keyMoments
            .map((moment) => {
                const nodeId = activeLineNodeIds[moment.moveIndex];
                if (!nodeId) return null;
                return { ...moment, nodeId };
            })
            .filter((moment): moment is ReviewKeyMoment => Boolean(moment)),
    };
}

/** Who moved first in a saved game: the side the root FEN names, Red by default. */
export function reviewSideFromStartFen(startFen?: string): ReviewSide {
    return String(startFen ?? '').trim().split(/\s+/)[1] === 'b' ? 'black' : 'red';
}

/**
 * Recomputes a stored summary from its saved annotations so it reads on the current scale;
 * `reviewedAt`, `lineSignature`, `engine` and key moments are kept.
 */
export function rebuildSummaryFromAnnotations(
    annotations: SavedReviewAnnotation[],
    stored: ReviewSummary,
    /** Side of the first annotated move; annotations carry no piece. */
    firstMover: ReviewSide = 'red'
): ReviewSummary {
    const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    const side = {
        red: { lossSum: 0, count: 0 },
        black: { lossSum: 0, count: 0 },
    };
    const accuracies: number[] = [];
    const sideAccuracies: Record<ReviewSide, number[]> = { red: [], black: [] };
    const sideIndices: Record<ReviewSide, number[]> = { red: [], black: [] };
    const series: number[] = [];
    // Older snapshots lack the root reading; a key moment on the first move still has it.
    const seed = stored.rootEval
        ?? stored.keyMoments.find((moment) => moment.moveIndex === annotations[0]?.moveIndex)?.evalBefore
        ?? 0;

    for (const annotation of annotations) {
        if (typeof annotation.winPercentLoss !== 'number' || typeof annotation.evalScore !== 'number') {
            // Missing evidence: keep the stored summary.
            return stored;
        }
        if (annotation.quality) counts[annotation.quality] += 1;

        const evenMove = annotation.moveIndex % 2 === 0;
        const who: ReviewSide = evenMove === (firstMover === 'red') ? 'red' : 'black';
        if (series.length === 0) series.push(getWinningChancePercent(seed, 'red'));
        series.push(getWinningChancePercent(annotation.evalScore, 'red'));

        sideIndices[who].push(accuracies.length);
        const accuracy = getMoveAccuracyForWinPercentLoss(annotation.winPercentLoss);
        accuracies.push(accuracy);
        sideAccuracies[who].push(accuracy);
        side[who].lossSum += reportedCentipawnLoss(annotation.swing ?? 0);
        side[who].count += 1;
    }

    const evaluated = side.red.count + side.black.count;
    if (evaluated === 0) return stored;

    const weights = volatilityWeights(series);
    const weightsFor = (who: ReviewSide) => sideIndices[who].map((index) => weights[index] ?? MIN_WEIGHT);
    const round = (value: number | null | undefined) =>
        typeof value === 'number' ? Math.round(value) : undefined;

    return {
        ...stored,
        totalMoves: evaluated,
        accuracy: round(aggregateAccuracy(accuracies, weights)) ?? stored.accuracy,
        averageCentipawnLoss: Math.round((side.red.lossSum + side.black.lossSum) / evaluated),
        redAccuracy: side.red.count ? round(aggregateAccuracy(sideAccuracies.red, weightsFor('red'))) : undefined,
        blackAccuracy: side.black.count ? round(aggregateAccuracy(sideAccuracies.black, weightsFor('black'))) : undefined,
        redAverageCentipawnLoss: side.red.count ? Math.round(side.red.lossSum / side.red.count) : undefined,
        blackAverageCentipawnLoss: side.black.count ? Math.round(side.black.lossSum / side.black.count) : undefined,
        bestCount: counts.best,
        goodCount: counts.good,
        inaccuracyCount: counts.inaccuracy,
        mistakeCount: counts.mistake,
        blunderCount: counts.blunder,
    };
}

/** "N of M positions" (a review searches moves + 1 positions); null without a total. */
export function formatReviewProgressDetail(completed: number, total: number): string | null {
    if (!Number.isFinite(total) || total <= 0) return null;
    const cap = Math.floor(total);
    const done = Math.min(cap, Math.max(0, Math.floor(Number.isFinite(completed) ? completed : 0)));
    return `${done} of ${cap} ${cap === 1 ? 'position' : 'positions'}`;
}
