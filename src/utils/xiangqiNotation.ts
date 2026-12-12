import {
    START_FEN,
    legalMovesFrom,
    parseFenBoard,
    parseMove,
    pieceSide,
    squareToUci,
    type BoardState,
    type Side,
} from './xiangqi';

/**
 * WXF and Chinese notation. Files count from each player's own right. After `+`/`-` the number is
 * ranks crossed for straight movers but the destination file for horse, elephant and advisor.
 * When two files both hold a stacked pair, the file number is kept (`+R2+1`) so no two moves collide.
 * Two advisors or elephants on one file keep their file (`A6+5`, `仕六進五`), as records write them.
 */

/** The notations a reader chooses from (and that preferences store). */
export type NotationChoice = 'uci' | 'wxf' | 'chinese';
/**
 * How moves are written on screen: a reader's choice, or Chinese notation in simplified
 * characters (马二进三 for 傌二進三), which a Simplified Chinese reader gets for "Chinese".
 */
export type XiangqiNotationStyle = NotationChoice | 'chinese-simplified';

export const NOTATION_STYLES: NotationChoice[] = ['uci', 'wxf', 'chinese'];

export function isNotationStyle(value: unknown): value is NotationChoice {
    return value === 'uci' || value === 'wxf' || value === 'chinese';
}

/** The style to write moves in for a reader of `locale` who chose `choice`. */
export function notationForLocale(choice: XiangqiNotationStyle, locale: string): XiangqiNotationStyle {
    return choice === 'chinese' && locale === 'zh-Hans' ? 'chinese-simplified' : choice;
}

/** The choice a style comes from: both Chinese scripts are the one "Chinese" choice. */
export function notationChoiceOf(style: XiangqiNotationStyle): NotationChoice {
    return style === 'chinese-simplified' ? 'chinese' : style;
}

/** Either script of Chinese notation. */
export function isChineseNotation(style: XiangqiNotationStyle): boolean {
    return style === 'chinese' || style === 'chinese-simplified';
}

export const NOTATION_STYLE_LABELS: Record<XiangqiNotationStyle, string> = {
    uci: 'UCI',
    wxf: 'WXF',
    chinese: '中文',
    'chinese-simplified': '中文',
};

export const NOTATION_STYLE_DESCRIPTIONS: Record<NotationChoice, string> = {
    uci: 'Coordinates the engine uses, such as h2e2.',
    wxf: 'World Xiangqi Federation letters, such as C2=5.',
    chinese: 'Chinese move records, such as 炮二平五.',
};

/** WXF uses E and H where FEN uses B and N. */
const WXF_LETTERS: Record<string, string> = {
    K: 'K', A: 'A', B: 'E', N: 'H', R: 'R', C: 'C', P: 'P',
};

/** Same glyphs as the board draws. */
const CHINESE_PIECES: Record<string, string> = {
    K: '帥', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵',
    k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒',
};

/** As simplified-character records write them: one 马, 车 and 炮 for both sides. */
const SIMPLIFIED_CHINESE_PIECES: Record<string, string> = {
    K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
    k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒',
};

const RED_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

const STRAIGHT_MOVERS = new Set(['R', 'C', 'P', 'K']);

/** Stacks this deep are counted from the front instead of marked +/-. */
const STACK_COUNTED_FROM = 3;

const CHINESE_STACK_LABELS: Record<number, string[]> = {
    2: ['前', '後'],
    3: ['前', '中', '後'],
};

/** The highest own rank an advisor or elephant can stand on. */
const DIAGONAL_MOVER_REACH: Record<string, number> = { A: 2, B: 4 };

/** File number counted from the mover's own right. */
export function fileNumberFor(side: Side, fileIndex: number): number {
    return side === 'w' ? 9 - fileIndex : fileIndex + 1;
}

function forwardStep(side: Side): number {
    return side === 'w' ? 1 : -1;
}

function numeral(side: Side, value: number): string {
    if (side === 'b') return String(value);
    return RED_NUMERALS[value - 1] ?? String(value);
}

