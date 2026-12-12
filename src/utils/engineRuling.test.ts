import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { utilsEnglishTranslate } from '../i18n/utilsEnglish';
import { parseEngineRuleJudge } from './engineRuleJudge';
import { rulingGameOverReason, rulingResult, rulingText } from './engineRuling';

const judge = (line: string) => parseEngineRuleJudge(line)!;

describe('engine rulings', () => {
    it('gives the result and the reason for the side to move', () => {
        // Red to move and the claim is a loss: Red checked perpetually.
        const check = judge('rulejudge claim outcome loss value -32000 reason perpetual-check');
        expect(rulingResult(check, 'w')).toBe('black-wins');
        expect(rulingResult(check, 'b')).toBe('red-wins');
        expect(rulingGameOverReason(check)).toBe('perpetual-check');
        expect(rulingText(check, 'w', utilsEnglishTranslate)).toBe('Asian rules (approximate): Red loses for perpetual check.');

        const chase = judge('rulejudge claim outcome win value 32000 reason perpetual-chase');
        expect(rulingResult(chase, 'w')).toBe('red-wins');
        expect(rulingText(chase, 'w', utilsEnglishTranslate)).toBe('Asian rules (approximate): Black loses for perpetual chase.');
        expect(rulingGameOverReason(chase)).toBe('perpetual-chase');
    });

    it('words each draw and tells a mutual perpetual check from a plain repetition', () => {
        const cases: [string, string, string][] = [
            ['repetition', 'repetition', 'a draw by repetition.'],
            ['perpetual-check', 'mutual-check', 'both sides checked perpetually, so a draw.'],
            ['perpetual-chase', 'repetition', 'a draw by repetition.'],
            ['rule60', 'rule60', 'a draw, sixty moves without a capture.'],
            ['material', 'material', 'a draw, as neither side can mate.'],
        ];
        for (const [reason, gameOver, words] of cases) {
            const ruling = judge(`rulejudge claim outcome draw value 0 reason ${reason}`);
            expect(rulingResult(ruling, 'b')).toBe('draw');
            expect(rulingGameOverReason(ruling)).toBe(gameOver);
            expect(rulingText(ruling, 'b', utilsEnglishTranslate)).toBe(`Asian rules (approximate): ${words}`);
        }
    });

    it('has no result without a claim, and says so in every language', () => {
        const none = judge('rulejudge none');
        expect(rulingResult(none, 'w')).toBeNull();
        expect(rulingGameOverReason(none)).toBeNull();
        const t = createTranslator(zhHans.messages);
        expect(rulingText(none, 'w', t)).toBe('亚洲规则（近似）：引擎暂无裁决。');
        expect(rulingText(judge('rulejudge claim outcome loss value -32000 reason perpetual-chase'), 'b', t)).toBe('亚洲规则（近似）：黑方长捉判负。');
        expect(rulingText(judge('rulejudge claim outcome loss value -32000 reason rule60'), 'w', t)).toBe('亚洲规则（近似）：红方判负。');
    });
});
