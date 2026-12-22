/**
 * Runs what the first tap and the first move need once, while the page is idle: the browser
 * compiles a function on its first call, which on a slow phone made those taps several times
 * slower than the ones after. Loaded by `preloadDeferredUi`.
 */
import { startTransition } from 'react';
import { legalMovesFrom, parseFenBoard, START_FEN } from '../utils/xiangqi';

/** `renderAgain` renders the app with nothing changed, as a tap on a piece does with little changed. */
export function warmFirstTap(renderAgain: () => void): void {
    void import('./Board/PhoneMoveStrip').catch(() => undefined);
    const board = parseFenBoard(START_FEN);
    const squares = board.flatMap((row, rank) => row.flatMap((piece, file) => (piece ? [{ file, rank }] : [])));
    const step = () => {
        // One piece a slice, so a tap meanwhile never waits for more than that.
        const square = squares.pop();
        if (!square) {
            // As a transition, it gives way to a tap.
            startTransition(renderAgain);
            return;
        }
        legalMovesFrom(board, square.file, square.rank, square.rank < 5 ? 'w' : 'b');
        next();
    };
    const next = () => {
        if ('requestIdleCallback' in window) window.requestIdleCallback(step);
        else globalThis.setTimeout(step, 20);
    };
    next();
}
