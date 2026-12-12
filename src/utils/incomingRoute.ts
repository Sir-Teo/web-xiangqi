/**
 * Where a file opened with the installed app (the manifest's `file_handlers`) or an item shared
 * to it (`share_target`) should land. Only the decision is here; `incomingDelivery.ts` acts on it.
 *
 * - XQF and CBR files, and a single game as text, go to the New Game dialog's import box, the
 *   same as a file picked there.
 * - A CBL library, a PGN with several games or a text too large for the box goes to the
 *   library's collection import, which lists the games.
 * - A FEN is loaded onto the board, as the dialog's FEN field would.
 * - A link to this board opens as the link itself would.
 */
import { MAX_MOVE_IMPORT_TEXT_LENGTH } from './moveImport';
import { firstPgnGame } from './pgnText';
import { readShareParams } from './shareUrl';

export type IncomingFileKind = 'xqf' | 'cbr' | 'cbl' | 'pgn' | 'fen' | 'text' | 'unknown';

/** What arrived: files, and a share's text fields. */
export interface IncomingDelivery {
    files: File[];
    title?: string;
    text?: string;
    url?: string;
}

export type IncomingRoute =
    /** The import box reads it: text fills the box, XQF and CBR open on the board. */
    | { kind: 'file'; file: File }
    /** Several games, for the library's collection import. */
    | { kind: 'collection'; file: File }
    | { kind: 'fen'; fen: string }
    /** Shared text for the import box. */
    | { kind: 'text'; text: string }
    /** A link to this board, rebased onto the running app. */
    | { kind: 'link'; href: string }
    | { kind: 'foreign-link'; href: string }
    | { kind: 'unsupported'; name: string }
    | { kind: 'empty' };

