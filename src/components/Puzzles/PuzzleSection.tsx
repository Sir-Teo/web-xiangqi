import { useEffect, useId, useMemo, useState } from 'react';
import { dailyPuzzle, localDateKey, matchesFilter, mateLength, PUZZLE_FILTERS, type PuzzleFilter, type PuzzleSet } from '../../utils/puzzles';
import { dailyRecordFor, puzzleStats } from '../../utils/puzzleProgress';
import { choosePuzzle, loadPuzzleSet, PUZZLE_LEVELS, setPuzzleFilter, setPuzzleLevel, usePuzzleFilter, usePuzzleLevel, usePuzzleProgress, type PuzzleStart } from './puzzleStore';
import { PUZZLE_FILTER_KEYS, puzzleDailyText, puzzleStreakText, puzzleSummaryText } from './puzzleText';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/train';
import './Puzzles.css';

/**
 * The Train tab's puzzles: today's daily puzzle, the streak, and practice by theme. Loads the
 * set when it first renders.
 */
export function PuzzleSection({ now, onStart }: { now: number; onStart: (puzzle: PuzzleStart) => void }) {
    const { t, locale } = useI18n();
    const [set, setSet] = useState<PuzzleSet | null>(null);
    const [failed, setFailed] = useState(false);
    const progress = usePuzzleProgress();
    const filter = usePuzzleFilter();
    const level = usePuzzleLevel();
    const filterId = useId();
    useEffect(() => {
        let live = true;
        loadPuzzleSet().then((loaded) => { if (live) setSet(loaded); }, () => { if (live) setFailed(true); });
        return () => { live = false; };
    }, []);

    const today = localDateKey(new Date(now));
    const daily = useMemo(() => (set ? dailyPuzzle(set.puzzles, today) : null), [set, today]);
    const stats = puzzleStats(progress, today);
    const record = dailyRecordFor(progress, today);
    const dailyDone = Boolean(record?.solved && record.id === daily?.id);
    const dailyRevealed = Boolean(record?.revealed && record.id === daily?.id);

    const startNext = () => void choosePuzzle(filter).then((next) => { if (next) onStart(next); }, () => setFailed(true));
    const filterEmpty = set !== null && !set.puzzles.some((puzzle) => matchesFilter(puzzle, filter));

    return (
        <section className="train-section" aria-labelledby="train-puzzles-heading" data-testid="train-puzzles">
            <h3 id="train-puzzles-heading">{t('train.puzzle.heading')}</h3>
            <p className="train-copy">{t('train.puzzle.intro')}</p>
            {failed ? <p className="train-copy" role="alert">{t('train.puzzle.loadFailed')}</p>
                : !set ? <p className="train-copy" role="status">{t('train.puzzle.loading')}</p>
                : (
                    <>
                        {daily ? (
                            <div className="train-endgame train-puzzle-daily" data-testid="train-daily-puzzle" data-puzzle-id={daily.id} data-state={dailyDone ? 'solved' : dailyRevealed ? 'revealed' : 'open'}>
                                <div className="train-endgame-copy">
                                    <strong>{puzzleDailyText(today, t, locale)}</strong>
                                    <span>{puzzleSummaryText(daily.side, mateLength(daily), daily.rating, t)}</span>
                                    <span>{t(dailyDone ? 'train.puzzle.dailySolved' : dailyRevealed ? 'train.puzzle.dailyRevealed' : 'train.puzzle.dailyPending')}</span>
                                </div>
                                <button
                                    type="button"
                                    className={`chip-btn${dailyDone || dailyRevealed ? '' : ' chip-btn-primary'}`}
                                    onClick={() => onStart({ ...daily, daily: today })}
                                    data-testid="train-daily-btn"
                                >
                                    {t(dailyDone || dailyRevealed ? 'train.puzzle.playAgain' : 'train.puzzle.solve')}
                                </button>
                            </div>
                        ) : null}
                        <p className="train-copy" data-testid="train-puzzle-stats">
                            <strong>{puzzleStreakText(stats.streak, t)}</strong>
                            {stats.bestStreak > 0 ? t('train.puzzle.bestStreak', { count: stats.bestStreak }) : null}
                            {' · '}{t('train.puzzle.stats', { solved: stats.solved, total: set.puzzles.length, clean: stats.clean })}
                        </p>
                        <div className="train-puzzle-level" role="group" aria-label={t('train.puzzle.level')}>
                            {PUZZLE_LEVELS.map((name) => (
                                <button key={name} type="button" className={`chip-btn${level === name ? ' chip-btn-active' : ''}`} aria-pressed={level === name}
                                    onClick={() => setPuzzleLevel(name)} data-testid={`train-puzzle-level-${name}`}>{t(`train.puzzle.level.${name}`)}</button>
                            ))}
                        </div>
                        <div className="train-puzzle-practice">
                            <label htmlFor={filterId}>{t('train.puzzle.theme')}</label>
                            <select
                                id={filterId}
                                className="app-select"
                                value={filter}
                                onChange={(event) => setPuzzleFilter(event.target.value as PuzzleFilter)}
                                data-testid="train-puzzle-filter"
                            >
                                {PUZZLE_FILTERS.map((name) => <option key={name} value={name}>{t(PUZZLE_FILTER_KEYS[name])}</option>)}
                            </select>
                            <button type="button" className="chip-btn" onClick={startNext} disabled={filterEmpty} data-testid="train-next-puzzle-btn">
                                {t('train.puzzle.next')}
                            </button>
                        </div>
                        {filterEmpty ? <p className="train-copy">{t('train.puzzle.noneLeft')}</p> : null}
                    </>
                )}
        </section>
    );
}
