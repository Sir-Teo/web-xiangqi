/**
 * An opening repertoire: for each side, the one move the reader means to play in each position,
 * on the same spaced schedule as saved mistakes (`utils/mistakeQueue`). Opponent replies are not
 * stored on their own; they are the odd moves out in the cards' paths.
 */
import { LEITNER_BOXES, LEITNER_INTERVAL_MS } from './mistakeQueue';
import { positionAfter } from './puzzles';
import { playedSideOf } from './playerSide';
import { positionKey } from './repetition';
import { savedGameLine } from './savedGameLine';
import type { SavedGame } from './savedGameFormat';
import { cloneBoardState, START_FEN, START_POSITION_FEN, parseFenBoard, validateMoveStr, type BoardState, type Side } from './xiangqi';

export const REPERTOIRE_STORAGE_KEY = 'xiangqi:repertoire:v1';
export const MAX_REPERTOIRE_CARDS = 600;
/** Fifteen moves each: past that a line is a game, not an opening. */
export const MAX_REPERTOIRE_PLY = 30;
const MAX_REPERTOIRE_LENGTH = 1_000_000;

export type RepertoireSide = 'red' | 'black';

export interface RepertoireCard {
    /** Side and position: one move per position. */
    id: string;
    side: RepertoireSide;
    /** The moves from the starting position to this one. */
    path: string[];
    /** The move to play. */
    move: string;
    addedAt: number;
    box: number;
    dueAt: number;
    reps: number;
    lapses: number;
}

/** A move with its replies, as a saved study keeps them; the first child is the main line. */
export interface RepertoireNode { uci: string; children?: readonly RepertoireNode[] }

const UCI = /^[a-i][0-9][a-i][0-9]$/;
const isOwnTurn = (side: RepertoireSide, ply: number) => (ply % 2 === 0) === (side === 'red');
const cardId = (side: RepertoireSide, board: BoardState, turn: Side) => `${side}|${positionKey(board, turn)}`;
const turnAt = (ply: number): Side => (ply % 2 === 0 ? 'w' : 'b');

function play(board: BoardState, uci: string, turn: Side): BoardState | null {
    const checked = validateMoveStr(uci, board, turn);
    if (!checked.ok || !checked.mv) return null;
    const next = cloneBoardState(board);
    const { fromFile, fromRank, toFile, toRank } = checked.mv;
    next[toRank][toFile] = next[fromRank][fromFile];
    next[fromRank][fromFile] = '';
    return next;
}

/** The id of the card asked after `path`, whether or not it exists; null for an illegal path. */
export function repertoireCardId(side: RepertoireSide, path: readonly string[]): string | null {
    const position = positionAfter(START_POSITION_FEN, path);
    return position && cardId(side, position.board, position.side);
}

export function lineAsNodes(moves: readonly string[]): RepertoireNode[] {
    return moves.reduceRight<RepertoireNode[]>((children, uci) => [{ uci, children }], []);
}

/** A saved game's moves for the repertoire, or null when it does not start from the usual position. */
export function savedGameNodes(game: SavedGame): readonly RepertoireNode[] | null {
    if (game.startFen && game.startFen.split(' ').slice(0, 2).join(' ') !== `${START_FEN} w`) return null;
    // A game's analysis is not a repertoire; only a study that names its main line gives its branches.
    if (game.mainLinePinned && game.moveTree?.length) return game.moveTree;
    return lineAsNodes(savedGameLine(game).moves);
}

export interface RepertoireAddition {
    cards: RepertoireCard[];
    added: number;
    /** Positions whose move changed to the new one. */
    replaced: number;
    /** The queue is full. */
    full: boolean;
}

/**
 * Adds lines from the starting position. The reader's own move is each position's first child; the
 * opponent's are all followed. A new move replaces the old one, and what the old one led to goes.
 */
