import { describe, expect, it } from 'vitest';
import type { MoverReading } from './reviewLabels';
import { REVIEW_WHY_TEMPLATES, renderReviewWhy } from './reviewText';
import { englishTranslate } from '../i18n/english';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { catalogue as vi } from '../i18n/vi';
import {
    LOSES_PIECE_HORIZON_PLIES,
    REVIEW_WHY_IDS,
    buildReviewWhy,
    pieceLostAlongLine,
    type ReviewWhy,
    type ReviewWhyFacts,
} from './reviewWhy';
import { parseFenBoard } from './xiangqi';

const reading = (winPercent: number): MoverReading => ({ winPercent });
const facts = (overrides: Partial<ReviewWhyFacts>): ReviewWhyFacts => ({
    played: 'h2e2',
    best: 'b2e2',
    before: reading(50),
    after: reading(40),
    winPercentLoss: 10,
    ...overrides,
});

// Black to move after Red's move; Red's piece on a5 stands on Black's open chariot file.
const hanging = (piece: string, redBackRank = '3K5') => parseFenBoard(`r3k4/9/9/9/${piece}8/9/9/9/9/${redBackRank} b - - 0 1`);

describe('the sentence for a missed mate', () => {
    it('names the mate the mover had and the move that forced it', () => {
        const why = buildReviewWhy(facts({
            before: { winPercent: 100, mate: { winner: 'mover', moves: 4 } },
            after: reading(80),
        }));
        expect(why).toEqual({ id: 'misses-mate', params: { best: 'b2e2', mate: 4 } });
        expect(renderReviewWhy(why!)).toBe('Misses mate in 4: b2e2 forces it.');
    });

    it('is not used while the mover still mates', () => {
        const why = buildReviewWhy(facts({
            before: { winPercent: 100, mate: { winner: 'mover', moves: 4 } },
            after: { winPercent: 100, mate: { winner: 'mover', moves: 9 } },
            winPercentLoss: 0,
        }));
        expect(why?.id).not.toBe('misses-mate');
    });
});

describe('the sentence for walking into a mate', () => {
    it('names the mate the opponent now has', () => {
        const why = buildReviewWhy(facts({ after: { winPercent: 0, mate: { winner: 'opponent', moves: 3 } }, winPercentLoss: 50 }));
        expect(why).toEqual({ id: 'allows-mate', params: { best: 'b2e2', mate: 3 } });
        expect(renderReviewWhy(why!)).toBe('Allows mate in 3; b2e2 was the move.');
    });

    it('is not used when the mate was already coming', () => {
        const why = buildReviewWhy(facts({
            before: { winPercent: 0, mate: { winner: 'opponent', moves: 6 } },
            after: { winPercent: 0, mate: { winner: 'opponent', moves: 2 } },
        }));
        expect(why?.id).not.toBe('allows-mate');
    });
});

describe('the sentence for a lost piece', () => {
    it('names the piece the reply line wins', () => {
        const why = buildReviewWhy(facts({ boardAfter: hanging('R'), opponent: 'b', reply: ['a9a5'] }));
        expect(why).toEqual({ id: 'loses-piece', params: { best: 'b2e2', piece: 'r' } });
        expect(renderReviewWhy(why!)).toBe('Loses a chariot; b2e2 was the move.');
    });

    it('needs the line to come out more than an advisor ahead', () => {
        expect(pieceLostAlongLine(hanging('N'), 'b', ['a9a5'])).toBe('n');
        expect(pieceLostAlongLine(hanging('P'), 'b', ['a9a5'])).toBeNull();
        // The chariot that took the horse is taken back.
        expect(pieceLostAlongLine(hanging('N', 'R2K5'), 'b', ['a9a5', 'a0a5'])).toBeNull();
    });

    it('reads only the first plies of the line, and stops at a move that is not legal', () => {
        const late = ['e9e8', 'd0d1', 'e8e9', 'd1d0', 'a9a5'];
        expect(late.indexOf('a9a5')).toBe(LOSES_PIECE_HORIZON_PLIES);
        expect(pieceLostAlongLine(hanging('R'), 'b', late)).toBeNull();
        expect(pieceLostAlongLine(hanging('R'), 'b', ['a9a4', 'a9a5'])).toBeNull();
    });

    it('falls through to the standing when the line wins nothing', () => {
        const why = buildReviewWhy(facts({ boardAfter: hanging('R'), opponent: 'b', reply: ['e9e8'], before: reading(70) }));
        expect(why?.id).toBe('drops-standing');
    });
});