/** Ranks holding `piece` on `file`, front (nearest the opponent) first. */
function stackOnFile(board: BoardState, piece: string, file: number): number[] {
    const side = pieceSide(piece);
    if (!side) return [];
    const ranks: number[] = [];
    for (let rank = 0; rank < 10; rank += 1) {
        if (board[rank]?.[file] === piece) ranks.push(rank);
    }
    // Red advances up the ranks, so its front piece has the highest rank.
    return side === 'w' ? ranks.sort((a, b) => b - a) : ranks.sort((a, b) => a - b);
}

/**
 * A pair of advisors or elephants on one file stands at both ends of its range, so only the rear
 * one can advance and only the front one can retreat: `+`/`-` already says which moved.
 */
function pairNamedByFile(side: Side, type: string, stack: number[]): boolean {
    const reach = DIAGONAL_MOVER_REACH[type];
    if (reach === undefined || stack.length !== 2) return false;
    const ownRank = (rank: number) => (side === 'w' ? rank : 9 - rank);
    return ownRank(stack[0]) === reach && ownRank(stack[1]) === 0;
}

function stackedFileCount(board: BoardState, piece: string): number {
    let count = 0;
    for (let file = 0; file < 9; file += 1) {
        if (stackOnFile(board, piece, file).length > 1) count += 1;
    }
    return count;
}

interface MoveShape {
    piece: string;
    side: Side;
    type: string;
    fromFile: number;
    fromRank: number;
    toFile: number;
    toRank: number;
    /** Index in the file's stack, front first. */
    stackIndex: number;
    stackSize: number;
    /** More than one file is stacked, so the marker alone would be ambiguous. */
    needsFileWithMarker: boolean;
    /** Written by file alone, without a front/rear marker. */
    namedByFile: boolean;
}

function readMoveShape(board: BoardState, uci: string): MoveShape | null {
    const move = parseMove(uci);
    if (!move) return null;
    const piece = board[move.fromRank]?.[move.fromFile];
    if (!piece) return null;
    const side = pieceSide(piece);
    if (!side) return null;

    const stack = stackOnFile(board, piece, move.fromFile);
    const stackIndex = stack.indexOf(move.fromRank);
    const type = piece.toUpperCase();
    return {
        piece,
        side,
        type,
        fromFile: move.fromFile,
        fromRank: move.fromRank,
        toFile: move.toFile,
        toRank: move.toRank,
        stackIndex,
        stackSize: stack.length,
        needsFileWithMarker: stack.length > 1 && stackedFileCount(board, piece) > 1,
        namedByFile: stack.length < 2 || pairNamedByFile(side, type, stack),
    };
}

/** '=' sideways, '+' toward the opponent, '-' back toward home. */
function actionSign(shape: MoveShape): '=' | '+' | '-' {
    if (shape.toRank === shape.fromRank) return '=';
    return (shape.toRank - shape.fromRank) * forwardStep(shape.side) > 0 ? '+' : '-';
}

/** Destination file for traverses and diagonal movers, otherwise ranks crossed. */
function targetValue(shape: MoveShape, sign: '=' | '+' | '-'): number {
    if (sign === '=' || !STRAIGHT_MOVERS.has(shape.type)) {
        return fileNumberFor(shape.side, shape.toFile);
    }
    return Math.abs(shape.toRank - shape.fromRank);
}

export function formatWxfMove(board: BoardState, uci: string): string | null {
    const shape = readMoveShape(board, uci);
    return shape ? writeWxf(shape) : null;
}

function writeWxf(shape: MoveShape): string | null {
    const letter = WXF_LETTERS[shape.type];
    if (!letter) return null;

    const sign = actionSign(shape);
    const target = String(targetValue(shape, sign));
    const fileNumber = String(fileNumberFor(shape.side, shape.fromFile));

    if (shape.namedByFile) return `${letter}${fileNumber}${sign}${target}`;

    // Three or more soldiers: drop the letter and count from the front.
    if (shape.stackSize >= STACK_COUNTED_FROM) {
        return `${shape.stackIndex + 1}${fileNumber}${sign}${target}`;
    }

    const marker = shape.stackIndex === 0 ? '+' : '-';
    const file = shape.needsFileWithMarker ? fileNumber : '';
    return `${marker}${letter}${file}${sign}${target}`;
}

