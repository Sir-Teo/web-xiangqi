import { GAME_METADATA_FIELDS, MAX_METADATA_FIELD_LENGTH, type GameMetadata } from '../utils/gameMetadata';
import type { ReactNode } from 'react';
import type { MessageKey } from '../i18n/core';
import { useI18n } from '../i18n/react';
import './GameMetadataEditor.css';
import '../i18n/messages/en/study';
import '../i18n/messages/en/studyStartup';

const labels: Record<typeof GAME_METADATA_FIELDS[number], MessageKey> = {
  redPlayer: 'studyUi.metadata.redPlayer', blackPlayer: 'studyUi.metadata.blackPlayer', event: 'studyUi.metadata.event',
  site: 'studyUi.metadata.site', date: 'studyUi.metadata.date', round: 'studyUi.metadata.round',
  redRating: 'studyUi.metadata.redRating', blackRating: 'studyUi.metadata.blackRating',
  timeControl: 'studyUi.metadata.timeControl', annotator: 'studyUi.metadata.annotator',
  termination: 'studyUi.metadata.termination',
};
const placeholders: Partial<Record<keyof GameMetadata, MessageKey>> = {
  date: 'studyUi.metadata.datePlaceholder',
  redRating: 'studyUi.metadata.ratingPlaceholder', blackRating: 'studyUi.metadata.ratingPlaceholder',
  timeControl: 'studyUi.metadata.timeControlPlaceholder', annotator: 'studyUi.metadata.annotatorPlaceholder',
  termination: 'studyUi.metadata.terminationPlaceholder',
};

export function GameMetadataEditor({ metadata, onChange, children }: {
  metadata?: GameMetadata;
  onChange: (metadata: GameMetadata) => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const players = [metadata?.redPlayer, metadata?.blackPlayer].filter(Boolean).join(' · ');
  return <details className="game-metadata" data-testid="game-metadata">
    <summary>{t('studyUi.metadata.summary')}{players && <span title={players}>{players}</span>}</summary>
    <p>{t('studyUi.metadata.intro')}</p>
    <div className="game-metadata-fields">
      {GAME_METADATA_FIELDS.map(field => {
        const placeholder = placeholders[field];
        return <label key={field}>
          {t(labels[field])}
          <input value={metadata?.[field] ?? ''} maxLength={MAX_METADATA_FIELD_LENGTH}
            onChange={event => onChange({ ...metadata, [field]: event.target.value })}
            placeholder={placeholder && t(placeholder)}
            autoComplete="off" />
        </label>;
      })}
    </div>
    {children}
  </details>;
}