describe('the sentence for a worse standing', () => {
    it('says where the position went from and to', () => {
        const why = buildReviewWhy(facts({ before: reading(70), after: reading(40), winPercentLoss: 30 }));
        expect(why).toEqual({ id: 'drops-standing', params: { best: 'b2e2', from: 'better', to: 'level' } });
        expect(renderReviewWhy(why!)).toBe('Goes from better to level; b2e2 was the move.');
    });

    it('calls the bottom standing lost', () => {
        const why = buildReviewWhy(facts({ before: reading(50), after: reading(5), winPercentLoss: 45 }));
        expect(renderReviewWhy(why!)).toBe('Goes from level to lost; b2e2 was the move.');
    });
});

describe('the sentence for chances given up', () => {
    it('counts the winning chances lost when the standing holds', () => {
        const why = buildReviewWhy(facts({ before: reading(60), after: reading(36.4), winPercentLoss: 23.6 }));
        expect(why).toEqual({ id: 'gives-up-chances', params: { best: 'b2e2', points: 24 } });
        expect(renderReviewWhy(why!, (uci) => `[${uci}]`)).toBe('Gives up 24 points of winning chances; [b2e2] was the move.');
    });
});

describe('when there is nothing to say', () => {
    it('says nothing without the engine move, or when it was played', () => {
        expect(buildReviewWhy(facts({ best: undefined }))).toBeNull();
        expect(buildReviewWhy(facts({ best: 'h2e2' }))).toBeNull();
    });
});

describe('the templates', () => {
    const samples: Record<string, ReviewWhy> = {
        'misses-mate': { id: 'misses-mate', params: { best: 'b2e2', mate: 2 } },
        'allows-mate': { id: 'allows-mate', params: { best: 'b2e2', mate: 2 } },
        'loses-piece': { id: 'loses-piece', params: { best: 'b2e2', piece: 'c' } },
        'drops-standing': { id: 'drops-standing', params: { best: 'b2e2', from: 'winning', to: 'worse' } },
        'gives-up-chances': { id: 'gives-up-chances', params: { best: 'b2e2', points: 12 } },
    };

    it('has one template per id, each naming the engine move', () => {
        expect(Object.keys(REVIEW_WHY_TEMPLATES).sort()).toEqual([...REVIEW_WHY_IDS].sort());
        for (const id of REVIEW_WHY_IDS) expect(englishTranslate(REVIEW_WHY_TEMPLATES[id])).toContain('{best}');
    });

    it('fills every placeholder from the facts', () => {
        for (const id of REVIEW_WHY_IDS) {
            const text = renderReviewWhy(samples[id]);
            expect(text).not.toMatch(/[{}]/);
            expect(text).toContain('b2e2');
        }
    });

    it('says why in the reader’s language, pieces and standings included', () => {
        const zh = createTranslator(zhHans.messages);
        const viT = createTranslator(vi.messages);
        expect(renderReviewWhy(samples['loses-piece'], (uci) => uci, zh)).toBe('丢炮；应走 b2e2。');
        expect(renderReviewWhy(samples['drops-standing'], (uci) => uci, zh)).toBe('局面由胜势变为劣势；应走 b2e2。');
        expect(renderReviewWhy(samples['misses-mate'], (uci) => uci, viT)).toBe('Bỏ lỡ chiếu bí sau 2 nước: b2e2 ép được.');
        for (const id of REVIEW_WHY_IDS) {
            for (const t of [zh, viT]) {
                const text = renderReviewWhy(samples[id], (uci) => uci, t);
                expect(text).not.toMatch(/[{}]/);
                expect(text).toContain('b2e2');
                expect(text).not.toBe(renderReviewWhy(samples[id]));
            }
        }
    });
});