export function formatChineseMove(board: BoardState, uci: string, simplified = false): string | null {
    const shape = readMoveShape(board, uci);
    return shape ? writeChinese(shape, simplified) : null;
}

function writeChinese(shape: MoveShape, simplified: boolean): string | null {
    const glyph = (simplified ? SIMPLIFIED_CHINESE_PIECES : CHINESE_PIECES)[shape.piece];
    if (!glyph) return null;

    const sign = actionSign(shape);
    const action = sign === '=' ? '平' : sign === '+' ? (simplified ? '进' : '進') : '退';
    const target = numeral(shape.side, targetValue(shape, sign));
    const fileNumeral = numeral(shape.side, fileNumberFor(shape.side, shape.fromFile));

    if (shape.namedByFile) return `${glyph}${fileNumeral}${action}${target}`;

    const labels = CHINESE_STACK_LABELS[shape.stackSize]?.map((label) => simplified && label === '後' ? '后' : label);
    // Deeper than 前中後: count from the front in the mover's own numerals.
    const marker = labels?.[shape.stackIndex] ?? numeral(shape.side, shape.stackIndex + 1);
    const file = shape.needsFileWithMarker ? fileNumeral : '';
    return `${marker}${file}${glyph}${action}${target}`;
}

export function formatMoveInStyle(
    board: BoardState,
    uci: string,
    style: XiangqiNotationStyle
): string {
    if (style === 'wxf') return formatWxfMove(board, uci) ?? uci.toUpperCase();
    if (style === 'chinese') return formatChineseMove(board, uci) ?? uci.toUpperCase();
    if (style === 'chinese-simplified') return formatChineseMove(board, uci, true) ?? uci.toUpperCase();
    return uci.toUpperCase();
}

/** The board before a recorded move: its after-board with the mover and capture put back. */
export function boardBeforeRecord(record: {
    uci: string;
    piece: string;
    captured?: string;
    board: BoardState;
}): BoardState | null {
    const move = parseMove(record.uci);
    if (!move) return null;
    const before = record.board.map((row) => row.slice());
    before[move.fromRank][move.fromFile] = record.piece;
    before[move.toRank][move.toFile] = record.captured || '';
    return before;
}

export function formatRecordInStyle(
    record: { uci: string; piece: string; captured?: string; board: BoardState },
    style: XiangqiNotationStyle
): string {
    if (style === 'uci') return record.uci.toUpperCase();
    const before = boardBeforeRecord(record);
    if (!before) return record.uci.toUpperCase();
    return formatMoveInStyle(before, record.uci, style);
}

function applyMoveUnchecked(state: BoardState, uci: string): BoardState | null {
    const move = parseMove(uci);
    if (!move) return null;
    const piece = state[move.fromRank]?.[move.fromFile];
    if (!piece) return null;
    const next = state.map((row) => row.slice());
    next[move.toRank][move.toFile] = piece;
    next[move.fromRank][move.fromFile] = '';
    return next;
}

/** Replays the line, since stack markers and file numbers depend on the current board. */
export function formatLineInStyle(
    board: BoardState,
    moves: string[],
    style: XiangqiNotationStyle,
    maxMoves = 7
): string {
    const { tokens, remaining } = formatLineTokensInStyle(board, moves, style, maxMoves);
    const text = tokens.join(' ');
    return remaining > 0 ? `${text} +${remaining}` : text;
}

/** One token per move; `remaining` counts moves cut by `maxMoves`. UCI after a move that won't apply. */
export function formatLineTokensInStyle(
    board: BoardState,
    moves: string[],
    style: XiangqiNotationStyle,
    maxMoves = 7
): { tokens: string[]; remaining: number } {
    const visible = moves.slice(0, maxMoves);
    const tokens: string[] = [];
    let state: BoardState | null = board;

    for (const uci of visible) {
        if (style === 'uci' || !state) {
            tokens.push(uci.toUpperCase());
            continue;
        }
        tokens.push(formatMoveInStyle(state, uci, style));
        state = applyMoveUnchecked(state, uci);
    }

    return { tokens, remaining: moves.length - visible.length };
}

