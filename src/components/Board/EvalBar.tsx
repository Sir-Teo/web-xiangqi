import React from 'react';
import { describeEvalBar, readEvalBar } from '../../utils/evalBar';
import type { BoardOrientation } from './Board';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/panelsStartup';

interface EvalBarProps {
    /** Red-positive centipawns, or null when nothing has been evaluated. */
    evalScore: number | null;
    /** Text form of the reading, mate included. */
    evalText: string | null;
    /** Red-perspective qualifier when the reported score is only a bound. */
    boundText?: string;
    /** Where the reading came from when it is not the local engine, e.g. "Cloud". */
    sourceLabel?: string;
    orientation: BoardOrientation;
}

/**
 * Eval bar beside the board. Red's share fills from red's end, so the bar flips with the
 * board.
 */
export const EvalBar = React.memo(function EvalBar({ evalScore, evalText, boundText, sourceLabel, orientation }: EvalBarProps) {
    const { t } = useI18n();
    const { redShare, measured } = readEvalBar(evalScore);
    const redAtBottom = orientation === 'red';
    const description = describeEvalBar(evalScore, evalText, boundText, t);

    return (
        <div
            className={`eval-bar${measured ? '' : ' eval-bar-idle'}`}
            role="img"
            aria-label={sourceLabel
                ? t('panels.evalBar.sourceReading', { description, source: sourceLabel })
                : description}
            title={t('panels.evalBar.title')}
            data-testid="eval-bar"
        >
            <div className="eval-bar-track">
                {/* Scaled, not sized: a height transition restarted on every 200ms update and relaid out
                   the bar each frame. */}
                <div
                    className="eval-bar-red"
                    style={{
                        transform: `scaleY(${redShare})`,
                        transformOrigin: redAtBottom ? 'bottom' : 'top',
                    }}
                />
                <div className="eval-bar-midline" />
            </div>
            <span className="eval-bar-readout" aria-hidden="true" title={measured ? boundText : undefined}>
                {measured && evalText ? evalText : '—'}
                {measured && evalText && boundText && <span className="board-eval-bound" data-testid="board-eval-bound">{t('panels.evalBar.bound')}</span>}
                {measured && evalText && sourceLabel && <span className="board-eval-bound" data-testid="board-eval-source">{sourceLabel}</span>}
            </span>
        </div>
    );
});
