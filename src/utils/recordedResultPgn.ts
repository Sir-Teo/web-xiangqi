import { normalizeRecordedResult, RESULT_TAG, type RecordedResult } from './recordedResult';

/**
 * Recorded results as PGN result tags, for imports and exports.
 */

export function parseResultTag(value: unknown): RecordedResult | undefined {
    return value === '1-0' ? 'red-wins' : value === '0-1' ? 'black-wins' : value === '1/2-1/2' ? 'draw' : undefined;
}

export function recordedResultPgn(value: unknown): string {
    const result = normalizeRecordedResult(value);
    return result ? `[%xqresult ${RESULT_TAG[result]}]` : '';
}

export function readRecordedResultPgn(comment: string): RecordedResult | undefined {
    return parseResultTag(/\[%xqresult\s+(1\/2-1\/2|1-0|0-1)\s*\]/.exec(comment)?.[1]);
}
