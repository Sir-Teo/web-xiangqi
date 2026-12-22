import { describe, expect, it } from 'vitest';
import { nextTodayStep, TODAY_OPENING_LINES } from './today';

describe('nextTodayStep', () => {
    const work = { mistakes: 12, openings: 9, dailyDone: false };
    it('asks mistakes, then a few opening lines, then the daily puzzle', () => {
        expect(nextTodayStep(work)).toBe('mistakes');
        expect(nextTodayStep(work, { askedMistakes: true, lines: 0 })).toBe('opening');
        expect(nextTodayStep(work, { askedMistakes: true, lines: TODAY_OPENING_LINES })).toBe('puzzle');
        expect(nextTodayStep({ ...work, dailyDone: true }, { askedMistakes: true, lines: TODAY_OPENING_LINES })).toBeNull();
    });
    it('skips what is not due', () => {
        expect(nextTodayStep({ mistakes: 0, openings: 0, dailyDone: false })).toBe('puzzle');
        expect(nextTodayStep({ mistakes: 0, openings: 1, dailyDone: true })).toBe('opening');
        expect(nextTodayStep({ mistakes: 0, openings: 0, dailyDone: true })).toBeNull();
    });
});
