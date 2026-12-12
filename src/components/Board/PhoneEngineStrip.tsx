import React from 'react';
import { describeEvalBar, readEvalBar } from '../../utils/evalBar';
import { formatLineTokensInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import type { BoardState } from '../../utils/xiangqi';
import { MoveLineStrip } from '../Controls/MoveLineStrip';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/panels';

/** Moves shown before the "+n" tail; about one line on a 390px phone. */
export const PHONE_STRIP_MOVES = 6;

export interface PhoneEngineStripProps {
    /** Red-positive centipawns, or null when nothing has been evaluated. */
    evalScore: number | null;
    evalText: string | null;
    boundText?: string;
    /** The position the line starts from. */
    board: BoardState;
    /** The engine's first line, or null while there is none to show. */
    pvMoves: readonly string[] | null;
    notationStyle: XiangqiNotationStyle;
    /** True when the line cannot be played on, e.g. the game is over. */
    disabled?: boolean;
    onPlay: (count: number) => void;
    onOpenLines: () => void;
    /** What the line is: the engine's best, or the cloud's while it loads. */
    label?: string;
}

/**
 * The engine's answer under the board on a phone: an eval bar (red's share from the left)
 * and the best line as playable moves. "Lines" opens the engine tab.
 */
export const PhoneEngineStrip = React.memo(function PhoneEngineStrip({
    evalScore,
    evalText,
    boundText,
    board,
    pvMoves,
    notationStyle,
    disabled = false,
    onPlay,
    onOpenLines,
    label,
}: PhoneEngineStripProps) {
    const { t } = useI18n();
    const { redShare, measured } = readEvalBar(evalScore);
    const { tokens, remaining } = pvMoves && pvMoves.length
        ? formatLineTokensInStyle(board, [...pvMoves], notationStyle, PHONE_STRIP_MOVES)
        : { tokens: [], remaining: 0 };

    return (
        <div className="phone-engine-strip" data-testid="phone-engine-strip">
            <div
                className={`phone-eval${measured ? '' : ' phone-eval-idle'}`}
                role="img"
                aria-label={describeEvalBar(evalScore, evalText, boundText, t)}
                data-testid="phone-eval-bar"
            >
                <span
                    className="phone-eval-red"
                    style={{ transform: `scaleX(${redShare})` }}
                />
                <span className="phone-eval-midline" />
            </div>
            <div className="phone-best-line">
                <span className="phone-best-label">{label ?? t('strip.best')}</span>
                <span className="phone-best-moves">
                    <MoveLineStrip
                        tokens={tokens}
                        remaining={remaining}
                        disabled={disabled}
                        onPlay={onPlay}
                        title={(_, token) => t('panels.strip.playUpToTitle', { move: token })}
                        ariaLabel={(index, token) => t('panels.strip.playUpToLabel', { index: index + 1, move: token })}
                        testId={(index) => `phone-pv-move-${index}`}
                        emptyText={measured ? t('strip.thinking') : t('strip.waiting')}
                    />
                </span>
                <button
                    type="button"
                    className="phone-lines-btn"
                    onClick={onOpenLines}
                    data-testid="phone-open-lines"
                >
                    {t('strip.lines')}
                </button>
            </div>
        </div>
    );
});
