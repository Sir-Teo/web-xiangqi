import { describe, expect, it } from 'vitest';
import {
    addToRepertoire, dueRepertoire, gradeRepertoireCard, lineAsNodes, mergeRepertoire, nextRepertoireExercise, parseRepertoire,
    removeRepertoireLine, repertoireLines, repertoireReport, savedGameNodes, type RepertoireCard,
} from './repertoire';
import type { SavedGame } from './savedGameFormat';

const LINE = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0'];
const add = (cards: RepertoireCard[], side: 'red' | 'black', moves: string[], now = 0) => addToRepertoire(cards, side, lineAsNodes(moves), now);
const game = (moves: string[], overrides: Partial<SavedGame> = {}): SavedGame =>
    ({ id: moves.join(), savedAt: 1, gameMode: 'PvP', moves, metadata: { yourSide: 'red' }, ...overrides });

describe('building', () => {
    it("asks only the reader's own moves", () => {
        const red = add([], 'red', LINE);
        expect(red.cards.map((card) => [card.path.length, card.move])).toEqual([[0, 'h2e2'], [2, 'h0g2'], [4, 'i0h0']]);
        expect(red).toMatchObject({ added: 3, replaced: 0, full: false });
        expect(add([], 'black', LINE).cards.map((card) => card.move)).toEqual(['h9g7', 'i9h9']);
    });
    it('follows every reply and one own move', () => {
        const { cards } = addToRepertoire([], 'red', [
            { uci: 'h2e2', children: [
                { uci: 'h9g7', children: [{ uci: 'h0g2' }, { uci: 'b0c2' }] },
                { uci: 'b9c7', children: [{ uci: 'h0g2' }] },
            ] },
            { uci: 'g3g4' },
        ], 0);
        expect(cards.map((card) => `${card.path.join(' ')}>${card.move}`)).toEqual(['>h2e2', 'h2e2 h9g7>h0g2', 'h2e2 b9c7>h0g2']);
    });
    it('adding again changes nothing; another move replaces the old one and what followed it', () => {
        const { cards } = add([], 'red', LINE);
        expect(add(cards, 'red', LINE, 9)).toMatchObject({ added: 0, replaced: 0, cards });
        const changed = add(cards, 'red', ['h2e2', 'h9g7', 'b0c2'], 9);
        expect(changed).toMatchObject({ added: 0, replaced: 1 });
        expect(changed.cards.map((card) => card.move)).toEqual(['h2e2', 'b0c2']);
    });
    it('stops at an illegal move', () => {
        expect(add([], 'red', ['h2e2', 'h2e2', 'h0g2']).cards).toHaveLength(1);
    });
    it('takes branches from a study with a main line, and only the line played from a game', () => {
        const moveTree = [{ uci: 'h2e2', children: [{ uci: 'h9g7' }, { uci: 'b9c7' }] }];
        expect(savedGameNodes(game(['h2e2', 'h9g7'], { moveTree, mainLinePinned: true }))).toBe(moveTree);
        expect(savedGameNodes(game(['h2e2', 'h9g7'], { moveTree }))).toEqual(lineAsNodes(['h2e2', 'h9g7']));
        expect(savedGameNodes(game([], { startFen: '4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1' }))).toBeNull();
    });
});

describe('lines', () => {
    const cards = add(add([], 'red', LINE).cards, 'red', ['h2e2', 'b9c7', 'h0g2']).cards;
    it('lists the longest lines and removes one without its shared start', () => {
        const lines = repertoireLines(cards, 'red');
        expect(lines.map((line) => line.moves)).toEqual([['h2e2', 'b9c7', 'h0g2'], LINE]);
        expect(removeRepertoireLine(cards, lines[1]).map((card) => card.path.length)).toEqual([0, 2]);
    });
    it('practises the line with most due cards, from the first one due', () => {
        expect(nextRepertoireExercise(cards, 0)).toMatchObject({ side: 'red', moves: LINE, from: 0 });
        const answered = gradeRepertoireCard(cards, cards[0].id, true, 0);
        expect(answered[0]).toMatchObject({ box: 2, reps: 1, lapses: 0 });
        expect(answered[0].dueAt).toBeGreaterThan(0);
        expect(nextRepertoireExercise(answered, 0)).toMatchObject({ from: 2, cards: { 2: cards[1].id, 4: cards[2].id } });
        expect(gradeRepertoireCard(answered, cards[0].id, false, 5)[0]).toMatchObject({ box: 1, lapses: 1 });
        expect(dueRepertoire(answered, 0)).toHaveLength(3);
        expect(nextRepertoireExercise([], 0)).toBeNull();
    });
});

describe('where games left it', () => {
    const { cards } = add([], 'red', LINE);
    it("names the reader's own departure", () => {
        const { departures, uncovered } = repertoireReport(cards, [game(['h2e2', 'h9g7', 'b0c2', 'i9h9'])], []);
        expect(departures).toMatchObject([{ ply: 2, played: 'b0c2', card: { move: 'h0g2' } }]);
        expect(uncovered).toEqual([]);
    });
    it('counts replies without an answer, but not the end of a line', () => {
        const report = repertoireReport(cards, [game(['h2e2', 'b9c7', 'h0g2']), game(['h2e2', 'b9c7', 'b0c2']), game([...LINE, 'b9c7', 'b0c2'])], []);
        expect(report).toEqual({ departures: [], uncovered: [{ side: 'red', path: ['h2e2', 'b9c7'], games: 2 }] });
    });
    it("leaves out games that are not the reader's", () => {
        const moves = ['b2e2'];
        expect(repertoireReport(cards, [game(moves, { metadata: undefined }), game(moves, { metadata: { yourSide: 'none' } })], []).departures).toEqual([]);
        expect(repertoireReport(cards, [game(moves, { metadata: { redPlayer: 'Me' } })], ['me']).departures).toHaveLength(1);
    });
});

describe('storage', () => {
    const { cards } = add([], 'black', LINE);
    it('reads back what it wrote and drops the rest', () => {
        expect(parseRepertoire(JSON.stringify(cards))).toEqual(cards);
        expect(parseRepertoire(JSON.stringify([...cards, { ...cards[0], move: 'a0a9' }, { ...cards[0], side: 'red' }, null, 4]))).toEqual(cards);
        expect(parseRepertoire('nope')).toEqual([]);
    });
    it('merges a backup without changing a move already chosen', () => {
        const other = add([], 'black', ['h2e2', 'b9c7', 'h0g2', 'a9b9']).cards;
        expect(mergeRepertoire(cards, other)).toEqual(cards);
        expect(mergeRepertoire(cards, add([], 'red', LINE).cards)).toHaveLength(5);
    });
});
