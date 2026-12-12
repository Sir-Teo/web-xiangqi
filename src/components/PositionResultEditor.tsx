import { useId } from 'react';
import { normalizeRecordedResult, type RecordedResult } from '../utils/recordedResult';
import { useI18n } from '../i18n/react';
import './PositionResultEditor.css';
import '../i18n/messages/en/studyStartup';

export function PositionResultEditor({ value, automaticResult, target, disabled, onChange }: {
  value?: RecordedResult;
  automaticResult?: RecordedResult;
  target: string;
  disabled: boolean;
  onChange: (result: RecordedResult | undefined) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return <div className="position-result-editor" data-testid="position-result-editor">
    <label htmlFor={id}>{t('studyUi.result.label')} <span>{target}</span></label>
    <select id={id} value={automaticResult ?? value ?? ''} disabled={disabled || Boolean(automaticResult)}
      aria-describedby={`${id}-help`} onChange={event => onChange(normalizeRecordedResult(event.target.value))}>
      <option value="">{t('studyUi.result.notRecorded')}</option>
      <option value="red-wins">{t('studyUi.result.redWins')}</option>
      <option value="black-wins">{t('studyUi.result.blackWins')}</option>
      <option value="draw">{t('studyUi.result.draw')}</option>
    </select>
    <p id={`${id}-help`}>{automaticResult ? t('studyUi.result.automatic')
      : disabled ? t('studyUi.result.paused')
        : t('studyUi.result.help')}</p>
  </div>;
}
