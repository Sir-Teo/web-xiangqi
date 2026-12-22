/**
 * Puzzles: positions with one clearly best move at every step, checked by the shipped engine
 * (`npm run check:puzzles`). The set is a static JSON chunk (`src/data/puzzles.json`) loaded
 * when the Train tab opens; nothing here runs at startup.
 */
import { parseFenBoard, validateMoveStr, hasAnyLegalMove, type BoardState, type Side } from './xiangqi';

export type PuzzleTheme =
    | 'mateIn1' | 'mateIn2' | 'mateIn3' | 'mateIn4' | 'mateIn5'
    | 'mate' | 'winMaterial' | 'endgame' | 'middlegame' | 'opening'
    | 'check' | 'capture' | 'quietMove' | 'sacrifice';

export interface Puzzle {
    id: string;
    /** The solver to move; counters reset. */
    fen: string;
    side: 'red' | 'black';
    /** UCI, solver first: solver, reply, solver, … ending on the solver's move. */
    moves: string[];
    themes: PuzzleTheme[];
    /** Estimated difficulty on an Elo-like scale (see scripts/build-puzzle-set.cjs). */
    rating: number;
    /** Key into PuzzleSet.sources. */
    source: string;
    /** Where in the source it came from. */
    origin?: string;
}

export interface PuzzleSource {
    id: string;
    title: string;
    licence: string;
    description: string;
}

export interface PuzzleSet {
    version: 1;
    sources: PuzzleSource[];
    puzzles: Puzzle[];
}

const UCI = /^[a-i][0-9][a-i][0-9]$/;
const FEN = /^[1-9kabnrcpKABNRCP/]{17,90} [wb](?: [-\w]+ [-\w]+ \d+ \d+)?$/;
const THEMES: ReadonlySet<string> = new Set<PuzzleTheme>([
    'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'mate', 'winMaterial', 'endgame',
    'middlegame', 'opening', 'check', 'capture', 'quietMove', 'sacrifice',
]);

/** Keeps well-formed puzzles whose moves replay legally; never throws. */
export function parsePuzzleSet(raw: unknown): PuzzleSet {
    const empty: PuzzleSet = { version: 1, sources: [], puzzles: [] };
    if (!raw || typeof raw !== 'object') return empty;
    const set = raw as Partial<PuzzleSet>;
    const sources = Array.isArray(set.sources)
        ? set.sources.filter((source): source is PuzzleSource => Boolean(source) && typeof source.id === 'string'
            && typeof source.title === 'string' && typeof source.licence === 'string' && typeof source.description === 'string')
        : [];
    const puzzles: Puzzle[] = [];
    const seen = new Set<string>();
    for (const item of Array.isArray(set.puzzles) ? set.puzzles : []) {
        const puzzle = normalizePuzzle(item);
        if (!puzzle || seen.has(puzzle.id)) continue;
        seen.add(puzzle.id);
        puzzles.push(puzzle);
    }
    return { version: 1, sources, puzzles };
}

function normalizePuzzle(item: unknown): Puzzle | null {
    if (!item || typeof item !== 'object') return null;
    const puzzle = item as Partial<Puzzle>;
    if (typeof puzzle.id !== 'string' || !puzzle.id || puzzle.id.length > 40) return null;
    if (typeof puzzle.fen !== 'string' || !FEN.test(puzzle.fen)) return null;
    if (!Array.isArray(puzzle.moves) || puzzle.moves.length === 0 || puzzle.moves.length % 2 === 0 || puzzle.moves.length > 19) return null;
    if (!puzzle.moves.every((move) => typeof move === 'string' && UCI.test(move))) return null;
    const side = puzzle.fen.split(' ')[1] === 'b' ? 'black' : 'red';
    if (puzzle.side !== side) return null;
    if (!replays(puzzle.fen, puzzle.moves)) return null;
    return {
        id: puzzle.id,
        fen: puzzle.fen,
        side,
        moves: [...puzzle.moves],
        themes: Array.isArray(puzzle.themes) ? puzzle.themes.filter((theme): theme is PuzzleTheme => THEMES.has(theme as string)) : [],
        rating: typeof puzzle.rating === 'number' && Number.isFinite(puzzle.rating) ? Math.round(puzzle.rating) : 1500,
        source: typeof puzzle.source === 'string' ? puzzle.source : '',
        ...(typeof puzzle.origin === 'string' ? { origin: puzzle.origin.slice(0, 80) } : {}),
    };
}

export interface PuzzlePosition {
    board: BoardState;
    side: Side;
}

/** The position after `moves` from `fen`, or null at the first illegal move. */
export function positionAfter(fen: string, moves: readonly string[]): PuzzlePosition | null {
    let board: BoardState;
    try {
        board = parseFenBoard(fen);
    } catch {
        return null;
    }
    let side: Side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    for (const move of moves) {
        const result = validateMoveStr(move, board, side);
        if (!result.ok || !result.mv) return null;
        const { mv } = result;
        board = board.map((row) => row.slice());
        board[mv.toRank][mv.toFile] = board[mv.fromRank][mv.fromFile];
        board[mv.fromRank][mv.fromFile] = '';
        side = side === 'w' ? 'b' : 'w';
    }
    return { board, side };
}

function replays(fen: string, moves: readonly string[]): boolean {
    return positionAfter(fen, moves) !== null;
}

export type PuzzleMoveVerdict =
    /** The expected move (or, at the end of a mate, any mate). */
    | { kind: 'correct'; solved: boolean }
    | { kind: 'wrong' };

/**
 * Judges the solver's move at `step` (an even index into `moves`). The last move of a mate
 * puzzle accepts any move that mates, as several often do.
 */
