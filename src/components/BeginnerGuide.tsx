import './BeginnerGuide.css';
import { IconX } from './icons';
import { PieceStylePicker } from './PieceStylePicker';
import type { PieceStyle } from '../utils/pieceStyle';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogs';

/** The first visit: one way to start a game, three smaller ways in, and how the pieces look. */
export function BeginnerGuide({ pieceStyle, compact, onPieceStyle, onPlay, onImport, onLibrary, onLearn, onDismiss }: {
  pieceStyle: PieceStyle;
  /** Folded behind its title, where the board needs the height. */
  compact: boolean;
  onPieceStyle: (style: PieceStyle) => void;
  onPlay: () => void;
  onImport: () => void;
  onLibrary: () => void;
  onLearn: () => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const content = (
    <>
      <div className="beginner-guide-heading">
        <strong>{t('guide.title')}</strong>
        <button type="button" onClick={onDismiss} aria-label={t('guide.dismiss')}><IconX width={18} height={18} /></button>
      </div>
      <div className="beginner-guide-actions">
        <button type="button" className="chip-btn chip-btn-primary beginner-guide-play" onClick={onPlay}>{t('guide.playBeginner')}</button>
        <button type="button" className="chip-btn" onClick={event => { event.currentTarget.focus(); onLearn(); }}>{t('guide.learn')}</button>
        <button type="button" className="chip-btn" onClick={onImport}>{t('guide.import')}</button>
        <button type="button" className="chip-btn" onClick={onLibrary}>{t('guide.library')}</button>
      </div>
      <PieceStylePicker value={pieceStyle} onChange={onPieceStyle} label={t('guide.pieces')} id="guide-piece-style" />
      <p>{t('guide.howTo')}</p>
    </>
  );
  return (
    <section className="beginner-guide" aria-label={t('guide.label')} data-testid="beginner-guide">
      {compact ? <details><summary>{t('guide.compact')}</summary>{content}</details> : content}
    </section>
  );
}
