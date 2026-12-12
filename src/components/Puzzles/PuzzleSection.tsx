import { useEffect, useId, useMemo, useState } from 'react';
import { dailyPuzzle, localDateKey, matchesFilter, mateLength, nextPuzzle, PUZZLE_FILTERS, type PuzzleFilter, type PuzzleSet } from '../../utils/puzzles';
import { dailyRecordFor, puzzleStats } from '../../utils/puzzleProgress';
import { loadPuzzleSet, setPuzzleFilter, usePuzzleFilter, usePuzzleProgress, type PuzzleStart } from './puzzleStore';
import { PUZZLE_TEXT as T } from './puzzleText';
import './Puzzles.css';

/**
 * The Train tab's puzzles: today's daily puzzle, the streak, and practice by theme. Loads the
 * set when it first renders.
 */
export function PuzzleSection({ now, onStart }: { now: number; onStart: (puzzle: PuzzleStart) => void }) {
    const [set, setSet] = useState<PuzzleSet | null>(null);
    const [failed, setFailed] = useState(false);
    const progress = usePuzzleProgress();
    const filter = usePuzzleFilter();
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

    const startNext = () => {
        if (!set) return;
        const solved = new Set(progress.results.filter((result) => result.solved).map((result) => result.id));
        const next = nextPuzzle(set.puzzles, { solved, filter, level: stats.level ?? 1200, seed: Date.now() % 1_000_003 });
        if (next) onStart(next);
    };
    const filterEmpty = set !== null && !set.puzzles.some((puzzle) => matchesFilter(puzzle, filter));

    return (
        <section className="train-section" aria-labelledby="train-puzzles-heading" data-testid="train-puzzles">
            <h3 id="train-puzzles-heading">{T.heading}</h3>
            <p className="train-copy">{T.intro}</p>
            {failed ? <p className="train-copy" role="alert">{T.loadFailed}</p>
                : !set ? <p className="train-copy" role="status">{T.loading}</p>
                : (
                    <>
                        {daily ? (
                            <div className="train-endgame train-puzzle-daily" data-testid="train-daily-puzzle" data-puzzle-id={daily.id} data-state={dailyDone ? 'solved' : dailyRevealed ? 'revealed' : 'open'}>
                                <div className="train-endgame-copy">
                                    <strong>{T.dailyHeading(today)}</strong>
                                    <span>{T.summary(daily.side, mateLength(daily), daily.rating)}</span>
                                    <span>{dailyDone ? T.dailySolved : dailyRevealed ? T.dailyRevealed : T.dailyPending}</span>
                                </div>
                                <button
                                    type="button"
                                    className={`chip-btn${dailyDone || dailyRevealed ? '' : ' chip-btn-primary'}`}
                                    onClick={() => onStart({ ...daily, daily: today })}
                                    data-testid="train-daily-btn"
                                >
                                    {dailyDone || dailyRevealed ? T.replayDaily : T.solveDaily}
                                </button>
                            </div>
                        ) : null}
                        <p className="train-copy" data-testid="train-puzzle-stats">
                            <strong>{T.streak(stats.streak)}</strong>
                            {stats.bestStreak > 0 ? <> ({T.bestStreak(stats.bestStreak)})</> : null}
                            {' · '}{T.stats(stats.solved, set.puzzles.length, stats.clean)}
                        </p>
                        <div className="train-puzzle-practice">
                            <label htmlFor={filterId}>{T.practiceLabel}</label>
                            <select
                                id={filterId}
                                className="app-select"
                                value={filter}
                                onChange={(event) => setPuzzleFilter(event.target.value as PuzzleFilter)}
                                data-testid="train-puzzle-filter"
                            >
                                {PUZZLE_FILTERS.map((name) => <option key={name} value={name}>{T.filters[name]}</option>)}
                            </select>
                            <button type="button" className="chip-btn" onClick={startNext} disabled={filterEmpty} data-testid="train-next-puzzle-btn">
                                {T.nextPuzzle}
                            </button>
                        </div>
                        {filterEmpty ? <p className="train-copy">{T.noneLeft}</p> : null}
                    </>
                )}
        </section>
    );
}
