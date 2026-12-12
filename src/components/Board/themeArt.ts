/**
 * The optional board and piece art, loaded only once a look other than the default is chosen
 * (see `useThemeArt` in Board.tsx). The SVGs are in public/themes; their source and CC0 licence
 * are in public/THIRD_PARTY_NOTICES.md.
 */
import './BoardThemes.css';
import type { BoardTheme, PieceSet } from '../../utils/boardLook';

const THEMES_BASE = `${import.meta.env.BASE_URL}themes`;

export function boardArtUrl(theme: Exclude<BoardTheme, 'wood'>): string {
    return `${THEMES_BASE}/boards/${theme}.svg`;
}

/** A FEN letter's drawing: `rk.svg` for the red general, `bp.svg` for a black soldier. */
export function pieceArtUrl(set: Exclude<PieceSet, 'classic'>, piece: string): string {
    const side = piece === piece.toUpperCase() ? 'r' : 'b';
    return `${THEMES_BASE}/pieces/${set}/${side}${piece.toLowerCase()}.svg`;
}
