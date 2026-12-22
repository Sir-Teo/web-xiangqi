import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { parseFenBoard, START_FEN } from '../../utils/xiangqi';
import { MobileAnalysisNav } from './MobileAnalysisNav';

function render(overrides: Partial<Parameters<typeof MobileAnalysisNav>[0]> = {}) {
    return renderToStaticMarkup(
        <MobileAnalysisNav
            isMobile
            mobileView="board"
            board={parseFenBoard(START_FEN)}
            orientation="red"
            pieceStyle="traditional"
            sideToMove="w"
            timelineCompactText=""
            focusBoard={vi.fn()}
            handleTablistKeyDown={vi.fn()}
            mobileAnalysisTab="moves"
            setAnalysisTab={vi.fn()}
            setMobileAnalysisTab={vi.fn()}
            workspaceMode="analysis"
            startEngineAnalysis={vi.fn()}
            setLeftPanelTab={vi.fn()}
            {...overrides}
        />
    );
}

const trainTab = (html: string) => /<button[^>]*data-testid="mobile-analysis-tab-train"[^>]*>.*?<\/button>/.exec(html)?.[0] ?? '';

describe('MobileAnalysisNav', () => {
    it('counts the due mistakes on the Train tab, as the left panel does', () => {
        const tab = trainTab(render({ dueMistakeCount: 3, sideColumn: true, isMobile: false }));
        expect(tab).toContain('aria-label="Train, 3 due"');
        expect(tab).toContain('<span class="tab-count" aria-hidden="true">3</span>');
    });

    it('shows no count when nothing is due', () => {
        const tab = trainTab(render({ dueMistakeCount: 0, sideColumn: true, isMobile: false }));
        expect(tab).not.toBe('');
        expect(tab).not.toContain('tab-count');
    });

    it('leaves Train to the main tab bar on a phone', () => {
        expect(trainTab(render({ mobileView: 'analysis' }))).toBe('');
        expect(render({ mobileView: 'analysis', mobileAnalysisTab: 'train' })).toBe('');
    });
});
