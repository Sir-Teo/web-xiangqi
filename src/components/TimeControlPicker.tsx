import { useId, useState } from 'react';
import {
  formatPgnTimeControl,
  MAX_CLOCK_MINUTES,
  MAX_INCREMENT_SECONDS,
  MINUTE,
  parseTimeControl,
  SECOND,
  timeControlFrom,
} from '../utils/timeControl';
import { TIME_CONTROL_PRESETS, timeControlLabel } from '../utils/timeControlPresets';
import { useI18n } from '../i18n/react';
import './TimeControlPicker.css';
import '../i18n/messages/en/dialogs';

const PRESET_CHOICES = TIME_CONTROL_PRESETS.map(formatPgnTimeControl);

/** Whole numbers only, so "1.5" or "1e2" is refused rather than rounded. */
function wholeNumber(text: string): number {
  return /^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
}

/**
 * The New Game dialog's clock choice: none, a preset, or custom minutes and increment.
 * `onChange` gets 'none' or the PGN form; `onValidityChange` says whether Start may go ahead.
 */
export function TimeControlPicker({ choice, onChange, onValidityChange }: {
  choice: string;
  onChange: (choice: string) => void;
  onValidityChange: (valid: boolean) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const remembered = parseTimeControl(choice);
  const [custom, setCustom] = useState(() => Boolean(remembered) && !PRESET_CHOICES.includes(choice));
  const [minutes, setMinutes] = useState(() => String(remembered ? remembered.initialMs / MINUTE : 10));
  const [increment, setIncrement] = useState(() => String(remembered ? remembered.incrementMs / SECOND : 5));
  const customControl = timeControlFrom(wholeNumber(minutes), wholeNumber(increment));

  const pick = (next: string) => {
    setCustom(false);
    onValidityChange(true);
    onChange(next);
  };
  const applyCustom = (nextMinutes: string, nextIncrement: string) => {
    const control = timeControlFrom(wholeNumber(nextMinutes), wholeNumber(nextIncrement));
    onValidityChange(Boolean(control));
    if (control) onChange(formatPgnTimeControl(control));
  };

  // A preset reads "10+5" on screen; its spelled-out form follows as hidden text, so the
  // accessible name starts with what is shown.
  const pills: Array<{ key: string; label: string; spelled?: string; pressed: boolean; onClick: () => void }> = [
    { key: 'none', label: t('dlg.newGame.noClock'), pressed: !custom && choice === 'none', onClick: () => pick('none') },
    ...TIME_CONTROL_PRESETS.map((control, index) => ({
      key: PRESET_CHOICES[index],
      label: timeControlLabel(control),
      spelled: t('dlg.newGame.clockPreset', { minutes: control.initialMs / MINUTE, seconds: control.incrementMs / SECOND }),
      pressed: !custom && choice === PRESET_CHOICES[index],
      onClick: () => pick(PRESET_CHOICES[index]),
    })),
    {
      key: 'custom', label: t('dlg.newGame.customClock'), pressed: custom,
      onClick: () => { setCustom(true); applyCustom(minutes, increment); },
    },
  ];

  return (
    <div className="new-game-strength-section new-game-clock-section" data-testid="new-game-clock">
      <p className="new-game-strength-label" id={`${id}-label`}>{t('dlg.newGame.timeControl')}</p>
      <div className="new-game-clock-pills" role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
        {pills.map((pill) => (
          <button
            key={pill.key}
            type="button"
            className={`new-game-strength-btn new-game-clock-btn ${pill.pressed ? 'new-game-strength-btn-active' : ''}`}
            aria-pressed={pill.pressed}
            onClick={pill.onClick}
            data-testid={`new-game-clock-${pill.key}`}
          >
            {pill.label}
            {pill.spelled ? <span className="sr-only"> {pill.spelled}</span> : null}
          </button>
        ))}
      </div>
      {custom && (
        <div className="new-game-clock-custom">
          <label>
            {t('dlg.newGame.clockMinutes')}
            <input
              type="number" inputMode="numeric" min={1} max={MAX_CLOCK_MINUTES} step={1}
              value={minutes}
              onChange={(event) => { setMinutes(event.target.value); applyCustom(event.target.value, increment); }}
              aria-invalid={customControl ? undefined : true}
              aria-describedby={customControl ? undefined : `${id}-error`}
              data-testid="new-game-clock-minutes"
            />
          </label>
          <label>
            {t('dlg.newGame.clockIncrement')}
            <input
              type="number" inputMode="numeric" min={0} max={MAX_INCREMENT_SECONDS} step={1}
              value={increment}
              onChange={(event) => { setIncrement(event.target.value); applyCustom(minutes, event.target.value); }}
              aria-invalid={customControl ? undefined : true}
              aria-describedby={customControl ? undefined : `${id}-error`}
              data-testid="new-game-clock-increment"
            />
          </label>
          {!customControl && <p className="new-game-line-error" id={`${id}-error`} role="alert">{t('dlg.newGame.clockInvalid', { minutes: MAX_CLOCK_MINUTES, seconds: MAX_INCREMENT_SECONDS })}</p>}
        </div>
      )}
      <p className="new-game-clock-hint" id={`${id}-hint`}>{t('dlg.newGame.clockHint')}</p>
    </div>
  );
}
