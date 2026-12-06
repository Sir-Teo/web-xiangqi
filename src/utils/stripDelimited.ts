/**
 * Replaces each `open...close` run in one linear pass (the equivalent regex is quadratic on
 * unclosed openers); unclosed runs are left intact.
 */
export function stripDelimited(text: string, open: string, close: string, replacement = ' '): string {
    if (!text.includes(open)) return text;

    let out = '';
    let index = 0;
    for (;;) {
        const start = text.indexOf(open, index);
        if (start < 0) return out + text.slice(index);
        const end = text.indexOf(close, start + open.length);
        if (end < 0) return out + text.slice(index);
        out += text.slice(index, start) + replacement;
        index = end + close.length;
    }
}

