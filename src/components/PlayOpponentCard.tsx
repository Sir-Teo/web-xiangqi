import type { AiStrength } from '../utils/aiOpponent';
import type { GameResult } from '../hooks/useXiangqi';
import type { Translate } from '../i18n/core';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/panels';

export interface PlayOpponentCardProps {
    playerSide: 'red' | 'black';
    aiStrength: AiStrength;
    /** The level imitates a person's play. */
    playsHuman: boolean;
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
 * Left column during a game against the computer: who is playing, whose move, and after
 * the game a way into review. No eval or book hints.
 */
export function PlayOpponentCard({ playerSide, aiStrength, playsHuman, aiToMove, paused, gameResult, moveNumber, onReview }: PlayOpponentCardProps) {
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
                    <span>{t(playsHuman ? 'play.humanSide' : 'play.engineSide', { level: t(`ai.level.${aiStrength}`), side: engineSide })}</span>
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
