/**
 * XQF (XQStudio) reader.
 * - 1024-byte header: `XQ`, version, key bytes, 32 piece squares, GB18030 text fields.
 * - A square is one byte `x * 10 + y` (file from left, rank from Red's side); `0xFF` is off board.
 * - Records from 0x400: from + 24, to + 32, flags, pad, optional comment length and comment.
 *   The first record is the root. Version 10 flags `0xF0` = move follows; from 11 the bytes are
 *   key-obscured and flags are 0x80 next, 0x40 variation (sibling), 0x20 comment.
 */
import type { SerializableMoveTreeNode } from '../hooks/useXiangqi';
import { boardToFen, cloneBoardState, pieceSide, validatePieceMove, START_FEN, type BoardState, type Side } from './xiangqi';

const HEADER_SIZE = 0x400;
const FROM_OFFSET = 0x18;
const TO_OFFSET = 0x20;

/** The 32 slots of the header's board, in order. */
const SLOT_PIECES = 'RNBAKABNRCCPPPPPrnbakabnrccppppp';

export type XqfResult = 'red' | 'black' | 'draw' | 'unknown';

export interface XqfRecord {
    version: number;
    title?: string;
    event?: string;
    date?: string;
    site?: string;
    redPlayer?: string;
    blackPlayer?: string;
    result: XqfResult;
    /** Set only for a non-standard start position. */
    startFen?: string;
    /** First child at every branch. */
    moves: string[];
    /** The first-child line reached its written end without a refused move. */
    mainLineComplete: boolean;
    moveTree: SerializableMoveTreeNode[];
    rootComment?: string;
    /** Moves the file held that the rules refused; the tree stops there. */
    refused: number;
}

interface Keys {
    keyXY: number;
    keyXYf: number;
    keyXYt: number;
    keyRMKSize: number;
    stream: Uint8Array;
}

function squareFromByte(value: number): string | null {
    if (value > 89) return null;
    const x = Math.floor(value / 10);
    const y = value % 10;
    if (x > 8) return null;
    return `${'abcdefghi'[x]}${y}`;
}

/** The mixing every key goes through; the multiplier is what differs. */
function mix(seed: number, multiplier: number): number {
    return ((((((seed * seed) * 3 + 9) * 3 + 8) * 2 + 1) * 3 + 8) * multiplier) & 0xff;
}

function deriveKeys(header: Uint8Array): Keys {
    const keyMask = header[3];
    const orA = header[8];
    const orB = header[9];
    const orC = header[10];
    const orD = header[11];
    const keysSum = header[12];
    const headXY = header[13];
    const headXYf = header[14];
    const headXYt = header[15];

    const keyXY = mix(headXY, headXY);
    const keyXYf = mix(headXYf, keyXY);
    const keyXYt = mix(headXYt, keyXYf);
    const keyRMKSize = (((keysSum * 256 + headXY) % 32000) + 767) & 0xffff;

    const b = [
        (keysSum & keyMask) | orA,
        (headXY & keyMask) | orB,
        (headXYf & keyMask) | orC,
        (headXYt & keyMask) | orD,
    ];
    const seed = '[(C) Copyright Mr. Dong Shiwei.]';
    const stream = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) stream[i] = seed.charCodeAt(i) & b[i % 4];
    return { keyXY, keyXYf, keyXYt, keyRMKSize, stream };
}

function decodeText(bytes: Uint8Array): string {
    try {
        return new TextDecoder('gb18030').decode(bytes).replace(/\0+$/g, '').trim();
    } catch {
        return new TextDecoder().decode(bytes).replace(/\0+$/g, '').trim();
    }
}

/** A length-prefixed GB18030 string at `offset`, bounded by `capacity` bytes. */
function textField(header: Uint8Array, offset: number, capacity: number): string | undefined {
    const length = Math.min(header[offset], capacity);
    if (length === 0) return undefined;
    const text = decodeText(header.subarray(offset + 1, offset + 1 + length));
    return text || undefined;
}

function boardFromHeader(header: Uint8Array, version: number, keys: Keys | null): BoardState | null {
    const raw = header.subarray(0x10, 0x30);
    const slots = new Uint8Array(32);
    if (!keys) {
        slots.set(raw);
    } else {
        for (let i = 0; i < 32; i += 1) {
            const target = version >= 12 ? (keys.keyXY + i + 1) & 0x1f : i;
            slots[target] = raw[i];
        }
        for (let i = 0; i < 32; i += 1) {
            const value = (slots[i] - keys.keyXY) & 0xff;
            slots[i] = value > 89 ? 0xff : value;
        }
    }

    const board: BoardState = Array.from({ length: 10 }, () => Array(9).fill(''));
    for (let slot = 0; slot < 32; slot += 1) {
        const value = slots[slot];
        if (value === 0xff) continue;
        const x = Math.floor(value / 10);
        const y = value % 10;
        if (x > 8 || y > 9) return null;
        if (board[y][x]) return null;
        board[y][x] = SLOT_PIECES[slot];
    }
    if (board.flat().filter((piece) => piece === 'K').length !== 1) return null;
    if (board.flat().filter((piece) => piece === 'k').length !== 1) return null;
    return board;
}