export function judgePuzzleMove(puzzle: Puzzle, step: number, move: string): PuzzleMoveVerdict {
    const last = step >= puzzle.moves.length - 1;
    if (move === puzzle.moves[step]) return { kind: 'correct', solved: last };
    if (last && puzzle.themes.includes('mate')) {
        const after = positionAfter(puzzle.fen, [...puzzle.moves.slice(0, step), move]);
        if (after && !hasAnyLegalMove(after.board, after.side)) return { kind: 'correct', solved: true };
    }
    return { kind: 'wrong' };
}

/** Where the line from the puzzle's start stands against the solution. */
export type PuzzleLineState =
    | { kind: 'on-track'; step: number }
    | { kind: 'wrong'; step: number; move: string }
    | { kind: 'solved'; step: number }
    | { kind: 'off-line' };

/**
 * Reads the moves played from the puzzle's start: on the solution (with the next index to
 * play), one wrong solver move past it, solved, or somewhere else.
 */
export function readPuzzleLine(puzzle: Puzzle, line: readonly string[]): PuzzleLineState {
    let step = 0;
    while (step < line.length && step < puzzle.moves.length && line[step] === puzzle.moves[step]) step += 1;
    if (step === line.length) return step >= puzzle.moves.length ? { kind: 'solved', step } : { kind: 'on-track', step };
    // One move past the matching prefix, on the solver's turn.
    if (step === line.length - 1 && step % 2 === 0 && step < puzzle.moves.length) {
        const verdict = judgePuzzleMove(puzzle, step, line[step]);
        return verdict.kind === 'correct' ? { kind: 'solved', step: step + 1 } : { kind: 'wrong', step, move: line[step] };
    }
    return { kind: 'off-line' };
}

/** 32-bit FNV-1a; stable across browsers. */
function hash(text: string): number {
    let value = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        value ^= text.charCodeAt(i);
        value = Math.imul(value, 0x01000193);
    }
    return value >>> 0;
}

/** 'YYYY-MM-DD' for the reader's local calendar date. */
export function localDateKey(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a calendar date, independent of time zone and DST. */
export function dayNumber(key: string): number | null {
    const match = DATE_KEY.exec(key);
    if (!match) return null;
    const [, y, m, d] = match.map(Number);
    const time = Date.UTC(y, m - 1, d);
    const check = new Date(time);
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    return Math.round(time / 86_400_000);
}

export function dateKeyFromDayNumber(day: number): string {
    return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The daily puzzle for a local date: the same for everyone on that date. Each run through
 * the set is a fresh shuffle, so no puzzle repeats until every one has had its day. One-move
 * puzzles are left for practice.
 */
export function dailyPuzzle(all: readonly Puzzle[], dateKey: string): Puzzle | null {
    const longer = all.filter((puzzle) => puzzle.moves.length > 1);
    const puzzles = longer.length > 0 ? longer : all;
    const day = dayNumber(dateKey);
    if (day === null || puzzles.length === 0) return null;
    const cycle = Math.floor(day / puzzles.length);
    const order = [...puzzles].sort((a, b) => hash(`${cycle}:${a.id}`) - hash(`${cycle}:${b.id}`) || (a.id < b.id ? -1 : 1));
    return order[day - cycle * puzzles.length];
}

export type PuzzleFilter = 'all' | 'mateInOne' | 'longerMate' | 'winMaterial' | 'endgame';

export const PUZZLE_FILTERS: readonly PuzzleFilter[] = ['all', 'mateInOne', 'longerMate', 'winMaterial', 'endgame'];

export function matchesFilter(puzzle: Puzzle, filter: PuzzleFilter): boolean {
    switch (filter) {
        case 'all': return true;
        case 'mateInOne': return puzzle.themes.includes('mateIn1');
        case 'longerMate': return puzzle.themes.includes('mate') && !puzzle.themes.includes('mateIn1');
        case 'winMaterial': return puzzle.themes.includes('winMaterial');
        case 'endgame': return puzzle.themes.includes('endgame');
    }
}

/**
 * The next puzzle to practise: unsolved first, nearest the reader's level (the mean rating of
 * their recent solves, or 1200), skipping `exclude`. Ties break on a seeded shuffle.
 */
export function nextPuzzle(
    puzzles: readonly Puzzle[],
    options: { solved: ReadonlySet<string>; filter: PuzzleFilter; level: number; exclude?: string; seed: number },
): Puzzle | null {
    const pool = puzzles.filter((puzzle) => matchesFilter(puzzle, options.filter) && puzzle.id !== options.exclude);
    if (pool.length === 0) return null;
    const unsolved = pool.filter((puzzle) => !options.solved.has(puzzle.id));
    const candidates = unsolved.length > 0 ? unsolved : pool;
    // Among the eight nearest the level, pick by seed, so a run does not march in order.
    const nearest = [...candidates]
        .sort((a, b) => Math.abs(a.rating - options.level) - Math.abs(b.rating - options.level) || hash(`${options.seed}:${a.id}`) - hash(`${options.seed}:${b.id}`))
        .slice(0, 8);
    return nearest[hash(`pick:${options.seed}`) % nearest.length];
}

/** N for a mate-in-N puzzle, else null. */
export function mateLength(puzzle: Puzzle): number | null {
    const theme = puzzle.themes.find((name) => /^mateIn\d$/.test(name));
    return theme ? Number(theme.slice(6)) : null;
}

/** The number of moves the solver plays. */
export function solverMoveCount(puzzle: Puzzle): number {
    return Math.ceil(puzzle.moves.length / 2);
}