/**
 * Parsing runs the formatter backwards: a token resolves to the legal move whose WXF or Chinese
 * form canonicalises to the same string, so it never accepts an illegal move or disagrees with
 * the formatter. Canonicalising folds glyph variants, Chinese/full-width digits, `.` vs `=`, and case.
 */

const PIECE_TOKEN_ALIASES: Record<string, string> = {
    K: 'K', G: 'K', 帥: 'K', 帅: 'K', 將: 'K', 将: 'K',
    A: 'A', 仕: 'A', 士: 'A',
    // B and N are the FEN letters.
    E: 'E', B: 'E', 相: 'E', 象: 'E',
    H: 'H', N: 'H', 傌: 'H', 馬: 'H', 马: 'H',
    R: 'R', 俥: 'R', 車: 'R', 车: 'R',
    // 包 appears in older records.
    C: 'C', 炮: 'C', 砲: 'C', 包: 'C',
    P: 'P', S: 'P', 兵: 'P', 卒: 'P',
};

const ACTION_TOKEN_ALIASES: Record<string, string> = {
    '+': '+', '＋': '+', 進: '+', 进: '+',
    '-': '-', '－': '-', '−': '-', 退: '-',
    '=': '=', '＝': '=', '.': '=', '．': '=', 平: '=',
};

const STACK_TOKEN_ALIASES: Record<string, string> = {
    前: '+', 後: '-', 后: '-', 中: 'M',
};

const DIGIT_TOKEN_ALIASES: Record<string, string> = {
    一: '1', 二: '2', 三: '3', 四: '4', 五: '5',
    六: '6', 七: '7', 八: '8', 九: '9',
    '１': '1', '２': '2', '３': '3', '４': '4', '５': '5',
    '６': '6', '７': '7', '８': '8', '９': '9',
};

