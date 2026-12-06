type PgnToken = {
    text: string;
    start: number;
} & ({ kind: 'tag'; name: string; value: string } | { kind: 'comment' | 'escape' | 'text' });

/** A whole tag pair; the value is a quoted string because `]` is legal inside it. */
const TAG_PAIR_SOURCE = '\\[\\s*([A-Za-z][A-Za-z0-9_]*)\\s+"((?:\\\\.|[^"\\\\])*)"\\s*\\]';
const TAG_PAIR = new RegExp(TAG_PAIR_SOURCE, 'y');

/** CR alone also ends a line (old Mac files), or a `;` remark would swallow the rest. */
const LINE_END = /[\n\r]/g;

/** Index of the terminator of the line holding `from`, or the text length. */
export function pgnLineEnd(source: string, from: number): number {
    LINE_END.lastIndex = from;
    const terminator = LINE_END.exec(source);
    return terminator ? terminator.index : source.length;
}

/** A `%` is an escape line only at line start. */
export function atPgnLineStart(source: string, index: number): boolean {
    return index === 0 || source[index - 1] === '\n' || source[index - 1] === '\r';
}

const TAG_SECTION = /^\[/gm;

/** Where an unterminated `{` stops: the next game's tag section, or end of input. */
function nextTagSection(source: string, from: number): number {
    TAG_SECTION.lastIndex = from;
    for (let line = TAG_SECTION.exec(source); line; line = TAG_SECTION.exec(source)) {
        TAG_PAIR.lastIndex = line.index;
        if (TAG_PAIR.exec(source)) return line.index;
    }
    return source.length;
}

/**
 * Tokenizes a record, keeping tags and `{...}` comments whole. `{` is scanned by hand: an
 * unterminated one stops at the next game's tags (not end of input, not the opener), and one failed
 * search for `}` is latched for later openers so brace-heavy pastes stay linear.
 */
export function* pgnTokens(source: string): Generator<PgnToken> {
    const pattern = new RegExp(`;[^\\n\\r]*|^%[^\\n\\r]*|${TAG_PAIR_SOURCE}|[()]|[^\\s{}[\\]();]+|[{}[\\]]`, 'gm');
    let noBrace = false;
    for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
        const start = match.index;
        if (match[1] !== undefined) {
            yield { kind: 'tag', text: match[0], start, name: match[1], value: match[2] };
            continue;
        }
        let text = match[0];
        if (text === '{') {
            const close = noBrace ? -1 : source.indexOf('}', start + 1);
            if (close < 0) {
                noBrace = true;
                const stop = nextTagSection(source, start + 1);
                yield { kind: 'comment', text: source.slice(start, stop), start };
                pattern.lastIndex = stop;
                continue;
            }
            text = source.slice(start, close + 1);
            pattern.lastIndex = close + 1;
        }
        const kind = text[0] === '{' || text[0] === ';' ? 'comment'
            : text[0] === '%' && atPgnLineStart(source, start) ? 'escape' : 'text';
        yield { kind, text, start };
    }
}

export interface PgnMetadataSpan {
    start: number;
    /** Exclusive. */
    end: number;
    /** Body of a `{...}` comment or `;` remark; absent for tags and `%` escape lines. */
    comment?: string;
}

/**
 * Spans of tags, `{...}` comments, `;` remarks and `%` escape lines. An unterminated opener is
 * left in place so the moves after it are still read.
 */
export function* pgnMetadataSpans(source: string): Generator<PgnMetadataSpan> {
    const openers = /[[{;%]/g;
    // No closer after one opener means none after any later one; latching keeps this linear.
    let noBrace = false;
    let noBracket = false;
    for (let opener = openers.exec(source); opener; opener = openers.exec(source)) {
        const start = opener.index;
        let end: number;
        let comment: string | undefined;
        if (opener[0] === '%') {
            if (!atPgnLineStart(source, start)) continue;
            end = pgnLineEnd(source, start);
        } else if (opener[0] === ';') {
            end = pgnLineEnd(source, start);
            comment = source.slice(start + 1, end);
        } else if (opener[0] === '{') {
            const close = noBrace ? -1 : source.indexOf('}', start + 1);
            if (close < 0) { noBrace = true; continue; }
            end = close + 1;
            comment = source.slice(start + 1, close);
        } else {
            TAG_PAIR.lastIndex = start;
            const pair = TAG_PAIR.exec(source);
            if (pair) {
                end = start + pair[0].length;
            } else {
                // Malformed header: still not movetext.
                const close = noBracket ? -1 : source.indexOf(']', start + 1);
                if (close < 0) { noBracket = true; continue; }
                end = close + 1;
            }
        }
        yield comment === undefined ? { start, end } : { start, end, comment };
        openers.lastIndex = end;
    }
}

/** The first game of a record; comments before or between headers don't end it. */
export function firstPgnGame(source: string): { text: string; truncated: boolean; marker?: string } {
    // Fast path: no tag pair or result marker means there is no second game.
    if (!/\[\s*[A-Za-z]|1-0|0-1|1\/2-1\/2|\*/.test(source)) return { text: source, truncated: false };
    let depth = 0;
    let seenMoves = false;
    let marker: string | undefined;
    let end = source.length;
    for (const token of pgnTokens(source)) {
        if (token.kind === 'comment' || token.kind === 'escape') continue;
        if (marker !== undefined) { end = token.start; break; }
        if (token.kind === 'tag') {
            if (seenMoves && depth === 0) { end = token.start; break; }
            continue;
        }
        if (token.text === '(') { depth++; continue; }
        if (token.text === ')') { depth = Math.max(0, depth - 1); continue; }
        if (depth) continue;
        if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(token.text)) { marker = token.text; continue; }
        seenMoves = true;
    }
    return { text: source.slice(0, end), truncated: end < source.length, ...(marker ? { marker } : {}) };
}