class Records {
    private offset = 0;
    private readonly bytes: Uint8Array;
    constructor(bytes: Uint8Array) {
        this.bytes = bytes;
    }

    get remaining() { return this.bytes.length - this.offset; }

    take(count: number): Uint8Array | null {
        if (this.offset + count > this.bytes.length) return null;
        const out = this.bytes.subarray(this.offset, this.offset + count);
        this.offset += count;
        return out;
    }

    int32(): number | null {
        const b = this.take(4);
        if (!b) return null;
        return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
    }
}

interface Step {
    from: number;
    to: number;
    hasNext: boolean;
    hasVariation: boolean;
    comment?: string;
    complete: boolean;
}

/** One record, decoded for the version; null at the end of the data. */
function readStep(records: Records, version: number, keys: Keys | null, decodeComment = true): Step | null {
    const head = records.take(4);
    if (!head) return null;
    let from: number;
    let to: number;
    let hasNext: boolean;
    let hasVariation: boolean;
    let commentLength = 0;
    let complete = true;

    if (version <= 10 || !keys) {
        hasNext = (head[2] & 0xf0) !== 0;
        hasVariation = (head[2] & 0x0f) !== 0;
        const length = records.int32();
        if (length === null) complete = false;
        commentLength = length ?? 0;
        from = (head[0] - FROM_OFFSET) & 0xff;
        to = (head[1] - TO_OFFSET) & 0xff;
    } else {
        const flags = head[2] & 0xe0;
        hasNext = (flags & 0x80) !== 0;
        hasVariation = (flags & 0x40) !== 0;
        if (flags & 0x20) {
            const length = records.int32();
            commentLength = length === null ? 0 : (length - keys.keyRMKSize) | 0;
            if (length === null || commentLength < 0) complete = false;
        }
        from = (head[0] - FROM_OFFSET - keys.keyXYf) & 0xff;
        to = (head[1] - TO_OFFSET - keys.keyXYt) & 0xff;
    }

    let comment: string | undefined;
    if (commentLength > 0) {
        if (commentLength > records.remaining) complete = false;
        const bytes = records.take(Math.min(commentLength, records.remaining));
        if (bytes && decodeComment) comment = decodeText(bytes) || undefined;
    }
    return { from, to, hasNext, hasVariation, comment, complete };
}

export class XqfMoveLimitError extends Error {
    constructor(maxNodes: number, maxLineMoves = Number.POSITIVE_INFINITY) {
        super(Number.isFinite(maxLineMoves)
            ? `XQF file is too large. Import up to ${maxLineMoves} moves per line and ${maxNodes} across all variations.`
            : `XQF file is too large. Import ${maxNodes} moves or fewer across all variations.`);
        this.name = 'XqfMoveLimitError';
    }
}

/** Counts records across all branches (refused ones too) and each line's depth, without checking moves. */
function checkMoveLimit(body: Uint8Array, version: number, keys: Keys | null, maxNodes: number, maxLineMoves: number): void {
    const records = new Records(body);
    const root = readStep(records, version, keys, false);
    // The ply of each record still to come; the stream is depth-first, so the last pushed comes next.
    const pending: number[] = root?.hasNext ? [1] : [];
    let count = 0;
    while (pending.length > 0) {
        const step = readStep(records, version, keys, false);
        if (!step) break;
        const ply = pending.pop()!;
        if (++count > maxNodes || ply > maxLineMoves) throw new XqfMoveLimitError(maxNodes, maxLineMoves);
        if (step.hasVariation) pending.push(ply);
        if (step.hasNext) pending.push(ply + 1);
    }
}

export function isXqfFile(bytes: Uint8Array): boolean {
    return bytes.length >= HEADER_SIZE && bytes[0] === 0x58 && bytes[1] === 0x51;
}

/**
 * Null when not XQF or the position cannot be placed; throws XqfMoveLimitError past `maxNodes`
 * records in all, or a line deeper than `maxLineMoves`.
 * A branch stops at its first illegal move. The first move the rules accept sets the side to move
 * for every move from the root; the header's side (byte 0x32, 1 = Black) is used only without one.
 */
