import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { lazy, Suspense, useEffect, useRef } from 'react';
import type { SavedGame } from '../utils/savedGameFormat';
import type { PieceStyle } from '../utils/pieceStyle';
import { keepTabWithin } from '../utils/focusTrap';
import { isComposingKey } from '../utils/keyboard';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import './StudyPracticeDialog.css';
import { IconX } from './icons';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/studyStartup';

const Practice = lazy(() => import('./StudyPractice').then(module => ({ default: module.StudyPractice })));

export function StudyPracticeDialog({ game, pieceStyle, notationStyle, onClose }: { game: SavedGame; pieceStyle: PieceStyle; notationStyle?: XiangqiNotationStyle; onClose: () => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.querySelector<HTMLButtonElement>('header button')?.focus({ preventScroll: true });
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      keepTabWithin(dialog.current, event);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [onClose]);
  return <>
    <div className="study-practice-backdrop" onClick={onClose} aria-hidden="true" />
    <div className="study-practice-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="study-practice-title" data-testid="study-practice-dialog">
      <header><h2 id="study-practice-title">{t('studyUi.practice.title')}</h2>
        <button type="button" aria-label={t('studyUi.practice.close')} onClick={onClose}><IconX width={18} height={18} /></button></header>
      <p className="study-practice-study-name">{game.label || game.opening || t('studyUi.practice.savedGame')}</p>
      <LazyPanelBoundary><Suspense fallback={<p role="status">{t('studyUi.practice.loading')}</p>}>
        <Practice game={game} pieceStyle={pieceStyle} notationStyle={notationStyle} />
      </Suspense></LazyPanelBoundary>
    </div>
  </>;
}
