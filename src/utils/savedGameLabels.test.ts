import { describe, expect, it } from 'vitest';
import { resultLabel } from './savedGameLabels';

describe('the badge on a game card', () => {
    it('names the three results a game can have', () => {
        expect(resultLabel('red')).toBe('Red wins');
        expect(resultLabel('black')).toBe('Black wins');
        expect(resultLabel('draw')).toBe('Draw');
    });

    it('says a game in progress is in progress', () => {
        expect(resultLabel('ongoing')).toBe('Ongoing');
    });

    it('does not call a game with no stored result a draw', () => {
        // `normalizeSavedGame` drops an unrecognised result, so a missing one is reachable.
        expect(resultLabel(undefined)).toBe('No result');
    });
});