export function addToRepertoire(cards: readonly RepertoireCard[], side: RepertoireSide, nodes: readonly RepertoireNode[], now: number): RepertoireAddition {
    const byId = new Map(cards.map((card) => [card.id, card]));
    let added = 0;
    let replaced = 0;
    let full = false;
    const asked = new Set<string>();
    const stack: Array<{ board: BoardState; nodes: readonly RepertoireNode[]; path: string[] }> = [{ board: parseFenBoard(START_FEN), nodes, path: [] }];
    while (stack.length) {
        const { board, nodes: options, path } = stack.pop()!;
        const ply = path.length;
        if (!options.length || ply >= MAX_REPERTOIRE_PLY) continue;
        const turn = turnAt(ply);
        let followed = options;
        if (isOwnTurn(side, ply)) {
            const move = options[0].uci;
            if (!play(board, move, turn)) continue;
            const id = cardId(side, board, turn);
            // A transposition inside the same study: the first line to reach it decides.
            const current = byId.get(id);
            const settled = asked.has(id) && current ? current.move : move;
            asked.add(id);
            if (current?.move !== settled) {
                if (!current && byId.size >= MAX_REPERTOIRE_CARDS) { full = true; continue; }
                if (current) replaced += 1; else added += 1;
                byId.set(id, { id, side, path, move: settled, addedAt: now, box: 1, dueAt: now, reps: 0, lapses: 0 });
            }
            followed = options.filter((node) => node.uci === settled).slice(0, 1);
        }
        for (const node of [...followed].reverse()) {
            const next = play(board, node.uci, turn);
            if (next) stack.push({ board: next, nodes: node.children ?? [], path: [...path, node.uci] });
        }
    }
    return { cards: replaced ? dropUnreachable([...byId.values()]) : [...byId.values()], added, replaced, full };
}

/** Drops the cards that the repertoire's own moves no longer lead to. */
export function dropUnreachable(cards: readonly RepertoireCard[]): RepertoireCard[] {
    const byId = new Map(cards.map((card) => [card.id, card]));
    return cards.filter((card) => {
        let board: BoardState | null = parseFenBoard(START_FEN);
        for (let ply = 0; board && ply < card.path.length; ply += 1) {
            if (isOwnTurn(card.side, ply) && byId.get(cardId(card.side, board, turnAt(ply)))?.move !== card.path[ply]) return false;
            board = play(board, card.path[ply], turnAt(ply));
        }
        return board !== null;
    });
}

export interface RepertoireLine { side: RepertoireSide; moves: string[] }

const startsWith = (moves: readonly string[], prefix: readonly string[]) => prefix.every((move, index) => moves[index] === move);

/** The longest lines: every card is on one of them. */
export function repertoireLines(cards: readonly RepertoireCard[], side: RepertoireSide): RepertoireLine[] {
    const lines = cards.filter((card) => card.side === side).map((card) => [...card.path, card.move]);
    return lines
        .filter((line) => !lines.some((other) => other.length > line.length && startsWith(other, line)))
        .sort((a, b) => a.join().localeCompare(b.join()))
        .map((moves) => ({ side, moves }));
}

/** Takes a line out, keeping what it shares with the others. */
export function removeRepertoireLine(cards: readonly RepertoireCard[], line: RepertoireLine): RepertoireCard[] {
    const kept = repertoireLines(cards, line.side).filter((other) => other.moves.join() !== line.moves.join());
    return cards.filter((card) => card.side !== line.side
        || !startsWith(line.moves, [...card.path, card.move])
        || kept.some((other) => startsWith(other.moves, [...card.path, card.move])));
}

export function dueRepertoire(cards: readonly RepertoireCard[], now: number): RepertoireCard[] {
    return cards.filter((card) => card.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt || a.path.length - b.path.length);
}

export interface RepertoireExercise extends RepertoireLine {
    /** The first move asked; the ones before it are played for the reader. */
    from: number;
    /** The cards the answers grade, by the ply they are asked at. */
    cards: Record<number, string>;
}

/** The line that asks the most due cards, played from the start so each comes in its context. */
export function nextRepertoireExercise(cards: readonly RepertoireCard[], now: number, onlyId?: string): RepertoireExercise | null {
    const due = onlyId ? cards.filter((card) => card.id === onlyId) : dueRepertoire(cards, now);
    let best: RepertoireExercise | null = null;
    let bestCount = 0;
    for (const last of due) {
        const moves = [...last.path, last.move];
        const asked = due.filter((card) => card.side === last.side && startsWith(moves, [...card.path, card.move]));
        if (asked.length <= bestCount) continue;
        bestCount = asked.length;
        best = {
            side: last.side, moves, from: Math.min(...asked.map((card) => card.path.length)),
            cards: Object.fromEntries(asked.map((card) => [card.path.length, card.id])),
        };
    }
    return best;
}

export function gradeRepertoireCard(cards: readonly RepertoireCard[], id: string, found: boolean, now: number): RepertoireCard[] {
    return cards.map((card) => {
        if (card.id !== id) return card;
        const box = found ? Math.min(LEITNER_BOXES, card.box + 1) : 1;
        return { ...card, box, dueAt: now + LEITNER_INTERVAL_MS[box], reps: card.reps + 1, lapses: card.lapses + (found ? 0 : 1) };
    });
}

/** The reader's own move in a game was not the repertoire's. */
export interface RepertoireDeparture {
    game: Pick<SavedGame, 'id' | 'savedAt' | 'label' | 'opening'>;
    card: RepertoireCard;
    ply: number;
    played: string;
}

