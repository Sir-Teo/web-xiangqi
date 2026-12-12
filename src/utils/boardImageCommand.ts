import type { Translate } from '../i18n/core';
import type { BoardImageOptions, BoardImageOutcome } from './boardImage';

/**
 * "Download PNG" and "Copy image" for the phone's board menu and the command palette
 * (`utils/boardImagePalette.ts`). Only this is in the startup bundle; the drawing
 * (`utils/boardImage.ts`) loads when asked.
 */

export type BoardImageAction = 'download' | 'copy';
export type BoardImageSnapshot = BoardImageOptions;
type Notice = (text: string, label: string) => void;

/** Copying a picture needs `ClipboardItem` and `clipboard.write`, which not every browser has. */
export function canCopyImages(): boolean {
    return typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined'
        && typeof navigator.clipboard?.write === 'function';
}

export function runBoardImage(action: BoardImageAction, snapshot: BoardImageSnapshot, t: Translate, notice: Notice): void {
    const drawing = import('./boardImage');
    // The notices' text loads with the drawing; if that never arrives, nothing was made.
    const report = (outcome: BoardImageOutcome) => {
        void drawing.then(({ reportBoardImage }) => reportBoardImage(outcome, t, notice), () => undefined);
    };
    if (action === 'copy' && !canCopyImages()) {
        report('copy-failed');
        return;
    }
    const picture = drawing.then(({ renderBoardPng }) => renderBoardPng(snapshot));
    if (action === 'copy') {
        // Written at once with the picture still to come: Safari allows the write only
        // inside the click, and Chrome waits for the promise.
        navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
            .then(() => report('copied'), () => report('copy-failed'));
        return;
    }
    void Promise.all([drawing, picture]).then(([{ downloadBoardPng }, blob]) => {
        if (!downloadBoardPng(blob, snapshot.fen)) report('failed');
    }, () => report('failed'));
}
