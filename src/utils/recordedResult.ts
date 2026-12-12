/** A declared game outcome, distinct from an engine score or the current board. */
export type RecordedResult = 'red-wins' | 'black-wins' | 'draw';
export const RESULT_TAG: Record<RecordedResult, string> = { 'red-wins': '1-0', 'black-wins': '0-1', draw: '1/2-1/2' };
export function normalizeRecordedResult(value: unknown): RecordedResult | undefined {
    return value === 'red-wins' || value === 'black-wins' || value === 'draw' ? value : undefined;
}
/** The library's legacy endpoint result uses shorter side names. */
export function recordedResultFromSavedResult(value: unknown): RecordedResult | undefined {
    return value === 'red' ? 'red-wins' : value === 'black' ? 'black-wins' : value === 'draw' ? 'draw' : undefined;
}
