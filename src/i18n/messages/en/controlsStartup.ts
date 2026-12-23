import { registerEnglish } from '../../englishRegistry';

/** The bottom command bar: save, export, hint and review controls, and the status row. */
export const controlsStartup = {
    'bar.collapse': 'Collapse bottom command bar',
    'bar.expand': 'Expand bottom command bar',
    'bar.collapseTop': 'Collapse top toolbar',
    'bar.expandTop': 'Expand top toolbar',
    'bar.saveTitle': 'Save current game or custom position to library',
    'bar.saveWithoutReviewTitle': 'Save current game or custom position to library. The review covers a different line, so the moves are saved without it.',
    'bar.saveFailedTitle': 'Could not save to local storage',
    'bar.playFromHereTitle': 'Keep this position and play on against the engine as {side}',
    'bar.playFromHereLabel': 'Play from here against the engine as {side}',
    'bar.hintTitle': 'Ask the engine what it would play for you (H)',
    'bar.hintWait': 'Wait for your turn',
    'bar.hintThinking': 'Thinking of a hint',
    'bar.hintNone': 'No hint right now',
    'bar.takeBackOne': 'Take back your last move before the engine answers it',
    'bar.takeBackTwo': 'Take back your last move and the engine\'s reply',
    'bar.takeBackNone': 'Nothing to take back',
    'bar.reviewUnavailable': 'Game review unavailable: {reason}',
    'bar.reviewing': 'Reviewing… {percent}%',
    'bar.cancelReview': 'Cancel running game review',
    'bar.cancel': 'Cancel',
    'bar.check': 'CHECK',
    'bar.engineNotStarted': 'Engine not started',
    'bar.playMode': 'Play mode',
    'bar.failed': 'Failed',
} as const;

registerEnglish(controlsStartup);
