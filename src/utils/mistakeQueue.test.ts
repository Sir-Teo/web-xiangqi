import { describe, expect, it } from 'vitest';
import { LEITNER_INTERVAL_MS, MAX_MISTAKE_CARDS, dueMistakes, mistakeCardId, nextDueAt, parseMistakeQueue } from './mistakeQueue';
import { addMistakes, type NewMistake } from './mistakeFiling';
import { gradeMistake } from './mistakeGrading';

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const mistake = (overrides: Partial<NewMistake> = {}): NewMistake => ({
    fen: START,
    side: 'red',
    bestMove: 'h2e2',
    playedMove: 'a3a4',
    quality: 'mistake',
    evalBefore: 20,
    source: 'Game of 5 Dec',
    ...overrides,
});

describe('mistake queue', () => {
    it('adds each question once, due at once, in the first box', () => {
        const cards = addMistakes([], [mistake(), mistake()], 1000);
        expect(cards).toHaveLength(1);
        expect(cards[0]).toMatchObject({ box: 1, dueAt: 1000, reps: 0 });
        expect(cards[0].id).toBe(mistakeCardId(START, 'h2e2'));
    });

    it('keeps a card\'s progress when the same mistake is reviewed again', () => {
        const [card] = addMistakes([], [mistake()], 0);
        const promoted = gradeMistake(card, true, 0);
        const again = addMistakes([promoted], [mistake({ fen: START.replace(' 0 1', ' 4 9') })], 5000);
        expect(again).toHaveLength(1);
        expect(again[0].box).toBe(2);
    });

    it('refuses moves and positions it cannot use', () => {
        expect(addMistakes([], [mistake({ bestMove: 'zz' })], 0)).toEqual([]);
        expect(addMistakes([], [mistake({ playedMove: 'h2e2' })], 0)).toEqual([]);
        expect(addMistakes([], [mistake({ fen: '<script>' })], 0)).toEqual([]);
    });

    it('moves a found card up a box and a missed one back to the first', () => {
        const [card] = addMistakes([], [mistake()], 0);
        const up = gradeMistake(card, true, 100);
        expect(up).toMatchObject({ box: 2, dueAt: 100 + LEITNER_INTERVAL_MS[2], reps: 1, lapses: 0 });
        const top = [3, 4, 5, 6].reduce((c) => gradeMistake(c, true, 100), up);
        expect(top.box).toBe(5);
        const down = gradeMistake(top, false, 200);
        expect(down).toMatchObject({ box: 1, dueAt: 200 + LEITNER_INTERVAL_MS[1], lapses: 1 });
    });

    it('lists what is due, soonest first, and when the next one is', () => {
        const cards = addMistakes([], [mistake(), mistake({ bestMove: 'b2e2' })], 0);
        const later = gradeMistake(cards[1], true, 0);
        const queue = [cards[0], later];
        expect(dueMistakes(queue, 10).map((c) => c.bestMove)).toEqual(['h2e2']);
        expect(nextDueAt(queue)).toBe(0);
        expect(dueMistakes(queue, LEITNER_INTERVAL_MS[2] + 1)).toHaveLength(2);
    });

    it('drops mastered cards first when it is full', () => {
        const files = 'abcdefghi';
        // 90 from-squares times four to-squares: 300 distinct questions.
        const move = (i: number) => `${files[i % 9]}${Math.floor(i / 9) % 10}${files[Math.floor(i / 90)]}9`;
        const many = Array.from({ length: MAX_MISTAKE_CARDS }, (_, i) => mistake({ bestMove: move(i), playedMove: 'a3a4' }));
        const full = addMistakes([], many, 0);
        expect(full).toHaveLength(MAX_MISTAKE_CARDS);
        const mastered = { ...full[full.length - 1], box: 5 };
        const withMastered = full.map((card) => (card.id === mastered.id ? mastered : card));
        const next = addMistakes(withMastered, [mistake({ bestMove: 'c3c4', playedMove: 'g3g4' })], 1);
        expect(next).toHaveLength(MAX_MISTAKE_CARDS);
        expect(next.some((card) => card.id === mastered.id)).toBe(false);
        expect(next.some((card) => card.bestMove === 'c3c4')).toBe(true);
    });
});

describe('parseMistakeQueue', () => {
    it('reads back what it wrote', () => {
        const cards = addMistakes([], [mistake()], 42);
        expect(parseMistakeQueue(JSON.stringify(cards))).toEqual(cards);
    });

    it('survives anything a hostile or corrupted store could hold', () => {
        for (const text of [null, '', 'nope', '{}', '[1,null,"x"]', '[{"fen":1}]', JSON.stringify([{ ...mistake(), addedAt: 'x' }])]) {
            expect(parseMistakeQueue(text)).toEqual([]);
        }
        const [card] = addMistakes([], [mistake()], 0);
        const clamped = parseMistakeQueue(JSON.stringify([{ ...card, box: 99, reps: -4 }]));
        expect(clamped[0]).toMatchObject({ box: 5, reps: 0 });
    });
});
