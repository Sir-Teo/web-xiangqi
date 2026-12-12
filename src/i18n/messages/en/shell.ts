import { registerEnglish } from '../../englishRegistry';

/** The app shell: top bar, side panels, board stage, bottom bar, phone tabs. */
export const shell = {
    'shell.clock.label': '{side} clock',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': 'Out of time',
    'shell.book.hiddenInTwoPlayer': 'Book moves, the cloud book and your library stay hidden while two people play. Switch to Analysis to see them.',
    'shell.notes.hiddenInPlay': 'Notes and game details open when the game ends, or in Analysis.',
} as const;

registerEnglish(shell);
