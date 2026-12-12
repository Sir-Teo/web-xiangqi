import { registerEnglish } from '../../englishRegistry';

/** Notices above the board: undo toasts, autosave and save problems, unreadable recovery copies. */
export const notices = {
    'notices.discardFailed': 'Could not put the game back on the board. Download its data for repair.',
    'notices.discardedOne': 'Discarded the unfinished game ({count} move)',
    'notices.discardedMany': 'Discarded the unfinished game ({count} moves)',
    'notices.downloadData': 'Download data',
    'notices.downloadDataUnfinished': 'Download data for unfinished game',
    'notices.downloadDataDeleted': 'Download data for deleted game',
    'notices.downloadFailedRetry': 'Download failed — retry',
    'notices.downloadFailedRetryUnfinished': 'Download failed — retry for unfinished game',
    'notices.downloadFailedRetryDeleted': 'Download failed — retry for deleted game',
    'notices.downloadFailedTryAgain': 'Download failed — try again',
    'notices.undo': 'Undo',
    'notices.dismiss': 'Dismiss',
    'notices.restoring': 'Restoring the saved game…',
    'notices.restoringShort': 'Restoring…',
    'notices.restoreFailed': 'Could not put it back. Browser storage may be full, blocked, or busy. Retry when it is available, or download its data.',
    'notices.retryRestore': 'Retry restore',
    'notices.deletedNamed': 'Deleted “{name}”',
    'notices.deleted': 'Deleted that saved game',
    'notices.removedOne': 'Removed {count} move',
    'notices.removedMany': 'Removed {count} moves',
    'notices.dismissStudyLimit': 'Dismiss study limit',
    'notices.openLibrary': 'Open library',
    'notices.dismissSaveError': 'Dismiss save error',
    'notices.recoveryProblemsOne': '{count} unreadable recovery copy is preserved. Download the original data for repair.',
    'notices.recoveryProblemsMany': '{count} unreadable recovery copies are preserved. Download the original data for repair.',
    'notices.downloadRecoveryData': 'Download recovery data',
    'notices.dismissRecovery': 'Dismiss recovery data notice',
    'notices.autoSaveTooLarge': 'This study is too large for automatic recovery. Your last successful snapshot is kept. Download a PGN for your latest changes.',
    'notices.autoSaveFailed': 'Automatic recovery could not save your latest changes. Your last successful snapshot is kept. Download a PGN before leaving.',
    'notices.downloadPgn': 'Download PGN',
    'notices.retryAutoSave': 'Retry autosave',
    'notices.emptyStudy': 'Add content to update the saved copy.',
} as const;

registerEnglish(notices);
