/** Library filter matching: every whitespace-separated term must appear, so queries can span fields. */

/** Truncated so a large accidental paste can't freeze filtering (cost is terms × text × games). */
export const MAX_SEARCH_QUERY_LENGTH = 200;

export function toSearchTerms(query: string | null | undefined): string[] {
    return String(query ?? '')
        .slice(0, MAX_SEARCH_QUERY_LENGTH)
        .trim()
        .toLowerCase()
        .normalize('NFC')
        .split(/\s+/)
        .filter(Boolean);
}

/** Same case and Unicode form as query terms. */
export function toSearchText(parts: Array<string | null | undefined>): string {
    return parts.filter((part): part is string => Boolean(part)).join(' ').toLowerCase().normalize('NFC');
}

export function matchesSearchTerms(haystack: string, terms: string[]): boolean {
    if (terms.length === 0) return true;
    const text = haystack.toLowerCase().normalize('NFC');
    return terms.every((term) => text.includes(term));
}
