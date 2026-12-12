import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { formatMoveRuleHint } from './moveRuleHints';
import { setupProblemText, type SetupProblem } from './positionSetup';
import '../i18n/messages/en/fileProblems';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Why a CCBridge file or a PGN collection could not be read, as data. The readers run in
 * workers and throw it inside a `FileProblemError`, whose `message` is the English sentence;
 * the page words it in the reader's language with `fileProblemText`.
 */
export type FileProblem =
    | { code: 'cbrNotRecord' | 'cbrOlder' | 'cbrShort' | 'cbrNoPieces' | 'cbrPage' }
    | { code: 'cbrLayout'; layout: number }
    | { code: 'cbrPiece'; piece: number; square: string }
    | { code: 'cbrSetup'; setup: SetupProblem }
    | { code: 'cbrMovesShort' | 'cbrNoteShort'; byte: number }
    | { code: 'cbrFlags'; byte: number; flags: number }
    | { code: 'cbrNodes' | 'cbrLine'; max: number }
    | { code: 'cblNotLibrary' | 'cblOlder' | 'cblShortHeader' | 'cblShortDirectory' | 'cblSeveral' | 'cblOnlyPages' | 'cblEmpty' | 'cblNoGamesOnlyPages' }
    | { code: 'cblSlotShort' | 'cblSlotDamaged'; slot: number }
    | { code: 'pgnUnclosedComment' | 'pgnHeaderInMoves' | 'pgnResultHeader' | 'pgnVariationNote' | 'pgnVariationNoMove' | 'pgnEmptyVariation' }
    | { code: 'pgnResultInVariation' | 'pgnMovesAfterResult' | 'pgnUnclosedVariation' | 'pgnNoMoves' | 'pgnResultDisagrees' | 'pgnNoGames' }
    | { code: 'pgnUnrecognized'; near: string }
    | { code: 'pgnDuplicateHeader'; header: string }
    | { code: 'pgnVariant'; variant: string }
    /** No `setup` when the FEN draws a legal board that a game still could not reach. */
    | { code: 'pgnFen'; setup?: SetupProblem }
    | { code: 'pgnMoveNoteTooLong' | 'pgnStartNoteTooLong' | 'pgnNodes' | 'pgnLine'; max: number }
    | { code: 'pgnUnsupportedMove'; move: string }
    /** `reason` is a rules reason from `validateMoveStr`, worded by `formatMoveRuleHint`. */
    | { code: 'pgnIllegalMove'; move: string; reason?: string }
    | { code: 'collectionTooLarge' | 'collectionTooManyGames'; max: number }
    | { code: 'collectionNoGames' | 'collectionUnreadable' }
    /** One game of several went wrong; `title` is the game's own, as the file has it. */
    | { code: 'game'; number: number; title?: string; problem: FileProblem };

/** What a collection preview left out or cut short. */
export type CollectionNotice =
    | { code: 'listedFirst'; found: number; listed: number }
    | { code: 'pages'; count: number }
    | { code: 'refused'; games: { number: number; title?: string }[] };

type Code = FileProblem['code'];
const PLAIN_KEYS: Partial<Record<Code, MessageKey>> = {
    cbrNotRecord: 'file.cbr.notRecord',
    cbrOlder: 'file.cbr.older',
    cbrShort: 'file.cbr.short',
    cbrNoPieces: 'file.cbr.noPieces',
    cbrPage: 'file.cbr.page',
    cblNotLibrary: 'file.cbl.notLibrary',
    cblOlder: 'file.cbl.older',
    cblShortHeader: 'file.cbl.shortHeader',
    cblShortDirectory: 'file.cbl.shortDirectory',
    cblSeveral: 'file.cbl.several',
    cblOnlyPages: 'file.cbl.onlyPages',
    cblEmpty: 'file.cbl.empty',
    cblNoGamesOnlyPages: 'file.cbl.noGamesOnlyPages',
    pgnUnclosedComment: 'file.pgn.unclosedComment',
    pgnHeaderInMoves: 'file.pgn.headerInMoves',
    pgnResultHeader: 'file.pgn.resultHeader',
    pgnVariationNote: 'file.pgn.variationNote',
    pgnVariationNoMove: 'file.pgn.variationNoMove',
    pgnEmptyVariation: 'file.pgn.emptyVariation',
    pgnResultInVariation: 'file.pgn.resultInVariation',
    pgnMovesAfterResult: 'file.pgn.movesAfterResult',
    pgnUnclosedVariation: 'file.pgn.unclosedVariation',
    pgnNoMoves: 'file.pgn.noMoves',
    pgnResultDisagrees: 'file.pgn.resultDisagrees',
    pgnNoGames: 'file.pgn.noGames',
    collectionNoGames: 'file.collection.noGames',
    collectionUnreadable: 'file.collection.unreadable',
    cbrMovesShort: 'file.cbr.movesShort',
    cbrNoteShort: 'file.cbr.noteShort',
    cbrNodes: 'file.cbr.nodes',
    cbrLine: 'file.cbr.line',
    cblSlotShort: 'file.cbl.slotShort',
    cblSlotDamaged: 'file.cbl.slotDamaged',
    pgnMoveNoteTooLong: 'file.pgn.moveNoteTooLong',
    pgnStartNoteTooLong: 'file.pgn.startNoteTooLong',
    pgnNodes: 'file.pgn.nodes',
    pgnLine: 'file.pgn.line',
    collectionTooLarge: 'file.collection.tooLarge',
    collectionTooManyGames: 'file.collection.tooManyGames',
};