/** An opponent's reply that the repertoire has no answer to, though it covers others there. */
export interface UncoveredReply { side: RepertoireSide; path: string[]; games: number }

/** Where the reader's saved games left the repertoire, latest game first; and what it does not cover, commonest first. */
export function repertoireReport(cards: readonly RepertoireCard[], games: readonly SavedGame[], names: readonly string[]): { departures: RepertoireDeparture[]; uncovered: UncoveredReply[] } {
    const departures: RepertoireDeparture[] = [];
    const uncovered = new Map<string, UncoveredReply>();
    const byId = new Map(cards.map((card) => [card.id, card]));
    // Positions where the opponent has a reply the repertoire answers.
    const answered = new Set<string>();
    for (const card of cards) {
        const before = card.path.length ? repertoireCardId(card.side, card.path.slice(0, -1)) : null;
        if (before) answered.add(before);
    }
    if (cards.length) for (const game of games) {
        const side = playedSideOf(game.metadata, game.gameMode, names);
        if (side !== 'red' && side !== 'black') continue;
        if (game.startFen && game.startFen.split(' ').slice(0, 2).join(' ') !== `${START_FEN} w`) continue;
        const { moves } = savedGameLine(game);
        let board: BoardState | null = parseFenBoard(START_FEN);
        for (let ply = 0; board && ply < Math.min(moves.length, MAX_REPERTOIRE_PLY); ply += 1) {
            const id = cardId(side, board, turnAt(ply));
            if (isOwnTurn(side, ply)) {
                const card = byId.get(id);
                if (!card) break;
                if (card.move !== moves[ply]) {
                    departures.push({ game: { id: game.id, savedAt: game.savedAt, label: game.label, opening: game.opening }, card, ply, played: moves[ply] });
                    break;
                }
                board = play(board, moves[ply], turnAt(ply));
                continue;
            }
            if (!answered.has(id)) break;
            board = play(board, moves[ply], turnAt(ply));
            if (!board) break;
            const next = cardId(side, board, turnAt(ply + 1));
            if (byId.has(next)) continue;
            const seen = uncovered.get(next);
            if (seen) seen.games += 1;
            else uncovered.set(next, { side, path: moves.slice(0, ply + 1), games: 1 });
            break;
        }
    }
    return {
        departures: departures.sort((a, b) => b.game.savedAt - a.game.savedAt),
        uncovered: [...uncovered.values()].sort((a, b) => b.games - a.games || a.path.length - b.path.length),
    };
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Keeps only well-formed cards with legal paths; never throws. */
export function normalizeRepertoire(raw: unknown): RepertoireCard[] {
    if (!Array.isArray(raw)) return [];
    const cards = new Map<string, RepertoireCard>();
    for (const item of raw.slice(0, MAX_REPERTOIRE_CARDS)) {
        if (!item || typeof item !== 'object') continue;
        const { side, path, move, addedAt, box, dueAt, reps, lapses } = item as Partial<RepertoireCard>;
        if (side !== 'red' && side !== 'black') continue;
        if (!Array.isArray(path) || path.length >= MAX_REPERTOIRE_PLY || !path.every((uci) => typeof uci === 'string' && UCI.test(uci))) continue;
        if (typeof move !== 'string' || !UCI.test(move) || !isOwnTurn(side, path.length)) continue;
        if (!finite(addedAt) || !finite(dueAt)) continue;
        const id = positionAfter(START_POSITION_FEN, [...path, move]) && repertoireCardId(side, path);
        if (!id || cards.has(id)) continue;
        cards.set(id, {
            id, side, path: [...path], move, addedAt, dueAt,
            box: finite(box) ? Math.min(LEITNER_BOXES, Math.max(1, Math.trunc(box))) : 1,
            reps: finite(reps) ? Math.max(0, Math.trunc(reps)) : 0,
            lapses: finite(lapses) ? Math.max(0, Math.trunc(lapses)) : 0,
        });
    }
    return [...cards.values()];
}

export function parseRepertoire(text: string | null | undefined): RepertoireCard[] {
    if (!text || text.length > MAX_REPERTOIRE_LENGTH) return [];
    try { return normalizeRepertoire(JSON.parse(text)); } catch { return []; }
}

/** Adds a backup's cards; a position that already has a move here keeps it. */
export function mergeRepertoire(current: readonly RepertoireCard[], incoming: readonly RepertoireCard[]): RepertoireCard[] {
    const ids = new Set(current.map((card) => card.id));
    const room = Math.max(0, MAX_REPERTOIRE_CARDS - current.length);
    return dropUnreachable([...current, ...incoming.filter((card) => !ids.has(card.id)).slice(0, room)]);
}
