import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EvalGraph } from './EvalGraph';
import { START_FEN, parseFenBoard, type BoardState } from '../../utils/xiangqi';
import type { MoveRecord } from '../../hooks/useXiangqi';

const board: BoardState = parseFenBoard(START_FEN);

function move(uci: string, ply: number, evalScore?: number): MoveRecord {
    return {
        uci,
        piece: 'C',
        captured: '',
        evalScore,
        board,
        sideToMove: ply % 2 === 0 ? 'w' : 'b',
        inCheck: false,
        ply,
    };
}

const render = (props: Parameters<typeof EvalGraph>[0]) => renderToStaticMarkup(<EvalGraph {...props} />);

describe('graph peaks preserve the ordering of score kinds', () => {
    it('ranks forced mates beyond even very large centipawn evaluations', () => {
        const history = [move('h2e2', 1, 40000), move('h9g7', 2, 29997), move('b0c2', 3, -50000), move('b9c7', 4, -29996)];
        const html = render({ history, currentMoveIndex: 3, currentEval: null });
        expect(html).toContain('Peak Red +M3');
        expect(html).toContain('Peak Black +M4');
    });
    it('distinguishes mates from centipawn readings with the same stored number', () => {
        const history = [{ ...move('h2e2', 1, 20000), evalScoreKind: 'cp' as const }, move('h9g7', 2, 20000),
            { ...move('b0c2', 3, -20000), evalScoreKind: 'cp' as const }, move('b9c7', 4, -20000)];
        const html = render({ history, currentMoveIndex: 3, currentEval: null });
        expect(html).toContain('Peak Red +M10000');
        expect(html).toContain('Peak Black +M10000');
    });
    it('uses shortest mates for each side, including mate zero and a live cp reading', () => {
        const history = [move('h2e2', 1, 29990), move('h9g7', 2, 30000), move('b0c2', 3, -29999), move('b9c7', 4, -30000)];
        const html = render({ history, currentMoveIndex: -1, currentEval: 50000, currentEvalKind: 'cp', isSearching: true });
        expect(html).toContain('Peak Red +M0');
        expect(html).toContain('Peak Black +M0');
    });
});

describe('EvalGraph and a score that is not a number', () => {
    // A NaN in the `d` attribute makes SVG drop the whole path, and it poisons the extent.
    const withNaN = [move('h2e2', 1, 40), move('h7e7', 2, Number.NaN), move('b0c2', 3, 55)];

    it('keeps the line drawable', () => {
        const html = render({ history: withNaN, currentMoveIndex: 2, currentEval: 55 });
        const paths = html.match(/ d="[^"]*"/g) ?? [];
        expect(paths.length).toBeGreaterThan(0);
        for (const path of paths) expect(path).not.toContain('NaN');
    });

    it('keeps the extent readable instead of reporting NaN', () => {
        const html = render({ history: withNaN, currentMoveIndex: 2, currentEval: 55 });
        expect(html).not.toContain('NaN');
    });

    it('does not assign the previous score to an invalid reading', () => {
        const html = render({ history: withNaN, currentMoveIndex: 1, currentEval: null });
        expect(html).toContain('<strong>Not evaluated</strong>');
        expect(html).toContain('move 2, Not evaluated');
    });

    it('ignores a non-finite live evaluation too', () => {
        const html = render({
            history: [move('h2e2', 1, 40)],
            currentMoveIndex: 0,
            currentEval: Number.POSITIVE_INFINITY,
            isSearching: true,
        });
        expect(html).not.toContain('NaN');
        expect(html).not.toContain('Infinity');
    });

    it('still draws a graph when nothing has been evaluated at all', () => {
        const html = render({
            history: [move('h2e2', 1), move('h7e7', 2)],
            currentMoveIndex: 1,
            currentEval: null,
        });
        expect(html).not.toContain('NaN');
    });
});

