/**
 * What a shared link asks the board to open, read and checked before anything changes.
 * Loaded only when the page's address carries a shared game (`mayHoldSharedGame`), so a
 * plain visit never fetches it.
 */
import type { Translate } from '../i18n/core';
import type { GameMode } from './gameModes';
import { isSavedGameMode, type SavedMoveTreeNode } from './savedGameFormat';
import { normalizeMoveComment } from './moveComment';
import { normalizeRecordedResult, type RecordedResult } from './recordedResult';
import { extractUciMoveLine, hasTooManyUciMoves, isMoveImportTextTooLarge } from './moveImport';
import { decodeSavedMoveTreeParam } from './shareTree';
import { decodeSavedTreePathParam } from './savedTreePath';
import { moveTreeContainsLine } from './shareUrl';
import { validateMoveSequence, validateMoveTree } from './moveValidation';
import { describeFenProblem } from './positionSetup';
import { describeShareLinkFailure, shareLinkHeadline, type ShareLinkFailure } from './shareLinkNotice';

export type SharedLinkPlan =
    /** Nothing to open: the link holds no game. */
    | { kind: 'none' }
    /** Nothing opens; the recipient is told why. */
    | { kind: 'refuse'; failure: ShareLinkFailure; warning?: unknown[] }
    | {
        kind: 'open';
        mode: GameMode;
        moves: string[];
        fen?: string;
        rootComment?: string;
        rootResult?: RecordedResult;
        /** The study's variations, when they arrived whole and hold the main line. */
        tree?: { nodes: SavedMoveTreeNode[]; mainLinePinned: boolean; path?: number[] };
        /** The game opens, but part of the link did not (its variations). */
        failure?: ShareLinkFailure;
        warning?: unknown[];
    };

/** Reads the link's parameters; refuses rather than open part of a damaged link. */
export function planSharedLink(params: URLSearchParams): SharedLinkPlan {
    const rawFen = params.get('fen')?.trim() || undefined;
    const rawMoves = params.get('moves') || '';
    const rawTree = params.get('tree');
    const sharedMoveTree = decodeSavedMoveTreeParam(rawTree);
    const rawMode = params.get('mode');
    const rootComment = normalizeMoveComment(params.get('note'));
    const rootResult = normalizeRecordedResult(params.get('rootResult'));
    if (isMoveImportTextTooLarge(rawMoves)) {
        return { kind: 'refuse', failure: { kind: 'too-long' }, warning: ['Ignored oversized shared Xiangqi line.'] };
    }
    const moves = extractUciMoveLine(rawMoves);
    const mode = isSavedGameMode(rawMode) ? rawMode : 'PvP';
    // Check the raw text: extraction stops at the cap, so its length cannot tell.
    if (hasTooManyUciMoves(rawMoves)) {
        return { kind: 'refuse', failure: { kind: 'too-many-moves' }, warning: ['Ignored oversized shared Xiangqi line.'] };
    }
    // Share-link moves are machine-written UCI, so any non-move token means the link was
    // damaged; refuse rather than silently drop moves. Commas and semicolons separate too,
    // for hand-typed links.
    const tokens = rawMoves.trim().split(/[\s,;|]+/).filter(Boolean);
    const unreadableToken = tokens.find((token) => !/^[a-i][0-9][a-i][0-9]$/i.test(token));
    if (unreadableToken !== undefined) {
        return {
            kind: 'refuse',
            failure: { kind: 'unreadable-move', token: unreadableToken.slice(0, 12) },
            warning: ['Ignored shared Xiangqi link with unreadable moves:', rawMoves.slice(0, 80)],
        };
    }
    if (!rawFen && moves.length === 0 && !sharedMoveTree?.length && !rootComment && !rootResult) {
        // Every token parsed, so only an undecodable `tree` parameter remains.
        return rawTree || rawMoves.trim() ? { kind: 'refuse', failure: { kind: 'variations-only' } } : { kind: 'none' };
    }

    const validation = validateMoveSequence(moves, rawFen);
    if (!validation.ok) {
        return {
            kind: 'refuse',
            failure: validation.reason === 'Invalid start FEN'
                ? { kind: 'bad-start-position', reason: describeFenProblem(rawFen ?? '') ?? undefined }
                : { kind: 'illegal-move', moveNumber: (validation.failedIndex ?? 0) + 1, reason: validation.reason },
            warning: ['Ignored invalid shared Xiangqi link:', validation],
        };
    }

    const treeValidation = sharedMoveTree?.length ? validateMoveTree(sharedMoveTree, rawFen) : null;
    const treeContainsLine = sharedMoveTree?.length ? moveTreeContainsLine(sharedMoveTree, moves) : false;
    const canLoadTree = sharedMoveTree?.length ? treeValidation?.ok === true && treeContainsLine : false;
    const path = decodeSavedTreePathParam(params.get('path'), sharedMoveTree ?? undefined, moves);
    if (params.has('path') && (!canLoadTree || !path)) {
        return { kind: 'refuse', failure: { kind: 'study-location' } };
    }
    if (sharedMoveTree?.length && treeValidation && !treeValidation.ok && moves.length === 0 && !rawFen) {
        return { kind: 'refuse', failure: { kind: 'variations-only' }, warning: ['Ignored invalid shared Xiangqi variation tree:', treeValidation] };
    }

    const warning = sharedMoveTree?.length && treeValidation && !treeValidation.ok
        ? ['Ignored invalid shared Xiangqi variation tree:', treeValidation]
        : sharedMoveTree?.length && treeValidation?.ok && !treeContainsLine
            ? ['Ignored shared Xiangqi variation tree whose main line is missing:', moves.join(' ')]
            : undefined;
    return {
        kind: 'open',
        mode,
        moves,
        fen: rawFen,
        rootComment,
        rootResult,
        tree: sharedMoveTree?.length && canLoadTree ? { nodes: sharedMoveTree, mainLinePinned: params.get('main') === '1', path } : undefined,
        failure: rawTree && !canLoadTree ? { kind: 'variations' } : undefined,
        warning,
    };
}

/** The notice for a link that did not (fully) open, in the reader's language. */
export function sharedLinkNotice(failure: ShareLinkFailure, t: Translate) {
    return { tone: 'warning' as const, text: shareLinkHeadline(failure, t), detail: describeShareLinkFailure(failure, t) };
}
