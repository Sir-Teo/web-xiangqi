import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GRADING_DOC_URL, ReviewPanel } from './ReviewPanel';
import type { ReviewKeyMoment, ReviewSummary } from '../../utils/review';

const moment = (extra: Partial<ReviewKeyMoment> = {}): ReviewKeyMoment => ({
    nodeId: 'n1', moveIndex: 0, jumpTarget: 0, ply: 1, side: 'red',
    quality: 'blunder', swing: 700, evalBefore: 800, evalAfter: 100,
    playedMove: 'h2e2', bestMove: 'b0c2', note: 'Big miss.', ...extra,
});

const render = (over: Partial<ReviewSummary>, moments: ReviewKeyMoment[]) =>
    renderToStaticMarkup(
        <ReviewPanel
            status="done"
            progress={1}
            summary={{
                totalMoves: 10, accuracy: 70, bestCount: 7, goodCount: 2,
                inaccuracyCount: 0, mistakeCount: 0, blunderCount: 1,
                reviewedAt: new Date(2026, 11, 11, 12).getTime(),
                lineSignature: 'h2e2 h9g7', keyMoments: moments, ...over,
            }}
            currentNodeId="n1"
            canStart
            onStart={() => {}}
            onCancel={() => {}}
            onClear={() => {}}
            onNavigateNode={() => {}}
            formatMoveText={(_nodeId, uci) => uci.toUpperCase()}
        />
    );

describe('labels and reasons on the review panel', () => {
    it('counts each label the review found, and only those', () => {
        const html = render({ labelCounts: { 'only-move': 2, 'missed-win': 1 } }, [moment()]);
        expect(html).toContain('data-testid="review-label-only-move"');
        expect(html).toContain('data-testid="review-label-missed-win"');
        expect(html).not.toContain('data-testid="review-label-slower-mate"');
        expect(html).toContain('Only move: 2');
    });

    it('names the label beside the grade of a key moment', () => {
        const html = render({}, [moment({ label: 'missed-win' })]);
        expect(html).toContain('Blunder · Missed win');
    });

    it('says why in the reader’s notation, in place of the generic note', () => {
        const html = render({}, [moment({ why: { id: 'drops-standing', params: { best: 'b0c2', from: 'winning', to: 'level' } } })]);
        expect(html).toContain('Goes from winning to level; B0C2 was the move.');
        expect(html).not.toContain('Big miss.');
    });

    it('keeps the note for a moment with no reason', () => {
        expect(render({}, [moment()])).toContain('Big miss.');
    });

    it('links to how grading works', () => {
        const html = render({}, [moment()]);
        expect(html).toContain(`href="${GRADING_DOC_URL}"`);
        expect(html).toContain('How grading works');
    });
});