describe('bounded graph readings', () => {
    const bound = 'Lower bound, not an exact score';
    it('identifies a live bound without inventing peaks or a swing', () => {
        const html = render({ history: [], currentMoveIndex: -1, currentEval: 150, currentEvalBoundText: bound, isSearching: true });
        expect(html).toContain('Red’s view +1.50 · Bound');
        expect(html).toContain('Red’s view evaluation +1.50, Lower bound, not an exact score');
        expect(html).toContain('title="Lower bound, not an exact score"');
        expect(html).not.toContain('class="graph-tooltip"');
        expect(html).toContain('graph-point-bound');
        expect(html).toContain('Peak Red n/a');
        expect(html).toContain('Peak Black n/a');
        expect(html).toContain('<span>Swing</span><strong>n/a</strong>');
    });
    it('uses only exact positions for the peaks and swing', () => {
        const html = render({ history: [move('h2e2', 1, -400), move('h9g7', 2, 200), move('b0c2', 3)], currentMoveIndex: 2,
            currentEval: 29997, currentEvalBoundText: bound, isSearching: true });
        expect(html).toContain('Red’s view +M3 · Bound');
        expect(html).toContain('Peak Red +2.00');
        expect(html).toContain('Peak Black +4.00');
        expect(html).toContain('<span>Swing</span><strong>+6.00</strong>');
    });
    it('preserves a stored exact reading during a bounded search', () => {
        const html = render({ history: [{ ...move('h2e2', 1, 29997), evalScoreKind: 'cp' }], currentMoveIndex: 0,
            currentEval: 150, currentEvalBoundText: bound, isSearching: true });
        expect(html).toContain('Red’s view +299.97');
        expect(html).not.toContain('Bound');
        expect(html).not.toContain('+M3');
    });
    it('removes bound metadata when the same score becomes exact', () => {
        const html = render({ history: [], currentMoveIndex: -1, currentEval: 150, isSearching: true });
        expect(html).toContain('Red’s view +1.50');
        expect(html).toContain('Peak Red +1.50');
        expect(html).not.toContain('graph-point-bound');
        expect(html).not.toContain('graph-bound-note');
    });
});

describe('unevaluated graph positions', () => {
    it('does not call an unscored move equal or reuse the preceding evaluation', () => {
        const html = render({ history: [move('h2e2', 1, 400), move('h9g7', 2)], currentMoveIndex: 1, currentEval: null });
        expect(html).toContain('<strong>Not evaluated</strong>');
        expect(html).toContain('move 2, Not evaluated');
        expect(html).not.toContain('ply 2, Red’s view evaluation +4.00');
    });
    it('does not invent zero at an unknown root or include it in the extrema', () => {
        const html = render({ history: [move('h2e2', 1, 400)], currentMoveIndex: -1, currentEval: null });
        expect(html).toContain('Start position, Not evaluated');
        expect(html).toContain('Peak Black -4.00');
        expect(html).not.toContain('Red’s view 0.00');
    });
    it('has no score peaks or graph line when every position is unknown', () => {
        const html = render({ history: [move('h2e2', 1), move('h9g7', 2)], currentMoveIndex: 1, currentEval: null });
        expect(html).toContain('Peak Red n/a');
        expect(html).toContain('Peak Black n/a');
        expect(html).toContain('class="graph-line" d=""');
    });
    it('breaks the drawn line and shaded area at missing scores', () => {
        const html = render({ history: [move('h2e2', 1, 40), move('h9g7', 2), move('b0c2', 3, -50)], currentMoveIndex: 1, currentEval: null });
        const line = html.match(/class="graph-line" d="([^"]*)"/)?.[1] ?? '';
        expect(line.match(/M /g)).toHaveLength(2);
        expect(line).not.toContain('L ');
        const fill = html.match(/class="graph-area" d="([^"]*)"/)?.[1] ?? '';
        expect(fill.match(/M /g)).toHaveLength(2);
        expect(fill.match(/Z/g)).toHaveLength(2);
    });
    it('shows a real zero and allows a live score to fill the active gap only', () => {
        const history = [move('h2e2', 1, 0), move('h9g7', 2)];
        const zero = render({ history, currentMoveIndex: 0, currentEval: null });
        expect(zero).toContain('<strong>Red’s view 0.00</strong>');
        const live = render({ history, currentMoveIndex: 1, currentEval: 75, isSearching: true });
        expect(live).toContain('<strong>Red’s view +0.75</strong>');
        expect(live).toContain('Start');
        expect(live).not.toContain('NaN');
    });
});

