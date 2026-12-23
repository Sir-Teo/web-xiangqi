import { boardFileLabel } from './boardCoordinates';
import { pieceCorner, pieceLabel, type PieceStyle } from './pieceStyle';
import { parseFenBoard } from './xiangqi';
import type { XiangqiNotationStyle } from './xiangqiNotation';

/**
 * Where everything goes in a picture of the position (`utils/boardImage.ts` draws it): the
 * board as `components/Board/Board.tsx` shows it, in pixels. Pure, so the geometry is tested
 * without a canvas.
 */

export type ImageOrientation = 'red' | 'black';
export type ImageSquare = { file: number; rank: number };

export interface BoardImageInput {
    fen: string;
    orientation: ImageOrientation;
    pieceStyle: PieceStyle;
    notation: XiangqiNotationStyle;
    lastMove?: { from: ImageSquare; to: ImageSquare } | null;
}

/** Between two lines of the grid. */
export const IMAGE_CELL = 72;
/** From the edge of the wood to the outer lines: room for the edge pieces and the labels. */
export const IMAGE_PAD = 56;
/** Around the wood: the page colour and the dark frame the board wears. */
export const IMAGE_MARGIN = 20;
export const IMAGE_WIDTH = 2 * (IMAGE_MARGIN + IMAGE_PAD) + 8 * IMAGE_CELL;
export const IMAGE_HEIGHT = 2 * (IMAGE_MARGIN + IMAGE_PAD) + 9 * IMAGE_CELL;

export type Point = { x: number; y: number };
export type Segment = { from: Point; to: Point };
export type Rect = { x: number; y: number; width: number; height: number };

export interface ImagePiece extends Point {
    /** The small letter, in the style that shows both. */
    corner?: string;
    label: string;
    side: 'red' | 'black';
}

export interface ImageText extends Point {
    text: string;
    /** Turned upside down, as 漢界 is on the board. */
    flipped?: boolean;
}

export interface BoardImageLayout {
    width: number;
    height: number;
    wood: Rect;
    /** The outer lines of the grid. */
    grid: Rect;
    lines: Segment[];
    /** The palace diagonals, drawn like the grid. */
    palace: Segment[];
    river: ImageText[];
    riverFontSize: number;
    labels: ImageText[];
    labelFontSize: number;
    pieces: ImagePiece[];
    pieceRadius: number;
    pieceFontSize: number;
    lastMove: { from: Point; to: Point } | null;
}

/** The centre of a point of the grid, as the reader of this orientation sees it. */
export function imagePoint(square: ImageSquare, orientation: ImageOrientation): Point {
    const column = orientation === 'black' ? 8 - square.file : square.file;
    const row = orientation === 'black' ? square.rank : 9 - square.rank;
    return {
        x: IMAGE_MARGIN + IMAGE_PAD + column * IMAGE_CELL,
        y: IMAGE_MARGIN + IMAGE_PAD + row * IMAGE_CELL,
    };
}

function onSquare(square: ImageSquare | undefined): square is ImageSquare {
    return !!square && Number.isInteger(square.file) && Number.isInteger(square.rank)
        && square.file >= 0 && square.file <= 8 && square.rank >= 0 && square.rank <= 9;
}

