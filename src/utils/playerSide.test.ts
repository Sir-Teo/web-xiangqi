import { describe, expect, it } from 'vitest';
import { namesAfterChoice, parsePlayerNames, playedSideOf } from './playerSide';
import { normalizeGameMetadata } from './gameMetadata';

const game = { redPlayer: 'Alice', blackPlayer: 'Bo ' };

describe('playedSideOf', () => {
    it('puts the answer first, then the side against the engine, then a claimed name', () => {
        expect(playedSideOf({ ...game, yourSide: 'none' }, 'PvAI-Black', ['alice'])).toBe('none');
        expect(playedSideOf(game, 'PvAI-Red', ['alice'])).toBe('black');
        expect(playedSideOf(game, 'PvP', ['ALICE'])).toBe('red');
        expect(playedSideOf(game, 'PvP', ['bo'])).toBe('black');
        expect(playedSideOf(undefined, 'AIvAI', [])).toBe('none');
    });
    it('says nothing when it cannot tell', () => {
        expect(playedSideOf(game, 'PvP', [])).toBeNull();
        expect(playedSideOf(game, 'PvP', ['alice', 'bo'])).toBeNull();
        expect(playedSideOf({ redPlayer: ' ' }, 'PvP', [''])).toBeNull();
    });
});

describe('claimed names', () => {
    it('claims the chosen side and lets go of the other', () => {
        expect(namesAfterChoice(['Bo', 'Me'], game, 'red')).toEqual(['Alice', 'Me']);
        expect(namesAfterChoice(['Alice', 'Me'], game, 'none')).toEqual(['Me']);
        expect(namesAfterChoice(['Me'], undefined, 'red')).toEqual(['Me']);
    });
    it('reads only names', () => {
        expect(parsePlayerNames('["A",3,"  ","B"]')).toEqual(['A', 'B']);
        expect(parsePlayerNames('{')).toEqual([]);
        expect(parsePlayerNames(null)).toEqual([]);
    });
});

it('keeps the side with the game, and only a real one', () => {
    expect(normalizeGameMetadata({ yourSide: 'black' })).toEqual({ yourSide: 'black' });
    expect(normalizeGameMetadata({ yourSide: 'both' })).toBeUndefined();
});
