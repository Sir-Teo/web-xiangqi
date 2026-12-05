import type { AiStrength } from '../utils/aiOpponent';
import type { GameResult } from '../hooks/useXiangqi';
import type { Translate } from '../i18n/core';
import { useI18n } from '../i18n/react';

export interface PlayOpponentCardProps {
    /** The side the person is playing. */
    playerSide: 'red' | 'black';
    aiStrength: AiStrength;
    /** True while it is the computer's move. */
    aiToMove: boolean;
    paused: boolean;
    gameResult: GameResult;
    /** Full moves played so far, as a person counts them. */
    moveNumber: number;
    onReview: () => void;
}

function resultLine(result: NonNullable<GameResult>, playerSide: 'red' | 'black', t: Translate): string {
    if (result === 'draw') return t('play.draw');
    const winner = result === 'red-wins' ? 'red' : 'black';
    return winner === playerSide ? t('play.youWon') : t('play.engineWon');
}

/**
 * The left column during a game against the computer.
 *
 * Play mode kept the evaluation graph, the opening book and the cloud book in
 * that column: in a game, every one of them is a hint nobody asked for, and
 * there was nothing saying who you were playing or whose move it was. This
 * says that, and once the game is over it is where the game goes next --
 * into a review, which is what turns a lost game into something learned.
 */
export function PlayOpponentCard({ playerSide, aiStrength, aiToMove, paused, gameResult, moveNumber, onReview }: PlayOpponentCardProps) {
    const { t } = useI18n();
    const engineSide = t(playerSide === 'red' ? 'sideShort.black' : 'sideShort.red');
    const yourSide = t(playerSide === 'red' ? 'sideShort.red' : 'sideShort.black');
    const status = gameResult
        ? resultLine(gameResult, playerSide, t)
        : aiToMove
            ? paused ? t('play.paused') : t('play.thinking')
            : t('play.yourMove');
    return (
        <section className="play-card" aria-label={t('play.cardLabel')} data-testid="play-opponent-card">
            <div className="play-card-row">
                <span className={`turn-dot turn-dot-${playerSide === 'red' ? 'black' : 'red'}`} aria-hidden="true" />
                <div className="play-card-player">
                    <strong>{t('play.engineName')}</strong>
                    <span>{t('play.engineSide', { level: t(`ai.level.${aiStrength}`), side: engineSide })}</span>
                </div>
            </div>
            <div className="play-card-row">
                <span className={`turn-dot turn-dot-${playerSide}`} aria-hidden="true" />
                <div className="play-card-player">
                    <strong>{t('play.you')}</strong>
                    <span>{t('play.yourSide', { side: yourSide })}</span>
                </div>
            </div>
            <p className={`play-card-status${gameResult ? ' play-card-status-over' : ''}`} role="status" aria-live="polite" data-testid="play-card-status">
                {status}
                {moveNumber > 0 ? <span className="play-card-move"> · {t('play.moveNumber', { n: moveNumber })}</span> : null}
            </p>
            {gameResult ? (
                <button type="button" className="chip-btn chip-btn-primary play-card-review" onClick={onReview} data-testid="play-card-review">
                    {t('play.review')}
                </button>
            ) : (
                <p className="play-card-note">{t('play.note')}</p>
            )}
        </section>
    );
}
