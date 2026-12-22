/** Filing a review's mistakes in the queue (`utils/mistakeQueue`); loaded after first paint. */
import type { ReviewMoveQuality, ReviewSummary } from './review';
import type { PlayedSide } from './playerSide';
import { FEN, LEITNER_BOXES, MAX_MISTAKE_CARDS, mistakeCardId, UCI, type MistakeCard } from './mistakeQueue';

export interface NewMistake {
    fen: string;
    side: 'red' | 'black';
    bestMove: string;
    playedMove: string;
    quality: ReviewMoveQuality;
    evalBefore: number;
    source: string;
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

/**
 * The reader's own mistakes and blunders in a review, as cards. The opponent's, unless already
 * practised, leave the queue: the reader may have corrected which side they played.
 */
export function fileReviewMistakes(
    cards: readonly MistakeCard[],
    summary: Pick<ReviewSummary, 'keyMoments'>,
    side: PlayedSide,
    /** The position before a move; null for a move no longer in the tree. */
    fenBefore: (nodeId: string) => string | null,
    source: (ply: number) => string,
    now: number,
): MistakeCard[] {
    const mine: NewMistake[] = [];
    const notMine = new Set<string>();
    for (const moment of summary.keyMoments) {
        if (moment.quality === 'inaccuracy' || !moment.bestMove) continue;
        const fen = fenBefore(moment.nodeId);
        if (!fen) continue;
        if (moment.side !== side) { notMine.add(mistakeCardId(fen, moment.bestMove)); continue; }
        mine.push({ fen, side, bestMove: moment.bestMove, playedMove: moment.playedMove, quality: moment.quality,
            evalBefore: moment.evalBefore, source: source(moment.ply) });
    }
    return addMistakes(cards.filter((card) => card.reps > 0 || card.lapses > 0 || !notMine.has(card.id)), mine, now);
}
