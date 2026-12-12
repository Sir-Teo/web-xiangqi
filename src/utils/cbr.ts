/**
 * 象棋桥 (CCBridge) reader: `.cbr` games and `.cbl` libraries. There is no published spec; the
 * layout below comes from open readers and was checked against real files (see docs/architecture.md).
 *
 * A CBR record (layout byte 2 at offset 19):
 * - `CCBridge Record\0`, then a GUID at 20.
 * - UTF-16LE text, NUL-ended inside a fixed width: title at 180 (128 bytes); event 692, round 756,
 *   date 884, site 948, Red 1076, Black 1300 (64 bytes each).
 * - Result byte at 2076: 1 Red wins, 2 Black wins, 3 draw; any other value is unknown.
 * - Side to move int32 at 2112 (2 = Black), the move number at 2116, then 90 piece bytes from
 *   Black's back rank, file a first: 0x11–0x17 Red R N B A K C P, 0x21–0x27 Black, 0 empty.
 * - Move records from 2214: flags, a reserved byte, from, to (squares numbered like the board).
 *   Flags: 0x01 the line ends, 0x02 an alternative to this move follows its subtree, 0x04 an int32
 *   byte length and a UTF-16LE note follow. The first record is the root and holds the opening note.
 *
 * A CBL library: `CCBridgeLibrary\0`, the slot count as int32 at 60, its UTF-16LE name at 64
 * (512 bytes); from 66624 one 276-byte directory entry per slot (flags, order, 4096-byte blocks,
 * record length), then each slot's blocks in slot order. Flag 0x02 marks a slot holding a record;
 * deleted slots keep their blocks.
 */
import type { SerializableMoveTreeNode } from '../hooks/useXiangqi';
import { describeSetupProblem } from './positionSetup';
import { MAX_MOVE_COMMENT_LENGTH, normalizeMoveComment } from './moveComment';
import { MAX_STUDY_LINE_MOVES, MAX_STUDY_TREE_NODES } from './studyLimits';
import { boardToFen, pieceSide, START_FEN, validatePieceMove, type BoardState, type Side } from './xiangqi';
import type { XqfRecord } from './xqf';

const RECORD_MAGIC = 'CCBridge Record\0';
const LIBRARY_MAGIC = 'CCBridgeLibrary\0';
const RECORD_LAYOUT = 2;
const RESULT_OFFSET = 2076;
const SIDE_OFFSET = 2112;
const BOARD_OFFSET = 2120;
const MOVES_OFFSET = 2214;
const LIBRARY_DIRECTORY = 66624;
const LIBRARY_ENTRY_SIZE = 276;
const LIBRARY_BLOCK_SIZE = 4096;
/** Enough raw note to fill the app's note limit after whitespace is folded. */
const MAX_NOTE_BYTES = MAX_MOVE_COMMENT_LENGTH * 8;
const PIECE_CODES: Record<number, string> = {
    0x11: 'R', 0x12: 'N', 0x13: 'B', 0x14: 'A', 0x15: 'K', 0x16: 'C', 0x17: 'P',
    0x21: 'r', 0x22: 'n', 0x23: 'b', 0x24: 'a', 0x25: 'k', 0x26: 'c', 0x27: 'p',
};

/** A CBR game in the shape the XQF import already loads; `version` is the record layout. */
export type CbrRecord = XqfRecord & { round?: string };

export interface CbrLimits {
    /** Records across every branch, refused ones included. */
    maxNodes?: number;
    /** Moves along any one line. */
    maxLineMoves?: number;
}

/** A damaged or unsupported file; the message is meant for the person importing it. */
export class CcBridgeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CcBridgeError';
    }
}

/** A record that only carries a title or note on an empty board, like a library's chapter page. */
export class CcBridgePageError extends CcBridgeError {
    constructor() {
        super('This CCBridge record holds no position, only a title or note.');
        this.name = 'CcBridgePageError';
    }
}

function startsWith(bytes: Uint8Array, text: string, at = 0): boolean {
    if (bytes.length < at + text.length) return false;
    for (let i = 0; i < text.length; i += 1) if (bytes[at + i] !== text.charCodeAt(i)) return false;
    return true;
}

