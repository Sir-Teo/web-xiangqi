import { pgnTokens } from './pgnText';
import { normalizeGameMetadata, type GameMetadata } from './gameMetadata';

/**
 * Reading PGN headers into game details, for imports and the library.
 */

/** Read the leading PGN headers only; comments and later games cannot supply tags. */
export function extractPgnHeaders(text: string): Record<string, string> {
  const tags: Record<string, string> = {};
  // No '[' means no tags; skip tokenizing header-free records.
  if (!text.includes('[')) return tags;
  for (const token of pgnTokens(text)) {
    if (token.kind === 'comment' || token.kind === 'escape') continue;
    if (token.kind !== 'tag') break;
    tags[token.name.toLowerCase()] = token.value.replace(/\\(["\\])/g, '$1');
  }
  return tags;
}

export function extractPgnMetadata(text: string): GameMetadata | undefined {
  const tags = extractPgnHeaders(text);
  return normalizeGameMetadata({
    redPlayer: tags.red ?? tags.white,
    blackPlayer: tags.black,
    redRating: tags.redelo ?? tags.whiteelo,
    blackRating: tags.blackelo,
    event: tags.event,
    site: tags.site,
    date: tags.date,
    round: tags.round,
    timeControl: tags.timecontrol,
    annotator: tags.annotator,
    termination: tags.termination,
  });
}

export function formatRatedPlayer(name: string | undefined, rating: string | undefined, fallback: string): string {
  return `${name || fallback}${rating ? ` (${rating})` : ''}`;
}
