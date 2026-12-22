import { boardToFen, squareToUci, type BoardState, type Side } from './xiangqi';
import { canonicalKey, entryKey, boardKeys, mirrorSquare, openingBoard, togglePiece } from './masterOpeningsFormat';

/**
 * How master games went on from an opening position, read from `data/masterOpenings.bin.gz`
 * (built by scripts/build-master-openings.mjs from MoonRiver Masters; counts only). Mirror
 * images count as one position.
 *
 * The file, after `XQMO1`: games, first year, last year; then the start position. A position is
 * its games, its number of moves and the moves, commonest first: from (plus 128 when that
 * position follows), to, games, Red wins, draws. The positions its moves lead to come next,
 * depth first, each only the first time. Numbers over a byte are base-128, low digits first.
 */
export interface MasterMove { uci: string; games: number; red: number; draw: number; black: number }
export interface MasterPosition { games: number; moves: MasterMove[] }
export interface MasterOpenings {
    games: number;
    firstYear: number;
    lastYear: number;
    positions: number;
    lookup(board: BoardState, side: Side): MasterPosition | null;
}

export function decodeMasterOpenings(bytes: Uint8Array): MasterOpenings {
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== 'XQMO1') throw new Error('Not a master openings file');
    let at = 5;
    const number = () => {
        let value = 0;
        for (let shift = 0; ; shift += 7) {
            if (at >= bytes.length) throw new Error('The master openings file is cut short');
            const byte = bytes[at++];
            value |= (byte & 127) << shift;
            if (byte < 128) return value;
        }
    };
    const games = number();
    const firstYear = number();
    const lastYear = number();

    // Walk the file as it was written, on one board, noting where each position is.
    const offsets = new Map<number, number>();
    const board = openingBoard();
    const keys = boardKeys(board);
    const walk = (side: number) => {
        const { key, mirrored } = entryKey(keys, side);
        if (offsets.has(key)) return;
        offsets.set(key, at);
        number();
        const next: number[] = [];
        for (let left = number(); left > 0; left--) {
            const from = bytes[at++];
            const to = bytes[at++];
            number(); number(); number();
            if (from & 128) next.push(mirrored ? mirrorSquare(from & 127) : from & 127, mirrored ? mirrorSquare(to) : to);
        }
        for (let index = 0; index < next.length; index += 2) {
            const from = next[index];
            const to = next[index + 1];
            const piece = board[from];
            const captured = board[to];
            const move = () => {
                togglePiece(keys, piece, from);
                togglePiece(keys, piece, to);
                if (captured) togglePiece(keys, captured, to);
            };
            move();
            board[from] = 0;
            board[to] = piece;
            walk(side ^ 1);
            move();
            board[from] = piece;
            board[to] = captured;
        }
    };
    walk(0);
    if (at !== bytes.length) throw new Error('The master openings file is damaged');

    return {
        games, firstYear, lastYear, positions: offsets.size,
        lookup(position, side) {
            const { key, mirrored } = canonicalKey(openingBoard(boardToFen(position, side).split(' ')[0]), side === 'w' ? 0 : 1);
            const offset = offsets.get(key);
            if (offset === undefined) return null;
            at = offset;
            const total = number();
            const uci = (square: number) => {
                const own = mirrored ? mirrorSquare(square) : square;
                return squareToUci(own % 9, Math.floor(own / 9));
            };
            const moves = Array.from({ length: number() }, () => {
                const move = uci(bytes[at++] & 127) + uci(bytes[at++]);
                const played = number();
                const red = number();
                const draw = number();
                return { uci: move, games: played, red, draw, black: played - red - draw };
            });
            return { games: total, moves };
        },
    };
}

let loading: Promise<MasterOpenings> | null = null;

/** The app's file, fetched once; a failed load may be tried again. */
export function loadMasterOpenings(): Promise<MasterOpenings> {
    return loading ??= (async () => {
        const response = await fetch(new URL('../data/masterOpenings.bin.gz', import.meta.url));
        if (!response.ok || !response.body) throw new Error(`Master openings: ${response.status}`);
        const packed = new Uint8Array(await response.arrayBuffer());
        // Some servers unpack a .gz on the way, so go by the bytes.
        if (packed[0] !== 0x1f || packed[1] !== 0x8b) return decodeMasterOpenings(packed);
        const unpacked = new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')));
        return decodeMasterOpenings(new Uint8Array(await unpacked.arrayBuffer()));
    })().catch((error) => { loading = null; throw error; });
}