/** Spelling-independent form of a move token, or null if it cannot be a move. */
export function canonicaliseNotationToken(text: string): string | null {
    /** Trailing `!?+#` are annotations: every move ends in a digit. A leading +/- is a stack marker. */
    const trimmed = String(text ?? '').trim()
        .replace(/[!?+#]+$/, '')
        // A glued move number (`1.C2=5`). The separator is required: a Chinese move may start with a numeral.
        .replace(/^[0-9０-９]+[.。．)）、]+/, '');
    if (!trimmed || trimmed.length > 12) return null;

    let out = '';
    for (const char of trimmed) {
        if (char === ' ' || char === '　') continue;
        const upper = char.toUpperCase();
        const mapped =
            DIGIT_TOKEN_ALIASES[char] ??
            STACK_TOKEN_ALIASES[char] ??
            ACTION_TOKEN_ALIASES[char] ??
            PIECE_TOKEN_ALIASES[upper] ??
            (/^[1-9]$/.test(char) ? char : null);
        if (mapped === null) return null;
        out += mapped;
    }

    // Require a move's shape: otherwise `2...` folds to `2===`.
    return MOVE_TOKEN_SHAPE.test(out) ? out : null;
}

/**
 * Canonical move shapes; WXF and Chinese order some parts differently, so both forms are listed.
 * `15P+1` is unreachable in a legal game but kept so the parser matches everything the formatter writes.
 */
const MOVE_TOKEN_SHAPE = new RegExp(
    '^(?:' + [
        '[KAEHRCP][1-9][+\\-=][1-9]',        // C2=5
        '[+\\-M][KAEHRCP][+\\-=][1-9]',      // +R+1
        '[+\\-M][KAEHRCP][1-9][+\\-=][1-9]', // +P5+1
        '[+\\-M][1-9][KAEHRCP][+\\-=][1-9]', // -9P+1
        '[1-9][1-9][+\\-=][1-9]',            // 35+1
        '[1-9][KAEHRCP][+\\-=][1-9]',        // 3P+1
        '[1-9][1-9][KAEHRCP][+\\-=][1-9]',   // 15P+1
    ].join('|') + ')$'
);

const COORDINATE_TOKEN = /^[a-i][0-9][a-i][0-9]$/;

/** The legal UCI move `text` names (WXF, Chinese or coordinates), or null. */
export function parseMoveInNotation(
    board: BoardState,
    sideToMove: Side,
    text: string
): string | null {
    const token = readNotationToken(text);
    return token ? resolveNotationToken(board, sideToMove, token) : null;
}

type NotationToken = { coordinate: string } | { canonical: string };

function readNotationToken(text: string): NotationToken | null {
    const raw = String(text ?? '').trim().toLowerCase();
    if (COORDINATE_TOKEN.test(raw)) return { coordinate: raw };
    const wanted = canonicaliseNotationToken(text);
    return wanted ? { canonical: wanted } : null;
}

function resolveNotationToken(board: BoardState, sideToMove: Side, token: NotationToken): string | null {
    if ('coordinate' in token) {
        return legalMovesInPosition(board, sideToMove).includes(token.coordinate) ? token.coordinate : null;
    }
    for (const uci of legalMovesInPosition(board, sideToMove)) {
        const shape = readMoveShape(board, uci);
        if (!shape) continue;
        const forms = [writeWxf(shape), writeChinese(shape, false)];
        // Earlier versions wrote a file-named pair front/rear (`-A+5`, `後仕進五`); keep reading those.
        if (shape.namedByFile && shape.stackSize === 2) {
            const marked = { ...shape, namedByFile: false };
            forms.push(writeWxf(marked), writeChinese(marked, false));
        }
        if (forms.some((form) => form && canonicaliseNotationToken(form) === token.canonical)) return uci;
    }
    return null;
}

function legalMovesInPosition(board: BoardState, sideToMove: Side): string[] {
    const moves: string[] = [];
    for (let rank = 0; rank < 10; rank += 1) {
        for (let file = 0; file < 9; file += 1) {
            if (pieceSide(board[rank][file]) !== sideToMove) continue;
            for (const target of legalMovesFrom(board, file, rank, sideToMove)) {
                moves.push(squareToUci(file, rank) + squareToUci(target.file, target.rank));
            }
        }
    }
    return moves;
}

export interface ParsedNotationLine {
    moves: string[];
    /** The move-shaped token that named no legal move, where reading stopped. */
    rejected: string[];
}

/** Reads a record token by token, replaying as it goes; tokens that aren't move-shaped are skipped. */
export function parseMoveLineInNotation(
    board: BoardState,
    sideToMove: Side,
    text: string,
    maxMoves = 1024
): ParsedNotationLine {
    const moves: string[] = [];
    const rejected: string[] = [];
    let state = board;
    let side = sideToMove;

    for (const token of String(text ?? '').split(/[\s,;]+/)) {
        if (moves.length >= maxMoves) break;

        // Every move notation needs at least four characters.
        if (token.length < 4) continue;
        const parsed = readNotationToken(token);
        if (!parsed) continue;
        const uci = resolveNotationToken(state, side, parsed);
        if (!uci) {
            // Stop: later tokens would be matched against a position the record never reached.
            // This also bounds work on a paste full of move-shaped junk.
            rejected.push(token);
            break;
        }
        const next = applyMoveUnchecked(state, uci);
        if (!next) break;
        moves.push(uci);
        state = next;
        side = side === 'w' ? 'b' : 'w';
    }

    return { moves, rejected };
}

/** An unreadable `startFen` falls back to the start position so the moves still import. */
export function parseNotationRecord(
    startFen: string | undefined,
    text: string,
    maxMoves = 1024
): ParsedNotationLine {
    let board: BoardState;
    let side: Side = 'w';
    try {
        const parts = String(startFen ?? '').trim().split(/\s+/);
        board = parts[0] ? parseFenBoard(parts[0]) : parseFenBoard(START_FEN);
        if (parts[1] === 'b') side = 'b';
    } catch {
        board = parseFenBoard(START_FEN);
        side = 'w';
    }
    return parseMoveLineInNotation(board, side, text, maxMoves);
}
