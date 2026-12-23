import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MobileTabBar } from './MobileTabBar';

const render = (overrides: Partial<Parameters<typeof MobileTabBar>[0]> = {}) => renderToStaticMarkup(
    <MobileTabBar isMobile mobileView="analysis" showMobileBoard={vi.fn()} setMobileView={vi.fn()}
        mobileAnalysisTab="moves" setMobileAnalysisTab={vi.fn()} setLeftPanelTab={vi.fn()} dueMistakeCount={0} {...overrides} />
);
const button = (html: string, id: string) => new RegExp(`<button[^>]*data-testid="mobile-view-${id}"[^>]*>.*?</button>`).exec(html)?.[0] ?? '';

describe('MobileTabBar', () => {
    it('marks one page: Train and Library are their own, though they share the analysis view', () => {
        for (const [tab, current] of [['moves', 'analysis'], ['train', 'train']] as const) {
            const html = render({ mobileAnalysisTab: tab });
            expect(html.match(/aria-current="page"/g)).toHaveLength(1);
            expect(button(html, current)).toContain('aria-current="page"');
        }
        const library = render({ mobileAnalysisTab: 'library' });
        expect(library.match(/aria-current="page"/g)).toHaveLength(1);
        expect(button(library, 'analysis')).not.toContain('aria-current');
        expect(button(render({ mobileView: 'board', mobileAnalysisTab: 'train' }), 'board')).toContain('aria-current="page"');
    });

    it('counts the due mistakes on Train', () => {
        expect(button(render({ dueMistakeCount: 3 }), 'train')).toContain('aria-label="Train, 3 due"');
        expect(button(render({ dueMistakeCount: 3 }), 'train')).toContain('<span class="tab-count" aria-hidden="true">3</span>');
        expect(button(render(), 'train')).not.toMatch(/tab-count|aria-label/);
    });
});
