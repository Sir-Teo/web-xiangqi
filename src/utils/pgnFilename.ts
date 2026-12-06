import { formatPgnDate } from './gameExport';

/** Uses `formatPgnDate` so the filename agrees with the `[Date]` tag. */
export function pgnDownloadFilename(
    name?: string,
    when: Date = new Date(),
    fallback = 'game'
): string {
    const date = formatPgnDate(when).replace(/\./g, '-');
    const slug = String(name || fallback)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)
        // The slice can leave a trailing hyphen.
        .replace(/-+$/, '')
        || fallback;
    return `web-xiangqi-${date}-${slug}.pgn`;
}
