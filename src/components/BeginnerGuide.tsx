import './BeginnerGuide.css';
import { IconCheck, IconX } from './icons';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogs';

export function BeginnerGuide({ letters, compact, onToggleLetters, onPlay, onImport, onLibrary, onLearn, onDismiss }: {
  letters: boolean;
  compact: boolean;
  onToggleLetters: () => void;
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
      <p>{t('guide.intro')}</p>
      <div className="beginner-guide-actions">

        <button type="button" className="chip-btn" onClick={onPlay}>{t('guide.playBeginner')}</button>
        <button type="button" className="chip-btn" onClick={onImport}>{t('guide.import')}</button>
        <button type="button" className="chip-btn" onClick={onLibrary}>{t('guide.library')}</button>
        <button type="button" className="chip-btn" onClick={event => { event.currentTarget.focus(); onLearn(); }}>{t('guide.learn')}</button>
        <button type="button" className="chip-btn letter-pieces-toggle" onClick={onToggleLetters} aria-pressed={letters}><IconCheck className="letter-pieces-check" />{t('guide.letters')}</button>
      </div>
      <p>{t('guide.howTo')}</p>
    </>
  );
  return (
    <section className="beginner-guide" aria-label={t('guide.label')} data-testid="beginner-guide">
      {compact ? <details><summary>{t('guide.compact')}</summary>{content}</details> : content}
    </section>
  );
}
