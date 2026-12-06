/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Every `var(--token)` without a fallback must resolve: an undefined custom property
 * silently invalidates the whole declaration. `var(--x, fallback)` is allowed (JS-set values).
 * Files are read via node:fs because Vite's `?raw` glob returns CSS as empty strings.
 */
const HERE = dirname(fileURLToPath(import.meta.url));

function cssFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return cssFiles(path);
        return path.endsWith('.css') ? [path] : [];
    });
}

const paths = cssFiles(HERE);
const allCss = paths.map((path) => readFileSync(path, 'utf8')).join('\n');

/** `--name:` at the start of a declaration. */
function definedTokens(css: string): Set<string> {
    return new Set(Array.from(css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g), (match) => match[1]));
}

/** `var(--name)` with nothing after the name: no fallback to save it. */
function tokensUsedWithoutFallback(css: string): Set<string> {
    return new Set(Array.from(css.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g), (match) => match[1]));
}

describe('CSS custom properties', () => {
    it('has stylesheets to check, so an empty pass cannot look like a clean one', () => {
        expect(paths.length).toBeGreaterThan(3);
        expect(allCss.length).toBeGreaterThan(50_000);
    });

    it('defines every token used without a fallback', () => {
        const defined = definedTokens(allCss);
        const missing = [...tokensUsedWithoutFallback(allCss)].filter((token) => !defined.has(token)).sort();
        expect(missing, `undefined: ${missing.join(', ')}`).toEqual([]);
    });

    it('would notice a token that had gone missing', () => {
        // The guard on the guard: the same two functions, run over a stylesheet
        // that really is broken, have to disagree.
        const broken = ':root { --a: red; }\n.x { color: var(--a); border-color: var(--gone); }';
        const defined = definedTokens(broken);
        const missing = [...tokensUsedWithoutFallback(broken)].filter((token) => !defined.has(token));
        expect(missing).toEqual(['--gone']);
    });

    it('leaves a token with a fallback alone, since that is how JS-set values are read', () => {
        const withFallback = '.x { width: var(--left-panel-w, 280px); }';
        expect([...tokensUsedWithoutFallback(withFallback)]).toEqual([]);
    });
});
