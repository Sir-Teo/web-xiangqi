/**
 * The graph tab's book cards: book continuations and the cloud book above the jump controls,
 * the library explorer below them. They load after first paint, with their text.
 */
import type { Dispatch, SetStateAction } from 'react';
import type { BoardState, Side } from '../../utils/xiangqi';
import type { AssistMode } from '../../utils/preferences';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { openingName, type OpeningCandidate } from '../../utils/openings';
import type { CloudBookState } from '../../hooks/useCloudBook';
import type { CloudPvState } from '../../hooks/useCloudPv';
import type { LibraryPositionReport } from '../../utils/positionExplorer';
import type { SavedGame } from '../../utils/savedGameFormat';
import { formatLineInStyle } from '../../utils/xiangqiNotation';
import { CLOUD_BOOK_SITE_NAME } from '../../utils/cloudBook';
import { formatCloudBookScore, readCloudForcedResult, describeCloudForcedResult } from '../../utils/cloudBookText';
import { formatExplorerRecord } from '../../utils/positionExplorer';
import { MasterGamesCard } from './MasterGamesCard';
import { MoveLineStrip } from '../Controls/MoveLineStrip';
import { LibraryMatches } from '../Library/LibraryMatches';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/book';

const site = CLOUD_BOOK_SITE_NAME;

export interface OpeningBookCardsProps {
  openingCandidates: OpeningCandidate[];
  handlePlayBookMove: (uci: string) => void;
  /** No book move can be played: the game is over or the engine is to move. */
  playBlocked: boolean;
  isAiTurn: boolean;
  board: BoardState;
  notationStyle: XiangqiNotationStyle;
  assistMode: AssistMode;
  cloudBook: (CloudBookState & { retry: () => void; }) | { status: "loading"; moves: never[]; fen: string; };
  cloudBookEnabled: boolean;
  setCloudBookEnabled: Dispatch<SetStateAction<boolean>>;
  cloudBookMoveLimit: 4 | 6;
  sideToMove: Side;
  cloudBookReading: CloudBookState & { retry: () => void; };
  cloudPv: (CloudPvState & { retry: () => void; }) | { status: "loading"; line: null; fen: string; };
  cloudPvReading: CloudPvState & { retry: () => void; };
  cloudPvTokens: { tokens: string[]; remaining: number; } | null;
  handlePlayPvLine: (moves: string[], count: number) => void;
}