export function isCbrFile(bytes: Uint8Array): boolean {
    return startsWith(bytes, RECORD_MAGIC);
}

export function isCblFile(bytes: Uint8Array): boolean {
    return startsWith(bytes, LIBRARY_MAGIC);
}

/** Any CCBridge file, including older layouts that are refused with an explanation. */
export function isCcBridgeFile(bytes: Uint8Array): boolean {
    return startsWith(bytes, 'CCBridge');
}

function isOlderCcBridgeFile(bytes: Uint8Array): boolean {
    return isCcBridgeFile(bytes) && !isCbrFile(bytes) && !isCblFile(bytes);
}

function uint32(bytes: Uint8Array, at: number): number {
    return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}

let utf16Decoder: TextDecoder | undefined;
function decodeUtf16(bytes: Uint8Array): string {
    utf16Decoder ??= new TextDecoder('utf-16le');
    return utf16Decoder.decode(bytes.subarray(0, bytes.length & ~1));
}

/** NUL-ended UTF-16LE text inside a fixed-width field, folded to one line. */
function textField(bytes: Uint8Array, at: number, width: number): string | undefined {
    let end = at;
    while (end + 1 < at + width && (bytes[end] || bytes[end + 1])) end += 2;
    // eslint-disable-next-line no-control-regex
    const text = decodeUtf16(bytes.subarray(at, end)).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    return text || undefined;
}

/** The record's title, read without checking the rest; for naming a record that fails. */
export function cbrTitle(bytes: Uint8Array): string | undefined {
    return isCbrFile(bytes) && bytes.length >= 308 ? textField(bytes, 180, 128) : undefined;
}

function squareName(index: number): string {
    return `${'abcdefghi'[index % 9]}${9 - Math.floor(index / 9)}`;
}

interface Step {
    from: number;
    to: number;
    hasNext: boolean;
    hasVariation: boolean;
    comment?: string;
}

/** Reads one move record at `cursor.at`; every length is checked against the record's end. */
function readStep(bytes: Uint8Array, cursor: { at: number }): Step {
    const at = cursor.at;
    if (at + 4 > bytes.length) throw new CcBridgeError(`The CCBridge move list is cut short at byte ${at}.`);
    const flags = bytes[at];
    if (flags > 7) throw new CcBridgeError(`The CCBridge move list is damaged at byte ${at}: unknown move flags ${flags}.`);
    cursor.at = at + 4;
    let comment: string | undefined;
    if (flags & 4) {
        if (cursor.at + 4 > bytes.length) throw new CcBridgeError(`The CCBridge move list is cut short at byte ${cursor.at}.`);
        const length = uint32(bytes, cursor.at);
        cursor.at += 4;
        if (length > bytes.length - cursor.at) {
            throw new CcBridgeError(`A note in the CCBridge move list runs past the end of the record (byte ${at}).`);
        }
        comment = normalizeMoveComment(decodeUtf16(bytes.subarray(cursor.at, cursor.at + Math.min(length, MAX_NOTE_BYTES))));
        cursor.at += length;
    }
    return { from: bytes[at + 2], to: bytes[at + 3], hasNext: (flags & 1) === 0, hasVariation: (flags & 2) !== 0, comment };
}

/**
 * One CBR record. Throws CcBridgeError for anything damaged, cut short, unsupported or over the
 * limits; a branch stops at its first move the rules refuse, which is counted in `refused`.
 * The side to move is that of the first moved piece, else the header's.
 */
