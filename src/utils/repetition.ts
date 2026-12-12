import type { Translate } from '../i18n/core';
import { utilsEnglishTranslate } from '../i18n/utilsEnglish';
import { boardToFen, type BoardState, type Side } from './xiangqi';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Repetition detection. Classifies perpetual check from the move records (the checker must vary
 * or lose); chases are not adjudicated here, so a cycle without perpetual check reports `unforced`.
 */

export const REPETITION_REPORT_THRESHOLD = 3;

export type RepetitionVerdict =
    /** Drawn, unless a chase this module cannot see is involved. */
    | 'unforced'
    | 'red-perpetual-check'
    | 'black-perpetual-check'
    /** Both sides checked throughout: a draw. */
    | 'mutual-perpetual-check';

export interface RepetitionReport {
    /** Visits to the current position in this line, itself included. */
    occurrences: number;
    verdict: RepetitionVerdict;
    mustVary: Side | null;
}

export interface RepetitionPly {
    board: BoardState;
    /** Whose turn it is *after* this move. */
    sideToMove: Side;
    /** Whether this move left the opponent in check. */
    inCheck: boolean;
}

/** Pieces and side to move; move counters are excluded or no position would ever repeat. */
export function positionKey(board: BoardState, sideToMove: Side): string {
    return boardToFen(board, sideToMove, 1).split(' ').slice(0, 2).join(' ');
}

function verdictFor(redCheckedThroughout: boolean, blackCheckedThroughout: boolean): RepetitionVerdict {
    if (redCheckedThroughout && blackCheckedThroughout) return 'mutual-perpetual-check';
    if (redCheckedThroughout) return 'red-perpetual-check';
    if (blackCheckedThroughout) return 'black-perpetual-check';
    return 'unforced';
}

/**
 * The cycle is everything since the previous visit; a side checks perpetually if every one of its
 * moves in it gave check.
 */
export function describeRepetition(
    rootBoard: BoardState,
    rootSideToMove: Side,
    line: RepetitionPly[]
): RepetitionReport {
    return describeRepetitionWithKeys(rootBoard, rootSideToMove, line, positionKey);
}

/** Caches position keys per immutable board snapshot (weakly held). */
export function createRepetitionAnalyzer(): typeof describeRepetition {
    const keys = new WeakMap<BoardState, Partial<Record<Side, string>>>();
    const cachedKey = (board: BoardState, side: Side): string => {
        let entry = keys.get(board);
        if (!entry) {
            entry = {};
            keys.set(board, entry);
        }
        return entry[side] ?? (entry[side] = positionKey(board, side));
    };
    return (root, side, line) => describeRepetitionWithKeys(root, side, line, cachedKey);
}

function describeRepetitionWithKeys(
    rootBoard: BoardState,
    rootSideToMove: Side,
    line: RepetitionPly[],
    keyFor: typeof positionKey,
): RepetitionReport {
    const currentBoard = line.length ? line[line.length - 1].board : rootBoard;
    const currentSide = line.length ? line[line.length - 1].sideToMove : rootSideToMove;
    const currentKey = keyFor(currentBoard, currentSide);

    // -1 is the root.
    const visits: number[] = [];
    if (keyFor(rootBoard, rootSideToMove) === currentKey) visits.push(-1);
    line.forEach((ply, index) => {
        if (keyFor(ply.board, ply.sideToMove) === currentKey) visits.push(index);
    });

    const occurrences = visits.length;
    if (occurrences < 2) {
        return { occurrences: Math.max(1, occurrences), verdict: 'unforced', mustVary: null };
    }

    const previousVisit = visits[visits.length - 2];
    const cycle = line.slice(previousVisit + 1);

    let redMoves = 0;
    let blackMoves = 0;
    let redChecks = 0;
    let blackChecks = 0;
    for (const ply of cycle) {
        const mover: Side = ply.sideToMove === 'w' ? 'b' : 'w';
        if (mover === 'w') {
            redMoves += 1;
            if (ply.inCheck) redChecks += 1;
        } else {
            blackMoves += 1;
            if (ply.inCheck) blackChecks += 1;
        }
    }

    const redCheckedThroughout = redMoves > 0 && redChecks === redMoves;
    const blackCheckedThroughout = blackMoves > 0 && blackChecks === blackMoves;
    const verdict = verdictFor(redCheckedThroughout, blackCheckedThroughout);

    return {
        occurrences,
        verdict,
        mustVary: verdict === 'red-perpetual-check' ? 'w' : verdict === 'black-perpetual-check' ? 'b' : null,
    };
}

export function shouldReportRepetition(report: RepetitionReport): boolean {
    // Report perpetual check at once, before the checker repeats it into a loss.
    if (report.verdict !== 'unforced') return report.occurrences >= 2;
    return report.occurrences >= REPETITION_REPORT_THRESHOLD;
}

export function formatRepetitionHeadline(report: RepetitionReport, t: Translate = utilsEnglishTranslate): string {
    switch (report.verdict) {
        case 'red-perpetual-check':
            return t('ut.repetition.redHeadline');
        case 'black-perpetual-check':
            return t('ut.repetition.blackHeadline');
        case 'mutual-perpetual-check':
            return t('ut.repetition.mutualHeadline');
        default:
            return t('ut.repetition.repeatedHeadline', { count: report.occurrences });
    }
}

export function formatRepetitionRule(report: RepetitionReport, t: Translate = utilsEnglishTranslate): string {
    switch (report.verdict) {
        case 'red-perpetual-check':
            return t('ut.repetition.redRule');
        case 'black-perpetual-check':
            return t('ut.repetition.blackRule');
        case 'mutual-perpetual-check':
            return t('ut.repetition.mutualRule');
        default:
            return t('ut.repetition.unforcedRule');
    }
}