/** The published app: its links open in any copy of it. */
export const CANONICAL_APP_URL = 'https://teozeng.dev/web-xiangqi/';
/** The parameters a share link carries (`shareUrl.ts`); a link without any shows nothing new. */
const SHARE_LINK_PARAMS = ['fen', 'moves', 'tree', 'note', 'rootResult'];
const FEN_PLACEMENT = /^[rnbakcpRNBAKCP1-9]+(?:\/[rnbakcpRNBAKCP1-9]+){9}$/;
const LINK = /https?:\/\/[^\s<>"'）】」]+/g;
/** How much of an unnamed file is checked for NUL bytes before it is read as text. */
const TEXT_SNIFF_BYTES = 4096;

export function incomingFileKind(name: string, type = ''): IncomingFileKind {
    const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
    switch (extension) {
        case 'xqf': case 'cbr': case 'cbl': case 'pgn': case 'fen': return extension;
        case 'txt': case 'text': return 'text';
    }
    if (/^application\/(?:x-|vnd\.)?chess-pgn$/i.test(type)) return 'pgn';
    if (/^text\//i.test(type)) return 'text';
    return 'unknown';
}

function startsWith(bytes: Uint8Array, magic: string): boolean {
    return bytes.length >= magic.length && [...magic].every((letter, index) => bytes[index] === letter.charCodeAt(0));
}

/** The binary formats by their first bytes, for a file whose name says nothing. */
export function sniffGameFile(head: Uint8Array): 'xqf' | 'cbr' | 'cbl' | null {
    if (startsWith(head, 'CCBridgeLibrary')) return 'cbl';
    if (startsWith(head, 'CCBridge')) return 'cbr';
    if (startsWith(head, 'XQ')) return 'xqf';
    return null;
}

/**
 * The position in a FEN on its own, or null for anything else. A `.fen` file may hold one
 * position per line; the first is taken. Text with any other line is a record, not a position.
 */
export function fenFromText(text: string): string | null {
    const lines = text.split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return null;
    const positions = lines.map((line) => line.replace(/^fen\s*[:=]\s*/i, ''));
    for (const line of positions) {
        const fields = line.split(/\s+/);
        if (fields.length > 6 || !FEN_PLACEMENT.test(fields[0])) return null;
        if (fields[1] !== undefined && !/^[wbr]$/i.test(fields[1])) return null;
    }
    return positions[0];
}

/** A PGN (or any record the import box reads) with a second game after the first. */
export function holdsSeveralGames(text: string): boolean {
    const first = firstPgnGame(text);
    if (!first.truncated) return false;
    const rest = text.slice(first.text.length);
    return /\[\s*[A-Za-z]\w*\s+"|(?:^|\s)1\s*\.(?!\d)/.test(rest);
}

export function linksIn(text: string | undefined): string[] {
    return [...(text ?? '').matchAll(LINK)].map((match) => match[0].replace(/[.,;:!?)\]]+$/, ''));
}

/**
 * A share link to this board (here or at the published address), as the same link on the running
 * app; null for anything else, including a link to the app that carries no position.
 */
export function appLinkTarget(candidate: string, appUrl: string): string | null {
    let url: URL;
    try {
        url = new URL(candidate.trim());
    } catch {
        return null;
    }
    const app = new URL(appUrl);
    const home = [app, new URL(CANONICAL_APP_URL)].some((base) => url.origin === base.origin
        && (url.pathname === base.pathname || url.pathname === `${base.pathname}index.html`));
    if (!home) return null;
    const params = readShareParams(url);
    if (!SHARE_LINK_PARAMS.some((name) => params.has(name))) return null;
    return new URL(`${app.pathname}${url.search}${url.hash}`, app.origin).href;
}

/** Text that is a record or a position; `file` is where it came from, if anywhere. */
function routeRecordText(text: string, file: File | null): IncomingRoute {
    const fen = fenFromText(text);
    if (fen) return { kind: 'fen', fen };
    if (text.length > MAX_MOVE_IMPORT_TEXT_LENGTH || holdsSeveralGames(text)) {
        return { kind: 'collection', file: file ?? new File([text], 'shared.pgn', { type: 'application/x-chess-pgn' }) };
    }
    return file ? { kind: 'file', file } : { kind: 'text', text };
}

export async function routeIncomingFile(file: File): Promise<IncomingRoute> {
    let kind = incomingFileKind(file.name, file.type);
    const head = new Uint8Array(await file.slice(0, TEXT_SNIFF_BYTES).arrayBuffer());
    const sniffed = sniffGameFile(head);
    // Two letters are too weak a sign to overrule a text file's name; CCBridge's eight are not.
    if (kind === 'unknown' || (kind === 'text' && sniffed !== 'xqf')) kind = sniffed ?? kind;
    if (kind === 'cbl') return { kind: 'collection', file };
    if (kind === 'xqf' || kind === 'cbr') return { kind: 'file', file };
    // Text from here on: an unnamed file must read as text.
    if (kind === 'unknown' && head.includes(0)) return { kind: 'unsupported', name: file.name };
    if (file.size > MAX_MOVE_IMPORT_TEXT_LENGTH) {
        return kind === 'fen' ? { kind: 'unsupported', name: file.name } : { kind: 'collection', file };
    }
    return routeRecordText(await file.text(), file);
}

/** A share's text fields: a link to this board first, then a record or a position. */
export function routeSharedFields(fields: Omit<IncomingDelivery, 'files'>, appUrl: string): IncomingRoute {
    for (const candidate of [fields.url ?? '', ...linksIn(fields.text), ...linksIn(fields.title)]) {
        const href = candidate && appLinkTarget(candidate, appUrl);
        if (href) return { kind: 'link', href };
    }
    const text = fields.text?.trim() ?? '';
    const onlyLink = /^https?:\/\/\S+$/.test(text);
    if (text && !onlyLink) return routeRecordText(text, null);
    const elsewhere = fields.url?.trim() || (onlyLink ? text : '');
    return elsewhere ? { kind: 'foreign-link', href: elsewhere } : { kind: 'empty' };
}

/**
 * The route for a delivery: its first file that can be opened (one at a time, as a drop on the
 * import box takes one), or its text. `skipped` counts the other files.
 */
export async function routeIncoming(delivery: IncomingDelivery, appUrl: string): Promise<{ route: IncomingRoute; skipped: number }> {
    const { files } = delivery;
    if (!files.length) return { route: routeSharedFields(delivery, appUrl), skipped: 0 };
    let refused: IncomingRoute | null = null;
    for (const file of files) {
        const route = await routeIncomingFile(file);
        if (route.kind !== 'unsupported') return { route, skipped: files.length - 1 };
        refused ??= route;
    }
    return { route: refused!, skipped: 0 };
}
