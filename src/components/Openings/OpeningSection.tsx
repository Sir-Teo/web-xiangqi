import { useId, useMemo, useState } from 'react';
import type { SavedGame } from '../../utils/savedGameFormat';
import type { PlayedSide } from '../../utils/playerSide';
import { readPlayerNames } from '../../utils/playerSide';
import { matchOpening, openingName } from '../../utils/openings';
import { readStoredPreferences } from '../../utils/preferences';
import { positionAfter } from '../../utils/puzzles';
import {
    addToRepertoire, dueRepertoire, lineAsNodes, MAX_REPERTOIRE_CARDS, nextRepertoireExercise, removeRepertoireLine, repertoireLines, repertoireReport,
    savedGameNodes, type RepertoireSide,
} from '../../utils/repertoire';
import { formatMoveInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { START_POSITION_FEN } from '../../utils/xiangqi';
import { getRepertoire, openingStart, updateRepertoire, useRepertoire, type OpeningStart } from './repertoireStore';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/train';
import '../Puzzles/Puzzles.css';
import './Openings.css';

const SIDES: readonly RepertoireSide[] = ['red', 'black'];
/** The latest games offered as a source; the library finds older ones for the board. */
const MAX_SOURCES = 60;

export interface OpeningSectionProps {
    now: number;
    savedGames: readonly SavedGame[];
    /** The line on the board from the usual starting position, if that is what it shows. */
    boardMoves: readonly string[] | null;
    playedSide: PlayedSide | null;
    onStart: (opening: OpeningStart) => void;
}

/** The Train tab's openings: the reader's repertoire, what is due, and where their games left it. */
export function OpeningSection({ now, savedGames, boardMoves, playedSide, onStart }: OpeningSectionProps) {
    const { t, locale } = useI18n();
    const { cards, saveFailed } = useRepertoire();
    const [source, setSource] = useState('board');
    const [chosenSide, setChosenSide] = useState<RepertoireSide | null>(null);
    const [message, setMessage] = useState('');
    const sourceId = useId();
    const side = chosenSide ?? (playedSide === 'black' ? 'black' : 'red');
    // `now` ticks once a minute; a move just added is due already.
    const due = dueRepertoire(cards, cards.reduce((latest, card) => Math.max(latest, card.addedAt), now)).length;
    const sources = useMemo(() => [...savedGames].sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SOURCES)
        .filter((game) => (savedGameNodes(game)?.length ?? 0) > 0), [savedGames]);
    const report = useMemo(() => repertoireReport(cards, savedGames, readPlayerNames()), [cards, savedGames]);
    const style: XiangqiNotationStyle = readStoredPreferences().notationStyle ?? (locale.startsWith('zh') ? 'chinese' : 'wxf');
    const moveText = (path: readonly string[], move: string) => {
        const before = positionAfter(START_POSITION_FEN, path);
        return before ? formatMoveInStyle(before.board, move, style) : move;
    };
    const lineName = (moves: readonly string[]) => {
        const opening = matchOpening([...moves]);
        return opening ? openingName(opening, t) : t('train.opening.unnamed');
    };
    const gameName = (game: Pick<SavedGame, 'label' | 'opening' | 'savedAt'>) => game.label || game.opening
        || new Date(game.savedAt).toLocaleDateString(locale === 'en' ? undefined : locale, { day: 'numeric', month: 'short', year: 'numeric' });

    const boardCount = boardMoves?.length ?? 0;
    const chosen = sources.some((game) => game.id === source) ? source : 'board';
    const nodes = chosen === 'board' ? (boardMoves ? lineAsNodes(boardMoves) : []) : savedGameNodes(sources.find((game) => game.id === chosen)!) ?? [];
    const add = () => {
        const result = addToRepertoire(getRepertoire(), side, nodes, Date.now());
        if (result.added + result.replaced === 0) {
            setMessage(result.full ? t('train.opening.full', { max: MAX_REPERTOIRE_CARDS }) : t('train.opening.nothingNew'));
            return;
        }
        if (!updateRepertoire(() => result.cards)) { setMessage(''); return; }
        setMessage([
            t(result.added === 1 ? 'train.opening.addedOne' : 'train.opening.addedMany', { count: result.added }),
            result.replaced ? t(result.replaced === 1 ? 'train.opening.replacedOne' : 'train.opening.replacedMany', { count: result.replaced }) : '',
            result.full ? t('train.opening.full', { max: MAX_REPERTOIRE_CARDS }) : '',
        ].filter(Boolean).join(' '));
    };
    const practise = (onlyId?: string) => {
        const exercise = nextRepertoireExercise(getRepertoire(), Date.now(), onlyId);
        if (exercise) onStart(openingStart(exercise));
    };

    return (
        <section className="train-section" aria-labelledby="train-openings-heading" data-testid="train-openings">
            <h3 id="train-openings-heading">{t('train.opening.heading')}</h3>
            {saveFailed ? <p className="train-copy train-save-error" role="alert">{t('train.opening.saveFailed')}</p> : null}
            {cards.length === 0 ? <p className="train-copy">{t('train.opening.empty')}</p> : (
                <>
                    <p className="train-copy" data-testid="train-opening-summary">
                        <strong>{t('train.dueCount', { count: due })}</strong> {t('train.opening.ofMoves', { total: cards.length })}
                    </p>
                    <button type="button" className={`chip-btn${due > 0 ? ' chip-btn-primary' : ''}`} disabled={due === 0} onClick={() => practise()} data-testid="train-opening-btn">
                        {due > 0 ? t('train.practise', { count: due }) : t('train.nothingDue')}
                    </button>
                </>
            )}
            <div className="train-opening-add">
                <label htmlFor={sourceId}>{t('train.opening.addFrom')}</label>
                <select id={sourceId} className="app-select" value={chosen} onChange={(event) => { setSource(event.target.value); setMessage(''); }} data-testid="train-opening-source">
                    <option value="board">{t('train.opening.fromBoard', { count: boardCount })}</option>
                    {sources.map((game) => <option key={game.id} value={game.id}>{gameName(game)}</option>)}
                </select>
                <div className="train-opening-sides" role="group" aria-label={t('train.opening.side')}>
                    {SIDES.map((name) => (
                        <button key={name} type="button" className={`chip-btn${side === name ? ' chip-btn-active' : ''}`} aria-pressed={side === name}
                            onClick={() => { setChosenSide(name); setMessage(''); }} data-testid={`train-opening-side-${name}`}>{t(`side.${name}`)}</button>
                    ))}
                </div>
                <button type="button" className="chip-btn" onClick={add} disabled={nodes.length === 0} data-testid="train-opening-add-btn">{t('train.opening.add')}</button>
            </div>
            <p className="train-copy" role="status" data-testid="train-opening-message">{message}</p>
            {SIDES.map((name) => {
                const lines = repertoireLines(cards, name);
                if (lines.length === 0) return null;
                return (
                    <details key={name} className="train-opening-lines">
                        <summary>{t(lines.length === 1 ? 'train.opening.linesOne' : 'train.opening.linesMany', { side: t(`side.${name}`), count: lines.length })}</summary>
                        <ul>
                            {lines.map((line) => (
                                <li key={line.moves.join()}>
                                    <span>{lineName(line.moves)} <small>{line.moves.slice(0, 10).map((move, ply) => moveText(line.moves.slice(0, ply), move)).join(' ')}{line.moves.length > 10 ? ' …' : ''}</small></span>
                                    <button type="button" className="chip-btn" onClick={() => updateRepertoire((all) => removeRepertoireLine(all, line))}
                                        aria-label={t('train.opening.removeLabel', { name: lineName(line.moves) })} data-testid="train-opening-remove">{t('drill.remove')}</button>
                                </li>
                            ))}
                        </ul>
                    </details>
                );
            })}
            {report.departures.length + report.uncovered.length > 0 ? (
                <div className="train-opening-report" data-testid="train-opening-report">
                    <h4>{t('train.opening.leftHeading')}</h4>
                    <ul>
                        {report.departures.slice(0, 5).map((left) => (
                            <li key={left.game.id} data-testid="train-opening-departure">
                                <span>{t('train.opening.left', {
                                    game: gameName(left.game), number: Math.floor(left.ply / 2) + 1,
                                    played: moveText(left.card.path, left.played), move: moveText(left.card.path, left.card.move),
                                })}</span>
                                <button type="button" className="chip-btn" onClick={() => practise(left.card.id)}
                                    aria-label={t('train.opening.practiseLeft', { game: gameName(left.game) })}>{t('train.opening.practiseMove')}</button>
                            </li>
                        ))}
                        {report.uncovered.slice(0, 3).map((reply) => (
                            <li key={`${reply.side}${reply.path.join()}`} data-testid="train-opening-uncovered">
                                <span>{t(reply.games === 1 ? 'train.opening.uncoveredOne' : 'train.opening.uncoveredMany', {
                                    number: Math.ceil(reply.path.length / 2), move: moveText(reply.path.slice(0, -1), reply.path[reply.path.length - 1]), count: reply.games,
                                })}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </section>
    );
}
