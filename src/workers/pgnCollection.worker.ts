import { parsePgnCollection } from '../utils/pgnCollection';
import { readCcBridgeCollection } from '../utils/cbrCollection';
import { packCollectionGames } from '../utils/moveTreeTransfer';
/** PGN arrives as text; a CCBridge `.cbl` library or `.cbr` game as bytes. */
self.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
    try {
        if (typeof event.data === 'string') self.postMessage({ games: packCollectionGames(parsePgnCollection(event.data)) });
        else {
            const { games, notices } = readCcBridgeCollection(new Uint8Array(event.data));
            self.postMessage({ games: packCollectionGames(games), notices });
        }
    } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Could not read this collection.' }); }
};