/** Throws, as `parseFenBoard` does, on a placement that is not a board. */
export function boardImageLayout({ fen, orientation, pieceStyle, notation, lastMove }: BoardImageInput): BoardImageLayout {
    const board = parseFenBoard(fen);
    const grid: Rect = { x: IMAGE_MARGIN + IMAGE_PAD, y: IMAGE_MARGIN + IMAGE_PAD, width: 8 * IMAGE_CELL, height: 9 * IMAGE_CELL };
    const at = (column: number, row: number): Point => ({ x: grid.x + column * IMAGE_CELL, y: grid.y + row * IMAGE_CELL });

    // Drawn in screen rows and columns, so both orientations share them: the board is symmetric.
    const lines: Segment[] = [];
    for (let row = 0; row <= 9; row += 1) lines.push({ from: at(0, row), to: at(8, row) });
    lines.push({ from: at(0, 0), to: at(0, 9) }, { from: at(8, 0), to: at(8, 9) });
    for (let column = 1; column <= 7; column += 1) {
        lines.push({ from: at(column, 0), to: at(column, 4) }, { from: at(column, 5), to: at(column, 9) });
    }
    const palace: Segment[] = [
        { from: at(3, 0), to: at(5, 2) }, { from: at(5, 0), to: at(3, 2) },
        { from: at(3, 7), to: at(5, 9) }, { from: at(5, 7), to: at(3, 9) },
    ];

    // 楚河 on the left half and 漢界 on the right, upside down, whichever side is at the bottom.
    const riverFontSize = Math.round(IMAGE_CELL * 0.36);
    const riverY = grid.y + 4.5 * IMAGE_CELL;
    const gap = 1.6 * riverFontSize;
    const left = grid.x + grid.width / 4;
    const right = grid.x + (3 * grid.width) / 4;
    const river: ImageText[] = [
        { text: '楚', x: left - gap, y: riverY },
        { text: '河', x: left + gap, y: riverY },
        { text: '漢', x: right + gap, y: riverY, flipped: true },
        { text: '界', x: right - gap, y: riverY, flipped: true },
    ];

    // File numbers along both edges, each read from its own player's right; ranks only in UCI.
    const labelFontSize = Math.round(IMAGE_CELL * 0.2);
    const edge = Math.round(IMAGE_PAD * 0.24);
    const wood: Rect = { x: IMAGE_MARGIN, y: IMAGE_MARGIN, width: IMAGE_WIDTH - 2 * IMAGE_MARGIN, height: IMAGE_HEIGHT - 2 * IMAGE_MARGIN };
    const labels: ImageText[] = [];
    const topSide = orientation === 'red' ? 'black' : 'red';
    for (let file = 0; file <= 8; file += 1) {
        const { x } = imagePoint({ file, rank: 0 }, orientation);
        labels.push({ text: boardFileLabel(file, topSide, notation), x, y: wood.y + edge });
        labels.push({ text: boardFileLabel(file, orientation, notation), x, y: wood.y + wood.height - edge });
    }
    if (notation === 'uci') {
        for (let rank = 0; rank <= 9; rank += 1) {
            const { y } = imagePoint({ file: 0, rank }, orientation);
            labels.push({ text: String(rank), x: wood.x + edge, y }, { text: String(rank), x: wood.x + wood.width - edge, y });
        }
    }

    const pieces: ImagePiece[] = [];
    for (let rank = 0; rank <= 9; rank += 1) {
        for (let file = 0; file <= 8; file += 1) {
            const piece = board[rank][file];
            if (!piece) continue;
            pieces.push({
                ...imagePoint({ file, rank }, orientation),
                label: pieceLabel(piece, pieceStyle),
                corner: pieceCorner(piece, pieceStyle),
                side: piece === piece.toUpperCase() ? 'red' : 'black',
            });
        }
    }

    const marked = lastMove && onSquare(lastMove.from) && onSquare(lastMove.to)
        ? { from: imagePoint(lastMove.from, orientation), to: imagePoint(lastMove.to, orientation) }
        : null;

    return {
        width: IMAGE_WIDTH,
        height: IMAGE_HEIGHT,
        wood,
        grid,
        lines,
        palace,
        river,
        riverFontSize,
        labels,
        labelFontSize,
        pieces,
        pieceRadius: IMAGE_CELL / 2 - 1,
        pieceFontSize: Math.round(IMAGE_CELL * (pieceStyle === 'letters' ? 0.44 : 0.5)),
        lastMove: marked,
    };
}

/** For the download: the move number and the side to move, from the FEN. */
export function boardImageFileName(fen: string): string {
    const fields = fen.trim().split(/\s+/);
    const side = fields[1] === 'b' ? 'black' : 'red';
    const move = Number.parseInt(fields[5] ?? '', 10);
    return Number.isSafeInteger(move) && move > 0
        ? `xiangqi-move-${move}-${side}-to-move.png`
        : `xiangqi-position-${side}-to-move.png`;
}
