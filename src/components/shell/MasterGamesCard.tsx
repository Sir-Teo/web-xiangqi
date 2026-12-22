/** How master games went on from this position: moves, how often, and who won. Works offline. */
import { useEffect, useMemo, useState } from 'react';
import type { BoardState, Side } from '../../utils/xiangqi';
import type { AssistMode } from '../../utils/preferences';
import { formatLineInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { loadMasterOpenings, type MasterOpenings } from '../../utils/masterOpenings';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/book';
import './MasterGamesCard.css';

export function MasterGamesCard({ board, sideToMove, notationStyle, assistMode, playBlocked, waitTitle, onPlay }: {
  board: BoardState;
  sideToMove: Side;
  notationStyle: XiangqiNotationStyle;
  assistMode: AssistMode;
  playBlocked: boolean;
  /** Said in place of the move's numbers while the engine is to move. */
  waitTitle: string | null;
  onPlay: (uci: string) => void;
}) {
  const { t, locale } = useI18n();
  const [book, setBook] = useState<MasterOpenings | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    loadMasterOpenings().then(
      (loaded) => { if (!stale) setBook(loaded); },
      () => { if (!stale) setFailed(true); },
    );
    return () => { stale = true; };
  }, [attempt]);
  const position = useMemo(() => book?.lookup(board, sideToMove) ?? null, [book, board, sideToMove]);

  // Most positions of a game are not in it, and saying so on every move would be noise.
  if (!failed && !position?.moves.length) return null;
  const count = (value: number) => value.toLocaleString(locale);
  return (
    <div className="opening-candidates-card master-games-card" data-testid="master-games-card">
      <div className="opening-candidates-head">
        <span>{t('book.mastersHeading')}</span>
        {position ? <strong data-testid="master-games-total">{count(position.games)}</strong> : null}
      </div>
      {failed ? (
        <>
          <p className="library-explorer-note" role="status">{t('book.mastersFailed')}</p>
          <button type="button" className="chip-btn" onClick={() => { setFailed(false); setAttempt(attempt + 1); }} data-testid="master-games-retry">
            {t('book.mastersRetry')}
          </button>
        </>
      ) : position && book ? (
        <>
          <div className="opening-candidates-list">
            {position.moves.slice(0, assistMode === 'pro' ? 8 : 5).map((move) => {
              const moveText = formatLineInStyle(board, [move.uci], notationStyle, 1);
              const percent = (value: number) => Math.round((value / move.games) * 100);
              const record = t('book.mastersRecord', { red: percent(move.red), draw: percent(move.draw), black: percent(move.black) });
              const games = t('book.explorerGamesMany', { count: count(move.games) });
              return (
                <button
                  key={move.uci}
                  type="button"
                  className="opening-candidate-btn"
                  onClick={() => onPlay(move.uci)}
                  disabled={playBlocked}
                  title={waitTitle ?? record}
                  aria-label={t('book.mastersMoveLabel', { move: moveText, games, record })}
                  data-testid={`master-move-${move.uci}`}
                >
                  <strong>{moveText}</strong>
                  <span className="opening-candidate-main">
                    <span>{games}</span>
                    <small>{record}</small>
                    <span className="master-record" aria-hidden="true">
                      <i className="master-record-red" style={{ flexGrow: move.red }} />
                      <i className="master-record-draw" style={{ flexGrow: move.draw }} />
                      <i className="master-record-black" style={{ flexGrow: move.black }} />
                    </span>
                  </span>
                  <em>{Math.round((move.games / position.games) * 100)}%</em>
                </button>
              );
            })}
          </div>
          <p className="library-explorer-note">
            {t('book.mastersAbout', { games: count(book.games), first: book.firstYear, last: book.lastYear })}
          </p>
        </>
      ) : null}
    </div>
  );
}
