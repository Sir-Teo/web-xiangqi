import { CLASSIC_ENDGAMES, type ClassicEndgame } from '../utils/classicEndgames';

export interface TrainPanelProps {
    dueCount: number;
    totalCount: number;
    /** When the next saved mistake comes due, if none is due now. */
    nextDueAt: number | null;
    now: number;
    onPractise: () => void;
    onPlayEndgame: (endgame: ClassicEndgame) => void;
}

function formatWait(ms: number): string {
    const minutes = Math.max(1, Math.round(ms / 60_000));
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 36) return `${hours} h`;
    return `${Math.round(hours / 24)} days`;
}

/**
 * The left column's third tab: practice, as opposed to analysis.
 *
 * Every competitor the December 2026 review looked at had puzzles and this app
 * had none. Two kinds live here, both checked by the engine rather than by
 * an editor: your own reviewed mistakes, brought back on a spaced schedule
 * (utils/mistakeQueue), and the classic endgames every player is taught,
 * played out against the engine (utils/classicEndgames).
 */
export function TrainPanel({ dueCount, totalCount, nextDueAt, now, onPractise, onPlayEndgame }: TrainPanelProps) {
    return (
        <div className="train-panel" data-testid="train-panel">
            <section className="train-section" aria-labelledby="train-mistakes-heading">
                <h3 id="train-mistakes-heading">Your mistakes</h3>
                {totalCount === 0 ? (
                    <p className="train-copy">
                        Review a game and its mistakes and blunders land here. Each comes back until you find the better move:
                        soon if you miss it, a day, then three, then a week later as you keep finding it.
                    </p>
                ) : (
                    <p className="train-copy" data-testid="train-due-summary">
                        <strong>{dueCount} due</strong> of {totalCount} saved
                        {dueCount === 0 && nextDueAt !== null ? <> · next in {formatWait(nextDueAt - now)}</> : null}
                    </p>
                )}
                <button
                    type="button"
                    className={`chip-btn${dueCount > 0 ? ' chip-btn-primary' : ''}`}
                    onClick={onPractise}
                    disabled={dueCount === 0}
                    data-testid="train-practise-btn"
                >
                    {dueCount > 0 ? `Practise ${dueCount}` : 'Nothing due'}
                </button>
            </section>
            <section className="train-section" aria-labelledby="train-endgames-heading">
                <h3 id="train-endgames-heading">Classic endgames</h3>
                <p className="train-copy">You play Red against the engine. Find the win in each one marked Win; in each Draw, find out why the extra piece is not enough.</p>
                <ul className="train-endgames">
                    {CLASSIC_ENDGAMES.map((endgame) => (
                        <li key={endgame.id} className="train-endgame">
                            <div className="train-endgame-copy">
                                <strong><span lang="zh-Hans">{endgame.chinese}</span> {endgame.name}</strong>
                                <span>{endgame.goal === 'win' ? 'Win' : 'Draw'} · {endgame.lesson}</span>
                            </div>
                            <button
                                type="button"
                                className="chip-btn"
                                onClick={() => onPlayEndgame(endgame)}
                                aria-label={`Play ${endgame.name}`}
                                data-testid={`train-endgame-${endgame.id}`}
                            >
                                Play
                            </button>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