export function OpeningBookCards({
  openingCandidates, handlePlayBookMove, playBlocked, isAiTurn, board, notationStyle, assistMode,
  cloudBook, cloudBookEnabled, setCloudBookEnabled, cloudBookMoveLimit, sideToMove, cloudBookReading,
  cloudPv, cloudPvReading, cloudPvTokens, handlePlayPvLine,
}: OpeningBookCardsProps) {
  const { t, locale } = useI18n();
  // A Chinese reader gets the name in their script alone; others get it beside the original.
  const chineseReader = locale.startsWith('zh');
  const waitTitle = t('library.explorerWaitAi');
  const sideToMoveName = t(sideToMove === 'w' ? 'side.red' : 'side.black');
  return (
    <>
      {openingCandidates.length > 0 ? (
        <div className="opening-candidates-card">
          <div className="opening-candidates-head">
            <span>{t('book.continuations')}</span>
            <strong>{openingCandidates.length}</strong>
          </div>
          <div className="opening-candidates-list">
            {openingCandidates.map((candidate) => (
              <button
                key={candidate.move}
                type="button"
                className="opening-candidate-btn"
                onClick={() => handlePlayBookMove(candidate.move)}
                disabled={playBlocked}
                title={isAiTurn ? waitTitle : candidate.names.map((name) => openingName(name, t)).join(' · ')}
                data-testid={`book-candidate-${candidate.move}`}
              >
                <strong>{formatLineInStyle(board, [candidate.move], notationStyle, 1)}</strong>
                <span className="opening-candidate-main">
                  <span>{candidate.names[0] ? openingName(candidate.names[0], t) : candidate.chinese[0]}</span>
                  {!chineseReader && candidate.names[0] && candidate.chinese[0] ? <small lang="zh-Hant">{candidate.chinese[0]}</small> : null}
                </span>
                <em>{t(candidate.count === 1 ? 'book.linesOne' : 'book.linesMany', { count: candidate.count })}</em>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <MasterGamesCard
        board={board}
        sideToMove={sideToMove}
        notationStyle={notationStyle}
        assistMode={assistMode}
        playBlocked={playBlocked}
        waitTitle={isAiTurn ? waitTitle : null}
        onPlay={handlePlayBookMove}
      />
      <div className="opening-candidates-card cloud-book-card" data-testid="cloud-book-card" data-status={cloudBook.status} data-fen={cloudBook.fen}>
        <div className="opening-candidates-head">
          <span>{t('book.cloudHeading')}</span>
          <strong>
            {cloudBook.status === 'ok'
              ? cloudBook.moves.length
              : cloudBook.status === 'loading'
                ? '…'
                : ''}
          </strong>
        </div>
        {!cloudBookEnabled ? (
          <>
            {/* Coach folds the explanation into a disclosure; the button still carries it. */}
            {(() => {
              const about = <p className="library-explorer-note" id="cloud-book-about">{t('book.cloudAbout', { site })}</p>;
              return assistMode === 'pro' ? about : (
                <details className="cloud-book-about" data-testid="cloud-book-about">
                  <summary>{t('shell.cloudBookAbout')}</summary>
                  {about}
                </details>
              );
            })()}
            <button
              type="button"
              className="chip-btn cloud-book-toggle"
              onClick={() => setCloudBookEnabled(true)}
              aria-describedby="cloud-book-about"
              data-testid="cloud-book-enable"
            >
              {t('book.turnOn')}
            </button>
          </>
        ) : cloudBook.status === 'ok' && cloudBook.moves.length > 0 ? (
          <div className="opening-candidates-list">
            {cloudBook.moves.slice(0, cloudBookMoveLimit).map((move) => {
              const moveText = formatLineInStyle(board, [move.uci], notationStyle, 1);
              const scoreText = formatCloudBookScore(move.score, sideToMove, move.note);
              const forced = readCloudForcedResult(move.score, move.note);
              const winrateText = forced
                ? describeCloudForcedResult(forced, sideToMove, t)
                : move.winrate === null ? '' : t('book.winrateFor', { percent: move.winrate.toFixed(1), side: sideToMoveName });
              const extra = !winrateText ? '' : t(forced ? 'book.cloudForcedPart' : 'book.cloudWinratePart', { text: winrateText });
              const note = move.note ? t('book.cloudNotePart', { note: move.note }) : '';
              return (
                <button
                  key={move.uci}
                  type="button"
                  className={`opening-candidate-btn cloud-book-move cloud-book-rank-${move.rank}`}
                  onClick={() => handlePlayBookMove(move.uci)}
                  disabled={playBlocked}
                  title={isAiTurn ? waitTitle : t('book.cloudMoveTitle', { site, note, score: scoreText, extra })}
                  aria-label={t('book.cloudMoveLabel', { move: moveText, score: scoreText, extra })}
                  data-testid={`cloud-book-move-${move.uci}`}
                >
                  <strong>{moveText}</strong>
                  <span className="opening-candidate-main">
                    <span>{winrateText || move.note || t('book.knownMove')}</span>
                    {move.note && winrateText && !forced ? <small>{move.note}</small> : null}
                  </span>
                  <em>{scoreText}</em>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="library-explorer-note" role="status">
            {cloudBook.status === 'loading'
              ? t('book.cloudAsking', { site })
              : cloudBook.status === 'error'
                ? t('book.cloudNoAnswer', { site })
                : t('book.cloudNotInBook')}
          </p>
        )}
        {cloudBookEnabled && cloudBook.status === 'error' ? (
          <button type="button" className="chip-btn cloud-book-toggle" onClick={cloudBookReading.retry} data-testid="cloud-book-retry">
            {t('book.cloudRetry')}
          </button>
        ) : null}
        {cloudBookEnabled && (cloudPv.status === 'loading' || cloudPv.status === 'error' || cloudPv.status === 'unknown') ? (
          <p className="library-explorer-note" role="status" data-testid="cloud-pv-status">
            {cloudPv.status === 'loading'
              ? t('book.lineLoading')
              : cloudPv.status === 'error'
                ? t('book.lineUnavailable')
                : t('book.lineNone')}
          </p>
        ) : null}
        {cloudBookEnabled && cloudPv.status === 'error' ? (
          <button type="button" className="chip-btn cloud-book-toggle" onClick={cloudPvReading.retry} data-testid="cloud-pv-retry">
            {t('book.lineRetry')}
          </button>
        ) : null}
        {cloudBookEnabled && cloudPv.status === 'ok' && cloudPv.line && cloudPvTokens ? (
          <div className="cloud-pv" data-testid="cloud-pv" data-depth={cloudPv.line.depth}>
            <div className="cloud-pv-head">
              <span>{t('book.line')}</span>
              <em title={t('book.lineDepthTitle', { site, depth: cloudPv.line.depth })}>
                {t('book.lineDepth', { depth: cloudPv.line.depth, score: formatCloudBookScore(cloudPv.line.score, sideToMove) })}
              </em>
            </div>
            {/* Each move plays the line up to it, like an engine line. */}
            <div className="cloud-pv-moves">
              <MoveLineStrip
                tokens={cloudPvTokens.tokens}
                remaining={cloudPvTokens.remaining}
                disabled={playBlocked}
                onPlay={(count) => handlePlayPvLine(cloudPv.line!.moves, count)}
                title={(_, token) => t('book.linePlayTitle', { move: token })}
                ariaLabel={(moveIndex, token) => t('book.linePlayLabel', { number: moveIndex + 1, move: token })}
                testId={(moveIndex) => `cloud-pv-move-${moveIndex}`}
              />
            </div>
          </div>
        ) : null}
        {cloudBookEnabled ? (
          <button
            type="button"
            className="chip-btn cloud-book-toggle"
            onClick={() => setCloudBookEnabled(false)}
            title={t('book.turnOffTitle', { site })}
            data-testid="cloud-book-disable"
          >
            {t('book.turnOff')}
          </button>
        ) : null}
      </div>
    </>
  );
}

export interface LibraryExplorerCardsProps {
  libraryExplorerStatus: string;
  libraryExplorerSkipped: number;
  retryLibraryExplorer: () => void;
  libraryPositionReport: LibraryPositionReport;
  handlePlayBookMove: (uci: string) => void;
  playBlocked: boolean;
  isAiTurn: boolean;
  board: BoardState;
  notationStyle: XiangqiNotationStyle;
  assistMode: AssistMode;
  openLibraryPanel: () => void;
  savedGames: SavedGame[];
  /** Opens a matching game at the position; false when it could not. */
  openMatch: (game: SavedGame, ply: number) => boolean;
}

export function LibraryExplorerCards({
  libraryExplorerStatus, libraryExplorerSkipped, retryLibraryExplorer, libraryPositionReport, handlePlayBookMove,
  playBlocked, isAiTurn, board, notationStyle, assistMode, openLibraryPanel, savedGames, openMatch,
}: LibraryExplorerCardsProps) {
  const { t } = useI18n();
  const noRecord = t('library.explorerNoRecord');
  return (
    <>
      {libraryExplorerStatus !== 'ready' || libraryExplorerSkipped > 0 ? (
        <p className="library-explorer-note" role="status" data-testid="library-explorer-status">
          {libraryExplorerStatus === 'loading' ? t('library.explorerChecking')
            : libraryExplorerStatus === 'error' ? t('library.explorerError')
              : t(libraryExplorerSkipped === 1 ? 'library.explorerSkippedOne' : 'library.explorerSkippedMany', { count: libraryExplorerSkipped })}
        </p>
      ) : null}
      {libraryExplorerStatus === 'error' ? (
        <button type="button" className="chip-btn library-explorer-retry" onClick={retryLibraryExplorer} data-testid="library-explorer-retry">
          {t('library.explorerRetry')}
        </button>
      ) : null}
      {libraryPositionReport.games > 0 ? (
        <div className="opening-candidates-card library-explorer-card">
          <div className="opening-candidates-head">
            <span>{t('library.explorerHeading')}</span>
            <strong>{libraryPositionReport.games}</strong>
          </div>
          {libraryPositionReport.moves.length > 0 ? (
            <div className="opening-candidates-list">
              {libraryPositionReport.moves.slice(0, assistMode === 'pro' ? 6 : 4).map((move) => {
                const moveText = formatLineInStyle(board, [move.uci], notationStyle, 1);
                const record = formatExplorerRecord(move, noRecord);
                return (
                  <button
                    key={move.uci}
                    type="button"
                    className="opening-candidate-btn"
                    onClick={() => handlePlayBookMove(move.uci)}
                    disabled={playBlocked}
                    title={isAiTurn ? t('library.explorerWaitAi') : t('library.explorerMoveTitle', { count: move.games })}
                    aria-label={t('library.explorerMoveLabel', { move: moveText, count: move.games, record })}
                    data-testid={`library-continuation-${move.uci}`}
                  >
                    <strong>{moveText}</strong>
                    <span className="opening-candidate-main">
                      <span>{t(move.games === 1 ? 'book.explorerGamesOne' : 'book.explorerGamesMany', { count: move.games })}</span>
                      <small>{record}</small>
                    </span>
                    <em>{Math.round((move.games / libraryPositionReport.games) * 100)}%</em>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="library-explorer-note">
              {libraryPositionReport.games === 1 ? t('library.explorerEndsOne') : t('library.explorerEndsMany', { count: libraryPositionReport.games })}
            </p>
          )}
          <LibraryMatches
            hits={libraryPositionReport.hits}
            total={libraryPositionReport.games}
            onOpenLibrary={openLibraryPanel}
            onOpen={(hit) => {
              const game = savedGames.find(game => game.id === hit.gameId);
              return Boolean(game) && openMatch(game!, hit.ply);
            }}
          />
        </div>
      ) : null}
    </>
  );
}
