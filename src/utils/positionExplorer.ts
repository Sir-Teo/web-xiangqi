import { START_FEN, parseFenBoard, validateMoveStr, type BoardState, type Side } from './xiangqi';
import { positionKey } from './repetition';
import type { SavedGame } from './savedGameFormat';
import { savedGameLine } from './savedGameLine';

/**
 * Opening explorer over the saved library. Each game contributes only its primary line (as PGN
 * export picks it), keyed by `positionKey` so it agrees with repetition detection.
 */

export type ExplorerResult = 'red-wins' | 'black-wins' | 'draw' | 'unknown';

export interface LibraryPositionHit {
    gameId: string;
    savedAt: number;
    label?: string;
    opening?: string;
    result: ExplorerResult;
    /** Plies played before the position stood, so ply 0 is the root. */
    ply: number;
    /** The move played from it in that game, or null if the game ended there. */
    continuation: string | null;
}

export interface LibraryPositionMove {
    uci: string;
    games: number;
    redWins: number;
    blackWins: number;
    draws: number;
    unknown: number;
}

export interface LibraryPositionReport {
    /** Distinct games that reached the position. */
    games: number;
    /** What was played from it, most played first. */
    moves: LibraryPositionMove[];
    /** Every occurrence, in input game order. */
    hits: LibraryPositionHit[];
}

export interface LibraryPositionIndex {
    /** Identifies the library this was built from, so a stale index can be detected. */
    signature: string;
    byPosition: Map<string, LibraryPositionHit[]>;
    /** Games skipped because their moves did not replay. */
    skipped: number;
}

const EMPTY_REPORT: LibraryPositionReport = { games: 0, moves: [], hits: [] };

/** `'ongoing'` counts toward how often a move was played, not how it scored. */
function resultOf(result: SavedGame['result']): ExplorerResult {
    switch (result) {
        case 'red':
            return 'red-wins';
        case 'black':
            return 'black-wins';
        case 'draw':
            return 'draw';
        default:
            return 'unknown';
    }
}

/** Null for an unparseable FEN, so one bad record is skipped rather than breaking the index. */
function startPositionOf(game: SavedGame): { board: BoardState; sideToMove: Side } | null {
    try {
        const fen = String(game.startFen || '').trim();
        if (!fen) return { board: parseFenBoard(START_FEN), sideToMove: 'w' };
        const parts = fen.split(/\s+/);
        return { board: parseFenBoard(parts[0]), sideToMove: parts[1] === 'b' ? 'b' : 'w' };
    } catch {
        return null;
    }
}

/**
 * Replays each game once and records every position it reached. Storage checks move syntax, not
 * legality, so an illegal move ends that game's replay and keeps the prefix.
 */
export function buildLibraryPositionIndex(games: SavedGame[]): LibraryPositionIndex {
    const byPosition = new Map<string, LibraryPositionHit[]>();
    let skipped = 0;

    for (const game of games) {
        const start = startPositionOf(game);
        if (!start) { skipped += 1; continue; }

        const board = start.board;
        let side = start.sideToMove;
        const line = savedGameLine(game);
        const moves = line.moves;
        const result = resultOf(line.result);
        let abandoned = false;

        for (let ply = 0; ply <= moves.length; ply += 1) {
            const key = positionKey(board, side);
            const validation = ply < moves.length ? validateMoveStr(moves[ply], board, side) : null;
            const move = validation?.ok ? validation.mv : null;
            const hit: LibraryPositionHit = {
                gameId: game.id,
                savedAt: game.savedAt,
                label: game.label,
                opening: game.opening,
                result,
                ply,
                continuation: move?.raw ?? null,
            };
            const existing = byPosition.get(key);
            if (existing) existing.push(hit);
            else byPosition.set(key, [hit]);

            if (ply === moves.length) break;

            if (!move) { abandoned = true; break; }
            board[move.toRank][move.toFile] = board[move.fromRank][move.fromFile];
            board[move.fromRank][move.fromFile] = '';
            side = side === 'w' ? 'b' : 'w';
        }

        if (abandoned) skipped += 1;
    }

    return { signature: libraryPositionSignature(games), byPosition, skipped };
}

/** Covers every field the index exposes, so same-length edits and renames change it too. */
export function libraryPositionSignature(games: SavedGame[]): string {
    return JSON.stringify(games.map(game => {
        const { moves, result } = savedGameLine(game);
        return [game.id, game.savedAt, moves, game.startFen, result, game.label, game.opening];
    }));
}

function compareMoves(left: LibraryPositionMove, right: LibraryPositionMove): number {
    return right.games - left.games || left.uci.localeCompare(right.uci);
}

export function lookupLibraryPosition(
    index: LibraryPositionIndex | null,
    board: BoardState,
    sideToMove: Side
): LibraryPositionReport {
    if (!index) return EMPTY_REPORT;
    const hits = index.byPosition.get(positionKey(board, sideToMove));
    if (!hits?.length) return EMPTY_REPORT;

    const byMove = new Map<string, LibraryPositionMove>();
    const countedGamesByMove = new Map<string, Set<string>>();
    for (const hit of hits) {
        if (!hit.continuation) continue;
        const counted = countedGamesByMove.get(hit.continuation) ?? new Set<string>();
        if (counted.has(hit.gameId)) continue;
        counted.add(hit.gameId);
        countedGamesByMove.set(hit.continuation, counted);
        let entry = byMove.get(hit.continuation);
        if (!entry) {
            entry = { uci: hit.continuation, games: 0, redWins: 0, blackWins: 0, draws: 0, unknown: 0 };
            byMove.set(hit.continuation, entry);
        }
        entry.games += 1;
        if (hit.result === 'red-wins') entry.redWins += 1;
        else if (hit.result === 'black-wins') entry.blackWins += 1;
        else if (hit.result === 'draw') entry.draws += 1;
        else entry.unknown += 1;
    }

    return {
        // Distinct games, not occurrences.
        games: new Set(hits.map((hit) => hit.gameId)).size,
        moves: Array.from(byMove.values()).sort(compareMoves),
        hits,
    };
}

/** Red wins–black wins–draws, or `noRecord` when none of the games has a result. */
export function formatExplorerRecord(move: LibraryPositionMove, noRecord = 'no result saved'): string {
    const decided = move.redWins + move.blackWins + move.draws;
    if (decided === 0) return noRecord;
    return `${move.redWins}–${move.blackWins}–${move.draws}`;
}

/** Earliest occurrence per game, newest saves first, at most `limit`. */
export function selectLibraryPositionGames(hits: LibraryPositionHit[], limit = 8): LibraryPositionHit[] {
    const games = new Map<string, LibraryPositionHit>();
    for (const hit of hits) {
        const previous = games.get(hit.gameId);
        if (!previous || hit.ply < previous.ply) games.set(hit.gameId, hit);
    }
    return [...games.values()]
        .sort((a, b) => b.savedAt - a.savedAt || a.gameId.localeCompare(b.gameId))
        .slice(0, Math.max(0, Math.trunc(limit)));
}
