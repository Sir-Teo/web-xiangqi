import type { Translate } from '../i18n/core';
import { utilsEnglishTranslate } from '../i18n/utilsEnglish';
import '../i18n/messages/en/utilsTextStartup';

/** Supplied PGN annotations, independent of the engine's current move grade. */
export type MoveGlyphs = { nags?: number[] };

const suffixes: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
const symbols: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 10: '=', 13: '∞', 14: '+=', 15: '=+', 16: '±', 17: '∓', 18: '+−', 19: '−+' };
/** Codes 0-19 are described (`ut.glyph.<code>`); other codes are named by number. */
type DescribedGlyph = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19;
const isDescribedGlyph = (code: number): code is DescribedGlyph => Number.isInteger(code) && code >= 0 && code <= 19;

/** PGN defines the complete code space as integers 0–255; keep unknown codes. */
export function normalizeMoveGlyphs(value: unknown): number[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const unique = new Set<number>();
    for (const code of value) {
        if (typeof code === 'number' && Number.isInteger(code) && code >= 0 && code <= 255) unique.add(code);
        if (unique.size === 256) break;
    }
    return unique.size ? [...unique] : undefined;
}

export function parsePgnGlyph(token: string): number | undefined {
    if (Object.hasOwn(suffixes, token)) return suffixes[token];
    if (!/^\$\d+$/.test(token)) return undefined;
    const code = Number(token.slice(1));
    return Number.isInteger(code) && code >= 0 && code <= 255 ? code : undefined;
}

/** The parser owns this mutable target until it hands the tree to the app. */
export function appendPgnGlyph(target: MoveGlyphs, token: string): boolean {
    const code = parsePgnGlyph(token);
    if (code === undefined) return false;
    if (!target.nags) target.nags = [code];
    else if (!target.nags.includes(code)) target.nags.push(code);
    return true;
}

export function glyphSymbol(code: number): string { return symbols[code] ?? `$${code}`; }
export function describeGlyph(code: number, t: Translate = utilsEnglishTranslate): string {
    return isDescribedGlyph(code) ? t(`ut.glyph.${code}`) : t('ut.glyph.other', { code });
}
export function describeMoveGlyphs(nags: number[] | undefined, t: Translate = utilsEnglishTranslate): string {
    if (!nags?.length) return '';
    const glyphs = nags.map(code => `${glyphSymbol(code)} (${describeGlyph(code, t)})`).join(t('ut.list.separator'));
    return t('ut.glyph.summary', { glyphs });
}

/** Choosing a named judgement replaces its group, preserving unfamiliar codes. */
export function chooseMoveGlyph(nags: number[] | undefined, code: number): number[] | undefined {
    if (!Number.isInteger(code) || code < 0 || code > 255) return nags;
    const group = code >= 1 && code <= 9 ? [1, 9] : code >= 10 && code <= 19 ? [10, 19] : null;
    return normalizeMoveGlyphs([...(nags ?? []).filter(value => !group || value < group[0] || value > group[1]), code]);
}
