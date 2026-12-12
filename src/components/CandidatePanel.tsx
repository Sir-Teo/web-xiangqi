import { useCallback, useMemo, useRef, useEffect, useLayoutEffect, useState } from 'react';
import type { PvLine } from '../hooks/useEngine';
import { legalCandidateMoves, MAX_CANDIDATE_MOVES } from '../utils/candidateCommands';
import { formatRedPovEngineScore } from '../utils/engineScore';
import { copyToClipboard } from '../utils/gameExport';
import { isPieceCode, type PieceCode } from '../utils/material';
import { uciToSquare, type BoardState, type Side } from '../utils/xiangqi';
import { formatLineTokensInStyle, formatMoveInStyle, type XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { MoveLineStrip } from './Controls/MoveLineStrip';
import { useI18n } from '../i18n/react';
import type { MessageKey } from '../i18n/core';
import './CandidatePanel.css';
import '../i18n/messages/en/panels';

const PIECE_NAME_KEYS: Record<PieceCode, MessageKey> = {
  K: 'panels.piece.redGeneral',
  A: 'panels.piece.redAdvisor',
  B: 'panels.piece.redElephant',
  N: 'panels.piece.redHorse',
  R: 'panels.piece.redChariot',
  C: 'panels.piece.redCannon',
  P: 'panels.piece.redSoldier',
  k: 'panels.piece.blackGeneral',
  a: 'panels.piece.blackAdvisor',
  b: 'panels.piece.blackElephant',
  n: 'panels.piece.blackHorse',
  r: 'panels.piece.blackChariot',
  c: 'panels.piece.blackCannon',
  p: 'panels.piece.blackSoldier',
};

type Props = {
  board: BoardState;
  side: Side;
  notation: XiangqiNotationStyle;
  active: boolean;
  completed: boolean;
  searching: boolean;
  canCompare: boolean;
  canPlay: boolean;
  budgetLabel: string;
  lines: PvLine[];
  onCompare: (moves: string[]) => void;
  onEdit: () => void;
  onClose: () => void;
  onStop: () => void;
  onPlay: (moves: string[], count: number) => void;
  onKeep: (moves: string[]) => void;
  isKept: (moves: string[]) => boolean;
  hasLine: (moves: string[]) => boolean;
};

export function CandidatePanel(props: Props) {
  const { board, side, notation } = props;
  const { t } = useI18n();
  const [selected, setSelected] = useState<string[]>([]);
  const [choice, setChoice] = useState('');
  const [copyStatus, setCopyStatus] = useState<{ line: string; ok: boolean } | null>(null);
  const copyRequestRef = useRef(0);
  const selectRef = useRef<HTMLSelectElement>(null);
  const compareRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const focusAfterStopRef = useRef(false);
  const retainStopFocus = useCallback((node: HTMLButtonElement | null) => {
    // Ref detachment runs before removal blurs the button to the page body.
    if (!node && stopRef.current && stopRef.current === document.activeElement) focusAfterStopRef.current = true;
    stopRef.current = node;
  }, []);
  const focusAfterEditRef = useRef(false);
  useEffect(() => { selectRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const request = copyRequestRef;
    return () => { request.current++; };
  }, []);
  useLayoutEffect(() => {
    if (!focusAfterEditRef.current) return;
    focusAfterEditRef.current = false;
    // Add disables itself after every choice; Remove leaves the DOM. Keep
    // editing from the picker, or Compare when all five slots are filled.
    const target = selectRef.current?.disabled ? compareRef.current : selectRef.current;
    target?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (target === document.activeElement) target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected.length]);
  useLayoutEffect(() => {
    if (!focusAfterStopRef.current) return;
    focusAfterStopRef.current = false;
    if (document.activeElement !== document.body) return;
    const compare = compareRef.current;
    const target = compare && !compare.disabled ? compare : closeRef.current;
    target?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() => {
      if (target === document.activeElement) target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [props.active, props.searching, props.canCompare]);
  const choices = useMemo(() => legalCandidateMoves(board, side).map(uci => {
    const square = uciToSquare(uci.slice(0, 2));
    const piece = square ? board[square.rank][square.file] : '';
    const name = isPieceCode(piece) ? t(PIECE_NAME_KEYS[piece]) : '';
    return { uci, label: t('panels.candidates.option', { move: formatMoveInStyle(board, uci, notation), piece: name, from: uci.slice(0, 2), to: uci.slice(2) }) };
  }), [board, side, notation, t]);
  const copy = async (moves: string[]) => {
    const request = ++copyRequestRef.current;
    const line = moves.join(' ');
    setCopyStatus(null);
    try {
      const ok = await copyToClipboard(line);
      if (request === copyRequestRef.current) setCopyStatus({ line, ok });
    } catch {
      if (request === copyRequestRef.current) setCopyStatus({ line, ok: false });
    }
  };

  return <section id="candidate-comparison" className="candidate-panel" aria-label={t('panels.candidates.title')} data-testid="candidate-panel">
    <div className="candidate-heading"><h3>{t('panels.candidates.title')}</h3>
      <button type="button" ref={closeRef} onClick={props.onClose} aria-label={t('panels.candidates.closeLabel')}>{t('panels.candidates.close')}</button></div>
    <p>{t('panels.candidates.intro', { max: MAX_CANDIDATE_MOVES })}</p>
    <div className="candidate-picker">
      <label htmlFor="candidate-move">{t('panels.candidates.moveLabel')}</label>
      <select className="app-select" id="candidate-move" aria-describedby={choice ? 'candidate-choice-description' : undefined} ref={selectRef} value={choice} onChange={event => setChoice(event.target.value)}
        disabled={!props.canCompare || selected.length >= MAX_CANDIDATE_MOVES}>
        <option value="">{t('panels.candidates.choose')}</option>
        {choices.map(option => <option key={option.uci} value={option.uci} disabled={selected.includes(option.uci)}>{option.label}</option>)}
      </select>
      <button type="button" disabled={!choice || !props.canCompare || selected.length >= MAX_CANDIDATE_MOVES}
        onClick={() => { focusAfterEditRef.current = true; props.onEdit(); setSelected(previous => previous.includes(choice) ? previous : [...previous, choice]); setChoice(''); }}>{t('panels.candidates.add')}</button>
      {choice && <span className="candidate-choice-description" id="candidate-choice-description">{choices.find(option => option.uci === choice)?.label}</span>}
    </div>
    <ul className="candidate-selections" aria-label={t('panels.candidates.selected')}>
      {selected.map(uci => <li key={uci}><span>{formatMoveInStyle(board, uci, notation)}</span>
        <button type="button" disabled={!props.canCompare} onClick={() => { focusAfterEditRef.current = true; props.onEdit(); setSelected(previous => previous.filter(move => move !== uci)); }}
          aria-label={t('panels.candidates.remove', { move: uci })}>×</button></li>)}
    </ul>
    <span className="candidate-count" role="status">{t('panels.candidates.count', { count: selected.length, max: MAX_CANDIDATE_MOVES })}</span>
    <div className="candidate-actions">
      <button type="button" ref={compareRef} onClick={() => props.onCompare(selected)} disabled={!selected.length || !props.canCompare}
        data-testid="compare-candidates">{t('panels.candidates.compare')}</button>
      {props.active && props.searching ? <button type="button" ref={retainStopFocus} onClick={props.onStop}>{t('panels.candidates.stop')}</button> : null}
    </div>
    <p className="candidate-budget">{t('panels.candidates.budget', { budget: props.budgetLabel })}</p>
    {props.active ? <div className="candidate-results" data-testid="candidate-results">
      <h4>{t('panels.candidates.resultsTitle')}</h4>
      <p>{t(props.searching ? 'panels.candidates.comparing' : props.completed ? 'panels.candidates.finished' : 'panels.candidates.preparing')}</p>
      {!props.lines.length && props.completed ? <p>{t('panels.candidates.noLine')}</p> : null}
      {props.lines.map(pv => {
        const root = pv.moves[0];
        const tokens = formatLineTokensInStyle(board, pv.moves, notation, 8);
        const copied = copyStatus?.line === pv.moves.join(' ') ? copyStatus : null;
        return <article className="candidate-line" key={root} data-testid={`candidate-line-${root}`}>
          <div className="candidate-heading"><strong>{formatMoveInStyle(board, root, notation)}</strong>
            <span title={pv.bounded ? t('panels.common.boundTitle') : undefined}>
              {t(pv.bounded ? 'panels.candidates.scoreBound' : 'panels.candidates.score', { score: formatRedPovEngineScore(pv, side), depth: pv.depth })}
            </span></div>
          <MoveLineStrip tokens={tokens.tokens} remaining={tokens.remaining} disabled={!props.canPlay}
            onPlay={count => props.onPlay(pv.moves, count)}
            title={(_, token) => t('panels.candidates.followTitle', { move: token })}
            ariaLabel={(index, token) => t('panels.candidates.followLabel', { root, index: index + 1, move: token })}
            testId={index => `candidate-${root}-move-${index}`} />
          <div className="candidate-actions">
            <button type="button" disabled={!props.canPlay || props.isKept(pv.moves)} onClick={() => props.onKeep(pv.moves)}
              data-testid={`keep-candidate-${root}`}>{t(props.isKept(pv.moves) ? 'panels.common.kept' : props.hasLine(pv.moves) ? 'panels.common.updateAnalysis' : 'panels.common.keepLine')}</button>
            <button type="button" onClick={() => void copy(pv.moves)} title={t('panels.candidates.copyTitle')}
              data-testid={`copy-candidate-${root}`}>{t(copied ? copied.ok ? 'panels.common.copied' : 'panels.candidates.copyFailed' : 'panels.candidates.copyLine')}</button>
          </div>
        </article>;
      })}
    </div> : null}
  </section>;
}
