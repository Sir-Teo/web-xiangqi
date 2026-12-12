import { registerEnglish } from '../../englishRegistry';

/** The app shell: top bar, side panels, board stage, bottom bar, phone tabs. */
export const shell = {
    'shell.book.hiddenInTwoPlayer': 'Book moves, the cloud book and your library stay hidden while two people play. Switch to Analysis to see them.',
    'shell.notes.hiddenInPlay': 'Notes and game details open when the game ends, or in Analysis.',
} as const;

registerEnglish(shell);
