import { describe, expect, it } from 'vitest';
import {
    IMAGE_CELL, IMAGE_HEIGHT, IMAGE_MARGIN, IMAGE_PAD, IMAGE_WIDTH,
    boardImageFileName, boardImageLayout, imagePoint, type BoardImageInput,
} from './boardImageLayout';
import { START_POSITION_FEN } from './xiangqi';

const START: BoardImageInput = { fen: START_POSITION_FEN, orientation: 'red', pieceStyle: 'traditional', notation: 'wxf' };
const AFTER_CANNON = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 1 1';

function pieceAt(layout: ReturnType<typeof boardImageLayout>, square: { file: number; rank: number }, orientation: 'red' | 'black') {
    const { x, y } = imagePoint(square, orientation);
    return layout.pieces.find((piece) => piece.x === x && piece.y === y);
}

describe('boardImageLayout', () => {
    it('is 8 by 9 cells with room for the edge pieces and labels', () => {
        const layout = boardImageLayout(START);
        expect([layout.width, layout.height]).toEqual([IMAGE_WIDTH, IMAGE_HEIGHT]);
        expect([IMAGE_WIDTH, IMAGE_HEIGHT]).toEqual([728, 800]);
        expect(layout.grid).toEqual({ x: IMAGE_MARGIN + IMAGE_PAD, y: IMAGE_MARGIN + IMAGE_PAD, width: 8 * IMAGE_CELL, height: 9 * IMAGE_CELL });
        // A piece on the outer line stays on the wood, clear of the labels at its edge.
        expect(IMAGE_PAD - layout.pieceRadius).toBeGreaterThan(layout.labelFontSize);
    });

    it('draws ten ranks, the files broken by the river, and two palaces', () => {
        const layout = boardImageLayout(START);
        const horizontal = layout.lines.filter((line) => line.from.y === line.to.y);
        const vertical = layout.lines.filter((line) => line.from.x === line.to.x);
        expect(horizontal).toHaveLength(10);
        // Two edges whole; seven inner files in two halves that stop at the river.
        expect(vertical).toHaveLength(2 + 7 * 2);
        const riverTop = layout.grid.y + 4 * IMAGE_CELL;
        const riverBottom = layout.grid.y + 5 * IMAGE_CELL;
        for (const line of vertical.filter((line) => line.from.x !== layout.grid.x && line.from.x !== layout.grid.x + layout.grid.width)) {
            const [top, bottom] = [Math.min(line.from.y, line.to.y), Math.max(line.from.y, line.to.y)];
            expect(bottom <= riverTop || top >= riverBottom).toBe(true);
        }
        expect(layout.palace).toHaveLength(4);
        for (const line of layout.palace) {
            expect(Math.abs(line.to.x - line.from.x)).toBe(2 * IMAGE_CELL);
            expect(Math.abs(line.to.y - line.from.y)).toBe(2 * IMAGE_CELL);
        }
        expect(layout.river.map((text) => text.text).join('')).toBe('楚河漢界');
        expect(layout.river.filter((text) => text.flipped).map((text) => text.text)).toEqual(['漢', '界']);
        expect(new Set(layout.river.map((text) => text.y))).toEqual(new Set([layout.grid.y + 4.5 * IMAGE_CELL]));
    });

    it('puts Red at the bottom for Red and at the top for Black', () => {
        const red = boardImageLayout(START);
        const black = boardImageLayout({ ...START, orientation: 'black' });
        expect(red.pieces).toHaveLength(32);
        // Red's general on e0: bottom centre from Red's side, top centre from Black's.
        expect(pieceAt(red, { file: 4, rank: 0 }, 'red')).toMatchObject({ label: '帥', side: 'red', x: 364, y: IMAGE_MARGIN + IMAGE_PAD + 9 * IMAGE_CELL });
        expect(pieceAt(black, { file: 4, rank: 0 }, 'black')).toMatchObject({ label: '帥', side: 'red', x: 364, y: IMAGE_MARGIN + IMAGE_PAD });
        // Red's left chariot (a0) is bottom-left for Red and top-right for Black.
        expect(imagePoint({ file: 0, rank: 0 }, 'red')).toEqual({ x: 76, y: 724 });
        expect(imagePoint({ file: 0, rank: 0 }, 'black')).toEqual({ x: 652, y: 76 });
        expect(pieceAt(black, { file: 0, rank: 0 }, 'black')).toMatchObject({ label: '俥', side: 'red' });
        expect(pieceAt(black, { file: 1, rank: 7 }, 'black')).toMatchObject({ label: '砲', side: 'black' });
    });

    it('draws the piece style the board uses', () => {
        const letters = boardImageLayout({ ...START, pieceStyle: 'letters' });
        expect(pieceAt(letters, { file: 4, rank: 0 }, 'red')).toMatchObject({ label: 'K', side: 'red' });
        expect(pieceAt(letters, { file: 1, rank: 9 }, 'red')).toMatchObject({ label: 'H', side: 'black' });
        expect(letters.pieceFontSize).toBeLessThan(boardImageLayout(START).pieceFontSize);
    });

    it('numbers the files from each player’s right, and the ranks only in coordinates', () => {
        const wxf = boardImageLayout(START);
        const bottom = wxf.labels.filter((label) => label.y > wxf.grid.y + wxf.grid.height);
        const top = wxf.labels.filter((label) => label.y < wxf.grid.y);
        expect(bottom.sort((a, b) => a.x - b.x).map((label) => label.text).join('')).toBe('987654321');
        expect(top.sort((a, b) => a.x - b.x).map((label) => label.text).join('')).toBe('123456789');
        expect(wxf.labels).toHaveLength(18);

        const chinese = boardImageLayout({ ...START, notation: 'chinese' });
        expect(chinese.labels.filter((label) => label.y > chinese.grid.y + chinese.grid.height).sort((a, b) => a.x - b.x).map((label) => label.text).join(''))
            .toBe('九八七六五四三二一');

        const uci = boardImageLayout({ ...START, notation: 'uci', orientation: 'black' });
        expect(uci.labels).toHaveLength(18 + 20);
        const bottomUci = uci.labels.filter((label) => label.y > uci.grid.y + uci.grid.height).sort((a, b) => a.x - b.x);
        expect(bottomUci.map((label) => label.text).join('')).toBe('ihgfedcba');
        const left = uci.labels.filter((label) => label.x < uci.grid.x).sort((a, b) => a.y - b.y);
        expect(left.map((label) => label.text).join('')).toBe('0123456789');
    });

    it('marks the last move on its two points, turned with the board', () => {
        const move = { from: { file: 7, rank: 2 }, to: { file: 4, rank: 2 } };
        const red = boardImageLayout({ ...START, fen: AFTER_CANNON, lastMove: move });
        expect(red.lastMove).toEqual({ from: imagePoint(move.from, 'red'), to: imagePoint(move.to, 'red') });
        expect(pieceAt(red, move.to, 'red')).toMatchObject({ label: '炮' });
        const black = boardImageLayout({ ...START, fen: AFTER_CANNON, orientation: 'black', lastMove: move });
        expect(black.lastMove).toEqual({ from: { x: 148, y: 220 }, to: { x: 364, y: 220 } });
        expect(boardImageLayout(START).lastMove).toBeNull();
        expect(boardImageLayout({ ...START, lastMove: { from: { file: 9, rank: 0 }, to: { file: 0, rank: 0 } } }).lastMove).toBeNull();
    });

    it('refuses a placement that is not a board', () => {
        expect(() => boardImageLayout({ ...START, fen: '9/9/9 w' })).toThrow();
    });
});

describe('boardImageFileName', () => {
    it('names the move and the side to move', () => {
        expect(boardImageFileName(START_POSITION_FEN)).toBe('xiangqi-move-1-red-to-move.png');
        expect(boardImageFileName(AFTER_CANNON)).toBe('xiangqi-move-1-black-to-move.png');
        expect(boardImageFileName('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w')).toBe('xiangqi-position-red-to-move.png');
    });
});
