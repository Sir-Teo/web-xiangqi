/**
 * Your own mistakes, brought back until you stop making them.
 *
 * The review already turns a game's mistakes into questions ("Learn from
 * mistakes"), but only for the game on the board and only once: close the
 * game and the questions go with it. Every puzzle site keeps a queue instead,
 * because finding a move once is not the same as knowing it. This keeps one:
 * each reviewed mistake becomes a card holding the position before it, the
 * move played and the engine's move, scheduled on a five-box Leitner system.
 * A card answered right moves up a box and comes back later; one answered
 * wrong goes back to the first box and comes back soon.
 *
 * Pure functions over a plain array, so the schedule is testable without a
 * clock and the storage is a JSON array the hostile-input sweep can feed.
 */
import type { ReviewMoveQuality } from './review';

export const MISTAKE_QUEUE_STORAGE_KEY = 'xiangqi:mistake-queue:v1';
/** A queue past this drops its oldest mastered cards first, then its oldest. */
export const MAX_MISTAKE_CARDS = 300;
export const LEITNER_BOXES = 5;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How long a card waits after landing in each box (index = box). */
export const LEITNER_INTERVAL_MS: readonly number[] = [0, 10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 21 * DAY];

export interface MistakeCard {
    /** The position and the engine's move: the same question asked twice is one card. */
    id: string;
    /** The position before the mistake, with the side that erred to move. */
    fen: string;
    side: 'red' | 'black';
    bestMove: string;
    playedMove: string;
    quality: ReviewMoveQuality;
    /** Red-positive centipawns before the mistake, for grading other moves. */
    evalBefore: number;
    /** Where it came from, as the reader will recognise it. */
    source: string;
    addedAt: number;
    box: number;
    dueAt: number;
    reps: number;
    lapses: number;
}

export interface NewMistake {
    fen: string;
    side: 'red' | 'black';
    bestMove: string;
    playedMove: string;
    quality: ReviewMoveQuality;
    evalBefore: number;
    source: string;
}

const QUALITIES: readonly ReviewMoveQuality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
const UCI = /^[a-i][0-9][a-i][0-9]$/;
/** Board, side, and the optional counters: what `parseFenBoard` reads. */
const FEN = /^[1-9kabnrcpKABNRCP/]{17,90} [wb](?: [-\w]+ [-\w]+ \d+ \d+)?$/;

export function mistakeCardId(fen: string, bestMove: string): string {
    // The counters do not change the question.
    return `${fen.split(' ').slice(0, 2).join(' ')}|${bestMove}`;
}

/** Add a review's mistakes. A card already in the queue keeps its box. */
export function addMistakes(cards: readonly MistakeCard[], mistakes: readonly NewMistake[], now: number): MistakeCard[] {
    const byId = new Map(cards.map((card) => [card.id, card]));
    for (const mistake of mistakes) {
        if (!UCI.test(mistake.bestMove) || !UCI.test(mistake.playedMove) || mistake.bestMove === mistake.playedMove) continue;
        if (!FEN.test(mistake.fen)) continue;
        const id = mistakeCardId(mistake.fen, mistake.bestMove);
        if (byId.has(id)) continue;
        byId.set(id, {
            id,
            ...mistake,
            addedAt: now,
            box: 1,
            // Due at once: the review that found it has just been read.
            dueAt: now,
            reps: 0,
            lapses: 0,
        });
    }
    return trimQueue([...byId.values()]);
}

function trimQueue(cards: MistakeCard[]): MistakeCard[] {
    if (cards.length <= MAX_MISTAKE_CARDS) return cards;
    const excess = cards.length - MAX_MISTAKE_CARDS;
    const dropOrder = [...cards].sort((a, b) => (b.box === LEITNER_BOXES ? 1 : 0) - (a.box === LEITNER_BOXES ? 1 : 0) || a.addedAt - b.addedAt);
    const dropped = new Set(dropOrder.slice(0, excess).map((card) => card.id));
    return cards.filter((card) => !dropped.has(card.id));
}

/** Cards due now, soonest first. */
export function dueMistakes(cards: readonly MistakeCard[], now: number, limit = Infinity): MistakeCard[] {
    return cards
        .filter((card) => card.dueAt <= now)
        .sort((a, b) => a.dueAt - b.dueAt || a.box - b.box || a.addedAt - b.addedAt)
        .slice(0, limit);
}

/** The next time anything comes due, or null for an empty queue. */
export function nextDueAt(cards: readonly MistakeCard[]): number | null {
    return cards.reduce<number | null>((soonest, card) => (soonest === null || card.dueAt < soonest ? card.dueAt : soonest), null);
}

/** Move a card after an answer: up a box when found, back to the first when not. */
export function gradeMistake(card: MistakeCard, found: boolean, now: number): MistakeCard {
    const box = found ? Math.min(LEITNER_BOXES, card.box + 1) : 1;
    return {
        ...card,
        box,
        dueAt: now + LEITNER_INTERVAL_MS[box],
        reps: card.reps + 1,
        lapses: card.lapses + (found ? 0 : 1),
    };
}

export function replaceCard(cards: readonly MistakeCard[], next: MistakeCard): MistakeCard[] {
    return cards.map((card) => (card.id === next.id ? next : card));
}

export function removeCard(cards: readonly MistakeCard[], id: string): MistakeCard[] {
    return cards.filter((card) => card.id !== id);
}

function finite(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** Read a stored queue, keeping only well-formed cards. Never throws. */
export function parseMistakeQueue(text: string | null): MistakeCard[] {
    if (!text || text.length > 2_000_000) return [];
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return [];
    }
    if (!Array.isArray(raw)) return [];
    const cards: MistakeCard[] = [];
    const seen = new Set<string>();
    for (const item of raw.slice(0, MAX_MISTAKE_CARDS)) {
        if (!item || typeof item !== 'object') continue;
        const card = item as Partial<MistakeCard>;
        if (typeof card.fen !== 'string' || !FEN.test(card.fen)) continue;
        if (typeof card.bestMove !== 'string' || !UCI.test(card.bestMove)) continue;
        if (typeof card.playedMove !== 'string' || !UCI.test(card.playedMove)) continue;
        if (card.side !== 'red' && card.side !== 'black') continue;
        if (!QUALITIES.includes(card.quality as ReviewMoveQuality)) continue;
        if (!finite(card.evalBefore) || !finite(card.addedAt) || !finite(card.dueAt)) continue;
        const box = finite(card.box) ? Math.min(LEITNER_BOXES, Math.max(1, Math.trunc(card.box))) : 1;
        const id = mistakeCardId(card.fen, card.bestMove);
        if (seen.has(id)) continue;
        seen.add(id);
        cards.push({
            id,
            fen: card.fen,
            side: card.side,
            bestMove: card.bestMove,
            playedMove: card.playedMove,
            quality: card.quality as ReviewMoveQuality,
            evalBefore: card.evalBefore,
            source: typeof card.source === 'string' ? card.source.slice(0, 120) : '',
            addedAt: card.addedAt,
            box,
            dueAt: card.dueAt,
            reps: finite(card.reps) ? Math.max(0, Math.trunc(card.reps)) : 0,
            lapses: finite(card.lapses) ? Math.max(0, Math.trunc(card.lapses)) : 0,
        });
    }
    return cards;
}
