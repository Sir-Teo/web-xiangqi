import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createTranslator, type Catalogue, type Locale } from '../../i18n/core';
import { I18nContext } from '../../i18n/react';
import { catalogue as vi } from '../../i18n/vi';
import { catalogue as zhHans } from '../../i18n/zh-Hans';
import { catalogue as zhHant } from '../../i18n/zh-Hant';
import { narrativeTags } from '../../utils/narrativeTags';
import type { ReviewKeyMoment, ReviewSummary } from '../../utils/review';
import { ReviewPanel } from './ReviewPanel';

const moments: ReviewKeyMoment[] = [
    {
        nodeId: 'n1', moveIndex: 0, jumpTarget: 0, ply: 3, side: 'red', quality: 'blunder', swing: 700,
        evalBefore: 800, evalAfter: 100, playedMove: 'h2e2', bestMove: 'b0c2', bestLine: ['b0c2', 'h9g7', 'h0g2'],
        note: 'Big miss. The engine move was stronger by 700cp.', label: 'missed-win',
        why: { id: 'drops-standing', params: { best: 'b0c2', from: 'winning', to: 'level' } },
    },
    {
        nodeId: 'n2', moveIndex: 1, jumpTarget: 1, ply: 4, side: 'black', quality: 'inaccuracy', swing: 60,
        evalBefore: 100, evalAfter: 160, playedMove: 'h9g7', bestMove: 'b9c7',
        note: 'Small slip. The engine move was stronger by 60cp.',
    },
];

const summary: ReviewSummary = {
    totalMoves: 10, accuracy: 70, averageCentipawnLoss: 80, redAccuracy: 66, blackAccuracy: 88,
    redAverageCentipawnLoss: 120, blackAverageCentipawnLoss: 40,
    bestCount: 6, goodCount: 2, inaccuracyCount: 1, mistakeCount: 0, blunderCount: 1,
    reviewedAt: new Date(2026, 11, 11, 12).getTime(), lineSignature: 'h2e2 h9g7', keyMoments: moments,
    labelCounts: { 'missed-win': 1, 'only-move': 1 },
    engine: { tier: 'high', baseDepth: 10, baseMoveTimeMs: 1500, revisitDepth: 12, revisitMoveTimeMs: 3000 },
};

function render(locale: Locale, catalogue: Catalogue, status: 'done' | 'running' | 'idle' = 'done', onReviewedLine = true) {
    return renderToStaticMarkup(
        <I18nContext.Provider value={{ locale, t: createTranslator(catalogue.messages), endgame: () => null }}>
            <ReviewPanel
                status={status}
                progress={0.4}
                progressCompleted={4}
                progressTotal={11}
                summary={summary}
                narrativeTags={narrativeTags([0, -100, -400, -700, -300, 200, 800], 'red-wins')}
                phaseAccuracy={[
                    { phase: 'opening', label: 'Opening', accuracy: 90, redAccuracy: 92, blackAccuracy: 88, moves: 6 },
                    { phase: 'endgame', label: 'Endgame', accuracy: 70, redAccuracy: 60, moves: 1 },
                ]}
                currentNodeId="n1"
                onReviewedLine={onReviewedLine}
                canStart
                onStart={() => {}}
                onCancel={() => {}}
                onClear={() => {}}
                onNavigateNode={() => {}}
                onPlayBestMove={() => {}}
                onPracticeMoment={() => {}}
                onStartDrill={() => {}}
                drillAvailable
            />
        </I18nContext.Provider>,
    );
}

/** What a reader sees or hears: text, titles and accessible names. */
function readable(html: string): string[] {
    const attributes = [...html.matchAll(/(?:title|aria-label|aria-valuetext)="([^"]*)"/g)].map((match) => match[1]);
    const text = html.replace(/<[^>]+>/g, '\n').split('\n').map((part) => part.trim()).filter(Boolean);
    return [...attributes, ...text];
}

describe('the review panel in other languages', () => {
    for (const [locale, catalogue] of [['zh-Hans', zhHans], ['zh-Hant', zhHant]] as const) {
        it(`leaves no English words in ${locale}`, () => {
            for (const html of [render(locale, catalogue), render(locale, catalogue, 'running'), render(locale, catalogue, 'idle'), render(locale, catalogue, 'done', false)]) {
                // Moves are coordinates ("h2-e2"), figures carry "cp", "D10" and "s".
                const english = readable(html).filter((part) => /[A-Za-z]{3,}/.test(part.replace(/\bD\d+\/[\d.]+m?s\b/g, '')));
                expect(english).toEqual([]);
            }
        });
    }

    it('speaks Vietnamese with its own words for the same figures', () => {
        const html = render('vi', vi);
        expect(html).toContain('Độ chính xác');
        expect(html).toContain('Thời điểm quyết định');
        expect(html).toContain('Từ thế thắng chuyển sang thế cân bằng');
        expect(html).toContain('Sơ suất nhỏ. Nước của engine mạnh hơn 60cp.');
        expect(html).toContain('Lội ngược dòng');
        for (const english of ['Accuracy', 'Key moments', 'Study focus', 'Chance', 'POV', 'Try best', 'Practice position', 'Comeback', 'Small slip']) {
            expect(html).not.toContain(english);
        }
    });

    it('keeps English as it was', () => {
        const html = render('en', { messages: {} as Catalogue['messages'], endgames: {} });
        expect(html).toContain('Blunder · Missed win at ply 3');
        expect(html).toContain('Goes from winning to level;');
        expect(html).toContain('Small slip. The engine move was stronger by 60cp.');
        expect(html).toContain('Red accuracy 66%, average centipawn loss 120cp');
        expect(html).toContain('red · ply 3');
        expect(html).toContain('Comeback');
    });
});
