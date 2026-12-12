import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { catalogue as zhHant } from '../i18n/zh-Hant';
import { catalogue as vi } from '../i18n/vi';
import { collectionNoticeText, FileProblemError, fileProblemOf, fileProblemText, type CollectionNotice, type FileProblem } from './fileProblem';
import { importProblemText, setFileProblemWords } from './importProblem';
import { parsePgnCollection } from './pgnCollection';

const PROBLEMS: FileProblem[] = [
    ...(['cbrNotRecord', 'cbrOlder', 'cbrShort', 'cbrNoPieces', 'cbrPage'] as const).map((code) => ({ code })),
    { code: 'cbrLayout', layout: 1 }, { code: 'cbrPiece', piece: 24, square: 'a9' }, { code: 'cbrSetup', setup: { code: 'oneGeneral', side: 'b' } },
    { code: 'cbrMovesShort', byte: 2214 }, { code: 'cbrNoteShort', byte: 2214 }, { code: 'cbrFlags', byte: 2214, flags: 9 },
    { code: 'cbrNodes', max: 8192 }, { code: 'cbrLine', max: 1024 },
    ...(['cblNotLibrary', 'cblOlder', 'cblShortHeader', 'cblShortDirectory', 'cblSeveral', 'cblOnlyPages', 'cblEmpty', 'cblNoGamesOnlyPages'] as const).map((code) => ({ code })),
    { code: 'cblSlotShort', slot: 2 }, { code: 'cblSlotDamaged', slot: 1 },
    ...(['pgnUnclosedComment', 'pgnHeaderInMoves', 'pgnResultHeader', 'pgnVariationNote', 'pgnVariationNoMove', 'pgnEmptyVariation',
        'pgnResultInVariation', 'pgnMovesAfterResult', 'pgnUnclosedVariation', 'pgnNoMoves', 'pgnResultDisagrees', 'pgnNoGames'] as const).map((code) => ({ code })),
    { code: 'pgnUnrecognized', near: '{{' }, { code: 'pgnDuplicateHeader', header: 'Red' }, { code: 'pgnVariant', variant: 'chess' },
    { code: 'pgnFen', setup: { code: 'generalsFacing' } }, { code: 'pgnFen' },
    { code: 'pgnMoveNoteTooLong', max: 4000 }, { code: 'pgnStartNoteTooLong', max: 4000 }, { code: 'pgnNodes', max: 8192 }, { code: 'pgnLine', max: 1024 },
    { code: 'pgnUnsupportedMove', move: 'C2=5' }, { code: 'pgnIllegalMove', move: 'h9h8', reason: 'horse leg blocked' }, { code: 'pgnIllegalMove', move: 'h9h8' },
    { code: 'collectionTooLarge', max: 8_000_000 }, { code: 'collectionTooManyGames', max: 500 },
    { code: 'collectionNoGames' }, { code: 'collectionUnreadable' },
    { code: 'game', number: 3, problem: { code: 'pgnUnclosedVariation' } },
    { code: 'game', number: 2, title: '例2', problem: { code: 'cbrMovesShort', byte: 40 } },
];

const NOTICES: CollectionNotice[] = [
    { code: 'listedFirst', found: 503, listed: 500 }, { code: 'pages', count: 1 }, { code: 'pages', count: 4 },
    { code: 'refused', games: [{ number: 3, title: '例3' }] },
    { code: 'refused', games: [1, 2, 3, 4, 5].map((number) => ({ number })) },
];

/** English words a Chinese sentence must not carry; format names and the sample values are fine. */
const ENGLISH_WORD = /\b(?!FEN\b|PGN\b|Result\b|cbr\b|cbl\b|chess\b|Red\b)[A-Za-z]{3,}\b/;
const LOCALES = [['zh-Hans', zhHans.messages, true], ['zh-Hant', zhHant.messages, true], ['vi', vi.messages, false]] as const;

describe('file problems in the reader\'s language', () => {
    it('keep the English sentences the readers have always given', () => {
        expect(fileProblemText({ code: 'cbrSetup', setup: { code: 'oneGeneral', side: 'b' } })).toBe('The CCBridge position cannot be set up: Black needs exactly one general.');
        expect(fileProblemText({ code: 'cbrNodes', max: 8192 })).toBe('This CCBridge game has more than 8,192 moves across its variations.');
        expect(fileProblemText({ code: 'game', number: 3, title: '例3', problem: { code: 'cbrMovesShort', byte: 7 } })).toBe('Game 3 “例3”: The CCBridge move list is cut short at byte 7.');
        expect(fileProblemText({ code: 'collectionTooLarge', max: 8_000_000 })).toBe('Collection exceeds 8,000,000 characters. Split it into smaller files.');
        expect(collectionNoticeText({ code: 'refused', games: [1, 2, 3, 4, 5].map((number) => ({ number })) }))
            .toBe('Games 1, 2, 3 and 2 more hold moves the rules refuse; each branch stops at the first one.');
        expect(() => parsePgnCollection('1. h2e2 h9g7 (1... h9h8) *')).toThrow(/^Game 1: Illegal move h9h8: /);
    });

    it('are worded in Chinese and Vietnamese, with no English left in Chinese', () => {
        for (const [name, messages, chinese] of LOCALES) {
            const t = createTranslator(messages);
            for (const problem of PROBLEMS) {
                const text = fileProblemText(problem, t, name);
                expect(text, `${name} ${problem.code}`).not.toBe(fileProblemText(problem));
                if (chinese) expect(text.replace(/C2=5|h9h8|\{\{/g, ''), `${name} ${problem.code}`).not.toMatch(ENGLISH_WORD);
            }
            for (const notice of NOTICES) {
                const text = collectionNoticeText(notice, t, name);
                expect(text, `${name} ${notice.code}`).not.toBe(collectionNoticeText(notice));
                if (chinese) expect(text, `${name} ${notice.code}`).not.toMatch(ENGLISH_WORD);
            }
        }
    });

    it('travel inside errors, and the direct importer words them once it has loaded', () => {
        const error = new FileProblemError({ code: 'cblSeveral' });
        expect(fileProblemOf(error)).toEqual({ code: 'cblSeveral' });
        expect(fileProblemOf(new Error('x'))).toBeUndefined();
        expect(fileProblemOf(Object.assign(new Error('x'), { problem: { code: 'noMoves' } }))).toBeUndefined();
        const zh = createTranslator(zhHans.messages);
        const problem = { code: 'file', file: { code: 'cblSeveral' }, message: error.message } as const;
        setFileProblemWords(fileProblemText);
        expect(importProblemText(problem, zh, 'zh-Hans')).toBe(fileProblemText({ code: 'cblSeveral' }, zh, 'zh-Hans'));
    });
});
