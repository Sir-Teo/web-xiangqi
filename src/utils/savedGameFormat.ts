/**
 * The saved-game record: its types, size limits and the normalizers that turn
 * untrusted stored or imported JSON into it. Loaded at startup (autosave and share
 * links use it); the library's storage operations live in gameLibrary.ts.
 */
import { normalizeRecordedResult, type RecordedResult } from './recordedResult';
import { MAX_STUDY_LINE_MOVES, MAX_STUDY_TREE_NODES } from './studyLimits';
import { truncateText } from './truncateText';
import { normalizeSavedTreePath } from './savedTreePath';

import { evaluationKindOverride, type EvaluationScoreKind } from './engineEvalReading';
import { normalizeStudyAnalysis, type StudyAnalysis } from './studyAnalysis';
import { normalizeMoveEvaluation, type MoveEvaluation } from './moveEvaluation';
import { normalizeMoveGlyphs, type MoveGlyphs } from './moveGlyphs';
import { normalizeGameMetadata, type GameMetadata } from './gameMetadata';
import type { GameMode } from './gameModes';
import { isAiStrength, type AiStrength } from './aiOpponent';
import { describeFenProblem } from './positionSetup';
import type {
    ReviewCriticalQuality,
    ReviewEngineSummary,
    ReviewKeyMoment,
    ReviewMoveQuality,
    ReviewSummary,
    SavedReviewAnnotation,
    SavedReviewSnapshot,
} from './review';
import { MAX_REPORTED_CENTIPAWN_LOSS, getWinPercentLossForMove, makeReviewLineSignatureFromMoves, rebuildSummaryFromAnnotations, reviewSideFromStartFen } from './review';
import { normalizeMoveComment } from './moveComment';
import { bestLineForMove } from './engineBestLine';
import { isReviewMoveLabel, REVIEW_MOVE_LABELS, type ReviewMoveLabel, type ReviewStanding } from './reviewLabels';
import { REVIEW_WHY_IDS, REVIEW_WHY_PIECES, type ReviewWhy, type ReviewWhyParams } from './reviewWhyIds';

/**
 * Allowlists for stored records. `satisfies Record<Union, true>` makes a value missing
 * from the union a build error instead of silently dropping games or review grades.
 */
const listOf = <T extends string>(members: Record<T, true>) => Object.keys(members) as T[];

const SAVED_GAME_MODES = listOf({
    'PvP': true, 'PvAI-Black': true, 'PvAI-Red': true, 'AIvAI': true,
} satisfies Record<GameMode, true>);

export function isSavedGameMode(value: unknown): value is GameMode {
    return typeof value === 'string' && SAVED_GAME_MODES.includes(value as GameMode);
}

const REVIEW_MOVE_QUALITIES = listOf({
    best: true, good: true, inaccuracy: true, mistake: true, blunder: true,
} satisfies Record<ReviewMoveQuality, true>);

const REVIEW_CRITICAL_QUALITIES = listOf({
    inaccuracy: true, mistake: true, blunder: true,
} satisfies Record<ReviewCriticalQuality, true>);
const REVIEW_ENGINE_TIERS: ReviewEngineSummary['tier'][] = ['low', 'mid', 'high'];
const SAVED_RESULTS = listOf({
    red: true, black: true, draw: true, ongoing: true,
} satisfies Record<'red' | 'black' | 'draw' | 'ongoing', true>);
export const MAX_LIBRARY_JSON_LENGTH = 3_000_000;
export const MAX_SAVED_GAMES = 500;
export const MAX_SAVED_MOVES = MAX_STUDY_LINE_MOVES;
export const MAX_SAVED_TREE_NODES = MAX_STUDY_TREE_NODES;
export const MAX_SAVED_LABEL_LENGTH = 120;
const MAX_SAVED_OPENING_LENGTH = 160;
const MAX_REVIEW_TEXT_LENGTH = 500;
const MAX_REVIEW_LINE_SIGNATURE_LENGTH = 8192;
const MAX_REVIEW_NODE_ID_LENGTH = 96;
const MAX_REVIEW_KEY_MOMENTS = 128;
const MAX_REVIEW_ANNOTATIONS = 1024;
const MAX_REVIEW_ENGINE_DEPTH = 128;
const MAX_REVIEW_ENGINE_MOVE_TIME_MS = 600_000;
/**
 * Clamp stored averages to the current per-move bound so every record sorts and
 * averages on one scale.
 */
