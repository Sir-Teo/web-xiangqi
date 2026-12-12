import { registerEnglish } from '../../englishRegistry';

/** The panels keys that startup code shows, so `panels.ts` can load with the code that needs it. */
export const panelsStartup = {
    'panels.loading.graph': 'Loading graph…',
    'panels.loading.engine': 'Loading engine panel…',
    'panels.loading.annotations': 'Move annotations',
    'panels.loading.annotationsCount': 'Move annotations ({count})',
    'panels.loading.candidatesFailed': 'Candidate comparison could not be loaded. Reload to try again.',
    'panels.loading.candidates': 'Loading candidate comparison…',
    'panels.loading.closeComparison': 'Close comparison',
    'panels.loading.panelFailed': 'This panel could not be loaded. Reload the page to get it back — the game on the board is unaffected.',
    'panels.loading.reviewFailed': 'Review could not be loaded. Reload the page to try again. Your study is still available.',
    'panels.loading.review': 'Loading review…',
    'panels.loading.cancelReview': 'Cancel review',
    'panels.evalBar.sourceReading': '{description}, {source} reading while the engine loads',
    'panels.evalBar.title': 'Normalized engine advantage, not a calibrated win probability. Actual engine win/draw/loss estimates appear separately when available.',
    'panels.evalBar.bound': 'Bound',
    'panels.wdl.unavailable': 'Win/draw/loss estimate unavailable',
    'panels.wdl.red': 'Red {percent}',
    'panels.wdl.draw': 'Draw {percent}',
    'panels.wdl.black': 'Black {percent}',
    'panels.wdl.summary': 'Win/draw/loss estimate: Red {red}, Draw {draw}, Black {black}',
} as const;

registerEnglish(panelsStartup);
