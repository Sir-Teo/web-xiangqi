import { parsePgnCollection } from '../utils/pgnCollection';
import { readCcBridgeCollection } from '../utils/cbrCollection';
import { packCollectionGames } from '../utils/moveTreeTransfer';
import { fileProblemOf, fileProblemText } from '../utils/fileProblem';
/**
 * PGN arrives as text; a CCBridge `.cbl` library or `.cbr` game as bytes. A refusal carries its
 * English sentence and, when the reader found one, the problem the page words in its language.
 */
self.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
    try {
        if (typeof event.data === 'string') self.postMessage({ games: packCollectionGames(parsePgnCollection(event.data)) });
        else {
            const { games, notices } = readCcBridgeCollection(new Uint8Array(event.data));
            self.postMessage({ games: packCollectionGames(games), notices });
        }
    } catch (error) {
        const problem = fileProblemOf(error);
        self.postMessage(problem
            ? { error: error instanceof Error ? error.message : fileProblemText(problem), problem }
            : { error: error instanceof Error ? error.message : fileProblemText({ code: 'collectionUnreadable' }) });
    }
};
