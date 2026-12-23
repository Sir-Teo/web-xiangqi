import { BLACK_GENERAL_GLYPH, RED_GENERAL_GLYPH } from '../utils/pieceStyle';
import { useEffect, useRef } from 'react';
import type { GameResult } from '../hooks/useXiangqi';
import { focusDialogStart, keepTabWithin } from '../utils/focusTrap';
import { isComposingKey } from '../utils/keyboard';
import type { MessageKey, Translate } from '../i18n/core';
import type { RulingGameOverReason } from '../utils/engineRuling';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogsStartup';
import '../i18n/messages/en/dialogs';

interface GameOverModalProps {
  result: GameResult;
  /** `timeout`: the loser's flag fell. A ruling reason: the engine ruled on a repetition. */
  reason?: 'checkmate' | 'stalemate' | 'timeout' | 'resignation' | 'result' | RulingGameOverReason;
  onNewGame: () => void;
  onReview: () => void;
  /** Closes the dialog and leaves the final position on the board. */
  onViewBoard: () => void;
}

// The winner's general as the board draws it: ivory with the side's own ink.
const RESULT_CONFIG: Record<NonNullable<GameResult>, { title: MessageKey; tone: 'red' | 'black' | 'draw' }> = {
  'red-wins':   { title: 'dlg.gameOver.redWins',   tone: 'red' },
  'black-wins': { title: 'dlg.gameOver.blackWins', tone: 'black' },
  'draw':       { title: 'dlg.gameOver.draw',      tone: 'draw' },
};

const RULING_SUBTITLES: Record<RulingGameOverReason, MessageKey> = {
  'perpetual-check': 'dlg.gameOver.perpetualCheck',
  'perpetual-chase': 'dlg.gameOver.perpetualChase',
  ruled: 'dlg.gameOver.ruled',
  repetition: 'dlg.gameOver.repetition',
  'mutual-check': 'dlg.gameOver.mutualCheck',
  rule60: 'dlg.gameOver.rule60',
  material: 'dlg.gameOver.material',
};

function resultSubtitle(result: NonNullable<GameResult>, reason: GameOverModalProps['reason'], t: Translate) {
  if (reason && reason in RULING_SUBTITLES) return t(RULING_SUBTITLES[reason as RulingGameOverReason]);
  if (result === 'draw') return t('dlg.gameOver.drawn');
  if (reason === 'checkmate') return t('dlg.gameOver.checkmate');
  if (reason === 'stalemate') return t('dlg.gameOver.stalemate');
  if (reason === 'timeout') return t('dlg.gameOver.timeout');
  if (reason === 'resignation') return t('dlg.gameOver.resignation');
  return t('dlg.gameOver.result');
}

export function GameOverModal({ result, reason, onNewGame, onReview, onViewBoard }: GameOverModalProps) {
  const { t } = useI18n();
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!result) return;
    const focusInitialElement = () => {
      if (modalRef.current?.contains(document.activeElement)) return;
      focusDialogStart(modalRef.current, primaryButtonRef.current, titleRef.current);
    };
    focusInitialElement();
    const frame = window.requestAnimationFrame(focusInitialElement);
    const retryTimer = window.setTimeout(focusInitialElement, 80);

    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onViewBoard();
        return;
      }

      keepTabWithin(modalRef.current, event);
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retryTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onViewBoard, result]);

  if (!result) return null;
  const cfg = RESULT_CONFIG[result];
  const subtitle = resultSubtitle(result, reason, t);

  return (
    <div className="game-over-backdrop">
      <div
        className="game-over-modal"
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
        aria-describedby="game-over-subtitle"
      >
        <div className={`game-over-icon game-over-icon-${cfg.tone}`} aria-hidden="true">
          {/* The winner's own general, on the winner's colour. */}
          {result === 'red-wins'
            ? RED_GENERAL_GLYPH
            : result === 'black-wins' ? BLACK_GENERAL_GLYPH : '＝'}
        </div>
        <h2 className="game-over-title" id="game-over-title" ref={titleRef} tabIndex={-1}>{t(cfg.title)}</h2>
        <p className="game-over-subtitle" id="game-over-subtitle">{subtitle}</p>
        <div className="game-over-actions">
          <button
            className="game-over-btn game-over-btn-primary"
            type="button"
            onClick={onNewGame}
            ref={primaryButtonRef}
          >
            {t('game.newGame')}
          </button>
          <button
            className="game-over-btn game-over-btn-secondary"
            type="button"
            onClick={onReview}
          >
            {t('tab.review')}
          </button>
          <button
            className="game-over-btn game-over-btn-secondary"
            type="button"
            onClick={onViewBoard}
            data-testid="game-over-view-board"
          >
            {t('dlg.gameOver.viewBoard')}
          </button>
        </div>
      </div>
    </div>
  );
}
