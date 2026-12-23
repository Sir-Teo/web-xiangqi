import { describe, expect, it } from 'vitest';
import { normalizeSavedGame } from '../../utils/savedGameFormat';
import type { SavedGame } from '../../utils/gameLibrary';
import { savedGameMatchup } from './savedGameMatchup';

const game = (extra: Partial<SavedGame>): SavedGame => ({ id: 'a', savedAt: 1, gameMode: 'PvP', moves: ['h2e2'], ...extra });

describe('savedGameMatchup', () => {
  it('names your side and the level of a game against the computer', () => {
    expect(savedGameMatchup(game({ gameMode: 'PvAI-Black', aiLevel: 2 }))).toBe('You (Red) vs Pikafish, Easy');
    expect(savedGameMatchup(game({ gameMode: 'PvAI-Red' }))).toBe('You (Black) vs Pikafish');
  });

  it('puts recorded players first and shortens very long names', () => {
    expect(savedGameMatchup(game({ metadata: { redPlayer: 'Hu Ronghua', blackPlayer: 'x'.repeat(256) } })))
      .toBe(`Hu Ronghua vs ${'x'.repeat(40)}…`);
    expect(savedGameMatchup(game({ metadata: { redPlayer: 'Hu Ronghua' } }))).toBeUndefined();
  });

  it('keeps a stored level only for a game against the computer', () => {
    expect(normalizeSavedGame(game({ gameMode: 'PvAI-Red', aiLevel: 6 }))?.aiLevel).toBe(6);
    expect(normalizeSavedGame({ ...game({ gameMode: 'PvAI-Red' }), aiLevel: 9 })).not.toHaveProperty('aiLevel');
    expect(normalizeSavedGame(game({ aiLevel: 3 }))).not.toHaveProperty('aiLevel');
  });
});
