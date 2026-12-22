import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeStoredPreferencesValue, type StoredPreferences } from './preferences';

const preferencesSource = readFileSync(new URL('./preferences.ts', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../hooks/usePreferences.ts', import.meta.url), 'utf8');

/** The body of the first `{ ... }` that follows `anchor`, brace-matched. */
function blockAfter(source: string, anchor: string): string {
    const start = source.indexOf(anchor);
    expect(start, `anchor not found: ${anchor}`).toBeGreaterThanOrEqual(0);
    const open = source.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
            depth -= 1;
            if (depth === 0) return source.slice(open + 1, i);
        }
    }
    throw new Error(`unbalanced braces after ${anchor}`);
}

/** Keys declared at the top level of a type or object literal body. */
function keysIn(body: string): string[] {
    const keys: string[] = [];
    let depth = 0;
    for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (depth === 0) {
            // `name?: T`, `name: value`, and the shorthand `name,` the write object uses.
            const match = /^([A-Za-z_$][\w$]*)\s*(?:[?:]|,\s*$)/.exec(trimmed);
            if (match && !trimmed.startsWith('//')) keys.push(match[1]);
        }
        depth += (line.match(/[{([]/g) ?? []).length - (line.match(/[})\]]/g) ?? []).length;
    }
    return [...new Set(keys)].sort();
}

/**
 * Each preference is named in four places: the `StoredPreferences` type, the normalizer's
 * return, the object `usePreferences` writes, and the reads in `applyPreferences`. Missing any one
 * quietly loses the setting, and none is a type error since every field is optional.
 */
describe('every preference is written, normalized, stored and applied', () => {
    const declared = keysIn(blockAfter(preferencesSource, 'export type StoredPreferences ='));
    // The last `return {` in the function.
    const normalizerBody = preferencesSource.slice(preferencesSource.indexOf('export function normalizeStoredPreferencesValue'));
    const normalized = keysIn(blockAfter(normalizerBody, 'const engineThreads = '));
    const written = keysIn(blockAfter(appSource, 'writeStoredPreferences('));
    const applied = [...new Set(
        [...blockAfter(appSource, 'const applyPreferences = useCallback(').matchAll(/\bpreferences\.([A-Za-z_$][\w$]*)/g)]
            .map((match) => match[1])
    )].sort();

    it('found all four lists', () => {
        // Empty lists would make every comparison below agree on nothing.
        expect(declared.length).toBeGreaterThan(10);
        for (const [name, list] of [['normalized', normalized], ['written', written], ['applied', applied]] as const) {
            expect(list.length, `${name} list looks unparsed`).toBe(declared.length);
        }
    });

    it('the normalizer returns every declared preference', () => {
        expect(normalized).toEqual(declared);
    });

    it('the app writes every declared preference', () => {
        expect(written).toEqual(declared);
    });

    it('the app applies every declared preference on load', () => {
        expect(applied).toEqual(declared);
    });

    /** A non-default value of every field survives a write and read. */
    it('carries a non-default value of every preference through storage', () => {
        const chosen: Required<StoredPreferences> = {
            uiDensity: 'comfortable',
            assistMode: 'pro',
            orientation: 'black',
            showArrows: false,
            soundEnabled: false,
            searchDepth: 17,
            engineHashMB: 256,
            engineThreads: 3,
            analysisEngineMode: 'stable',
            enginePvLineCount: 5,
            aiStrength: 2,
            aiPlaysHuman: true,
            aiSpeed: 'fast',
            notationStyle: 'chinese',
            pieceStyle: 'letters',
            deepSearchMode: 'infinite',
            cloudBookEnabled: true,
            locale: 'zh-Hant',
            theme: 'system',
            boardTheme: 'ccbridge',
            pieceSet: 'playok',
            moveAnimation: 'off',
            timeControl: '180+2',
        };
        expect(Object.keys(chosen).sort()).toEqual(declared);
        expect(normalizeStoredPreferencesValue(JSON.stringify(chosen))).toEqual(chosen);
    });
});
