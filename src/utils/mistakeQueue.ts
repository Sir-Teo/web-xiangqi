/**
 * Persistent queue of reviewed mistakes on a five-box Leitner schedule: a correct answer moves a
 * card up a box, a wrong one sends it back to box 1.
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
    source: string;
    addedAt: number;
    box: number;
    dueAt: number;
    reps: number;
    lapses: number;
}

const QUALITIES: readonly ReviewMoveQuality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const UCI = /^[a-i][0-9][a-i][0-9]$/;
export const FEN = /^[1-9kabnrcpKABNRCP/]{17,90} [wb](?: [-\w]+ [-\w]+ \d+ \d+)?$/;

export function mistakeCardId(fen: string, bestMove: string): string {
    // The counters do not change the question.
    return `${fen.split(' ').slice(0, 2).join(' ')}|${bestMove}`;
}

export function dueMistakes(cards: readonly MistakeCard[], now: number, limit = Infinity): MistakeCard[] {
    return cards
        .filter((card) => card.dueAt <= now)
        .sort((a, b) => a.dueAt - b.dueAt || a.box - b.box || a.addedAt - b.addedAt)
        .slice(0, limit);
}

export function nextDueAt(cards: readonly MistakeCard[]): number | null {
    return cards.reduce<number | null>((soonest, card) => (soonest === null || card.dueAt < soonest ? card.dueAt : soonest), null);
}

function finite(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** Keeps only well-formed cards; never throws. */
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