const numberFormat = (locale: string) => (value: number) => value.toLocaleString(locale === 'en' ? 'en-US' : locale);

/** A file problem as one or two sentences in the reader's language. */
export function fileProblemText(problem: FileProblem, t: Translate = englishTranslate, locale = 'en'): string {
    const count = numberFormat(locale);
    switch (problem.code) {
        case 'cbrLayout': return t('file.cbr.layout', { layout: problem.layout });
        case 'cbrPiece': return t('file.cbr.piece', { piece: problem.piece, square: problem.square });
        case 'cbrSetup': return t('file.cbr.setup', { problem: setupProblemText(problem.setup, t, locale) });
        case 'cbrFlags': return t('file.cbr.flags', { byte: problem.byte, flags: problem.flags });
        case 'pgnUnrecognized': return t('file.pgn.unrecognized', { near: problem.near });
        case 'pgnDuplicateHeader': return t('file.pgn.duplicateHeader', { header: problem.header });
        case 'pgnVariant': return t('file.pgn.variant', { variant: problem.variant });
        case 'pgnFen':
            return t('file.pgn.fen', { problem: problem.setup ? setupProblemText(problem.setup, t, locale) : t('file.pgn.fenUnreachable') });
        case 'pgnUnsupportedMove': return t('file.pgn.unsupportedMove', { move: problem.move });
        case 'pgnIllegalMove': return t('file.pgn.illegalMove', { move: problem.move, reason: formatMoveRuleHint(problem.reason, t) });
        case 'game': {
            const inner = fileProblemText(problem.problem, t, locale);
            return problem.title
                ? t('file.gameTitled', { number: count(problem.number), title: problem.title, problem: inner })
                : t('file.game', { number: count(problem.number), problem: inner });
        }
        default: {
            const params: Record<string, string | number> = {};
            if ('byte' in problem) params.byte = problem.byte;
            if ('slot' in problem) params.slot = problem.slot;
            if ('max' in problem) params.max = count(problem.max);
            return t(PLAIN_KEYS[problem.code]!, params);
        }
    }
}

function gameLabel(game: { number: number; title?: string }, t: Translate, locale: string): string {
    const number = numberFormat(locale)(game.number);
    return game.title ? t('file.gameLabelTitled', { number, title: game.title }) : t('file.gameLabel', { number });
}

/** A collection notice in the reader's language; long game lists name three and count the rest. */
export function collectionNoticeText(notice: CollectionNotice, t: Translate = englishTranslate, locale = 'en'): string {
    const count = numberFormat(locale);
    switch (notice.code) {
        case 'listedFirst': return t('file.notice.listedFirst', { found: count(notice.found), listed: count(notice.listed) });
        case 'pages': return t(notice.count === 1 ? 'file.notice.pagesOne' : 'file.notice.pagesMany', { count: count(notice.count) });
        case 'refused': {
            const labels = notice.games.map((game) => gameLabel(game, t, locale));
            const named = labels.slice(0, 3).join(t('file.listSeparator'));
            const games = labels.length > 3 ? t('file.listMore', { items: named, count: count(labels.length - 3) }) : named;
            return t(notice.games.length === 1 ? 'file.notice.refusedOne' : 'file.notice.refusedMany', { games });
        }
    }
}

/** A damaged or unsupported file; `message` is the English sentence, `problem` the data behind it. */
export class FileProblemError extends Error {
    readonly problem: FileProblem;
    constructor(problem: FileProblem) {
        super(fileProblemText(problem));
        this.name = 'FileProblemError';
        this.problem = problem;
    }
}

const SHAPED_CODES = new Set<string>([
    ...Object.keys(PLAIN_KEYS),
    'cbrLayout', 'cbrPiece', 'cbrSetup', 'cbrFlags', 'pgnUnrecognized', 'pgnDuplicateHeader', 'pgnVariant', 'pgnFen',
    'pgnUnsupportedMove', 'pgnIllegalMove', 'game',
]);

/** The problem an error from a file reader carries, if it names one this page can word. */
export function fileProblemOf(error: unknown): FileProblem | undefined {
    const problem = (error as { problem?: unknown } | null)?.problem as { code?: unknown } | undefined;
    return problem && typeof problem === 'object' && typeof problem.code === 'string' && SHAPED_CODES.has(problem.code)
        ? problem as FileProblem
        : undefined;
}
