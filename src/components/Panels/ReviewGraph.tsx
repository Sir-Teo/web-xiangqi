import { useRef } from 'react';
import type { MoveRecord } from '../../hooks/useXiangqi';
import { getWinningChancePercent } from '../../utils/review';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/review';
import './ReviewGraph.css';

type Props = {
    moves: MoveRecord[];
    currentMoveIndex: number;
    onJump: (moveIndex: number) => void;
};

/**
 * Red's winning chances over the game, above the key moments where the full graph is on another
 * tab. Tap or drag to go to a move; arrow keys step.
 */
export function ReviewGraph({ moves, currentMoveIndex, onJump }: Props) {
    const { t } = useI18n();
    const box = useRef<HTMLDivElement>(null);
    const last = moves.length;
    const points = moves.flatMap((move, index) => typeof move.evalScore === 'number' && Number.isFinite(move.evalScore)
        ? [{ x: (index + 1) / last * 100, y: 100 - getWinningChancePercent(move.evalScore, 'red') }] : []);
    if (points.length < 2) return null;
    const line = points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
    const current = Math.max(0, Math.min(last, currentMoveIndex + 1));
    const jumpTo = (value: number) => {
        const next = Math.max(0, Math.min(last, value));
        if (next !== current) onJump(next - 1);
    };
    const jumpToPointer = (clientX: number) => {
        const rect = box.current?.getBoundingClientRect();
        if (rect?.width) jumpTo(Math.round((clientX - rect.left) / rect.width * last));
    };
    const steps: Record<string, number> = {
        ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, Home: 0, End: last,
    };
    return (
        <div
            className="review-graph"
            ref={box}
            role="slider"
            tabIndex={0}
            aria-label={t('review.graphLabel')}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={current}
            aria-valuetext={t('review.graphValue', { current, total: last })}
            data-testid="review-graph"
            onPointerDown={event => { event.currentTarget.setPointerCapture?.(event.pointerId); jumpToPointer(event.clientX); }}
            onPointerMove={event => { if (event.buttons) jumpToPointer(event.clientX); }}
            onKeyDown={event => {
                const next = steps[event.key];
                if (next === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                event.stopPropagation();
                jumpTo(next);
            }}
        >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path className="review-graph-area" d={`${line}L${points.at(-1)!.x} 50L${points[0].x} 50Z`} />
                <path className="review-graph-middle" d="M0 50H100" />
                <path className="review-graph-line" d={line} />
                <path className="review-graph-cursor" d={`M${current / last * 100} 0V100`} />
            </svg>
            <span>{t('side.red')}</span>
            <span>{t('side.black')}</span>
        </div>
    );
}
