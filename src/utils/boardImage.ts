import type { Translate } from '../i18n/core';
import { boardImageFileName, boardImageLayout, type BoardImageInput, type BoardImageLayout, type Point } from './boardImageLayout';
import '../i18n/messages/en/shellDeferred';

/**
 * A PNG of the position, drawn on a canvas the way `components/Board/Board.css` draws the board:
 * the same wood, ink, pieces and characters, the page colour of the current theme around it,
 * and the last move ringed in the colour of its arrow. Loaded on demand
 * (`utils/boardImageCommand.ts`), so none of it is in the startup bundle.
 */

export interface BoardImageOptions extends BoardImageInput {
    /** The last move's colour, as its arrow on the board. */
    lastMoveColor?: string;
}

/** The board's own colours (`Board.css`), which no theme changes. */
const WOOD = {
    light: '#dda050', mid: '#c07530', dark: '#ad6520',
    border: '#6b4218', frameDark: '#291504', frameLight: '#6b3a14',
    ink: '#3a2006', river: 'rgba(45, 22, 5, 0.62)', label: 'rgba(255, 228, 168, 0.62)',
};
const PIECE = {
    face: ['#fdf8e6', '#edd898', '#c8a850', '#b08838'] as const,
    outline: '#8c6e28', ring: 'rgba(140, 100, 30, 0.38)', red: '#b81515', black: '#150e04',
};
const LAST_MOVE_FALLBACK = '#94a3b8';
const FALLBACK_STYLE = {
    page: '#050505',
    cjk: '"Songti TC", "STSong", "Noto Serif CJK TC", "Noto Serif CJK SC", "SimSun", serif',
    heading: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
};

function token(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
    return style?.getPropertyValue(name).trim() || fallback;
}

/** The theme's page colour and the app's fonts, read from the page when there is one. */
function pageStyle() {
    const style = typeof document !== 'undefined' && typeof getComputedStyle === 'function'
        ? getComputedStyle(document.documentElement)
        : null;
    return {
        page: token(style, '--bg-base', FALLBACK_STYLE.page),
        cjk: token(style, '--font-cjk-serif', FALLBACK_STYLE.cjk),
        heading: token(style, '--font-heading', FALLBACK_STYLE.heading),
        mono: token(style, '--font-mono', FALLBACK_STYLE.mono),
    };
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
}

function drawWood(context: CanvasRenderingContext2D, layout: BoardImageLayout) {
    const { x, y, width, height } = layout.wood;
    // The frame the board wears: dark, light, dark, 13 pixels in all.
    for (const [spread, colour] of [[13, WOOD.frameDark], [10, WOOD.frameLight], [7, WOOD.frameDark]] as const) {
        roundedRect(context, x - spread, y - spread, width + 2 * spread, height + 2 * spread, 8 + spread);
        context.fillStyle = colour;
        context.fill();
    }
    roundedRect(context, x, y, width, height, 8);
    const grain = context.createLinearGradient(x + width * 0.43, y, x + width * 0.57, y + height);
    grain.addColorStop(0, WOOD.light);
    grain.addColorStop(0.55, WOOD.mid);
    grain.addColorStop(1, WOOD.dark);
    context.fillStyle = grain;
    context.fill();
    context.save();
    context.clip();
    const glow = context.createRadialGradient(x + width * 0.28, y + height * 0.18, 0, x + width * 0.28, y + height * 0.18, width * 0.55);
    glow.addColorStop(0, 'rgba(255, 235, 160, 0.28)');
    glow.addColorStop(1, 'rgba(255, 235, 160, 0)');
    context.fillStyle = glow;
    context.fillRect(x, y, width, height);
    const shade = context.createRadialGradient(x + width / 2, y + height / 2, width * 0.3, x + width / 2, y + height / 2, width * 0.78);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
    context.fillStyle = shade;
    context.fillRect(x, y, width, height);
    context.restore();
    roundedRect(context, x + 1, y + 1, width - 2, height - 2, 7);
    context.strokeStyle = WOOD.border;
    context.lineWidth = 2;
    context.stroke();
    roundedRect(context, x + 12, y + 12, width - 24, height - 24, 4);
    context.strokeStyle = 'rgba(255, 200, 90, 0.14)';
    context.lineWidth = 1;
    context.stroke();
}

function drawGrid(context: CanvasRenderingContext2D, layout: BoardImageLayout) {
    context.strokeStyle = WOOD.ink;
    context.lineWidth = 2;
    context.lineCap = 'square';
    context.beginPath();
    for (const { from, to } of [...layout.lines, ...layout.palace]) {
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
    }
    context.stroke();
}

function drawText(context: CanvasRenderingContext2D, text: string, at: Point, flipped = false) {
    context.save();
    context.translate(at.x, at.y);
    if (flipped) context.rotate(Math.PI);
    context.fillText(text, 0, 0);
    context.restore();
}

function drawRiverAndLabels(context: CanvasRenderingContext2D, layout: BoardImageLayout, fonts: ReturnType<typeof pageStyle>) {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `900 ${layout.riverFontSize}px ${fonts.cjk}`;
    for (const text of layout.river) {
        context.fillStyle = 'rgba(255, 220, 120, 0.55)';
        drawText(context, text.text, { x: text.x, y: text.y + (text.flipped ? -1 : 1) }, text.flipped);
        context.fillStyle = WOOD.river;
        drawText(context, text.text, text, text.flipped);
    }
    context.font = `800 ${layout.labelFontSize}px ${fonts.mono}`;
    context.shadowColor = 'rgba(0, 0, 0, 0.55)';
    context.shadowBlur = 2;
    context.shadowOffsetY = 1;
    context.fillStyle = WOOD.label;
    for (const label of layout.labels) drawText(context, label.text, label);
    context.shadowColor = 'transparent';
}

