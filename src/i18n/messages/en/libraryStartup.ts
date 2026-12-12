import { registerEnglish } from '../../englishRegistry';

/** The library keys that startup code shows, so `library.ts` can load with the code that needs it. */
export const libraryStartup = {
    'library.resultDraw': 'Draw',
    'library.resultNone': 'No result',
    'library.startPosition': 'Start position',
    'library.untitledGame': 'Untitled game',
    'library.matchesSummary': 'Matching games ({total})',
    'library.matchesIntro': 'Open a game at its first visit to this position. Its full line and notes stay available.',
    'library.matchAfterOne': 'After {count} ply',
    'library.matchAfterMany': 'After {count} plies',
    'library.matchRedWon': 'Red won',
    'library.matchBlackWon': 'Black won',
    'library.matchesShowing': 'Showing the {count} most recently saved matching games.',
    'library.matchOpenFailed': 'This saved game could not be opened. Its moves or variations may be invalid. Your current board is unchanged; open the library to download a backup.',
    'library.openLibrary': 'Open library',
    'library.loadingLibrary': 'Loading library…',
    'library.loadingSavedGames': 'Loading saved games…',
} as const;

registerEnglish(libraryStartup);