const MAX_REVIEW_AVERAGE_CENTIPAWN_LOSS = MAX_REPORTED_CENTIPAWN_LOSS;
type SavedResult = typeof SAVED_RESULTS[number];

export interface SavedMoveTreeNode extends MoveEvaluation, MoveGlyphs {
    recordedResult?: RecordedResult;
    uci: string;
    /** The reader's note on this move; see `utils/moveComment`. */
    comment?: string;
    analysis?: StudyAnalysis;
    children?: SavedMoveTreeNode[];
}

export interface SavedGame {
    rootResult?: RecordedResult;
    metadata?: GameMetadata;
    rootComment?: string;
    /** First-child order is an explicit study main line, separate from the cursor. */
    mainLinePinned?: true;
    id: string;
    savedAt: number;
    modifiedAt?: number;
    gameMode: GameMode;
    /** The computer's level when a game against it was saved. */
    aiLevel?: AiStrength;
    moves: string[];            // UCI line used by the saved review, or path to the cursor
    cursorPly?: number;         // selected position within moves; defaults to its end
    /** Child indices distinguish repeated sibling moves along the saved moves. */
    moveTreePath?: number[];
    startFen?: string;          // root position for custom-FEN games
    result?: SavedResult;
    label?: string;             // user-editable
    opening?: string;           // matched opening name
    finalEval?: number;
    finalEvalKind?: EvaluationScoreKind;
    moveTree?: SavedMoveTreeNode[];
    review?: SavedReviewSnapshot;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function asFiniteNumber(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asValidTimestamp(value: unknown) {
    const timestamp = asFiniteNumber(value);
    if (typeof timestamp !== 'number') return undefined;
    return Number.isFinite(new Date(timestamp).getTime()) ? timestamp : undefined;
}

function asNonNegativeInteger(value: unknown) {
    const number = asFiniteNumber(value);
    return typeof number === 'number' && number >= 0 ? Math.trunc(number) : undefined;
}

function asClampedInteger(value: unknown, min: number, max: number) {
    const number = asFiniteNumber(value);
    if (typeof number !== 'number') return undefined;
    return Math.max(min, Math.min(max, Math.trunc(number)));
}

function asWinPercentLoss(value: unknown) {
    const number = asFiniteNumber(value);
    if (typeof number !== 'number') return undefined;
    return Math.max(0, Math.min(100, number));
}

function asString(value: unknown) {
    return typeof value === 'string' ? value : undefined;
}

export function asBoundedString(value: unknown, maxLength: number) {
    const text = asString(value);
    if (typeof text !== 'string') return undefined;
    return truncateText(text.trim(), maxLength);
}

function normalizeSavedMove(value: unknown): string | null {
    const move = asString(value)?.trim().toLowerCase();
    return move && /^[a-i][0-9][a-i][0-9]$/.test(move) ? move : null;
}

function normalizeSavedMoves(value: unknown): string[] | null {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return null;
    if (value.length > MAX_SAVED_MOVES) return null;
    const moves: string[] = [];
    for (const rawMove of value) {
        const move = normalizeSavedMove(rawMove);
        if (!move) return null;
        moves.push(move);
    }
    return moves;
}

/** Explicit frames preserve full-depth studies in workers with smaller stacks. */
export function normalizeSavedMoveTree(value: unknown): SavedMoveTreeNode[] | undefined | null {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) return null;
    try {
        const output: SavedMoveTreeNode[] = [];
        const stack: Array<{ input: unknown[]; index: number; output: SavedMoveTreeNode[]; depth: number; owner?: SavedMoveTreeNode }> = [
            { input: value, index: 0, output, depth: 1 },
        ];
        let count = 0;
        while (stack.length) {
            const frame = stack[stack.length - 1];
            if (frame.index === frame.input.length) {
                if (frame.owner && !frame.output.length) delete frame.owner.children;
                stack.pop();
                continue;
            }
            const index = frame.index++;
            // Match Array.map/filter for sparse caller-owned arrays too.
            if (!(index in frame.input)) continue;
            const raw = frame.input[index];
            if (!isRecord(raw) || frame.depth > MAX_SAVED_MOVES || ++count > MAX_SAVED_TREE_NODES) return null;
            const uci = normalizeSavedMove(raw.uci);
            const rawChildren = raw.children;
            if (!uci || (rawChildren !== undefined && !Array.isArray(rawChildren))) return null;
            const children: SavedMoveTreeNode[] | undefined = Array.isArray(rawChildren) && rawChildren.length ? [] : undefined;
            // Invalid annotations are dropped without losing their variation.
            const comment = normalizeMoveComment(raw.comment);
            const nags = normalizeMoveGlyphs(raw.nags);
            const analysis = normalizeStudyAnalysis(raw.analysis, undefined, uci);
            const recordedResult = normalizeRecordedResult(raw.recordedResult);
            const node: SavedMoveTreeNode = {
                uci,
                ...(comment ? { comment } : {}),
                ...(nags ? { nags } : {}),
                ...(analysis ? { analysis } : {}),
                ...(recordedResult ? { recordedResult } : {}),
                ...normalizeMoveEvaluation(raw),
                ...(children ? { children } : {}),
            };
            frame.output.push(node);
            if (Array.isArray(rawChildren) && children) {
                stack.push({ input: rawChildren, index: 0, output: children, depth: frame.depth + 1, owner: node });
            }
        }
        return output;
    } catch { return null; }
}

/** `undefined` for "no start FEN, use the opening", `null` for one that cannot start a game. */
function normalizeStartFen(value: unknown): string | undefined | null {
    const fen = asString(value)?.trim();
    if (!fen) return undefined;
    return describeFenProblem(fen) ? null : fen;
}

function asMoveQuality(value: unknown): ReviewMoveQuality | undefined {
    return typeof value === 'string' && REVIEW_MOVE_QUALITIES.includes(value as ReviewMoveQuality)
        ? value as ReviewMoveQuality
        : undefined;
}

function asCriticalQuality(value: unknown): ReviewCriticalQuality | undefined {
    return typeof value === 'string' && REVIEW_CRITICAL_QUALITIES.includes(value as ReviewCriticalQuality)
        ? value as ReviewCriticalQuality
        : undefined;
}

function normalizeReviewEngineSummary(raw: unknown): ReviewEngineSummary | undefined {
    if (!isRecord(raw)) return undefined;
    const tier = typeof raw.tier === 'string' && REVIEW_ENGINE_TIERS.includes(raw.tier as ReviewEngineSummary['tier'])
        ? raw.tier as ReviewEngineSummary['tier']
        : undefined;
    const baseDepth = asClampedInteger(raw.baseDepth, 1, MAX_REVIEW_ENGINE_DEPTH);
    const baseMoveTimeMs = asClampedInteger(raw.baseMoveTimeMs, 1, MAX_REVIEW_ENGINE_MOVE_TIME_MS);
    if (!tier || typeof baseDepth !== 'number' || typeof baseMoveTimeMs !== 'number') return undefined;

    const revisitDepth = asClampedInteger(raw.revisitDepth, 1, MAX_REVIEW_ENGINE_DEPTH);
    const revisitMoveTimeMs = asClampedInteger(raw.revisitMoveTimeMs, 1, MAX_REVIEW_ENGINE_MOVE_TIME_MS);
    const threads = asClampedInteger(raw.threads, 1, 256);
    const hashMB = asClampedInteger(raw.hashMB, 1, 65_536);
    const cappedPositions = asClampedInteger(raw.cappedPositions, 0, MAX_REVIEW_ANNOTATIONS + 1);
    return {
        tier,
        baseDepth,
        baseMoveTimeMs,
        ...(typeof revisitDepth === 'number' && typeof revisitMoveTimeMs === 'number'
            ? { revisitDepth, revisitMoveTimeMs }
            : {}),
        ...(raw.reproducible === true ? { reproducible: true } : {}),
        ...(typeof threads === 'number' ? { threads } : {}),
        ...(typeof hashMB === 'number' ? { hashMB } : {}),
        ...(cappedPositions ? { cappedPositions } : {}),
    };
}

const REVIEW_STANDINGS = listOf({
    losing: true, worse: true, level: true, better: true, winning: true,
} satisfies Record<ReviewStanding, true>);

const REVIEW_WHY_NEEDS: Record<ReviewWhy['id'], Array<keyof ReviewWhyParams>> = {
    'misses-mate': ['mate'],
    'allows-mate': ['mate'],
    'loses-piece': ['piece'],
    'drops-standing': ['from', 'to'],
    'gives-up-chances': ['points'],
};

function normalizeReviewWhy(raw: unknown): ReviewWhy | undefined {
    if (!isRecord(raw) || !isRecord(raw.params)) return undefined;
    const stored = raw.params;
    const id = REVIEW_WHY_IDS.find((candidate) => candidate === raw.id);
    const best = normalizeSavedMove(stored.best);
    if (!id || !best) return undefined;
    const mate = asClampedInteger(stored.mate, 0, 1000);
    const piece = REVIEW_WHY_PIECES.find((candidate) => candidate === stored.piece);
    const from = REVIEW_STANDINGS.find((candidate) => candidate === stored.from);
    const to = REVIEW_STANDINGS.find((candidate) => candidate === stored.to);
    const points = asClampedInteger(stored.points, 0, 100);
    const params: ReviewWhyParams = {
        best,
        ...(typeof mate === 'number' ? { mate } : {}),
        ...(piece ? { piece } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(typeof points === 'number' ? { points } : {}),
    };
    return REVIEW_WHY_NEEDS[id].every((key) => params[key] !== undefined) ? { id, params } : undefined;
}

function normalizeLabelCounts(raw: unknown, moveCount: number): Partial<Record<ReviewMoveLabel, number>> | undefined {
    if (!isRecord(raw)) return undefined;
    const counts: Partial<Record<ReviewMoveLabel, number>> = {};
    for (const label of REVIEW_MOVE_LABELS) {
        const count = asClampedInteger(raw[label], 0, moveCount);
        if (count) counts[label] = count;
    }
    return Object.keys(counts).length ? counts : undefined;
}

function normalizeSavedReviewAnnotation(raw: unknown, moveCount: number): SavedReviewAnnotation | null {
    if (!isRecord(raw)) return null;
    const moveIndex = asNonNegativeInteger(raw.moveIndex);
    if (typeof moveIndex !== 'number' || moveIndex < 0 || moveIndex >= moveCount) return null;

    return {
        moveIndex,
        evalScore: asFiniteNumber(raw.evalScore),
        evalScoreKind: evaluationKindOverride(asFiniteNumber(raw.evalScore) ?? NaN, raw.evalScoreKind),
        bestMove: normalizeSavedMove(raw.bestMove) ?? undefined,
        // Paired with its move: a saved line may be missing or from a different search.
        bestLine: bestLineForMove(normalizeSavedMove(raw.bestMove) ?? undefined, raw.bestLine),
        quality: asMoveQuality(raw.quality),
        swing: asFiniteNumber(raw.swing),
        winPercentLoss: asWinPercentLoss(raw.winPercentLoss),
        reviewNote: asBoundedString(raw.reviewNote, MAX_REVIEW_TEXT_LENGTH) || undefined,
        ...(isReviewMoveLabel(raw.reviewLabel) ? { reviewLabel: raw.reviewLabel } : {}),
    };
}

function normalizeReviewKeyMoment(raw: unknown, fallbackNodeId: string, moveCount: number): ReviewKeyMoment | null {
    if (!isRecord(raw)) return null;
    const moveIndex = asNonNegativeInteger(raw.moveIndex);
    const jumpTarget = asNonNegativeInteger(raw.jumpTarget);
    const ply = asNonNegativeInteger(raw.ply);
    const swing = asFiniteNumber(raw.swing);
    const evalBefore = asFiniteNumber(raw.evalBefore);
    const evalAfter = asFiniteNumber(raw.evalAfter);
    const quality = asCriticalQuality(raw.quality);
    const side = raw.side === 'black' ? 'black' : raw.side === 'red' ? 'red' : undefined;
    const playedMove = normalizeSavedMove(raw.playedMove);
    const note = asBoundedString(raw.note, MAX_REVIEW_TEXT_LENGTH);
    const rawWinPercentLoss = asWinPercentLoss(raw.winPercentLoss);

    if (
        typeof moveIndex !== 'number' ||
        typeof jumpTarget !== 'number' ||
        typeof ply !== 'number' ||
        moveIndex >= moveCount ||
        jumpTarget >= moveCount ||
        typeof swing !== 'number' ||
        typeof evalBefore !== 'number' ||
        typeof evalAfter !== 'number' ||
        !quality ||
        !side ||
        !playedMove ||
        !note
    ) {
        return null;
    }

    return {
        nodeId: asBoundedString(raw.nodeId, MAX_REVIEW_NODE_ID_LENGTH) || fallbackNodeId,
        moveIndex,
        jumpTarget,
        ply,
        side,
        quality,
        swing,
        winPercentLoss: rawWinPercentLoss ?? getWinPercentLossForMove(evalBefore, evalAfter, side),
        evalBefore,
        ...(evaluationKindOverride(evalBefore, raw.evalBeforeKind) ? { evalBeforeKind: evaluationKindOverride(evalBefore, raw.evalBeforeKind) } : {}),
        evalAfter,
        ...(evaluationKindOverride(evalAfter, raw.evalAfterKind) ? { evalAfterKind: evaluationKindOverride(evalAfter, raw.evalAfterKind) } : {}),
        bestMove: normalizeSavedMove(raw.bestMove) ?? undefined,
        bestLine: bestLineForMove(normalizeSavedMove(raw.bestMove) ?? undefined, raw.bestLine),
        playedMove,
        note,
        ...(isReviewMoveLabel(raw.label) ? { label: raw.label } : {}),
        ...(normalizeReviewWhy(raw.why) ? { why: normalizeReviewWhy(raw.why) } : {}),
    };
}

function normalizeReviewSummary(raw: unknown, moves: string[]): ReviewSummary | null {
    if (!isRecord(raw)) return null;

    const keyMoments = Array.isArray(raw.keyMoments)
        ? raw.keyMoments
            .slice(0, MAX_REVIEW_KEY_MOMENTS)
            .map((moment, index) => normalizeReviewKeyMoment(moment, `saved-${index}`, moves.length))
            .filter((moment): moment is ReviewKeyMoment => Boolean(moment))
        : [];
    const totalMoves = asNonNegativeInteger(raw.totalMoves);

    return {
        totalMoves: typeof totalMoves === 'number' && totalMoves <= moves.length ? totalMoves : moves.length,
        accuracy: asClampedInteger(raw.accuracy, 0, 100) ?? 0,
        averageCentipawnLoss: asClampedInteger(raw.averageCentipawnLoss, 0, MAX_REVIEW_AVERAGE_CENTIPAWN_LOSS),
        redAccuracy: asClampedInteger(raw.redAccuracy, 0, 100),
        blackAccuracy: asClampedInteger(raw.blackAccuracy, 0, 100),
        redAverageCentipawnLoss: asClampedInteger(raw.redAverageCentipawnLoss, 0, MAX_REVIEW_AVERAGE_CENTIPAWN_LOSS),
        blackAverageCentipawnLoss: asClampedInteger(raw.blackAverageCentipawnLoss, 0, MAX_REVIEW_AVERAGE_CENTIPAWN_LOSS),
        bestCount: asClampedInteger(raw.bestCount, 0, moves.length) ?? 0,
        goodCount: asClampedInteger(raw.goodCount, 0, moves.length) ?? 0,
        inaccuracyCount: asClampedInteger(raw.inaccuracyCount, 0, moves.length) ?? 0,
        mistakeCount: asClampedInteger(raw.mistakeCount, 0, moves.length) ?? 0,
        blunderCount: asClampedInteger(raw.blunderCount, 0, moves.length) ?? 0,
        reviewedAt: asValidTimestamp(raw.reviewedAt) ?? Date.now(),
        lineSignature: asBoundedString(raw.lineSignature, MAX_REVIEW_LINE_SIGNATURE_LENGTH) || makeReviewLineSignatureFromMoves(moves),
        engine: normalizeReviewEngineSummary(raw.engine),
        keyMoments,
        ...(typeof asFiniteNumber(raw.rootEval) === 'number' ? { rootEval: asFiniteNumber(raw.rootEval) } : {}),
        ...(normalizeLabelCounts(raw.labelCounts, moves.length) ? { labelCounts: normalizeLabelCounts(raw.labelCounts, moves.length) } : {}),
    };
}

function normalizeSavedReview(raw: unknown, moves: string[], startFen?: string): SavedReviewSnapshot | undefined {
    if (!isRecord(raw)) return undefined;

    const summary = normalizeReviewSummary(raw.summary ?? raw, moves);
    if (!summary) return undefined;

    const annotations = Array.isArray(raw.annotations)
        ? raw.annotations
            .slice(0, MAX_REVIEW_ANNOTATIONS)
            .map((annotation) => normalizeSavedReviewAnnotation(annotation, moves.length))
            .filter((annotation): annotation is SavedReviewAnnotation => Boolean(annotation))
        : [];

    // Accuracy is recomputed at the read boundary so every reader sees the current
    // (volatility-weighted) figure; other summary fields are kept as normalized.
    // The first mover comes from the start FEN.
    const rebuilt = rebuildSummaryFromAnnotations(annotations, summary, reviewSideFromStartFen(startFen));
    return {
        summary: {
            ...summary,
            accuracy: rebuilt.accuracy,
            redAccuracy: rebuilt.redAccuracy,
            blackAccuracy: rebuilt.blackAccuracy,
        },
        annotations,
    };
}

export function normalizeSavedGame(raw: unknown): SavedGame | null {
    if (!isRecord(raw)) return null;

    const id = asString(raw.id);
    const savedAt = asValidTimestamp(raw.savedAt);
    const rawGameMode = asString(raw.gameMode);
    const gameMode = isSavedGameMode(rawGameMode) ? rawGameMode : undefined;
    const moves = normalizeSavedMoves(raw.moves);
    const moveTree = normalizeSavedMoveTree(raw.moveTree);
    const startFen = normalizeStartFen(raw.startFen);
    const rootComment = normalizeMoveComment(raw.rootComment);
    const metadata = normalizeGameMetadata(raw.metadata);
    if (!moves || moveTree === null || startFen === null) {
        return null;
    }
    if (!id || typeof savedAt !== 'number' || !gameMode || (moves.length === 0 && !startFen && !moveTree?.length && !rootComment && !normalizeRecordedResult(raw.rootResult) && !metadata)) {
        return null;
    }

    const moveTreePath = normalizeSavedTreePath(raw.moveTreePath, moveTree, moves);
    const result = typeof raw.result === 'string' && SAVED_RESULTS.includes(raw.result as SavedResult)
        ? raw.result as SavedResult
        : 'ongoing';

    return {
        id,
        savedAt,
        ...(typeof asValidTimestamp(raw.modifiedAt) === 'number' && Number(raw.modifiedAt) >= savedAt ? { modifiedAt: Number(raw.modifiedAt) } : {}),
        gameMode,
        ...(gameMode.startsWith('PvAI') && isAiStrength(raw.aiLevel) ? { aiLevel: raw.aiLevel } : {}),
        moves,
        ...(Number.isInteger(raw.cursorPly) && Number(raw.cursorPly) >= 0 && Number(raw.cursorPly) <= moves.length ? { cursorPly: Number(raw.cursorPly) } : {}),
        ...(moveTreePath ? { moveTreePath } : {}),
        startFen,
        rootComment,
        ...(normalizeRecordedResult(raw.rootResult) ? { rootResult: normalizeRecordedResult(raw.rootResult) } : {}),
        ...(raw.mainLinePinned === true && (moves.length || moveTree?.length) ? { mainLinePinned: true as const } : {}),
        result,
        metadata,
        label: asBoundedString(raw.label, MAX_SAVED_LABEL_LENGTH),
        opening: asBoundedString(raw.opening, MAX_SAVED_OPENING_LENGTH),
        finalEval: asFiniteNumber(raw.finalEval),
        finalEvalKind: evaluationKindOverride(asFiniteNumber(raw.finalEval) ?? NaN, raw.finalEvalKind),
        moveTree,
        review: normalizeSavedReview(raw.review, moves, startFen),
    };
}

export function normalizeSavedGames(raw: unknown): SavedGame[] {
    if (!Array.isArray(raw)) return [];
    const games: SavedGame[] = [];
    for (const rawGame of raw) {
        const game = normalizeSavedGame(rawGame);
        if (game) games.push(game);
    }
    return games
        .sort((a, b) => a.savedAt - b.savedAt)
        .slice(-MAX_SAVED_GAMES);
}
