import { useMemo } from 'react';
import type { GamePhase } from '../../utils/gamePhase';
import type { MistakeCard } from '../../utils/mistakeQueue';
import { openingName } from '../../utils/openings';
import { findPatterns, type AccuracyGroup } from '../../utils/patterns';
import { readPlayerNames } from '../../utils/playerSide';
import type { PuzzleFilter } from '../../utils/puzzles';
import type { ReviewWhyId } from '../../utils/reviewWhyIds';
import type { SavedGame } from '../../utils/savedGameFormat';
import { choosePuzzle, type PuzzleStart } from '../Puzzles/puzzleStore';
import type { MessageKey } from '../../i18n/core';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/review';
import '../../i18n/messages/en/train';
import './Patterns.css';

const PHASES: readonly GamePhase[] = ['opening', 'middleGame', 'endgame'];
const KIND_KEYS: Record<ReviewWhyId, MessageKey> = {
    'misses-mate': 'train.pattern.missesMate', 'allows-mate': 'train.pattern.allowsMate', 'loses-piece': 'train.pattern.losesPiece',
    'drops-standing': 'train.pattern.dropsStanding', 'gives-up-chances': 'train.pattern.givesUpChances',
};
/** Puzzles for a kind of mistake whose own cards have left the queue. */
const KIND_THEMES: Record<ReviewWhyId, PuzzleFilter> = {
    'misses-mate': 'longerMate', 'allows-mate': 'longerMate', 'loses-piece': 'winMaterial', 'drops-standing': 'winMaterial', 'gives-up-chances': 'all',
};

/** The Train tab's patterns: the reader's accuracy by side, phase and opening, and how they go wrong, each with practice. */
export function PatternsSection({ savedGames, mistakeCards, onPractise, onStartPuzzle }: {
    savedGames: readonly SavedGame[];
    mistakeCards: readonly MistakeCard[];
    onPractise: (cardIds: readonly string[]) => void;
    onStartPuzzle: (puzzle: PuzzleStart) => void;
}) {
    const { t } = useI18n();
    const patterns = useMemo(() => findPatterns(savedGames, readPlayerNames()), [savedGames]);
    const queued = useMemo(() => new Set(mistakeCards.map((card) => card.id)), [mistakeCards]);
    const puzzle = (theme: PuzzleFilter) => void choosePuzzle(theme).then((next) => { if (next) onStartPuzzle(next); }, () => undefined);
    const games = (count: number) => t(count === 1 ? 'train.pattern.gamesOne' : 'train.pattern.gamesMany', { count });
    const row = (key: string, name: string, group: AccuracyGroup, note: string, action?: React.ReactNode) => (
        <li key={key} data-testid={`train-pattern-${key}`}>
            <span className="train-pattern-name">{name} <small>{note}</small></span>
            <span className="train-pattern-meter" aria-hidden="true"><i style={{ width: `${group.accuracy}%` }} /></span>
            <strong>{group.accuracy}%</strong>
            {action}
        </li>
    );
    const { overall, sides, phases, weakestPhase } = patterns;
    return (
        <section className="train-section" aria-labelledby="train-patterns-heading" data-testid="train-patterns">
            <h3 id="train-patterns-heading">{t('train.pattern.heading')}</h3>
            {!overall ? <p className="train-copy">{t('train.pattern.empty')}</p> : (
                <>
                    <p className="train-copy" data-testid="train-pattern-summary">
                        {t('train.pattern.summary', { games: games(patterns.games), accuracy: overall.accuracy })}
                    </p>
                    <ul className="train-patterns">
                        {(['red', 'black'] as const).map((side) => sides[side] ? row(side, t(`side.${side}`), sides[side], games(sides[side].games)) : null)}
                    </ul>
                    <h4>{t('review.byPhase')}</h4>
                    <ul className="train-patterns">
                        {PHASES.map((phase) => phases[phase] ? row(phase, t(`review.phase.${phase}`), phases[phase],
                            phase === weakestPhase ? t('train.pattern.weakest') : '',
                            phase === weakestPhase && phase !== 'opening' ? (
                                <button type="button" className="chip-btn" onClick={() => puzzle(phase === 'endgame' ? 'endgame' : 'winMaterial')} data-testid="train-pattern-phase-btn">{t('train.pattern.puzzle')}</button>
                            ) : undefined) : null)}
                    </ul>
                    {patterns.openings.length ? (
                        <>
                            <h4>{t('train.pattern.byOpening')}</h4>
                            <ul className="train-patterns">
                                {patterns.openings.slice(0, 5).map((opening) => row(opening.name, openingName(opening.name, t), opening,
                                    t('train.pattern.score', { games: games(opening.games), wins: opening.wins, draws: opening.draws, losses: opening.losses })))}
                            </ul>
                        </>
                    ) : null}
                    {patterns.mistakes.length ? (
                        <>
                            <h4>{t('train.pattern.byMistake')}</h4>
                            <ul className="train-patterns">
                                {patterns.mistakes.map(({ kind, count, cardIds }) => {
                                    const cards = cardIds.filter((id) => queued.has(id));
                                    const name = t(KIND_KEYS[kind]);
                                    return (
                                        <li key={kind} data-testid={`train-pattern-${kind}`}>
                                            <span className="train-pattern-name">{name}</span>
                                            <strong>{count}</strong>
                                            <button type="button" className="chip-btn" onClick={() => cards.length ? onPractise(cards) : puzzle(KIND_THEMES[kind])}
                                                aria-label={t('train.pattern.practiseLabel', { name })}>
                                                {cards.length ? t('train.opening.practiseMove') : t('train.pattern.puzzle')}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </>
                    ) : null}
                </>
            )}
            {patterns.unknownSide > 0 ? (
                <p className="train-copy" data-testid="train-pattern-unknown">
                    {t(patterns.unknownSide === 1 ? 'train.pattern.unknownOne' : 'train.pattern.unknownMany', { count: patterns.unknownSide })}
                </p>
            ) : null}
        </section>
    );
}
