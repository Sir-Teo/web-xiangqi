import { LEITNER_BOXES, LEITNER_INTERVAL_MS, type MistakeCard } from './mistakeQueue';

/**
 * Grading a mistake card, for the Train tab's session code.
 */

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
