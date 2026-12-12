import type { Translate } from '../i18n/core';
import type { Command } from './commandPalette';
import { canCopyImages, runBoardImage, type BoardImageRequest } from './boardImageCommand';
import '../i18n/messages/en/shellDeferred';

/** The two palette entries; Copy is shown but disabled where the browser cannot copy pictures. */
export function boardImageCommands(t: Translate, request: BoardImageRequest): Command[] {
    const copyable = canCopyImages();
    return [
        {
            id: 'download-board-image', label: t('shell.image.download'), hint: t('shell.image.downloadHint'),
            keywords: ['png', 'image', 'picture', 'screenshot', 'diagram', 'export', 'save'],
            run: () => runBoardImage('download', request, t),
        },
        {
            id: 'copy-board-image', label: t('shell.image.copy'),
            hint: copyable ? t('shell.image.copyHint') : t('shell.image.copyUnsupported'),
            keywords: ['png', 'image', 'picture', 'screenshot', 'diagram', 'clipboard'],
            disabled: !copyable,
            run: () => runBoardImage('copy', request, t),
        },
    ];
}
