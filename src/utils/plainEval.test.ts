import { describe, expect, it } from 'vitest';
import { describeAdvantage, describeStandingPlain } from './plainEval';
import { MATE_SCORE_BASE } from './engineEvalReading';

describe('describeAdvantage', () => {
    it('reads small scores as level from either side', () => {
        expect(describeAdvantage(0)).toBe('Level');
        expect(describeAdvantage(34)).toBe('Level');
        expect(describeAdvantage(-34)).toBe('Level');
    });

    it('names the side that is better and by how much', () => {
        expect(describeAdvantage(41)).toBe('Red is slightly better');
        expect(describeAdvantage(-41)).toBe('Black is slightly better');
        expect(describeAdvantage(150)).toBe('Red is better');
        expect(describeAdvantage(-250)).toBe('Black is clearly better');
        expect(describeAdvantage(900)).toBe('Red is winning');
    });

    it('says mate in words', () => {
        expect(describeAdvantage(MATE_SCORE_BASE - 3)).toBe('Red mates in 3');
        expect(describeAdvantage(-(MATE_SCORE_BASE - 5))).toBe('Black mates in 5');
    });

    it('has nothing to say without a score', () => {
        expect(describeAdvantage(null)).toBeNull();
        expect(describeAdvantage(Number.NaN)).toBeNull();
    });
});

describe('describeStandingPlain', () => {
    it('turns the engine panel standings into words', () => {
        expect(describeStandingPlain('Best')).toBe('Best');
        expect(describeStandingPlain('Not exact')).toBe('Still searching');
        expect(describeStandingPlain('Equal')).toBe('As good');
        expect(describeStandingPlain('0.3 behind')).toBe('Nearly as good');
        expect(describeStandingPlain('1.1 behind')).toBe('Weaker');
        expect(describeStandingPlain('2.4 behind')).toBe('Much weaker');
        expect(describeStandingPlain('Gets mated')).toBe('Loses');
        expect(describeStandingPlain('Mate in 3')).toBe('Mate in 3');
    });
});
