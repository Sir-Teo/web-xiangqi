import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { catalogue as zhHant } from '../i18n/zh-Hant';
import { catalogue as vi } from '../i18n/vi';
import { importErrorText, importError, importProblemText, type ImportProblem } from './importProblem';
import { setupProblemText, type SetupProblem } from './positionSetup';
import { planMoveLineImport } from './moveLineImportPlan';
import { validateMoveSequence, validateMoveTree } from './moveValidation';

const SETUP: SetupProblem[] = [
    { code: 'advisorPoint', piece: 'A' }, { code: 'elephantPoint', piece: 'b' }, { code: 'generalPalace', piece: 'K' },
    { code: 'soldierBehind', piece: 'P' }, { code: 'soldierFile', piece: 'p' }, { code: 'soldiersOneFile', side: 'w' },
    { code: 'oneGeneral', side: 'b' }, ...['A', 'B', 'N', 'R', 'C', 'P'].map((type) => ({ code: 'tooMany' as const, side: 'w' as const, type, limit: 2 })),
    { code: 'generalsMissing' }, { code: 'generalsFacing' }, { code: 'waitingInCheck', side: 'b' },
    { code: 'fenShape' }, { code: 'fenLayout' }, { code: 'fenSide', seen: 'x' },
    { code: 'fenCounter', counter: 'halfmove', minimum: 0 }, { code: 'fenCounter', counter: 'fullmove', minimum: 1 },
];

const IMPORT: ImportProblem[] = [
    { code: 'lineTooLarge', max: 1024 }, { code: 'studyTooLarge', maxLine: 1024, maxNodes: 4096 },
    { code: 'resultInvalid' }, { code: 'resultDisagrees' }, { code: 'noMoves' }, { code: 'xqfUnreadable' },
    { code: 'timeout' }, { code: 'readerFailed' }, { code: 'unreadable' }, { code: 'sendFailed' }, { code: 'cancelled' },
    { code: 'fen', from: 'field', setup: { code: 'generalsFacing' } }, { code: 'fen', from: 'record', setup: { code: 'fenShape' } },
    { code: 'notationRejected', token: 'C2=5' },
    { code: 'illegalMove', number: 3, move: 'a0a9', reason: 'rook path blocked' },
    { code: 'illegalVariation', move: 'a0a9', reason: 'horse leg blocked' }, { code: 'fileMove', move: 'h0g2', reason: 'horse leg blocked' },
];

/** English words a Chinese sentence must not carry; format names and tokens are fine. */
const ENGLISH_WORD = /\b(?!FEN\b|PGN\b|XQF\b|WXF\b|Result\b|MB\b)[A-Za-z]{3,}\b/;

describe('import and setup problems in the reader\'s language', () => {
    it('word every problem in English as the plan reports it', () => {
        expect(setupProblemText({ code: 'generalsFacing' })).toBe('The generals face each other on an open file.');
        expect(setupProblemText({ code: 'tooMany', side: 'w', type: 'R', limit: 2 })).toBe('Red can have at most 2 chariots.');
        expect(setupProblemText({ code: 'waitingInCheck', side: 'b' })).toBe("Black's general is in check, but it is Red's move.");
        expect(importProblemText({ code: 'illegalMove', number: 3, move: 'a0a9', reason: 'rook path blocked' })).toBe('Move 3 a0a9: Chariot path is blocked.');
        const plan = planMoveLineImport('', '4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1', { validateMoveSequence, validateMoveTree });
        expect(plan.kind).toBe('error');
        if (plan.kind === 'error') expect(importProblemText(plan.problem)).toBe(plan.message);
    });

    it('have Chinese and Vietnamese wording for every problem, with no English left in Chinese', () => {
        for (const [name, messages, chinese] of [['zh-Hans', zhHans.messages, true], ['zh-Hant', zhHant.messages, true], ['vi', vi.messages, false]] as const) {
            const t = createTranslator(messages);
            for (const problem of SETUP) {
                const text = setupProblemText(problem, t, name);
                expect(text, `${name} ${problem.code}`).not.toBe(setupProblemText(problem));
                if (chinese) expect(text, `${name} ${problem.code}`).not.toMatch(ENGLISH_WORD);
            }
            for (const problem of IMPORT) {
                const text = importProblemText(problem, t, name);
                expect(text, `${name} ${problem.code}`).not.toBe(importProblemText(problem));
                if (chinese) expect(text.replace(/C2=5|a0a9|h0g2/g, ''), `${name} ${problem.code}`).not.toMatch(ENGLISH_WORD);
            }
        }
    });

    it('carries the problem on errors from the reader, and falls back to the message', () => {
        const zh = createTranslator(zhHans.messages);
        expect(importErrorText(importError({ code: 'timeout' }), 'fallback', zh)).toBe(importProblemText({ code: 'timeout' }, zh));
        expect(importErrorText(new Error('Plain'), 'fallback', zh)).toBe('Plain');
        expect(importErrorText('not an error', 'fallback', zh)).toBe('fallback');
    });
});
