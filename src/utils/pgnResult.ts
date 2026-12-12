import { firstPgnGame } from './pgnText';
import { extractPgnHeaders } from './gameMetadata';
import { parseResultTag, type RecordedResult } from './recordedResult';

/** Read only the first game's top-level result, excluding notes and variations. */
export function extractPgnResult(text: string): { result?: RecordedResult; error?: 'resultInvalid' | 'resultDisagrees'; source?: string; hadMoreGames?: boolean } {
    const header = extractPgnHeaders(text).result;
    if (header !== undefined && header !== '*' && !parseResultTag(header)) return { error: 'resultInvalid' };
    const { marker, text: source, truncated: hadMoreGames } = firstPgnGame(text);
    if (header !== undefined && marker !== undefined && header !== marker) return { error: 'resultDisagrees' };
    return { result: parseResultTag(marker ?? header), source, hadMoreGames };
}
