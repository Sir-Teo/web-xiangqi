import { useEffect, useMemo, useRef, useState } from 'react';
import type { MoveTreeNode } from '../../hooks/useXiangqi';
import { linePath, samePosition } from '../../utils/exerciseLine';
import { matchOpening, openingName } from '../../utils/openings';
import { readStoredPreferences } from '../../utils/preferences';
import { positionAfter } from '../../utils/puzzles';
import { gradeRepertoireCard, nextRepertoireExercise } from '../../utils/repertoire';
import { formatMoveInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { getRepertoire, openingStart, updateRepertoire, type OpeningStart } from './repertoireStore';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/train';

export interface OpeningRunnerProps {
    opening: OpeningStart;
    rootFen: string;
    currentNodeId: string;
    treeNodes: Record<string, MoveTreeNode>;
    onPlay: (parentNodeId: string, uci: string) => boolean;
    onJump: (nodeId: string) => void;
    onStart: (opening: OpeningStart) => void;
    onClose: () => void;
    /** Whether every move has been asked. Until then the app hides engine and book help. */
    onAnswered: (answered: boolean) => void;
    onReplaced: () => void;
}

interface Session {
    opening: OpeningStart;
    /** The plies answered, and whether at the first try. */
    answers: Record<number, boolean>;
    /** The last wrong move at a ply, still to be put right. */
    wrong: { ply: number; text: string } | null;
    shown: number | null;
    unplayable: boolean;
}
const fresh = (opening: OpeningStart): Session => ({ opening, answers: {}, wrong: null, shown: null, unplayable: false });

/**
 * A repertoire line on the board, from the starting position: plays up to the first move due and
 * the opponent's replies, asks for the reader's own moves, and grades each on its first answer.
 */
export function OpeningRunner({ opening, rootFen, currentNodeId, treeNodes, onPlay, onJump, onStart, onClose, onAnswered, onReplaced }: OpeningRunnerProps) {
    const { t, locale } = useI18n();
    const [session, setSession] = useState(() => fresh(opening));
    const current = session.opening === opening ? session : fresh(opening);
    if (session.opening !== opening) setSession(current);
    const judged = useRef(new Set<string>());
    const graded = useRef(new Set<string>());
    useEffect(() => { judged.current = new Set(); graded.current = new Set(); }, [opening]);
    const onTrack = samePosition(rootFen, opening.fen);
    const { ids, moves, rootId } = useMemo(() => linePath(treeNodes, currentNodeId), [treeNodes, currentNodeId]);
    let step = 0;
    while (step < moves.length && step < opening.moves.length && moves[step] === opening.moves[step]) step += 1;
    const own = (ply: number) => (ply % 2 === 0) === (opening.side === 'red');
    const onLine = step === moves.length;
    const done = onLine && step >= opening.moves.length;
    const asking = !done && step >= opening.from && own(step);
    const wrong = !onLine && step === moves.length - 1 && asking;
    const style: XiangqiNotationStyle = readStoredPreferences().notationStyle ?? (locale.startsWith('zh') ? 'chinese' : 'wxf');
    const moveText = (ply: number, move: string) => {
        const before = positionAfter(opening.fen, opening.moves.slice(0, ply));
        return before ? formatMoveInStyle(before.board, move, style) : move;
    };

    useEffect(() => {
        if (!onTrack) onReplaced();
    }, [onReplaced, onTrack]);

    const answered = done || current.unplayable;
    useEffect(() => onAnswered(answered), [answered, onAnswered, opening]);

    /** Only the first answer to a move counts. */
    const answer = (ply: number, found: boolean) => {
        const id = opening.cards[ply];
        if (id && !graded.current.has(id)) {
            graded.current.add(id);
            updateRepertoire((cards) => gradeRepertoireCard(cards, id, found, Date.now()));
        }
        setSession((value) => ply in value.answers ? value : { ...value, answers: { ...value.answers, [ply]: found } });
    };

    // The way in, the opponent's replies and a shown move play themselves.
    const showing = current.shown === step;
    useEffect(() => {
        if (!onTrack || !onLine || done || current.unplayable || (asking && !showing)) return;
        const timer = window.setTimeout(() => {
            if (!onPlay(currentNodeId, opening.moves[step])) setSession((value) => ({ ...value, unplayable: true }));
        }, showing ? 500 : step < opening.from ? 180 : 350);
        return () => window.clearTimeout(timer);
    }, [asking, current.unplayable, currentNodeId, done, onLine, onPlay, onTrack, opening, showing, step]);

    // The ply just answered is the last one on the line that is the reader's.
    const answeredPly = onLine && step > opening.from && own(step - 1) ? step - 1 : -1;
    useEffect(() => {
        if (onTrack && answeredPly >= 0) answer(answeredPly, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [answeredPly, onTrack, opening]);

    // A wrong move: count it once and take it back.
    useEffect(() => {
        if (!onTrack || !wrong) return;
        if (!judged.current.has(currentNodeId)) {
            judged.current.add(currentNodeId);
            answer(step, false);
            const text = moveText(step, moves[step]);
            setSession((value) => ({ ...value, wrong: { ply: step, text } }));
        }
        const timer = window.setTimeout(() => onJump(ids.length > 1 ? ids[ids.length - 2] : rootId), 700);
        return () => window.clearTimeout(timer);
        // The rest follows from the node.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentNodeId, onTrack, wrong]);

    if (!onTrack) return null;

    const show = () => {
        answer(step, false);
        setSession((value) => ({ ...value, shown: step }));
        if (!onLine) onJump(step > 0 ? ids[step - 1] : rootId);
    };
    const back = () => onJump(step > 0 ? ids[step - 1] : rootId);
    const following = done ? nextRepertoireExercise(getRepertoire(), Date.now()) : null;
    const total = opening.moves.filter((_, ply) => ply >= opening.from && own(ply)).length;
    const found = Object.values(current.answers).filter(Boolean).length;
    const named = matchOpening(opening.moves);

    let kind: 'asking' | 'pending' | 'wrong' | 'best' | 'repeat';
    let headline: string;
    let detail = '';
    if (current.unplayable) {
        kind = 'repeat'; headline = t('train.opening.unplayable');
    } else if (done) {
        kind = 'best'; headline = t('train.opening.done', { found, total });
        detail = following ? t('train.opening.moreDue') : t('train.opening.noneDue');
    } else if (wrong || (asking && current.wrong?.ply === step && !showing)) {
        kind = 'wrong';
        headline = t('train.opening.wrong', { move: wrong ? moveText(step, moves[step]) : current.wrong!.text });
        detail = t('train.opening.wrongDetail');
    } else if (!onLine) {
        kind = 'repeat'; headline = t('train.puzzle.offLine'); detail = t('train.puzzle.offLineDetail');
    } else if (asking && !showing) {
        kind = 'asking'; headline = t('train.opening.ask');
        if (step > 0) detail = t('train.opening.replied', { move: moveText(step - 1, opening.moves[step - 1]) });
    } else {
        kind = 'pending'; headline = showing ? t('train.opening.shown', { move: moveText(step, opening.moves[step]) }) : t('train.opening.playing');
    }
    return (
        <div className={`drill-banner drill-banner-${kind} puzzle-banner`} role="group" aria-label={t('train.opening.heading')}
            data-testid="opening-runner" data-state={done ? 'done' : kind} data-step={step}>
            <div className="drill-banner-copy" role="status">
                <span className="drill-banner-kicker">{t('train.opening.kicker', { side: t(`side.${opening.side}`), name: named ? openingName(named, t) : t('train.opening.unnamed') })}</span>
                <strong>{headline}</strong>
                {detail ? <em>{detail}</em> : null}
            </div>
            <div className="drill-banner-actions">
                {!onLine && !wrong ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={back} data-testid="opening-back-btn">{t('train.opening.back')}</button>
                ) : null}
                {asking && !showing ? (
                    <button type="button" className="chip-btn" onClick={show} data-testid="opening-show-btn">{t('train.opening.show')}</button>
                ) : null}
                {done && opening.onContinue ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={opening.onContinue} data-testid="opening-continue-btn">{t('drill.continue')}</button>
                ) : following ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={() => onStart(openingStart(following))} data-testid="opening-next-btn">{t('train.opening.next')}</button>
                ) : null}
                <button type="button" className="chip-btn" onClick={onClose} aria-label={t('train.opening.closeLabel')} data-testid="opening-close-btn">{t('train.puzzle.close')}</button>
            </div>
        </div>
    );
}
