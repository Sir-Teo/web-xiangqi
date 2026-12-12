/**
 * How the board is drawn: the board art, the piece set and how fast a moved piece slides.
 * The default is the app's own wood board and drawn pieces; the other boards and piece sets
 * are CC0 art from xiangqi-setup (public/THIRD_PARTY_NOTICES.md), which loads only once chosen
 * (`components/Board/themeArt.ts`).
 */
export type BoardTheme = 'wood' | 'playok' | 'ccbridge' | 'paper';
export type PieceSet = 'classic' | 'playok' | 'ccbridge' | 'retro';
export type MoveAnimation = 'off' | 'fast' | 'normal' | 'slow';

export const BOARD_THEMES: readonly BoardTheme[] = ['wood', 'playok', 'ccbridge', 'paper'];
export const PIECE_SETS: readonly PieceSet[] = ['classic', 'playok', 'ccbridge', 'retro'];
export const MOVE_ANIMATIONS: readonly MoveAnimation[] = ['off', 'fast', 'normal', 'slow'];

/**
 * Slide time of a moved piece. Normal is the app's long-standing 100 ms; reduced motion turns
 * every speed off in CSS (Board.css).
 */
export const MOVE_ANIMATION_MS: Readonly<Record<MoveAnimation, number>> = { off: 0, fast: 60, normal: 100, slow: 300 };

export interface BoardLook {
    boardTheme: BoardTheme;
    pieceSet: PieceSet;
    moveAnimation: MoveAnimation;
}

export const DEFAULT_BOARD_LOOK: BoardLook = { boardTheme: 'wood', pieceSet: 'classic', moveAnimation: 'normal' };

export function isBoardTheme(value: unknown): value is BoardTheme {
    return BOARD_THEMES.includes(value as BoardTheme);
}

export function isPieceSet(value: unknown): value is PieceSet {
    return PIECE_SETS.includes(value as PieceSet);
}

export function isMoveAnimation(value: unknown): value is MoveAnimation {
    return MOVE_ANIMATIONS.includes(value as MoveAnimation);
}

/** Whether the look needs the lazily loaded theme art at all. */
export function needsThemeArt(look: BoardLook): boolean {
    return look.boardTheme !== 'wood' || look.pieceSet !== 'classic';
}

/** The look from stored preferences; anything missing is the default. */
export function boardLookFrom(stored: Partial<BoardLook>): BoardLook {
    return {
        boardTheme: stored.boardTheme ?? DEFAULT_BOARD_LOOK.boardTheme,
        pieceSet: stored.pieceSet ?? DEFAULT_BOARD_LOOK.pieceSet,
        moveAnimation: stored.moveAnimation ?? DEFAULT_BOARD_LOOK.moveAnimation,
    };
}
