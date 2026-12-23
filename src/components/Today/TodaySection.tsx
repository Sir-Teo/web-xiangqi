import { useEffect, useState } from 'react';
import { dailyRecordFor } from '../../utils/puzzleProgress';
import { dailyPuzzle, localDateKey } from '../../utils/puzzles';
import { dueRepertoire } from '../../utils/repertoire';
import { nextTodayStep } from '../../utils/today';
import { useRepertoire } from '../Openings/repertoireStore';
import { loadPuzzleSet, usePuzzleProgress } from '../Puzzles/puzzleStore';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/train';
import './Today.css';

/** One button for today's practice (`utils/today`), and what it holds. */
export function TodaySection({ now, dueMistakes, savedMistakes, onStart }: { now: number; dueMistakes: number; savedMistakes: number; onStart: () => void }) {
    const { t } = useI18n();
    const { cards } = useRepertoire();
    const progress = usePuzzleProgress();
    const today = localDateKey(new Date(now));
    const [daily, setDaily] = useState<string | null>(null);
    useEffect(() => {
        let live = true;
        loadPuzzleSet().then(({ puzzles }) => { if (live) setDaily(dailyPuzzle(puzzles, today)?.id ?? null); }, () => undefined);
        return () => { live = false; };
    }, [today]);
    const openings = dueRepertoire(cards, cards.reduce((latest, card) => Math.max(latest, card.addedAt), now)).length;
    const record = dailyRecordFor(progress, today);
    const dailyDone = Boolean(record && record.id === daily && (record.solved || record.revealed));
    const step = nextTodayStep({ mistakes: dueMistakes, openings, dailyDone });
    const due = (count: number) => count > 0 ? t('train.dueCount', { count }) : t('train.nothingDue');
    const rows = [
        savedMistakes > 0 ? { id: 'mistakes', name: t('train.mistakes'), state: due(dueMistakes), done: dueMistakes === 0 } : null,
        cards.length > 0 ? { id: 'openings', name: t('train.opening.heading'), state: due(openings), done: openings === 0 } : null,
        { id: 'puzzle', name: t('train.today.puzzle'), state: t(!dailyDone ? 'train.today.waiting' : record?.solved ? 'train.today.done' : 'train.today.shown'), done: dailyDone && Boolean(record?.solved) },
    ];
    return (
        <section className="train-section train-today" aria-labelledby="train-today-heading" data-testid="train-today">
            <h3 id="train-today-heading">{t('train.today.heading')}</h3>
            <ul>
                {rows.map((row) => row ? (
                    <li key={row.id} data-done={row.done || undefined} data-testid={`train-today-${row.id}`}><span>{row.name}</span> <strong>{row.state}</strong></li>
                ) : null)}
            </ul>
            <button type="button" className={`chip-btn${step ? ' chip-btn-primary' : ''}`} disabled={!step} onClick={() => onStart()} data-testid="train-today-btn">
                {t(step ? 'train.today.start' : 'train.today.finished')}
            </button>
        </section>
    );
}
