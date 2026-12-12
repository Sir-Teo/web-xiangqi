import { registerEnglish } from '../../englishRegistry';

/** The library keys that startup code shows, so `library.ts` can load with the code that needs it. */
export const libraryStartup = {
    'library.loadingLibrary': 'Loading library…',
    'library.loadingSavedGames': 'Loading saved games…',
} as const;

registerEnglish(libraryStartup);