/** Unscored points are drawn differently; each label carries the drop for the move that reached it, except the start. */
describe('what the graph marks on each point', () => {
    const unknownPoints = (html: string) => (html.match(/graph-point-unknown/g) ?? []).length;

    it('marks only the positions with no evaluation as unknown', () => {
        const history = [move('h2e2', 1, 40), move('h9g7', 2), move('b0c2', 3, -60), move('b9c7', 4)];
        const html = render({ history, currentMoveIndex: 3, currentEval: null });
        // Counted, not merely present: the two unscored moves plus the start, which no search reaches.
        expect(unknownPoints(html)).toBe(3);
    });

    it('marks only the start when every move was scored', () => {
        const history = [move('h2e2', 1, 40), move('h9g7', 2, -10), move('b0c2', 3, -60)];
        expect(unknownPoints(render({ history, currentMoveIndex: 2, currentEval: null }))).toBe(1);
    });

    const valueText = (html: string) => html.match(/aria-valuetext="([^"]*)"/)?.[1] ?? '';

    it('states the winning-chance drop in the point description', () => {
        // Scoped to `aria-valuetext`: the tooltip's `aria-label` carries the same sentence.
        const history = [
            move('h2e2', 1, 40),
            { ...move('h9g7', 2, -600), winPercentLoss: 32.5 },
        ];
        const html = render({ history, currentMoveIndex: 1, currentEval: null });
        expect(valueText(html)).toContain('advantage indicator dropped by');
    });

    it('says nothing about a drop on a move no review has graded', () => {
        // Before a review, no drop may be reported for a move nothing has measured.
        const history = [move('h2e2', 1, 40), move('h9g7', 2, -60)];
        const html = render({ history, currentMoveIndex: 1, currentEval: null });
        expect(valueText(html)).toContain('H9→G7');
        expect(valueText(html)).not.toContain('advantage indicator dropped by');
    });

    it('says nothing about a drop at the start, where nobody has moved', () => {
        const history = [{ ...move('h2e2', 1, -600), winPercentLoss: 32.5 }];
        const html = render({ history, currentMoveIndex: -1, currentEval: null });
        expect(valueText(html)).toContain('Start position');
        expect(valueText(html)).not.toContain('advantage indicator dropped by');
    });
});

describe('Coach mode reads the position in words', () => {
    const history = [move('h2e2', 1, 30), move('h9g7', 2, -41)];

    it('says who is better instead of printing a Red’s view score', () => {
        const html = render({ history, currentMoveIndex: 1, currentEval: null, plain: true });
        expect(html).toContain('Black is slightly better');
        expect(html).toContain('-0.41');
        expect(html).not.toMatch(/<strong[^>]*>Red’s view/);
    });

    it('leaves swing, branches and peaks to Pro mode', () => {
        const plain = render({ history, currentMoveIndex: 1, currentEval: null, plain: true });
        expect(plain).not.toContain('Swing');
        expect(plain).not.toContain('Branches');
        expect(plain).not.toContain('Peak Red');
        const pro = render({ history, currentMoveIndex: 1, currentEval: null });
        expect(pro).toContain('Swing');
        expect(pro).toContain('Peak Red');
    });

    it('waits in words before the first evaluation', () => {
        const html = render({ history: [], currentMoveIndex: -1, currentEval: null, plain: true });
        expect(html).toContain('Not evaluated yet');
    });

    it('folds the State and Position cards under the graph', () => {
        const plain = render({ history, currentMoveIndex: 1, currentEval: null, plain: true });
        const disclosure = plain.indexOf('data-testid="graph-summary-disclosure"');
        expect(disclosure).toBeGreaterThan(plain.indexOf('winrate-graph'));
        expect(plain.indexOf('graph-plain-position')).toBeGreaterThan(disclosure);
        expect(plain.slice(disclosure)).toContain('>State<');
        expect(plain).not.toMatch(/<details[^>]* open/);
        // Pro keeps its cards above the graph.
        const pro = render({ history, currentMoveIndex: 1, currentEval: null });
        expect(pro).not.toContain('graph-summary-disclosure');
        expect(pro.indexOf('>State<')).toBeLessThan(pro.indexOf('winrate-graph'));
    });

    it('keeps a paused search in view', () => {
        const plain = render({ history, currentMoveIndex: 1, currentEval: null, plain: true, activity: 'background' });
        expect(plain.indexOf('graph-summary-card-stalled')).toBeGreaterThan(-1);
        expect(plain.indexOf('graph-summary-card-stalled')).toBeLessThan(plain.indexOf('winrate-graph'));
        expect(plain.match(/>State</g)).toHaveLength(1);
    });
});