export function parseXqf(
    bytes: Uint8Array,
    maxNodes = Number.POSITIVE_INFINITY,
    maxLineMoves = Number.POSITIVE_INFINITY,
): XqfRecord | null {
    if (!isXqfFile(bytes)) return null;
    const header = bytes.subarray(0, HEADER_SIZE);
    const version = header[2];
    const keys = version <= 10 ? null : deriveKeys(header);
    const board = boardFromHeader(header, version, keys);
    if (!board) return null;

    let body = bytes.subarray(HEADER_SIZE);
    if (keys) {
        const decoded = new Uint8Array(body.length);
        for (let i = 0; i < body.length; i += 1) {
            decoded[i] = (body[i] - keys.stream[(HEADER_SIZE + i) % 32]) & 0xff;
        }
        body = decoded;
    }
    if (Number.isFinite(maxNodes) || Number.isFinite(maxLineMoves)) checkMoveLimit(body, version, keys, maxNodes, maxLineMoves);
    const records = new Records(body);

    const root = readStep(records, version, keys);
    const rootComment = root?.comment;
    let mainLineComplete = root?.complete ?? false;

    let refused = 0;
    const startBoard = cloneBoardState(board);
    let rootSide: Side | null = null;

    // Depth-first stream: a child precedes its parent's next sibling. Explicit frames avoid deep recursion.
    type Frame = {
        parentBoard: BoardState;
        parentSide: Side | null;
        depth: number;
        discarded: boolean;
        onMainLine: boolean;
        siblings: SerializableMoveTreeNode[];
        owner?: SerializableMoveTreeNode;
    };
    const moveTree: SerializableMoveTreeNode[] = [];
    const pending: Frame[] = root?.hasNext ? [{
        parentBoard: startBoard, parentSide: null, depth: 0,
        discarded: false, onMainLine: true, siblings: moveTree,
    }] : [];
    while (pending.length) {
        const frame = pending.pop()!;
        const { parentBoard, parentSide, depth, discarded, onMainLine, siblings, owner } = frame;
        const step = readStep(records, version, keys);
        if (!step) {
            if (onMainLine) mainLineComplete = false;
            continue;
        }
        const fromSquare = squareFromByte(step.from);
        const toSquare = squareFromByte(step.to);
        let node: SerializableMoveTreeNode | null = null;
        let nextBoard: BoardState | null = null;
        let nextSide: Side | null = null;
        // Consume records under a refused move without validating them.
        if (!discarded && fromSquare && toSquare) {
            const fromFile = fromSquare.charCodeAt(0) - 97;
            const fromRank = Number(fromSquare[1]);
            const toFile = toSquare.charCodeAt(0) - 97;
            const toRank = Number(toSquare[1]);
            const mover: Side | null = parentSide ?? rootSide ?? pieceSide(parentBoard[fromRank]?.[fromFile] ?? '');
            if (mover) {
                const result = validatePieceMove(parentBoard, { fromFile, fromRank, toFile, toRank, raw: `${fromSquare}${toSquare}` }, mover);
                if (result.ok) {
                    if (rootSide === null && depth === 0) rootSide = mover;
                    nextBoard = cloneBoardState(parentBoard);
                    nextBoard[toRank][toFile] = result.piece ?? '';
                    nextBoard[fromRank][fromFile] = '';
                    nextSide = mover === 'w' ? 'b' : 'w';
                    node = { uci: `${fromSquare}${toSquare}`, ...(step.comment ? { comment: step.comment } : {}) };
                }
            }
        }
        if (!node && !discarded) refused += 1;
        if (onMainLine && (!node || !step.complete)) mainLineComplete = false;
        if (node) {
            siblings.push(node);
            // Do not add an empty children array if every child is refused.
            if (owner) owner.children = siblings;
        }
        if (step.hasVariation) pending.push({ ...frame, onMainLine: false });
        if (step.hasNext) pending.push({
            parentBoard: nextBoard ?? parentBoard,
            parentSide: nextSide ?? parentSide,
            depth: depth + 1, discarded: discarded || !node, onMainLine,
            siblings: [], ...(node ? { owner: node } : {}),
        });
    }

    const moves: string[] = [];
    let cursor = moveTree;
    while (cursor.length > 0) {
        moves.push(cursor[0].uci);
        cursor = cursor[0].children ?? [];
    }

    const sideToMove: Side = rootSide ?? (header[0x32] === 1 ? 'b' : 'w');
    const isStandardStart = boardToFen(board, 'w') === `${START_FEN} w - - 0 1` && sideToMove === 'w';
    const resultByte = header[0x33];
    const result: XqfResult = resultByte === 1 ? 'red' : resultByte === 2 ? 'black' : resultByte === 3 ? 'draw' : 'unknown';

    return {
        version,
        title: textField(header, 0x50, 63),
        event: textField(header, 0xd0, 63),
        date: textField(header, 0x110, 15),
        site: textField(header, 0x120, 15),
        redPlayer: textField(header, 0x130, 15),
        blackPlayer: textField(header, 0x140, 15),
        result,
        ...(isStandardStart ? {} : { startFen: boardToFen(board, sideToMove) }),
        moves,
        mainLineComplete,
        moveTree,
        ...(rootComment ? { rootComment } : {}),
        refused,
    };
}
