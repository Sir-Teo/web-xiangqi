import { registerEnglish } from '../../englishRegistry';

/** The app shell: top bar, side panels, board stage, bottom bar, phone tabs. */
export const shell = {
    'shell.sideTabs': 'Side panels',
    'shell.cloudBookAbout': 'What it is and what it sends',
} as const;

registerEnglish(shell);
