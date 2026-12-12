import type { Translate } from '../i18n/core';
import type { Command } from './commandPalette';
import type { BoardImageOptions, BoardImageOutcome } from './boardImage';
import '../i18n/messages/en/shellStartup';

/**
 * "Download PNG" and "Copy image" for the phone's board menu and the command palette. Only
 * this is in the startup bundle; the drawing (`utils/boardImage.ts`) loads when asked.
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

/** The two palette entries; Copy is shown but disabled where the browser cannot copy pictures. */
export function boardImageCommands(t: Translate, run: (action: BoardImageAction) => void): Command[] {
    const copyable = canCopyImages();
    return [
        {
            id: 'download-board-image', label: t('shell.image.download'), hint: t('shell.image.downloadHint'),
            keywords: ['png', 'image', 'picture', 'screenshot', 'diagram', 'export', 'save'],
            run: () => run('download'),
        },
        {
            id: 'copy-board-image', label: t('shell.image.copy'),
            hint: copyable ? t('shell.image.copyHint') : t('shell.image.copyUnsupported'),
            keywords: ['png', 'image', 'picture', 'screenshot', 'diagram', 'clipboard'],
            disabled: !copyable,
            run: () => run('copy'),
        },
    ];
}
