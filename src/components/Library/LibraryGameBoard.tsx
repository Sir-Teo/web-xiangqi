import { memo } from 'react';
import type { SavedGame } from '../../utils/gameLibrary';
import { isRedPiece, parseFenBoard, parseMove, START_POSITION_FEN } from '../../utils/xiangqi';

/**
 * The saved position in miniature. Pieces are dots drawn as one path a side, so a hundred
 * cards stay cheap; at this size letters could not be read anyway.
 */
export const LibraryGameBoard = memo(function LibraryGameBoard({ game }: { game: SavedGame }) {
  const board = parseFenBoard(game.startFen ?? START_POSITION_FEN);
  for (const uci of game.moves.slice(0, game.cursorPly ?? game.moves.length)) {
    const move = parseMove(uci);
    if (!move) break;
    board[move.toRank][move.toFile] = board[move.fromRank][move.fromFile];
    board[move.fromRank][move.fromFile] = '';
  }
  const flipped = game.gameMode === 'PvAI-Red';
  const dots = { red: '', black: '' };
  board.forEach((row, rank) => row.forEach((piece, file) => {
    if (!piece) return;
    const x = 5 + (flipped ? 8 - file : file) * 6;
    const y = 5 + (flipped ? rank : 9 - rank) * 6;
    dots[isRedPiece(piece) ? 'red' : 'black'] += `M${x - 2.4} ${y}a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0`;
  }));
  return <svg className="lib-card-board" viewBox="0 0 58 64" aria-hidden="true" focusable="false">
    <rect width="58" height="64" rx="3" fill="#ead3a5" />
    <path d="M5 5H53M5 11H53M5 17H53M5 23H53M5 29H53M5 35H53M5 41H53M5 47H53M5 53H53M5 59H53M5 5V59M53 5V59M11 5V29M17 5V29M23 5V29M29 5V29M35 5V29M41 5V29M47 5V29M11 35V59M17 35V59M23 35V59M29 35V59M35 35V59M41 35V59M47 35V59"
      stroke="#85714f" strokeWidth="0.4" fill="none" />
    <path d={dots.red} fill="#b3261e" /><path d={dots.black} fill="#292824" />
  </svg>;
});
