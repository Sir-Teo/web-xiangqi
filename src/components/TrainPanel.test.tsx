import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CLASSIC_ENDGAMES } from '../utils/classicEndgames';
import type { MistakeCard } from '../utils/mistakeQueue';
import { TrainPanel } from './TrainPanel';

const NOW = Date.UTC(2026, 11, 5, 12);
const cards = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `card-${index}` })) as unknown as MistakeCard[];

function render(overrides: Partial<Parameters<typeof TrainPanel>[0]> = {}) {
    return renderToStaticMarkup(
        <TrainPanel
            dueCount={0}
            mistakeCards={[]}
            nextDueAt={null}
            now={NOW}
            onPractise={vi.fn()}
            onPlayEndgame={vi.fn()}
            {...overrides}
        />
    );
}

describe('TrainPanel', () => {
    it('opens on a list of what there is to practise, each with where it stands', () => {
        const html = render({ dueCount: 2, mistakeCards: cards(5) });
        expect(html).toMatch(/data-testid="train-open-mistakes" data-due="true"><strong>Your mistakes<\/strong> <span>2 due/);
        expect(html).toContain(`${CLASSIC_ENDGAMES.length} positions against the engine`);
        expect(html).not.toContain('train-practise-btn');
        expect(render()).toContain('Review a game to collect them');
    });

    it('explains where saved mistakes come from before there are any', () => {
        const html = render({ initialPage: 'mistakes' });
        expect(html).toContain('Review a game');
        expect(html).not.toContain('data-testid="train-due-summary"');
        expect(html).toMatch(/data-testid="train-practise-btn"[^>]*>Nothing due/);
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="train-practise-btn"/);
    });

    it('offers the due cards and counts them', () => {
        const html = render({ initialPage: 'mistakes', dueCount: 3, mistakeCards: cards(7) });
        expect(html).toContain('<strong>3 due</strong> of 7 saved');
        expect(html).toContain('Practise 3');
        expect(html).toContain('chip-btn-primary');
    });

    it('says when the next card comes due when none is due now', () => {
        expect(render({ initialPage: 'mistakes', mistakeCards: cards(4), nextDueAt: NOW + 10 * 60_000 })).toContain('next in 10 min');
        expect(render({ initialPage: 'mistakes', mistakeCards: cards(4), nextDueAt: NOW + 26 * 3_600_000 })).toContain('next in 26 h');
        expect(render({ initialPage: 'mistakes', mistakeCards: cards(4), nextDueAt: NOW + 3 * 86_400_000 })).toContain('next in 3 days');
    });

    it('lists every classic endgame with its goal', () => {
        const html = render({ initialPage: 'endgames' });
        for (const endgame of CLASSIC_ENDGAMES) {
            expect(html).toContain(`data-testid="train-endgame-${endgame.id}"`);
            expect(html).toContain(endgame.chinese);
        }
        for (const heading of ['First checkmates', 'One piece against a defence', 'Pieces working together']) expect(html).toContain(heading);
        expect(html).toContain('Win ·');
        expect(html).toContain('Draw ·');
    });
});
