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
    // A picture of the position, from the phone's board menu and the palette (`utils/boardImageCommand.ts`),
    // and what became of it (`utils/boardImage.ts`).
    'shell.image.download': 'Download PNG',
    'shell.image.downloadHint': 'A picture of this position',
    'shell.image.copy': 'Copy image',
    'shell.image.copyHint': 'A picture of this position, to paste into a chat or a document',
    'shell.image.copyUnsupported': 'This browser cannot copy pictures; download the PNG instead',
    'shell.image.copied': 'Image copied',
    'shell.image.copiedLabel': 'A picture of this position is on the clipboard.',
    'shell.image.copyFailed': 'Image not copied',
    'shell.image.copyFailedLabel': 'The picture could not be copied. Download the PNG instead.',
    'shell.image.failed': 'PNG not saved',
    'shell.image.failedLabel': 'The picture of this position could not be made.',
    'shell.sideTabs': 'Side panels',
    'shell.cloudBookAbout': 'What it is and what it sends',
    'shell.clock.label': '{side} clock',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': 'Out of time',
    'shell.book.hiddenInTwoPlayer': 'Book moves, the cloud book and your library stay hidden while two people play. Switch to Analysis to see them.',
    'shell.notes.hiddenInPlay': 'Notes and game details open when the game ends, or in Analysis.',
} as const;

registerEnglish(shell);
