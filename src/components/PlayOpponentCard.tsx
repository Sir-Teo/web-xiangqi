import { AI_STRENGTH_LABELS, type AiStrength } from '../utils/aiOpponent';
import type { GameResult } from '../hooks/useXiangqi';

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

function resultLine(result: NonNullable<GameResult>, playerSide: 'red' | 'black'): string {
    if (result === 'draw') return 'Draw';
    const winner = result === 'red-wins' ? 'red' : 'black';
    return winner === playerSide ? 'You won' : 'Pikafish won';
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
    const status = gameResult
        ? resultLine(gameResult, playerSide)
        : aiToMove
            ? paused ? 'Pikafish is paused' : 'Pikafish is thinking…'
            : 'Your move';
    return (
        <section className="play-card" aria-label="Game against the computer" data-testid="play-opponent-card">
            <div className="play-card-row">
                <span className={`turn-dot turn-dot-${playerSide === 'red' ? 'black' : 'red'}`} aria-hidden="true" />
                <div className="play-card-player">
                    <strong>Pikafish</strong>
                    <span>{AI_STRENGTH_LABELS[aiStrength]} · plays {playerSide === 'red' ? 'Black' : 'Red'}</span>
                </div>
            </div>
            <div className="play-card-row">
                <span className={`turn-dot turn-dot-${playerSide}`} aria-hidden="true" />
                <div className="play-card-player">
                    <strong>You</strong>
                    <span>play {playerSide === 'red' ? 'Red' : 'Black'}</span>
                </div>
            </div>
            <p className={`play-card-status${gameResult ? ' play-card-status-over' : ''}`} role="status" aria-live="polite" data-testid="play-card-status">
                {status}
                {moveNumber > 0 ? <span className="play-card-move"> · move {moveNumber}</span> : null}
            </p>
            {gameResult ? (
                <button type="button" className="chip-btn chip-btn-primary play-card-review" onClick={onReview} data-testid="play-card-review">
                    Review this game
                </button>
            ) : (
                <p className="play-card-note">The graph, the opening book and the cloud book come back in Analysis.</p>
            )}
        </section>
    );
}
