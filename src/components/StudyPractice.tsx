import { readPracticeProgress, writePracticeProgress } from '../utils/practiceProgress';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SavedGame } from '../utils/savedGameFormat';
import type { PieceStyle } from '../utils/pieceStyle';
import { formatMoveInStyle, formatLineTokensInStyle, type XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { isInCheck, legalMovesFrom, pieceSide, squareToUci, uciToSquare, type Side } from '../utils/xiangqi';
import { attemptPracticeMove, nextPracticeLine, playPracticeReply, practiceComplete, practiceLineIndices, preparePracticeStudy, startPracticeLine, type PracticeSession } from '../utils/studyPractice';
import { Board } from './Board/Board';
import { IconCheck } from './icons';
import { PracticeLinePicker } from './PracticeLinePicker';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/study';
import '../i18n/messages/en/studyStartup';
import '../i18n/messages/en/dialogs';

export function StudyPractice({ game, pieceStyle, notationStyle = 'wxf' }: { game: SavedGame; pieceStyle: PieceStyle; notationStyle?: XiangqiNotationStyle }) {
  const { t } = useI18n();
  const prepared = useMemo(() => preparePracticeStudy(game, t), [game, t]);
  const study = prepared.study;
  const sideLines = useMemo(() => ({
    w: study ? practiceLineIndices(study, 'w') : [],
    b: study ? practiceLineIndices(study, 'b') : [],
  }), [study]);
  const restored = useMemo(() => study ? readPracticeProgress(game, study) : null, [game, study]);
  const [side, setSide] = useState<Side>(() => restored?.side ?? study?.side ?? 'w');
  const [session, setSession] = useState(() => restored?.session ?? (study ? startPracticeLine(study, 0) : null));
  const [resetUndo, setResetUndo] = useState<{ side: Side; session: PracticeSession } | null>(null);
  const [progressSaved, setProgressSaved] = useState(true);
  const [saveRetryResult, setSaveRetryResult] = useState<'failed' | 'saved' | null>(null);
  useEffect(() => {
    if (session && sideLines[side].length) {
      setProgressSaved(writePracticeProgress(game, side, session));
      setSaveRetryResult(null);
    }
  }, [game, side, session, sideLines]);
  const [selected, setSelected] = useState<{ file: number; rank: number } | null>(null);
  const [letters, setLetters] = useState(pieceStyle === 'letters');
  const [hint, setHint] = useState(false);
  const [message, setMessage] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const feedbackId = useId();
  const nextRef = useRef<HTMLButtonElement>(null);
  const replyRef = useRef<HTMLButtonElement>(null);
  const focusBoardRef = useRef(false);
  const focusFrameRef = useRef<number | null>(null);
  const revealFeedbackRef = useRef(false);
  const eligible = sideLines[side];
  const complete = Boolean(study && session && practiceComplete(study, session));
  const asking = Boolean(session && session.side === side && !complete && eligible.length);
  const validTargets = useMemo(() => session && selected && asking
    ? legalMovesFrom(session.board, selected.file, selected.rank, side) : [], [session, selected, asking, side]);
  useEffect(() => {
    const frame = focusFrameRef;
    return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, []);
  useLayoutEffect(() => {
    if (!focusBoardRef.current) return;
    focusBoardRef.current = false;
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    const target = complete ? nextRef.current : !asking ? replyRef.current
      : boardRef.current?.querySelector<HTMLElement>('.hitbox[tabindex="0"]');
    target?.focus({ preventScroll: true });
    // Reveal after layout settles (WebKit can focus before final position, and a storage
    // warning may render first); skip if focus moved.
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null;
      if (target === document.activeElement) target?.scrollIntoView({ block: 'nearest' });
    });
  });
  useEffect(() => {
    if ((message || hint) && revealFeedbackRef.current) feedbackRef.current?.scrollIntoView({ block: 'nearest' });
    revealFeedbackRef.current = false;
  }, [message, hint]);
  if (!study || !session) return <p role="alert">{prepared.error}</p>;

  function reset(line: number, keepProgress: boolean) {
    if (!study || !session) return;
    if (keepProgress) setResetUndo(null);
    setSession(startPracticeLine(study, line, keepProgress ? session : undefined));
    setSelected(null); setHint(false); setMessage(''); setNotesOpen(false);
    focusBoardRef.current = true;
  }
  function clickSquare(file: number, rank: number) {
    if (!study || !session || !asking) return;
    if (pieceSide(session.board[rank][file]) === side) {
      setSelected(selected?.file === file && selected.rank === rank ? null : { file, rank });
      return;
    }
    revealFeedbackRef.current = true;
    if (!selected) { setMessage(t(side === 'w' ? 'studyUi.practice.selectRed' : 'studyUi.practice.selectBlack')); return; }
    const result = attemptPracticeMove(study, session, side, squareToUci(selected.file, selected.rank) + squareToUci(file, rank), t);
    setSession(result.session); setMessage(result.message);
    if (result.matched) {
      setResetUndo(null);
      setSelected(null); setHint(false);
      // The next action may be below the board on phones; focusing it reveals it.
      focusBoardRef.current = true;
      revealFeedbackRef.current = false;
    }
  }
  const next = nextPracticeLine(study, session, side);
  const lineLength = study.lineLengths[session.line];
  const nextMove = study.lines[session.line]?.[session.moves.length];
  const completedNotes = complete ? study.notes[session.line] : [];
  const noteTokens = notesOpen && complete ? formatLineTokensInStyle(study.board, study.lines[session.line], notationStyle, study.lineLengths[session.line]).tokens : [];
  const sideName = t(side === 'w' ? 'side.red' : 'side.black');
  const turnMessage = complete ? t('studyUi.practice.lineComplete') : asking ? t('studyUi.practice.toMove', { side: sideName }) : t('studyUi.practice.playReplyToContinue');
  return <div className="study-practice-layout">
    <div className="study-practice-controls">
      <label>{t('studyUi.practice.practiceAs')}<select className="app-select app-select-roomy" value={side} onChange={event => {
        const chosen = event.target.value as Side;
        setResetUndo(null);
        setSide(chosen);
        const first = sideLines[chosen][0];
        if (first !== undefined) setSession(readPracticeProgress(game, study, chosen)?.session ?? startPracticeLine(study, first));
        setSelected(null); setHint(false); setMessage(''); setNotesOpen(false);
      }}><option value="w" disabled={!sideLines.w.length}>{sideLines.w.length ? t('side.red') : t('studyUi.practice.sideNoMoves', { side: t('side.red') })}</option>
        <option value="b" disabled={!sideLines.b.length}>{sideLines.b.length ? t('side.black') : t('studyUi.practice.sideNoMoves', { side: t('side.black') })}</option></select></label>
      <button type="button" onClick={() => {
        setResetUndo(previous => previous?.side === side ? previous : { side, session });
        reset(eligible[0] ?? 0, false);
        // Keep focus on Reset so Tab can reach Undo before practice resumes.
        focusBoardRef.current = false;
        setMessage(t('studyUi.practice.resetDone', { side: sideName }));
      }}>{t('studyUi.practice.reset')}</button>
      {resetUndo?.side === side && <button type="button" onClick={() => {
        setSession(resetUndo.session); setResetUndo(null);
        setSelected(null); setHint(false); setNotesOpen(false); setMessage(t('studyUi.practice.resetUndone'));
        focusBoardRef.current = true;
      }}>{t('studyUi.practice.undoReset')}</button>}
      <button type="button" className="letter-pieces-toggle" onClick={() => setLetters(value => !value)} aria-pressed={letters}><IconCheck className="letter-pieces-check" />{t('guide.letters')}</button>
    </div>
    {eligible.length === 0 ? <p role="status">{t('studyUi.practice.noMovesForSide', { side: sideName })}</p> : <>
      <div className="study-practice-board" ref={boardRef}>
        <Board board={session.board} orientation={side === 'w' ? 'red' : 'black'} selected={selected} validTargets={validTargets}
          draggableSide={asking ? side : null} onSquareClick={clickSquare} inCheck={isInCheck(session.board, session.side)}
          notationStyle={notationStyle}
          pieceStyle={letters ? 'letters' : pieceStyle === 'letters' ? 'traditional' : pieceStyle}
          highlights={hint && nextMove ? [uciToSquare(nextMove.slice(0, 2))!, uciToSquare(nextMove.slice(2))!] : []} />
      </div>
      <section className="study-practice-feedback" aria-label={t('studyUi.practice.feedbackLabel')}>
        <p id={feedbackId} role="status" aria-atomic="true" ref={feedbackRef} data-testid="study-practice-status">
          <span className="study-practice-line-position" data-testid="study-practice-line-position">
            {t(lineLength === 1 ? 'studyUi.practice.positionOne' : 'studyUi.practice.positionMany', {
              line: eligible.indexOf(session.line) + 1, lines: eligible.length, played: session.moves.length, length: lineLength })}
          </span>{' '}
          {message ? t('studyUi.practice.messageAndTurn', { message, turn: turnMessage }) : asking
          ? t('studyUi.practice.askHelp', { turn: turnMessage }) : turnMessage}
          {hint && nextMove && <span className="study-practice-hint" data-testid="study-practice-hint"> {t('studyUi.practice.oneSavedMove', { move: formatMoveInStyle(session.board, nextMove, notationStyle) })}</span>}
        </p>
        <div className="study-practice-actions">
          {asking && <button type="button" aria-expanded={hint} aria-controls={feedbackId} onClick={() => {
            revealFeedbackRef.current = !hint; setHint(!hint);
            if (!hint) setSession({ ...session, assisted: true });
          }}>{t(hint ? 'studyUi.practice.hideSavedMove' : 'studyUi.practice.showSavedMove')}</button>}
          {!asking && !complete && <button type="button" ref={replyRef} onClick={() => {
            setResetUndo(null);
            setSession(playPracticeReply(study, session, side)); setSelected(null); setHint(false);
            setMessage(t('drill.played', { side: t(session.side === 'w' ? 'side.red' : 'side.black'), move: formatMoveInStyle(session.board, nextMove, notationStyle) }));
            focusBoardRef.current = true;
          }}>{t('studyUi.practice.playReply')}</button>}
          {complete && next !== undefined && <button type="button" ref={nextRef} onClick={() => reset(next, true)}>
            {t(session.completed.filter(line => eligible.includes(line)).length === eligible.length ? 'studyUi.practice.again' : 'studyUi.practice.nextLine')}
          </button>}
          <button type="button" onClick={() => reset(session.line, true)}>{t('studyUi.practice.restartLine')}</button>
        </div>
        {eligible.length > 1 && <PracticeLinePicker key={`${side}:${session.line}`}
          current={eligible.indexOf(session.line) + 1} total={eligible.length}
          onStart={ordinal => reset(eligible[ordinal - 1], true)} />}
        <p data-testid="study-practice-progress">{t(eligible.length === 1 ? 'studyUi.practice.linesOne' : 'studyUi.practice.linesMany', {
          done: session.completed.filter(line => eligible.includes(line)).length, total: eligible.length })}</p>
        {session.answered > 0 && <p data-testid="study-practice-recall">{t(session.answered === 1 ? 'studyUi.practice.recallOne' : 'studyUi.practice.recallMany', {
          recalled: session.recalled, answered: session.answered })}</p>}
        {(!progressSaved || saveRetryResult === 'saved') && <div className="study-practice-save-notice" data-testid="practice-progress-save">
          <p role="status">{progressSaved ? t('studyUi.practice.progressSaved') : saveRetryResult === 'failed'
            ? t('studyUi.practice.saveStillFailed')
            : t('studyUi.practice.saveFailed')}</p>
          {!progressSaved && <button type="button" onClick={event => {
            const saved = writePracticeProgress(game, side, session);
            setProgressSaved(saved); setSaveRetryResult(saved ? 'saved' : 'failed');
            if (saved && document.activeElement === event.currentTarget) focusBoardRef.current = true;
          }}>{t('studyUi.practice.retrySave')}</button>}
        </div>}
        {completedNotes.length > 0 && <details className="study-practice-note study-practice-line-notes" data-testid="study-practice-line-notes"
          onToggle={event => setNotesOpen(event.currentTarget.open)}>
          <summary>{t('studyUi.practice.lineNotes', { count: completedNotes.length })}</summary>
          {notesOpen && <ul>{completedNotes.map((note, index) => <li key={index}>
            <strong>{note.move ? t('studyUi.practice.notePly', { ply: note.ply, move: noteTokens[note.ply - 1] ?? note.move }) : t('studyUi.startPosition')}</strong>
            <p>{note.comment}</p>
          </li>)}</ul>}
        </details>}
        <details className="study-practice-note"><summary>{t('studyUi.practice.howTitle')}</summary>
          <p>{t('studyUi.practice.howRecall')}</p>
          <p>{t('studyUi.practice.howNotes')}</p>
          <p>{t('studyUi.practice.howChoose')}</p>
          <p>{t('studyUi.practice.howProgress')}</p>
          <p>{t('studyUi.practice.howUndo')}</p>
        </details>
      </section>
    </>}
  </div>;
}