export function parseCbr(bytes: Uint8Array, limits: CbrLimits = {}): CbrRecord {
    const maxNodes = limits.maxNodes ?? MAX_STUDY_TREE_NODES;
    const maxLineMoves = limits.maxLineMoves ?? MAX_STUDY_LINE_MOVES;
    if (!isCbrFile(bytes)) {
        throw new CcBridgeError(isOlderCcBridgeFile(bytes)
            ? 'This is an older CCBridge file, which cannot be read. Save it from CCBridge 3 or later as .cbr or .cbl.'
            : 'This is not a CCBridge (.cbr) game record.');
    }
    if (bytes.length < MOVES_OFFSET + 4) throw new CcBridgeError('The CCBridge record is cut short before its moves.');
    const layout = bytes[19];
    if (layout !== RECORD_LAYOUT) {
        throw new CcBridgeError(`This CCBridge record uses layout ${layout}, which cannot be read. Save it from CCBridge 3 or later.`);
    }

    const board: BoardState = Array.from({ length: 10 }, () => Array(9).fill(''));
    let pieces = 0;
    for (let index = 0; index < 90; index += 1) {
        const code = bytes[BOARD_OFFSET + index];
        if (!code) continue;
        const piece = PIECE_CODES[code];
        if (!piece) throw new CcBridgeError(`The CCBridge board holds an unknown piece code ${code} at ${squareName(index)}.`);
        board[9 - Math.floor(index / 9)][index % 9] = piece;
        pieces += 1;
    }
    const headerSide: Side = uint32(bytes, SIDE_OFFSET) === 2 ? 'b' : 'w';

    const cursor = { at: MOVES_OFFSET };
    const root = readStep(bytes, cursor);
    if (!pieces) {
        if (root.hasNext) throw new CcBridgeError('The CCBridge record has moves but no pieces on its board.');
        throw new CcBridgePageError();
    }
    // The header's side can be wrong; the first move's piece decides, as in XQF.
    let side = headerSide;
    if (root.hasNext) {
        const first = readStep(bytes, { at: cursor.at });
        const mover = first.from < 90 ? pieceSide(board[9 - Math.floor(first.from / 9)][first.from % 9] || null) : null;
        if (mover) side = mover;
    }
    const problem = describeSetupProblem(board, side);
    if (problem) throw new CcBridgeError(`The CCBridge position cannot be set up: ${problem}`);

    type Frame = {
        parentBoard: BoardState;
        parentSide: Side;
        depth: number;
        discarded: boolean;
        onMainLine: boolean;
        siblings: SerializableMoveTreeNode[];
        owner?: SerializableMoveTreeNode;
    };
    const moveTree: SerializableMoveTreeNode[] = [];
    // Depth-first stream: a move's subtree precedes its alternatives. Explicit frames avoid recursion.
    const pending: Frame[] = root.hasNext ? [{
        parentBoard: board, parentSide: side, depth: 0, discarded: false, onMainLine: true, siblings: moveTree,
    }] : [];
    let mainLineComplete = true;
    let refused = 0;
    let nodes = 0;
    while (pending.length) {
        const frame = pending.pop()!;
        const { parentBoard, parentSide, depth, discarded, onMainLine, siblings, owner } = frame;
        const step = readStep(bytes, cursor);
        if (++nodes > maxNodes) {
            throw new CcBridgeError(`This CCBridge game has more than ${maxNodes.toLocaleString('en-US')} moves across its variations.`);
        }
        let node: SerializableMoveTreeNode | null = null;
        let nextBoard: BoardState | null = null;
        if (!discarded && step.from < 90 && step.to < 90) {
            const fromFile = step.from % 9;
            const fromRank = 9 - Math.floor(step.from / 9);
            const toFile = step.to % 9;
            const toRank = 9 - Math.floor(step.to / 9);
            const uci = `${squareName(step.from)}${squareName(step.to)}`;
            const result = validatePieceMove(parentBoard, { fromFile, fromRank, toFile, toRank, raw: uci }, parentSide);
            if (result.ok) {
                if (depth >= maxLineMoves) {
                    throw new CcBridgeError(`A line in this CCBridge game runs past ${maxLineMoves.toLocaleString('en-US')} moves.`);
                }
                nextBoard = parentBoard.map((row) => [...row]);
                nextBoard[toRank][toFile] = result.piece ?? '';
                nextBoard[fromRank][fromFile] = '';
                node = { uci, ...(step.comment ? { comment: step.comment } : {}) };
            }
        }
        if (!node && !discarded) refused += 1;
        if (onMainLine && !node) mainLineComplete = false;
        if (node) {
            siblings.push(node);
            // An owner whose children are all refused keeps no empty array.
            if (owner) owner.children = siblings;
        }
        if (step.hasVariation) pending.push({ ...frame, onMainLine: false });
        if (step.hasNext) pending.push({
            parentBoard: nextBoard ?? parentBoard,
            parentSide: parentSide === 'w' ? 'b' : 'w',
            depth: depth + 1, discarded: discarded || !node, onMainLine,
            siblings: [], ...(node ? { owner: node } : {}),
        });
    }

    const moves: string[] = [];
    for (let line = moveTree; line.length; line = line[0].children ?? []) moves.push(line[0].uci);
    const isStandardStart = side === 'w' && boardToFen(board, 'w') === `${START_FEN} w - - 0 1`;
    const resultByte = bytes[RESULT_OFFSET];
    return {
        version: layout,
        title: textField(bytes, 180, 128),
        event: textField(bytes, 692, 64),
        round: textField(bytes, 756, 64),
        date: textField(bytes, 884, 64),
        site: textField(bytes, 948, 64),
        redPlayer: textField(bytes, 1076, 64),
        blackPlayer: textField(bytes, 1300, 64),
        result: resultByte === 1 ? 'red' : resultByte === 2 ? 'black' : resultByte === 3 ? 'draw' : 'unknown',
        ...(isStandardStart ? {} : { startFen: boardToFen(board, side) }),
        moves,
        mainLineComplete,
        moveTree,
        ...(root.comment ? { rootComment: root.comment } : {}),
        refused,
    };
}

