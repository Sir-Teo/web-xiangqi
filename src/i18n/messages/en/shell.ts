import { registerEnglish } from '../../englishRegistry';

/** The app shell: top bar, side panels, board stage, bottom bar, phone tabs. */
export const shell = {
    // Files opened with the installed app and items shared to it (`utils/incomingDelivery.ts`).
    'shell.incoming.unsupported': '{name} is not a file Web Xiangqi can open. It opens PGN, FEN, XQF, CBR and CBL files.',
    'shell.incoming.foreignLink': 'Only links to this board open here. For a game on another site, export it as PGN and share the file.',
    'shell.incoming.empty': 'Nothing to open',
    'shell.incoming.emptyLabel': 'Nothing that holds a game or a position arrived. Share the game again, or open it from New game.',
    'shell.incoming.lost': 'Shared item not found',
    'shell.incoming.lostLabel': 'The shared item could not be picked up, perhaps because the page was reloaded. Share it again.',
    'shell.incoming.moreFiles': 'Opened 1 of {count} files',
    'shell.incoming.moreFilesLabel': 'Opened {name}. Open the other files one at a time.',
    'shell.incoming.unreadable': 'Could not read {name}. Try opening it again.',
    // What became of a picture of the position (`utils/boardImage.ts`).
    'shell.image.copied': 'Image copied',
    'shell.image.copiedLabel': 'A picture of this position is on the clipboard.',
    'shell.image.copyFailed': 'Image not copied',
    'shell.image.copyFailedLabel': 'The picture could not be copied. Download the PNG instead.',
    'shell.image.failed': 'PNG not saved',
    'shell.image.failedLabel': 'The picture of this position could not be made.',
} as const;

registerEnglish(shell);
