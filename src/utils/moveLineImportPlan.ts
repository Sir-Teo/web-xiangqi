import { extractPgnResult } from './pgnResult';
import { type RecordedResult } from './recordedResult';
import {
    MAX_MOVE_IMPORT_UCI_MOVES,
    MAX_MOVE_IMPORT_TREE_NODES,
    extractFenTag,
    extractUciMoveTree,
    isMoveImportTextTooLarge,
    stripRecordMetadata,
} from './moveImport';
import { extractPgnHeaders, extractPgnMetadata } from './pgnMetadata';
import { normalizeMoveComment } from './moveComment';
import { START_POSITION_FEN } from './xiangqi';
import { findFenProblem } from './positionSetup';
import { importProblemText, type ImportProblem } from './importProblem';
import { parseDhtmlXqRecord } from './dhtmlxq';
import { parseNotationRecord } from './notationRecordParse';
import type { SavedMoveTreeNode } from './savedGameFormat';

export type MoveLineImportPlan =
    /** A position and nothing played from it. */
    | { kind: 'diagram'; startFen: string; rootComment?: string; rootResult?: RecordedResult }
    /** `message` is the English of `problem`. */
    | { kind: 'error'; message: string; problem: ImportProblem }
    | {
        kind: 'line';
        recordedResult?: RecordedResult;
        rootResult?: RecordedResult;
        mainLinePinned?: true;
        rootComment?: string;
        moves: string[];
        startFen: string | undefined;
        moveTree: SavedMoveTreeNode[];
        hasVariations: boolean;
        /** Read from WXF or Chinese rather than from coordinates. */
        importedFromNotation: boolean;
        notationRejected: string[];
        /** Only the first of several games was taken. */
        hadMoreGames: boolean;
        /** DhtmlXQ notes as `[moveNumber, text]` from 1 (note 0 is `rootComment`); empty for other formats. */
        dhtmlComments: [number, string][];
    };

export type ValidationLike = { ok: boolean; failedIndex?: number; move?: string; reason?: string };

export type MoveLineImportValidators = {
    validateMoveSequence: (moves: string[], startFen?: string) => ValidationLike;
    validateMoveTree: (tree: SavedMoveTreeNode[], startFen?: string) => ValidationLike;
};

function failure(problem: ImportProblem): MoveLineImportPlan {
    return { kind: 'error', message: importProblemText(problem), problem };
}

/**
 * Decides what a pasted record is without changing anything. Order matters: size first, then
 * DhtmlXQ (its digits would pass as either format), then coordinates, then WXF/Chinese only when no
 * coordinates were found (so a PGN with a Chinese comment stays a PGN).
 */
export function planMoveLineImport(
    text: string,
    fenInput: string,
    validators: MoveLineImportValidators
): MoveLineImportPlan {
    if (isMoveImportTextTooLarge(text)) {
        return failure({ code: 'lineTooLarge', max: MAX_MOVE_IMPORT_UCI_MOVES });
    }

    const dhtml = parseDhtmlXqRecord(text);
    const outcome = dhtml ? {} : extractPgnResult(text);
    const source = outcome.source ?? text;
    if (outcome.error) return failure({ code: outcome.error });
    if (dhtml && dhtml.moves.length === 0 && dhtml.startFen) {
        return { kind: 'diagram', startFen: dhtml.startFen, rootComment: normalizeMoveComment(dhtml.comments.get(0)) };
    }

    const importedLine = dhtml
        ? { moves: dhtml.moves, moveTree: [] as SavedMoveTreeNode[], hasVariations: false, tooLarge: false, hadMoreGames: false, rootComment: undefined, rootResult: undefined }
        : extractUciMoveTree(source);
    const startFen = fenInput.trim() || dhtml?.startFen || extractFenTag(source) || undefined;

    // Check the start position (FEN field or header) before reading moves, for diagrams too.
    const fenProblem = startFen === undefined ? null : findFenProblem(startFen);
    if (fenProblem) return failure({ code: 'fen', from: fenInput.trim() ? 'field' : 'record', setup: fenProblem });

    const rootResult = importedLine.rootResult;
    const rootComment = dhtml ? normalizeMoveComment(dhtml.comments.get(0)) : importedLine.rootComment;
    let moves = importedLine.moves;
    let importedFromNotation = false;
    let notationRejected: string[] = [];
    if (moves.length === 0 && !dhtml) {
        const parsed = parseNotationRecord(startFen, stripRecordMetadata(source), MAX_MOVE_IMPORT_UCI_MOVES);
        notationRejected = parsed.rejected;
        if (parsed.moves.length > 0) {
            moves = parsed.moves;
            importedFromNotation = true;
        }
    }

    if (importedLine.tooLarge || moves.length > MAX_MOVE_IMPORT_UCI_MOVES) {
        return failure({ code: 'studyTooLarge', maxLine: MAX_MOVE_IMPORT_UCI_MOVES, maxNodes: MAX_MOVE_IMPORT_TREE_NODES });
    }

    const isDiagramText = moves.length === 0 && (dhtml || /^(?:\s*(?:1-0|0-1|1\/2-1\/2|\*))?\s*$/.test(stripRecordMetadata(source)));
    if (moves.length === 0 && notationRejected.length === 0 && isDiagramText && (rootComment || startFen || outcome.result || rootResult || extractPgnMetadata(source))) {
        return { kind: 'diagram', startFen: startFen || START_POSITION_FEN, rootComment, rootResult: outcome.result ?? rootResult };
    }

    if (moves.length === 0) {
        // A move-shaped token that is illegal here usually means a missing FEN, not a bad format.
        return failure(notationRejected.length > 0 ? { code: 'notationRejected', token: notationRejected[0] } : { code: 'noMoves' });
    }

    const validation = validators.validateMoveSequence(moves, startFen);
    if (!validation.ok) {
        return validation.move
            ? failure({ code: 'illegalMove', number: (validation.failedIndex ?? 0) + 1, move: validation.move, reason: validation.reason })
            : failure({ code: 'other', message: String(validation.reason) });
    }

    // Notation records carry no variations.
    const hasVariations = importedLine.hasVariations && !importedFromNotation;
    if (hasVariations) {
        const treeValidation = validators.validateMoveTree(importedLine.moveTree, startFen);
        if (!treeValidation.ok) {
            return treeValidation.move
                ? failure({ code: 'illegalVariation', move: treeValidation.move, reason: treeValidation.reason })
                : failure({ code: 'other', message: String(treeValidation.reason) });
        }
    }

    return {
        kind: 'line',
        recordedResult: notationRejected.length ? undefined : outcome.result,
        rootResult,
        ...(extractPgnHeaders(source).xiangqimainline === '1' ? { mainLinePinned: true as const } : {}),
        rootComment,
        moves,
        startFen,
        moveTree: importedLine.moveTree,
        hasVariations,
        importedFromNotation,
        notationRejected,
        hadMoreGames: importedLine.hadMoreGames || Boolean(outcome.hadMoreGames),
        dhtmlComments: dhtml ? Array.from(dhtml.comments.entries()) : [],
    };
}
