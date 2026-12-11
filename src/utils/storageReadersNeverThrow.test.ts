import { describe, expect, it } from 'vitest';
import { normalizeSavedGames, normalizeSavedGame, normalizeSavedMoveTree } from './gameLibrary';
import { readAutoSavedGame } from './autoSave';
import { parseMistakeQueue } from './mistakeQueue';
import { parsePuzzleProgress } from './puzzleProgress';

/** Browser storage is shared, survives upgrades and is editable; a reader that throws breaks startup. */
const JUNK: Array<[name: string, value: unknown]> = [
    ['null', null],
    ['undefined', undefined],
    ['empty string', ''],
    ['whitespace', '   '],
    ['not json', '{oh no'],
    ['json null', 'null'],
    ['a bare number', 42],
    ['a bare string', 'nope'],
    ['an array where an object belongs', [1, 2, 3]],
    ['an object where an array belongs', { a: 1 }],
    ['nested nulls', [null, null]],
    ['objects missing every field', [{}, {}]],
    ['fields of the wrong type', [{ id: 1, moves: 'not an array', savedAt: 'soon' }]],
    ['a deeply nested structure', JSON.parse('[' + '{"a":'.repeat(50) + '1' + '}'.repeat(50) + ']')],
    ['NaN and Infinity as strings', [{ id: 'x', savedAt: 'NaN', moves: ['Infinity'] }]],
    ['a very long string', 'x'.repeat(200_000)],
    ['a lone surrogate', '\uD800 broken'],
    ['a replacement character', '\uFFFD unknown'],
];

const storageReturning = (value: unknown) => ({
    getItem: () => (typeof value === 'string' ? value : JSON.stringify(value ?? null)),
    setItem: () => {},
    removeItem: () => {},
});

describe('storage readers never throw', () => {
    for (const [name, value] of JUNK) {
        it(`survives ${name}`, () => {
            expect(() => normalizeSavedGames(value)).not.toThrow();
            expect(() => normalizeSavedGame(value)).not.toThrow();
            expect(() => normalizeSavedMoveTree(value)).not.toThrow();
            expect(() => readAutoSavedGame(storageReturning(value))).not.toThrow();
            expect(() => parseMistakeQueue(typeof value === 'string' ? value : JSON.stringify(value ?? null))).not.toThrow();
            expect(() => parsePuzzleProgress(typeof value === 'string' ? value : JSON.stringify(value ?? null))).not.toThrow();
        });
    }

    it('returns something usable rather than throwing, for every one of them', () => {
        for (const [, value] of JUNK) {
            expect(Array.isArray(normalizeSavedGames(value))).toBe(true);
            expect(Array.isArray(parseMistakeQueue(typeof value === 'string' ? value : JSON.stringify(value ?? null)))).toBe(true);
            expect(Array.isArray(parsePuzzleProgress(typeof value === 'string' ? value : JSON.stringify(value ?? null)).daily)).toBe(true);
        }
    });

    it('survives a reader whose storage itself throws', () => {
        // Private mode and quota failures surface here, not as a return value.
        const hostile = {
            getItem: () => { throw new Error('SecurityError'); },
            setItem: () => {},
            removeItem: () => {},
        };
        expect(() => readAutoSavedGame(hostile)).not.toThrow();
    });
});
