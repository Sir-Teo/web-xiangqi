import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PhoneEngineStrip } from './PhoneEngineStrip';
import { parseFenBoard, START_POSITION_FEN } from '../../utils/xiangqi';

const board = parseFenBoard(START_POSITION_FEN);

function render(overrides: Partial<Parameters<typeof PhoneEngineStrip>[0]> = {}) {
    return renderToStaticMarkup(
        <PhoneEngineStrip
            evalScore={30}
            evalText="+0.3"
            board={board}
            pvMoves={['h2e2', 'h9g7', 'h0g2']}
            notationStyle="wxf"
            onPlay={vi.fn()}
            onOpenLines={vi.fn()}
            {...overrides}
        />
    );
}

describe('PhoneEngineStrip', () => {
    it('writes the best line in the chosen notation, one button per move', () => {
        const html = render();
        expect(html).toContain('data-testid="phone-pv-move-0"');
        expect(html).toContain('C2=5');
        expect(html).toContain('H8+7');
        expect(html).toContain('data-testid="phone-pv-move-2"');
        expect(html).not.toContain('data-testid="phone-pv-move-3"');
    });

    it('fills the bar with red\'s share and says so to a screen reader', () => {
        const html = render();
        expect(html).toMatch(/scaleX\(0\.5\d+\)/);
        expect(html).toContain('Engine evaluation, Red’s view +0.3');
    });

    it('caps the line and counts the rest', () => {
        const html = render({ pvMoves: ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'c6c5', 'b0c2', 'b9c7'] });
        expect(html).toContain('data-testid="phone-pv-move-5"');
        expect(html).not.toContain('data-testid="phone-pv-move-6"');
        expect(html).toContain('+2');
    });

    it('says it is waiting before the first reading, and thinking once there is a score but no line', () => {
        expect(render({ evalScore: null, evalText: null, pvMoves: null })).toContain('Waiting for the engine');
        expect(render({ evalScore: null, evalText: null, pvMoves: null })).toContain('phone-eval-idle');
        expect(render({ pvMoves: [] })).toContain('Thinking…');
    });

    it('keeps the way to the full engine tab', () => {
        expect(render()).toContain('data-testid="phone-open-lines"');
    });
});
