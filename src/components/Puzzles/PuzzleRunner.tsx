import { useEffect, useMemo, useRef, useState } from 'react';
import type { MoveTreeNode } from '../../hooks/useXiangqi';
import { useI18n } from '../../i18n/react';
import { readStoredPreferences } from '../../utils/preferences';
import { currentStreak } from '../../utils/puzzleProgress';
import { localDateKey, mateLength, nextPuzzle, positionAfter, readPuzzleLine } from '../../utils/puzzles';
import { formatMoveInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { getPuzzleFilter, getPuzzleProgress, loadPuzzleSet, recordOutcome, type PuzzleStart } from './puzzleStore';
import { PUZZLE_TEXT as T } from './puzzleText';
import './Puzzles.css';

export interface PuzzleRunnerProps {
    puzzle: PuzzleStart;
    rootFen: string;
    currentNodeId: string;
    treeNodes: Record<string, MoveTreeNode>;
    /** Plays a move from a node and moves there; false when it cannot. */
    onPlay: (parentNodeId: string, uci: string) => boolean;
    onJump: (nodeId: string) => void;
    onStart: (puzzle: PuzzleStart) => void;
    onClose: () => void;
}

interface Session {
    puzzle: PuzzleStart;
    slips: number;
    hinted: boolean;
    hint: string | null;
    revealed: boolean;
    finished: 'solved' | 'revealed' | null;
    clean: boolean;
    /** The last wrong move, shown until the next move at that step. */
    wrong: { step: number; text: string } | null;
    unplayable: boolean;
    streak: number | null;
}

const fresh = (puzzle: PuzzleStart): Session => ({
    puzzle, slips: 0, hinted: false, hint: null, revealed: false, finished: null, clean: true, wrong: null, unplayable: false, streak: null,
});

const samePosition = (a: string, b: string) => a.split(' ').slice(0, 2).join(' ') === b.split(' ').slice(0, 2).join(' ');

/** The moves from the root to `nodeId`, with their node ids. */
function linePath(treeNodes: Record<string, MoveTreeNode>, nodeId: string) {
    const ids: string[] = [];
    const moves: string[] = [];
    let id: string | null = nodeId;
    while (id && treeNodes[id]?.record && ids.length < 4_000) {
        ids.push(id);
        moves.push(treeNodes[id].record!.uci);
        id = treeNodes[id].parentId;
    }
    return { ids: ids.reverse(), moves: moves.reverse(), rootId: id ?? nodeId };
}

/**
 * The puzzle on the board: watches the moves played from the puzzle's start, plays the
 * defender's replies, sends a wrong move back, and records the result (components/Puzzles/
 * puzzleStore). Rendered beside the board while a puzzle is open.
 */
export function PuzzleRunner({ puzzle, rootFen, currentNodeId, treeNodes, onPlay, onJump, onStart, onClose }: PuzzleRunnerProps) {
    const { locale } = useI18n();
    const [session, setSession] = useState(() => fresh(puzzle));
    const current = session.puzzle === puzzle ? session : fresh(puzzle);
    if (session.puzzle !== puzzle) setSession(current);
    const judgedWrong = useRef(new Set<string>());
    useEffect(() => { judgedWrong.current = new Set(); }, [puzzle]);
    const onTrack = samePosition(rootFen, puzzle.fen);
    const { ids, moves, rootId } = useMemo(() => linePath(treeNodes, currentNodeId), [treeNodes, currentNodeId]);
    const state = readPuzzleLine(puzzle, moves);
    const style: XiangqiNotationStyle = readStoredPreferences().notationStyle ?? (locale.startsWith('zh') ? 'chinese' : 'wxf');
    const moveText = (step: number, move: string) => {
        const before = positionAfter(puzzle.fen, [...puzzle.moves.slice(0, step)]);
        return before ? formatMoveInStyle(before.board, move, style) : move;
    };

    // Another position was loaded: the puzzle is over.
    useEffect(() => {
        if (!onTrack) onClose();
    }, [onClose, onTrack]);

    // The defender answers, and a shown solution plays itself out.
    const nextStep = state.kind === 'on-track' ? state.step : -1;
    const replyDue = nextStep >= 0 && nextStep % 2 === 1;
    const solutionDue = nextStep >= 0 && nextStep % 2 === 0 && current.revealed;
    useEffect(() => {
        if (!onTrack || current.unplayable || (!replyDue && !solutionDue)) return;
        const timer = window.setTimeout(() => {
            if (!onPlay(currentNodeId, puzzle.moves[nextStep])) setSession((value) => ({ ...value, unplayable: true }));
        }, replyDue ? 350 : 600);
        return () => window.clearTimeout(timer);
    }, [current.unplayable, currentNodeId, nextStep, onPlay, onTrack, puzzle, replyDue, solutionDue]);

    // A wrong move: say so, count it once, and take it back.
    const wrongNode = state.kind === 'wrong' ? currentNodeId : null;
    useEffect(() => {
        if (!onTrack || state.kind !== 'wrong' || !wrongNode || current.finished) return;
        const parentId = ids.length > 1 ? ids[ids.length - 2] : rootId;
        const firstVisit = !judgedWrong.current.has(wrongNode);
        if (firstVisit) {
            judgedWrong.current.add(wrongNode);
            if (!current.revealed) recordOutcome(puzzle, 'slip');
            const text = moveText(state.step, state.move);
            setSession((value) => ({ ...value, slips: value.slips + 1, clean: false, wrong: { step: state.step, text }, hint: null }));
        }
        if (!firstVisit && !current.revealed) return;
        const timer = window.setTimeout(() => onJump(parentId), current.revealed ? 0 : 700);
        return () => window.clearTimeout(timer);
        // moveText reads only the puzzle and the notation style.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wrongNode, onTrack, current.finished, current.revealed]);

    // Solved: record it once.
    const solved = state.kind === 'solved';
    useEffect(() => {
        if (!solved || current.finished || !onTrack) return;
        if (current.revealed) {
            setSession((value) => ({ ...value, finished: 'revealed' }));
            return;
        }
        const progress = recordOutcome(puzzle, 'solved');
        const streak = puzzle.daily ? currentStreak(progress.daily, localDateKey(new Date())) : null;
        setSession((value) => ({ ...value, finished: 'solved', streak }));
    }, [current.finished, current.revealed, onTrack, puzzle, solved]);

    if (!onTrack) return null;

    const hint = () => {
        const step = state.kind === 'on-track' || state.kind === 'wrong' ? state.step : -1;
        if (step < 0 || step % 2 === 1) return;
        const move = puzzle.moves[step];
        const before = positionAfter(puzzle.fen, puzzle.moves.slice(0, step));
        if (!before) return;
        const piece = before.board[Number(move[1])][move.charCodeAt(0) - 97] ?? '';
        const prefix = formatMoveInStyle(before.board, move, style).slice(0, 2);
        if (!current.hinted && !current.revealed) recordOutcome(puzzle, 'slip');
        setSession((value) => ({ ...value, hinted: true, clean: false, hint: T.hint(T.pieces[piece.toUpperCase()] ?? 'piece', prefix) }));
    };
    const reveal = () => {
        if (current.finished) return;
        recordOutcome(puzzle, 'revealed');
        setSession((value) => ({ ...value, revealed: true, clean: false, hint: null }));
        if (state.kind === 'wrong' || state.kind === 'off-line') {
            const keep = (() => {
                let k = 0;
                while (k < moves.length && moves[k] === puzzle.moves[k]) k += 1;
                return k;
            })();
            onJump(keep > 0 ? ids[keep - 1] : rootId);
        }
    };
    const backToPuzzle = () => {
        let k = 0;
        while (k < moves.length && k < puzzle.moves.length && moves[k] === puzzle.moves[k]) k += 1;
        onJump(k > 0 ? ids[k - 1] : rootId);
    };
    const retry = () => {
        judgedWrong.current = new Set();
        setSession(fresh(puzzle));
        onJump(rootId);
    };
    const next = () => {
        void loadPuzzleSet().then((set) => {
            const progress = getPuzzleProgress();
            const solvedIds = new Set(progress.results.filter((result) => result.solved).map((result) => result.id));
            const recent = progress.results.filter((result) => result.solved).slice(-10);
            const level = recent.length ? recent.reduce((sum, result) => sum + result.rating, 0) / recent.length : 1200;
            const following = nextPuzzle(set.puzzles, { solved: solvedIds, filter: getPuzzleFilter(), level, exclude: puzzle.id, seed: Date.now() % 1_000_003 })
                ?? nextPuzzle(set.puzzles, { solved: solvedIds, filter: 'all', level, exclude: puzzle.id, seed: Date.now() % 1_000_003 });
            if (following) onStart(following);
        }, () => setSession((value) => ({ ...value, unplayable: true })));
    };

    const mateIn = mateLength(puzzle);
    let kind: 'asking' | 'pending' | 'wrong' | 'best' | 'shown' | 'repeat';
    let headline: string;
    let detail: string;
    if (current.unplayable) {
        kind = 'repeat'; headline = T.unplayable; detail = '';
    } else if (current.finished === 'solved') {
        kind = 'best';
        headline = T.solved;
        detail = current.clean ? T.solvedClean : T.solvedSlips(current.slips, current.hinted);
        if (current.streak !== null) detail = `${detail} ${T.streakNow(current.streak)}`;
    } else if (current.revealed) {
        kind = 'shown'; headline = T.revealed; detail = T.revealedDetail;
    } else if (state.kind === 'wrong') {
        kind = 'wrong'; headline = T.wrong(moveText(state.step, state.move)); detail = T.wrongDetail;
    } else if (state.kind === 'off-line') {
        kind = 'repeat'; headline = T.offLine; detail = T.offLineDetail;
    } else if (replyDue) {
        kind = 'pending'; headline = T.replying; detail = '';
    } else if (current.wrong && current.wrong.step === nextStep) {
        kind = 'wrong'; headline = T.wrong(current.wrong.text); detail = current.hint ?? T.askDetail;
    } else if (nextStep > 0) {
        kind = 'asking'; headline = T.keepGoing;
        detail = current.hint ?? T.replied(moveText(nextStep - 1, puzzle.moves[nextStep - 1]));
    } else {
        kind = 'asking'; headline = T.ask(puzzle.side, mateIn); detail = current.hint ?? T.askDetail;
    }
    const inProgress = !current.finished && !current.revealed && !current.unplayable;
    const finished = Boolean(current.finished) || current.unplayable;

    return (
        <div className={`drill-banner drill-banner-${kind} puzzle-banner`} role="group" aria-label={T.heading} data-testid="puzzle-runner" data-state={kind} data-puzzle-id={puzzle.id}>
            <div className="drill-banner-copy" role="status">
                <span className="drill-banner-kicker">{puzzle.daily ? T.kickerDaily(puzzle.daily) : T.kicker(puzzle.rating)}</span>
                <strong>{headline}</strong>
                {detail ? <em>{detail}</em> : null}
            </div>
            <div className="drill-banner-actions">
                {inProgress && state.kind === 'off-line' ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={backToPuzzle} data-testid="puzzle-back-btn">{T.backToPuzzle}</button>
                ) : null}
                {inProgress && state.kind !== 'off-line' ? (
                    <button type="button" className="chip-btn" onClick={hint} disabled={current.hinted || replyDue} data-testid="puzzle-hint-btn">{T.hintButton}</button>
                ) : null}
                {inProgress ? (
                    <button type="button" className="chip-btn" onClick={reveal} data-testid="puzzle-solution-btn">{T.showSolution}</button>
                ) : null}
                {finished || current.revealed ? (
                    <button type="button" className="chip-btn" onClick={retry} data-testid="puzzle-retry-btn">{T.retry}</button>
                ) : null}
                {finished || current.revealed ? (
                    <button type="button" className="chip-btn chip-btn-primary" onClick={next} data-testid="puzzle-next-btn">{T.next}</button>
                ) : null}
                <button type="button" className="chip-btn" onClick={onClose} aria-label={T.closeLabel} data-testid="puzzle-close-btn">{T.close}</button>
            </div>
        </div>
    );
}
