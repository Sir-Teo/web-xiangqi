import { describe, expect, it } from 'vitest';
import { engineRuleWinner, isEngineRuleJudgeLine, parseEngineRuleJudge } from './engineRuleJudge';

describe('reading the engine\'s rule judgement', () => {
    it('reads no claim', () => {
        expect(parseEngineRuleJudge('rulejudge none')).toEqual({ claim: false });
        expect(parseEngineRuleJudge('  rulejudge none\n')).toEqual({ claim: false });
    });

    it('reads each kind of claim', () => {
        expect(parseEngineRuleJudge('rulejudge claim outcome draw value 0 reason repetition'))
            .toEqual({ claim: true, outcome: 'draw', value: 0, reason: 'repetition' });
        expect(parseEngineRuleJudge('rulejudge claim outcome loss value -32000 reason perpetual-check'))
            .toEqual({ claim: true, outcome: 'loss', value: -32000, reason: 'perpetual-check' });
        expect(parseEngineRuleJudge('rulejudge claim outcome win value 32000 reason perpetual-chase'))
            .toEqual({ claim: true, outcome: 'win', value: 32000, reason: 'perpetual-chase' });
        expect(parseEngineRuleJudge('rulejudge claim outcome draw value 0 reason rule60'))
            .toMatchObject({ reason: 'rule60' });
        expect(parseEngineRuleJudge('rulejudge claim outcome draw value 0 reason material'))
            .toMatchObject({ reason: 'material' });
    });

    it('refuses what it cannot read rather than guessing', () => {
        for (const line of [
            '',
            'bestmove h2e2',
            'rulejudge',
            'rulejudge claim outcome other value 7 reason repetition',
            'rulejudge claim outcome draw value 0',
            'rulejudge claim outcome draw value 0 reason stalemate',
            'rulejudge claim outcome draw value x reason repetition',
            'info string rulejudge none',
        ]) {
            expect(parseEngineRuleJudge(line), line).toBeNull();
        }
    });

    it('recognises the reply even when it cannot read it, so a caller stops waiting', () => {
        expect(isEngineRuleJudgeLine('rulejudge claim outcome other value 7')).toBe(true);
        expect(isEngineRuleJudgeLine('rulejudge none')).toBe(true);
        expect(isEngineRuleJudgeLine('info string rulejudge none')).toBe(false);
    });
});

describe('who a claim makes the winner', () => {
    const claim = (outcome: 'draw' | 'win' | 'loss') =>
        ({ claim: true as const, outcome, value: 0, reason: 'perpetual-check' as const });

    it('turns the side to move\'s outcome into a side', () => {
        expect(engineRuleWinner(claim('loss'), 'w')).toBe('b');
        expect(engineRuleWinner(claim('loss'), 'b')).toBe('w');
        expect(engineRuleWinner(claim('win'), 'w')).toBe('w');
        expect(engineRuleWinner(claim('draw'), 'b')).toBe('draw');
    });

    it('names nobody when there is no claim', () => {
        expect(engineRuleWinner({ claim: false }, 'w')).toBeNull();
    });
});
