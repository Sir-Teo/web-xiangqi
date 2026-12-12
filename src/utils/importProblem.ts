import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { formatMoveRuleHint } from './moveRuleHints';
import { setupProblemText, type SetupProblem } from './positionSetup';
import type { FileProblem } from './fileProblem';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Why a pasted record or a dropped file could not be imported, as data. The import worker
 * finds it and the page words it in the reader's language with `importProblemText`; the
 * worker also sends the English sentence, which stays the error's `message`.
 */
export type ImportProblem =
    | { code: 'lineTooLarge'; max: number }
    | { code: 'studyTooLarge'; maxLine: number; maxNodes: number }
    | { code: 'resultInvalid' | 'resultDisagrees' | 'noMoves' | 'xqfUnreadable' }
    | { code: 'timeout' | 'readerFailed' | 'unreadable' | 'sendFailed' | 'cancelled' }
    | { code: 'fen'; from: 'field' | 'record'; setup: SetupProblem }
    | { code: 'notationRejected'; token: string }
    /** `reason` is a rules reason from `validateMoveStr`, worded by `formatMoveRuleHint`. */
    | { code: 'illegalMove'; number: number; move: string; reason?: string }
    | { code: 'illegalVariation' | 'fileMove'; move: string; reason?: string }
    /** A damaged or unsupported CCBridge file; `message` is its English sentence. */
    | { code: 'file'; file: FileProblem; message: string }
    /** A reason with no wording of its own, shown as it came. */
    | { code: 'other'; message: string };

type FileProblemWords = (problem: FileProblem, t: Translate, locale: string) => string;
let fileProblemWords: FileProblemWords | null = null;

/**
 * The direct importer supplies the words for file problems when it loads, so they stay out of
 * the first download; only that importer reports them.
 */
export function setFileProblemWords(words: FileProblemWords): void {
    fileProblemWords = words;
}

const PLAIN_KEYS = {
    resultInvalid: 'ut.import.resultInvalid',
    resultDisagrees: 'ut.import.resultDisagrees',
    noMoves: 'ut.import.noMoves',
    xqfUnreadable: 'ut.import.xqfUnreadable',
    timeout: 'ut.import.timeout',
    readerFailed: 'ut.import.readerFailed',
    unreadable: 'ut.import.unreadable',
    sendFailed: 'ut.import.sendFailed',
    cancelled: 'ut.import.cancelled',
} as const;

/** An import problem as one or two sentences in the reader's language. */
export function importProblemText(problem: ImportProblem, t: Translate = englishTranslate, locale = 'en'): string {
    const count = (value: number) => value.toLocaleString(locale === 'en' ? 'en-US' : locale);
    switch (problem.code) {
        case 'lineTooLarge':
            return t('ut.import.lineTooLarge', { max: problem.max });
        case 'studyTooLarge':
            return t('ut.import.studyTooLarge', { maxLine: problem.maxLine, maxNodes: problem.maxNodes });
        case 'fen':
            return t(problem.from === 'field' ? 'ut.import.fenField' : 'ut.import.fenRecord', { problem: setupProblemText(problem.setup, t, locale) });
        case 'notationRejected':
            return t('ut.import.notationRejected', { token: problem.token });
        case 'illegalMove':
            return t('ut.import.illegalMove', { number: count(problem.number), move: problem.move, reason: formatMoveRuleHint(problem.reason, t) });
        case 'illegalVariation':
        case 'fileMove':
            return t(problem.code === 'fileMove' ? 'ut.import.fileMove' : 'ut.import.illegalVariation', { move: problem.move, reason: formatMoveRuleHint(problem.reason, t) });
        case 'file':
            return fileProblemWords ? fileProblemWords(problem.file, t, locale) : problem.message;
        case 'other':
            return problem.message;
        default:
            return t(PLAIN_KEYS[problem.code]);
    }
}

/** An `Error` that carries its problem across the worker boundary. */
export function importError(problem: ImportProblem): Error & { problem: ImportProblem } {
    return Object.assign(new Error(importProblemText(problem)), { problem });
}

/** The words for an error from the import reader: its problem translated, else its message. */
export function importErrorText(error: unknown, fallback: string, t: Translate = englishTranslate, locale = 'en'): string {
    const problem = (error as { problem?: ImportProblem } | null)?.problem;
    if (problem && typeof problem === 'object' && typeof problem.code === 'string') return importProblemText(problem, t, locale);
    return error instanceof Error && error.message ? error.message : fallback;
}
