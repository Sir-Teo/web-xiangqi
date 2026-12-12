import { type RecordedResult } from './recordedResult';
import { recordedResultPgn } from './recordedResultPgn';
import { type StudyAnalysis } from './studyAnalysis';
import { studyAnalysisPgn } from './studyAnalysisText';
import { mateDistanceFromScore, type EvaluationScoreKind } from './engineEvalReading';
import type { ReviewMoveQuality } from './review';
import type { ReviewMoveLabel } from './reviewLabels';
import { normalizeMoveComment } from './moveComment';
import { normalizeEvalDepth } from './moveEvaluation';
import { normalizeMoveGlyphs, type MoveGlyphs } from './moveGlyphs';

/**
 * Review annotations for PGN export: NAGs for move quality and Lichess-style `[%eval ...]`
 * comments (pawns, red-positive). Good and best moves get no glyph; an only move gets `$7`
 * (forced move), and a missed win or slower mate says so in the comment.
 */

/** `?!`, `?`, `??`. */
const NAG_FOR_QUALITY: Partial<Record<ReviewMoveQuality, string>> = {
    inaccuracy: '$6',
    mistake: '$2',
    blunder: '$4',
};

const ONLY_MOVE_NAG = '$7';

/** The exporter's own words for a label, stripped again on import. */
export const PGN_LABEL_TEXT: Partial<Record<ReviewMoveLabel, string>> = {
    'missed-win': 'Missed win.',
    'slower-mate': 'Slower mate.',
};

export interface MoveAnnotationInput extends MoveGlyphs {
    recordedResult?: RecordedResult;
    /** After the move, red-positive centipawns. */
    evalScore?: number;
    evalDepth?: number;
    evalScoreKind?: EvaluationScoreKind;
    quality?: ReviewMoveQuality;
    reviewLabel?: ReviewMoveLabel;
    /** The engine's choice in the position before this move. */
    bestMove?: string;
    /** The move played, so a redundant "Better was" can be dropped. */
    uci?: string;
    comment?: string;
    analysis?: StudyAnalysis;
}

/** Pawns to two places, or `#N` for mate, signed for the side delivering it. */
export function formatEvalCommand(evalScore: number, evalDepth?: number, evalScoreKind?: EvaluationScoreKind): string | null {
    if (!Number.isFinite(evalScore)) return null;
    const depth = normalizeEvalDepth(evalDepth);
    const suffix = depth === undefined ? '' : `,${depth}`;
    const mateDistance = mateDistanceFromScore(evalScore, evalScoreKind);
    if (mateDistance !== null) {
        // Sign from the score: a mate-in-0 distance can be -0, which prints as "0".
        const sign = evalScore < 0 ? '-' : '';
        return `[%eval #${sign}${Math.abs(mateDistance)}${suffix}]`;
    }
    return `[%eval ${(evalScore / 100).toFixed(2)}${suffix}]`;
}

/** Glyphs then a comment for one move; empty when there is nothing to say. */
export function annotationTokensForMove(input: MoveAnnotationInput): string[] {
    const tokens: string[] = [];

    const supplied = normalizeMoveGlyphs(input.nags) ?? [];
    tokens.push(...supplied.map(code => `$${code}`));
    // A supplied move judgement ($1-$9) overrides the generated one; position glyphs don't.
    const judged = supplied.some(code => code >= 1 && code <= 9);
    const nag = !judged && input.quality ? NAG_FOR_QUALITY[input.quality] : undefined;
    if (nag) tokens.push(nag);
    else if (!judged && input.reviewLabel === 'only-move') tokens.push(ONLY_MOVE_NAG);

    const comment: string[] = [];
    const result = recordedResultPgn(input.recordedResult);
    if (result) comment.push(result);
    const analysis = studyAnalysisPgn(input.analysis);
    if (analysis) comment.push(analysis);
    if (typeof input.evalScore === 'number') {
        const command = formatEvalCommand(input.evalScore, input.evalDepth, input.evalScoreKind);
        if (command) comment.push(command);
    }
    const labelText = input.reviewLabel ? PGN_LABEL_TEXT[input.reviewLabel] : undefined;
    if (labelText) comment.push(labelText);
    const worthNamingBest = input.quality === 'inaccuracy'
        || input.quality === 'mistake'
        || input.quality === 'blunder';
    if (worthNamingBest && input.bestMove && input.bestMove !== input.uci) {
        comment.push(`Better was ${input.bestMove}`);
    }

    // The reader's note goes last, where the importer looks for it.
    const note = normalizeMoveComment(input.comment);
    if (note) comment.push(note);

    if (comment.length) tokens.push(`{ ${comment.join(' ')} }`);
    return tokens;
}

export function hasAnythingToAnnotate(moves: MoveAnnotationInput[]): boolean {
    return moves.some((move) => annotationTokensForMove(move).length > 0);
}
