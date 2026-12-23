/** Hint, Take back and Resign during a game against the computer. Loaded when such a game starts. */
import { useEffect, useState } from 'react';
import { IconSkipBack, IconSpark } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/controlsStartup';
import '../../i18n/messages/en/shellDeferred';
import './PlayActions.css';

const CONFIRM_MS = 4000;

const FlagIcon = () => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 22V3h13l-3 5 3 5H5" /></svg>
);

/** Asks once more before it ends the game: the second press resigns; waiting or leaving cancels. */
export function ResignButton({ canResign, onResign, className }: { canResign: boolean; onResign: () => void; className: string }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  if (asking && !canResign) setAsking(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = window.setTimeout(() => setAsking(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [asking]);
  return (
    <button type="button" className={`${className} ${asking ? 'resign-asking' : ''}`} disabled={!canResign}
      onClick={() => { if (asking) onResign(); setAsking(!asking); }} onBlur={() => setAsking(false)}
      title={t('play.resignTitle')} data-testid="resign-btn">
      <FlagIcon /> <span aria-live="polite">{t(asking ? 'play.resignConfirm' : 'play.resign')}</span>
    </button>
  );
}

export interface PlayActionsProps {
  runHint: () => void;
  canHint: boolean;
  isAiTurn: boolean;
  handleTakeBack: () => void;
  canTakeBack: boolean;
  handleResign: () => void;
  canResign: boolean;
}

/** The phone's row of the three, by the thumb, above the move buttons. */
export function PhonePlayActions({ runHint, canHint, isAiTurn, handleTakeBack, canTakeBack, handleResign, canResign }: PlayActionsProps) {
  const { t } = useI18n();
  return (
    <div className="phone-play-actions" role="group" aria-label={t('play.actions')}>
      <button type="button" className="phone-play-btn" onClick={runHint} disabled={!canHint}
        title={canHint ? t('play.hintTitle') : isAiTurn ? t('bar.hintWait') : t('bar.hintNone')} data-testid="mobile-hint-btn">
        <IconSpark aria-hidden="true" focusable="false" /> <span>{t('game.hint')}</span>
      </button>
      <button type="button" className="phone-play-btn" onClick={handleTakeBack} disabled={!canTakeBack}
        title={canTakeBack ? t('play.takeBackTitle') : t('bar.takeBackNone')} data-testid="mobile-take-back-btn">
        <IconSkipBack aria-hidden="true" focusable="false" /> <span>{t('game.takeBack')}</span>
      </button>
      <ResignButton className="phone-play-btn" canResign={canResign} onResign={handleResign} />
    </div>
  );
}
