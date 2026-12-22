import { truncateText } from './truncateText';

/** Tournament facts, separate from the study's editable library label. */
export interface GameMetadata {
  redPlayer?: string;
  blackPlayer?: string;
  redRating?: string;
  blackRating?: string;
  event?: string;
  site?: string;
  date?: string;
  round?: string;
  timeControl?: string;
  annotator?: string;
  /** PGN Termination: how the game ended when the moves don't say, e.g. "time forfeit". */
  termination?: string;
  /** The side the reader played (`utils/playerSide`), not a tournament fact. */
  yourSide?: 'red' | 'black' | 'none';
}
export const GAME_METADATA_FIELDS = ['redPlayer', 'blackPlayer', 'redRating', 'blackRating', 'event', 'site', 'date', 'round', 'timeControl', 'annotator', 'termination'] as const;
export const MAX_METADATA_FIELD_LENGTH = 256;

export function normalizeGameMetadata(value: unknown): GameMetadata | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const metadata: GameMetadata = {};
  for (const field of GAME_METADATA_FIELDS) {
    if (typeof record[field] !== 'string') continue;
    // Strip control characters from untrusted PGN and backup fields.
    // eslint-disable-next-line no-control-regex
    const text = truncateText(record[field].replace(/[\u0000-\u001f\u007f]/g, ' ').trim(), MAX_METADATA_FIELD_LENGTH);
    if (text) metadata[field] = text;
  }
  if (record.yourSide === 'red' || record.yourSide === 'black' || record.yourSide === 'none') metadata.yourSide = record.yourSide;
  return Object.keys(metadata).length ? metadata : undefined;
}
