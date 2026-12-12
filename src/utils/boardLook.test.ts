import { describe, expect, it } from 'vitest';
import { BOARD_THEMES, boardLookFrom, DEFAULT_BOARD_LOOK, isBoardTheme, isMoveAnimation, isPieceSet, MOVE_ANIMATION_MS, MOVE_ANIMATIONS, needsThemeArt, PIECE_SETS } from './boardLook';

describe('board look', () => {
    it('keeps the long-standing look by default, without loading any art', () => {
        expect(DEFAULT_BOARD_LOOK).toEqual({ boardTheme: 'wood', pieceSet: 'classic', moveAnimation: 'normal' });
        expect(needsThemeArt(DEFAULT_BOARD_LOOK)).toBe(false);
        expect(needsThemeArt({ ...DEFAULT_BOARD_LOOK, moveAnimation: 'slow' })).toBe(false);
        // The board's motion contract (test-board-interaction) allows at most 100 ms by default.
        expect(MOVE_ANIMATION_MS[DEFAULT_BOARD_LOOK.moveAnimation]).toBe(100);
    });

    it('loads the art for any other board or piece set', () => {
        for (const boardTheme of BOARD_THEMES.filter((theme) => theme !== 'wood')) {
            expect(needsThemeArt({ ...DEFAULT_BOARD_LOOK, boardTheme })).toBe(true);
        }
        for (const pieceSet of PIECE_SETS.filter((set) => set !== 'classic')) {
            expect(needsThemeArt({ ...DEFAULT_BOARD_LOOK, pieceSet })).toBe(true);
        }
    });

    it('offers at least two boards and two piece sets beyond the default', () => {
        expect(BOARD_THEMES.length).toBeGreaterThanOrEqual(3);
        expect(PIECE_SETS.length).toBeGreaterThanOrEqual(3);
    });

    it('orders animation speeds from off to slow', () => {
        const times = MOVE_ANIMATIONS.map((speed) => MOVE_ANIMATION_MS[speed]);
        expect(times[0]).toBe(0);
        expect([...times].sort((a, b) => a - b)).toEqual(times);
    });

    it('recognises only its own names', () => {
        expect(isBoardTheme('paper')).toBe(true);
        expect(isBoardTheme('classic')).toBe(false);
        expect(isPieceSet('retro')).toBe(true);
        expect(isPieceSet('wood')).toBe(false);
        expect(isMoveAnimation('fast')).toBe(true);
        expect(isMoveAnimation(100)).toBe(false);
    });

    it('fills a partial stored look from the default', () => {
        expect(boardLookFrom({ pieceSet: 'playok' })).toEqual({ ...DEFAULT_BOARD_LOOK, pieceSet: 'playok' });
        expect(boardLookFrom({})).toEqual(DEFAULT_BOARD_LOOK);
    });
});
