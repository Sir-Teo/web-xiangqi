import { useEffect, useState } from 'react';
import { formatEvaluationText } from '../../utils/engineEvalReading';
import { readPieceValues, type PieceValue } from '../../utils/pieceValues';
import { squareToUci } from '../../utils/xiangqi';
import { useI18n } from '../../i18n/react';
import type { MessageKey } from '../../i18n/core';
import '../../i18n/messages/en/panels';
import '../../i18n/messages/en/utilsTextStartup';
import './PieceValuesLayer.css';

export interface PieceValuesLayerProps {
    fen: string;
    orientation: 'red' | 'black';
    /** The engine's `eval` on a `position` command: its result line, or null. */
    evaluate: (positionCommand: string) => Promise<string | null>;
}

/**
 * What each piece is worth to its side, on the board (`utils/pieceValues.ts`). A search in
 * progress finishes first; until then, and in check, the board shows nothing extra.
 */
export function PieceValuesLayer({ fen, orientation, evaluate }: PieceValuesLayerProps) {
    const { t } = useI18n();
    const [reading, setReading] = useState<{ fen: string; values: PieceValue[] } | null>(null);
    useEffect(() => {
        let live = true;
        // Stepping quickly through a game asks only where the reader stops.
        const timer = window.setTimeout(() => {
            void readPieceValues(fen, (command) => live ? evaluate(command) : Promise.resolve(null))
                .then((values) => { if (live && values) setReading({ fen, values }); });
        }, 120);
        return () => { live = false; window.clearTimeout(timer); };
    }, [evaluate, fen]);
    if (reading?.fen !== fen) return null;
    const shown = reading.values.filter((entry): entry is PieceValue & { value: number } => entry.value !== null);
    // Unsigned unless negative: every number is a worth, not a change.
    const text = (value: number) => (formatEvaluationText(value * 100, 1) ?? '').replace(/^\+/, '').replace(/^-0\.0$/, '0.0');
    return (
        <>
            <div className="piece-values-layer" aria-hidden="true" data-testid="piece-values">
                {shown.map(({ file, rank, value, standing }) => (
                    <span
                        key={`${file}-${rank}`}
                        className={`piece-value piece-value-${standing}`}
                        data-square={squareToUci(file, rank)}
                        style={{
                            left: `${((orientation === 'black' ? 8 - file : file) / 8) * 100}%`,
                            top: `${((orientation === 'black' ? rank : 9 - rank) / 9) * 100}%`,
                        }}
                    >
                        {text(value)}
                    </span>
                ))}
            </div>
            <ul className="sr-only" aria-label={t('panels.engine.values')}>
                {shown.map(({ file, rank, piece, value }) => (
                    <li key={`${file}-${rank}`}>
                        {t('panels.engine.valuesPiece', { piece: t(`ut.piece.${piece}` as MessageKey), square: squareToUci(file, rank), value: text(value) })}
                    </li>
                ))}
            </ul>
        </>
    );
}