export interface CblLibrary {
    name?: string;
    /** Records in the library's own order, each cut to its stated length. */
    records: Uint8Array[];
}

/** The records of a CBL library; throws CcBridgeError when the container itself is damaged. */
export function readCblLibrary(bytes: Uint8Array): CblLibrary {
    if (!isCblFile(bytes)) {
        throw new CcBridgeError(isOlderCcBridgeFile(bytes)
            ? 'This is an older CCBridge library, which cannot be read. Save it from CCBridge 3 or later.'
            : 'This is not a CCBridge (.cbl) library.');
    }
    if (bytes.length < LIBRARY_DIRECTORY) throw new CcBridgeError('The CCBridge library is cut short before its list of games.');
    const slots = uint32(bytes, 60);
    let offset = LIBRARY_DIRECTORY + slots * LIBRARY_ENTRY_SIZE;
    if (offset > bytes.length) throw new CcBridgeError('The CCBridge library is cut short inside its list of games.');
    const records: { order: number; record: Uint8Array }[] = [];
    for (let slot = 0; slot < slots; slot += 1) {
        const entry = LIBRARY_DIRECTORY + slot * LIBRARY_ENTRY_SIZE;
        const flags = uint32(bytes, entry);
        const blocks = uint32(bytes, entry + 8);
        const length = uint32(bytes, entry + 12);
        const space = blocks * LIBRARY_BLOCK_SIZE;
        if (space > bytes.length - offset) throw new CcBridgeError(`The CCBridge library is cut short in game slot ${slot + 1}.`);
        if (flags & 2) {
            const record = bytes.subarray(offset, offset + length);
            if (length > space || length < MOVES_OFFSET + 4 || !isCbrFile(record)) {
                throw new CcBridgeError(`The CCBridge library is damaged: game slot ${slot + 1} does not hold a readable record.`);
            }
            records.push({ order: uint32(bytes, entry + 4), record });
        }
        offset += space;
    }
    records.sort((a, b) => a.order - b.order);
    return { name: textField(bytes, 64, 512), records: records.map(({ record }) => record) };
}

/**
 * The one game in a `.cbr` file, or in a `.cbl` library that holds a single game. Pages without a
 * position are passed over; a library with several games has to be opened as a collection.
 */
export function readCcBridgeGame(bytes: Uint8Array, limits?: CbrLimits): CbrRecord {
    if (!isCblFile(bytes)) return parseCbr(bytes, limits);
    const games: CbrRecord[] = [];
    let pages = 0;
    for (const record of readCblLibrary(bytes).records) {
        try { games.push(parseCbr(record, limits)); } catch (error) {
            if (!(error instanceof CcBridgePageError)) throw error;
            pages += 1;
        }
        if (games.length > 1) {
            throw new CcBridgeError('This CCBridge library holds several games. Open it from Library → Import PGN collection to choose one.');
        }
    }
    if (!games.length) throw new CcBridgeError(pages ? 'This CCBridge library holds no games, only titles or notes.' : 'This CCBridge library is empty.');
    return games[0];
}
