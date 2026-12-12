import { CcBridgePageError, cbrTitle, isCblFile, parseCbr, readCblLibrary, type CbrRecord } from './cbr';
import { MAX_SAVED_GAMES, type SavedMoveTreeNode } from './savedGameFormat';
import { normalizeGameMetadata } from './gameMetadata';
import type { CollectionGame } from './pgnCollection';
import { recordedResultFromSavedResult } from './recordedResult';
import { FileProblemError, fileProblemOf, type CollectionNotice } from './fileProblem';

export interface CcBridgeCollection {
    games: CollectionGame[];
    /** What was left out or cut short, for the preview; `collectionNoticeText` words each. */
    notices: CollectionNotice[];
}

/** The declared result is kept only when the file's main line was read to its end. */
export function cbrCollectionGame(record: CbrRecord): CollectionGame {
    const declared = record.mainLineComplete ? recordedResultFromSavedResult(record.result) : undefined;
    const moveTree: SavedMoveTreeNode[] = record.moveTree;
    let finalNode: SavedMoveTreeNode | undefined;
    for (let line = moveTree; line.length; line = line[0].children ?? []) finalNode = line[0];
    if (declared && finalNode) finalNode.recordedResult = declared;
    return {
        gameMode: 'PvP',
        moves: record.moves,
        moveTree,
        ...(record.startFen ? { startFen: record.startFen } : {}),
        ...(record.rootComment ? { rootComment: record.rootComment } : {}),
        ...(declared && !finalNode ? { rootResult: declared } : {}),
        metadata: normalizeGameMetadata(record),
        ...(record.title ? { label: record.title } : {}),
        result: declared && record.result !== 'unknown' ? record.result : 'ongoing',
    };
}

/**
 * Every game in a `.cbl` library, or the one in a `.cbr` file. A damaged record stops the import
 * with its number in the library, as a bad PGN game does; pages without a position are left out.
 */
export function readCcBridgeCollection(bytes: Uint8Array): CcBridgeCollection {
    const records = isCblFile(bytes) ? readCblLibrary(bytes).records : [bytes];
    const games: CollectionGame[] = [];
    const refused: { number: number; title?: string }[] = [];
    let pages = 0;
    let found = 0;
    for (const [index, record] of records.entries()) {
        let parsed: CbrRecord;
        try {
            parsed = parseCbr(record);
        } catch (error) {
            if (error instanceof CcBridgePageError) { pages += 1; continue; }
            const problem = fileProblemOf(error);
            if (!problem || records.length === 1) throw error;
            const title = cbrTitle(record);
            throw new FileProblemError({ code: 'game', number: index + 1, ...(title ? { title } : {}), problem });
        }
        found += 1;
        if (games.length >= MAX_SAVED_GAMES) continue;
        games.push(cbrCollectionGame(parsed));
        if (parsed.refused) refused.push({ number: games.length, ...(parsed.title ? { title: parsed.title } : {}) });
    }
    if (!games.length) throw new FileProblemError({ code: pages ? 'cblNoGamesOnlyPages' : 'collectionNoGames' });
    const notices: CollectionNotice[] = [];
    if (found > games.length) notices.push({ code: 'listedFirst', found, listed: games.length });
    if (pages) notices.push({ code: 'pages', count: pages });
    if (refused.length) notices.push({ code: 'refused', games: refused });
    return { games, notices };
}