function drawLastMoveOrigin(context: CanvasRenderingContext2D, layout: BoardImageLayout, colour: string) {
    if (!layout.lastMove) return;
    const { from } = layout.lastMove;
    context.save();
    context.strokeStyle = colour;
    context.fillStyle = colour;
    // Where the piece stood: a faint disc with a dashed ring.
    context.globalAlpha = 0.3;
    context.beginPath();
    context.arc(from.x, from.y, layout.pieceRadius * 0.62, 0, 2 * Math.PI);
    context.fill();
    context.globalAlpha = 0.9;
    context.lineWidth = 3;
    context.setLineDash([6, 5]);
    context.beginPath();
    context.arc(from.x, from.y, layout.pieceRadius * 0.62, 0, 2 * Math.PI);
    context.stroke();
    context.restore();
}

function drawLastMoveRing(context: CanvasRenderingContext2D, layout: BoardImageLayout, colour: string) {
    if (!layout.lastMove) return;
    const { to } = layout.lastMove;
    context.save();
    context.strokeStyle = colour;
    context.lineWidth = 4;
    context.globalAlpha = 0.95;
    context.beginPath();
    context.arc(to.x, to.y, layout.pieceRadius + 4, 0, 2 * Math.PI);
    context.stroke();
    context.restore();
}

function drawPieces(context: CanvasRenderingContext2D, layout: BoardImageLayout, fonts: ReturnType<typeof pageStyle>, letters: boolean) {
    const radius = layout.pieceRadius;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `900 ${layout.pieceFontSize}px ${letters ? fonts.heading : fonts.cjk}`;
    for (const piece of layout.pieces) {
        const { x, y } = piece;
        context.save();
        context.shadowColor = 'rgba(0, 0, 0, 0.5)';
        context.shadowBlur = 10;
        context.shadowOffsetY = 4;
        const face = context.createRadialGradient(x, y, 0, x, y, radius);
        face.addColorStop(0, PIECE.face[0]);
        face.addColorStop(0.4, PIECE.face[1]);
        face.addColorStop(0.78, PIECE.face[2]);
        face.addColorStop(1, PIECE.face[3]);
        context.fillStyle = face;
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fill();
        context.restore();

        // The highlight at the upper left: 32% and 52% of the way to the far corner, as in CSS.
        const shine = context.createRadialGradient(x - radius * 0.4, y - radius * 0.56, 0, x - radius * 0.4, y - radius * 0.56, radius * 1.09);
        shine.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
        shine.addColorStop(0.62, 'rgba(255, 255, 255, 0.12)');
        shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
        context.fillStyle = shine;
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fill();

        context.strokeStyle = PIECE.outline;
        context.lineWidth = 2;
        context.stroke();
        context.strokeStyle = PIECE.ring;
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(x, y, radius * 0.74, 0, 2 * Math.PI);
        context.stroke();

        // The glyph, with the light edge under it that the board's text shadow gives.
        context.fillStyle = piece.side === 'red' ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.42)';
        context.fillText(piece.label, x, y + 1);
        context.fillStyle = piece.side === 'red' ? PIECE.red : PIECE.black;
        context.fillText(piece.label, x, y);
        if (piece.corner) {
            context.beginPath();
            context.arc(x + radius * 0.68, y + radius * 0.68, radius * 0.4, 0, 2 * Math.PI);
            context.fill();
            context.save();
            context.font = `700 ${Math.round(layout.pieceFontSize * 0.42)}px ${fonts.heading}`;
            context.fillStyle = '#fff';
            context.fillText(piece.corner, x + radius * 0.68, y + radius * 0.68);
            context.restore();
        }
    }
}

/** Draws the picture onto a canvas of the layout's size. */
export function drawBoardImage(canvas: HTMLCanvasElement, options: BoardImageOptions): BoardImageLayout {
    const layout = boardImageLayout(options);
    canvas.width = layout.width;
    canvas.height = layout.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot draw the picture.');
    const fonts = pageStyle();
    const colour = options.lastMoveColor || LAST_MOVE_FALLBACK;
    context.fillStyle = fonts.page;
    context.fillRect(0, 0, layout.width, layout.height);
    drawWood(context, layout);
    drawGrid(context, layout);
    drawRiverAndLabels(context, layout, fonts);
    drawLastMoveOrigin(context, layout, colour);
    drawPieces(context, layout, fonts, options.pieceStyle === 'letters');
    drawLastMoveRing(context, layout, colour);
    return layout;
}

export async function renderBoardPng(options: BoardImageOptions): Promise<Blob> {
    const canvas = document.createElement('canvas');
    drawBoardImage(canvas, options);
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The picture could not be saved.')), 'image/png');
    });
}

/** Saves the picture through a temporary link; false when the page cannot. */
export function downloadBoardPng(blob: Blob, fen: string): boolean {
    if (typeof document === 'undefined' || !document.body || typeof URL.createObjectURL !== 'function') return false;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    try {
        anchor.href = url;
        anchor.download = boardImageFileName(fen);
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        return true;
    } catch {
        return false;
    } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }
}

export type BoardImageOutcome = 'copied' | 'copy-failed' | 'failed';

/** The short notice by the board after a copy, or after a picture that could not be made. */
export function reportBoardImage(outcome: BoardImageOutcome, t: Translate, notice: (text: string, label: string) => void): void {
    if (outcome === 'copied') notice(t('shell.image.copied'), t('shell.image.copiedLabel'));
    else if (outcome === 'copy-failed') notice(t('shell.image.copyFailed'), t('shell.image.copyFailedLabel'));
    else notice(t('shell.image.failed'), t('shell.image.failedLabel'));
}
