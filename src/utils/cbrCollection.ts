import { CcBridgePageError, cbrTitle, isCblFile, parseCbr, readCblLibrary, type CbrRecord } from './cbr';
import { MAX_SAVED_GAMES, type SavedMoveTreeNode } from './savedGameFormat';
import { normalizeGameMetadata } from './gameMetadata';
import type { CollectionGame } from './pgnCollection';
import { recordedResultFromSavedResult } from './recordedResult';

export interface CcBridgeCollection {
    games: CollectionGame[];
    /** What was left out or cut short, for the preview. */
    notices: string[];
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

function listed(items: string[]): string {
    return items.length > 3 ? `${items.slice(0, 3).join(', ')} and ${items.length - 3} more` : items.join(', ');
}

/**
 * Every game in a `.cbl` library, or the one in a `.cbr` file. A damaged record stops the import
 * with its number in the library, as a bad PGN game does; pages without a position are left out.
 */
export function readCcBridgeCollection(bytes: Uint8Array): CcBridgeCollection {
    const records = isCblFile(bytes) ? readCblLibrary(bytes).records : [bytes];
    const games: CollectionGame[] = [];
    const refused: string[] = [];
    let pages = 0;
    let found = 0;
    for (const [index, record] of records.entries()) {
        let parsed: CbrRecord;
        try {
            parsed = parseCbr(record);
        } catch (error) {
            if (error instanceof CcBridgePageError) { pages += 1; continue; }
            const title = cbrTitle(record);
            const reason = error instanceof Error ? error.message : 'The record could not be read.';
            throw new Error(records.length > 1 ? `Game ${index + 1}${title ? ` “${title}”` : ''}: ${reason}` : reason);
        }
        found += 1;
        if (games.length >= MAX_SAVED_GAMES) continue;
        games.push(cbrCollectionGame(parsed));
        if (parsed.refused) refused.push(`${games.length}${parsed.title ? ` “${parsed.title}”` : ''}`);
    }
    if (!games.length) throw new Error(pages ? 'No games found: this library holds only titles and notes.' : 'No games found.');
    const notices: string[] = [];
    if (found > games.length) notices.push(`The library holds ${found} games; the first ${games.length} are listed.`);
    if (pages) notices.push(`${pages} ${pages === 1 ? 'page holds' : 'pages hold'} only a title or note and ${pages === 1 ? 'was' : 'were'} left out.`);
    if (refused.length) {
        notices.push(`${refused.length === 1 ? 'Game' : 'Games'} ${listed(refused)} ${refused.length === 1 ? 'holds' : 'hold'} moves the rules refuse; each branch stops at the first one.`);
    }
    return { games, notices };
}
