import { CLASSIC_ENDGAMES, type ClassicEndgame, type EndgameLevel } from '../utils/classicEndgames';
import type { MistakeCard } from '../utils/mistakeQueue';
import { TodaySection } from './Today/TodaySection';
import { PatternsSection } from './Patterns/PatternsSection';
import type { Translate } from '../i18n/core';
import { useI18n } from '../i18n/react';
import { PuzzleSection } from './Puzzles/PuzzleSection';
import type { PuzzleStart } from './Puzzles/puzzleStore';
import { OpeningSection, type OpeningSectionProps } from './Openings/OpeningSection';
import '../i18n/messages/en/train';

export interface TrainPanelProps {
    dueCount: number;
    mistakeCards: readonly MistakeCard[];
    /** When the next saved mistake comes due, if none is due now. */
    nextDueAt: number | null;
    now: number;
    /** The last change to the saved mistakes could not be saved. */
    saveFailed?: boolean;
    /** Asks the mistakes due, or the ones named. */
    onPractise: (cardIds?: readonly string[]) => void;
    onPlayEndgame: (endgame: ClassicEndgame) => void;
    /** Opens a puzzle on the board (components/Puzzles/PuzzleRunner). */
    onStartPuzzle?: (puzzle: PuzzleStart) => void;
    /** Asks what is due today, one thing after another (utils/today). */
    onStartToday?: () => void;
    /** The repertoire (components/Openings); absent where there is no board to play it on. */
    openings?: Omit<OpeningSectionProps, 'now'>;
}

const LEVEL_HEADINGS = { basic: 'train.endgames.basic', single: 'train.endgames.single', combined: 'train.endgames.combined' } as const satisfies Record<EndgameLevel, string>;

function formatWait(ms: number, t: Translate): string {
    const minutes = Math.max(1, Math.round(ms / 60_000));
    if (minutes < 60) return t('time.minutes', { n: minutes });
    const hours = Math.round(minutes / 60);
    if (hours < 36) return t('time.hours', { n: hours });
    return t('time.days', { n: Math.round(hours / 24) });
}

/**
 * Practice tab: puzzles and the daily puzzle (utils/puzzles), reviewed mistakes on a spaced
 * schedule (utils/mistakeQueue), the opening repertoire (utils/repertoire) and classic endgames against the engine (utils/classicEndgames).
 */
export function TrainPanel({ dueCount, mistakeCards, nextDueAt, now, saveFailed = false, onPractise, onPlayEndgame, onStartPuzzle, onStartToday, openings }: TrainPanelProps) {
    const { t, locale, endgame: endgameText } = useI18n();
    const totalCount = mistakeCards.length;
    const chinese = locale === 'zh-Hans' || locale === 'zh-Hant';
    return (
        <div className="train-panel" data-testid="train-panel">
            {onStartToday ? <TodaySection now={now} dueMistakes={dueCount} savedMistakes={totalCount} onStart={onStartToday} /> : null}
            {onStartPuzzle ? <PuzzleSection now={now} onStart={onStartPuzzle} /> : null}
            <section className="train-section" aria-labelledby="train-mistakes-heading">
                <h3 id="train-mistakes-heading">{t('train.mistakes')}</h3>
                {saveFailed ? <p className="train-copy train-save-error" role="alert">{t('train.saveFailed')}</p> : null}
                {totalCount === 0 ? (
                    <p className="train-copy">{t('train.empty')}</p>
                ) : (
                    <p className="train-copy" data-testid="train-due-summary">
                        <strong>{t('train.dueCount', { count: dueCount })}</strong> {t('train.ofSaved', { total: totalCount })}
                        {dueCount === 0 && nextDueAt !== null ? <> · {t('train.nextIn', { wait: formatWait(nextDueAt - now, t) })}</> : null}
                    </p>
                )}
                <button
                    type="button"
                    className={`chip-btn${dueCount > 0 ? ' chip-btn-primary' : ''}`}
                    onClick={() => onPractise()}
                    disabled={dueCount === 0}
                    data-testid="train-practise-btn"
                >
                    {dueCount > 0 ? t('train.practise', { count: dueCount }) : t('train.nothingDue')}
                </button>
            </section>
            {openings ? <OpeningSection now={now} {...openings} /> : null}
            {openings && onStartPuzzle ? <PatternsSection savedGames={openings.savedGames} mistakeCards={mistakeCards} onPractise={onPractise} onStartPuzzle={onStartPuzzle} /> : null}
            <section className="train-section" aria-labelledby="train-endgames-heading">
                <h3 id="train-endgames-heading">{t('train.endgames')}</h3>
                <p className="train-copy">{t('train.endgamesIntro')}</p>
                <ul className="train-endgames">
                    {CLASSIC_ENDGAMES.map((endgame, i) => {
                        const text = endgameText(endgame.id);
                        const name = text?.name ?? endgame.name;
                        const { level } = endgame;
                        return [level !== CLASSIC_ENDGAMES[i - 1]?.level && <li key={level}><h4 className="train-endgames-level">{t(LEVEL_HEADINGS[level])}</h4></li>, (
                            <li key={endgame.id} className="train-endgame">
                                <div className="train-endgame-copy">
                                    {/* Chinese shows the traditional name alone; elsewhere it sits beside the translation. */}
                                    <strong>
                                        {chinese ? name : <><span lang="zh-Hans">{endgame.chinese}</span> {name}</>}
                                    </strong>
                                    <span>{endgame.goal === 'win' ? t('train.win') : t('train.draw')} · {text?.lesson ?? endgame.lesson}</span>
                                </div>
                                <button
                                    type="button"
                                    className="chip-btn"
                                    onClick={() => onPlayEndgame(endgame)}
                                    aria-label={t('train.playLabel', { name })}
                                    data-testid={`train-endgame-${endgame.id}`}
                                >
                                    {t('train.play')}
                                </button>
                            </li>
                        )];
                    })}
                </ul>
            </section>
        </div>
    );
}
