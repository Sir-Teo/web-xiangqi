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

const trainTab = (html: string) => /<button[^>]*data-testid="mobile-analysis-tab-train"[^>]*>(.*?)<\/button>/.exec(html)?.[1] ?? '';

describe('MobileAnalysisNav', () => {
    it('counts the due mistakes on the Train tab, as the left panel does', () => {
        expect(trainTab(render({ dueMistakeCount: 3 }))).toContain('<span class="tab-count" aria-label=", 3 due">3</span>');
        expect(trainTab(render({ dueMistakeCount: 3, sideColumn: true, isMobile: false }))).toContain('aria-label=", 3 due">3</span>');
    });

    it('shows no count when nothing is due', () => {
        expect(trainTab(render())).not.toContain('tab-count');
        expect(trainTab(render({ dueMistakeCount: 0 }))).not.toContain('tab-count');
    });
});
