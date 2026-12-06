/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Flags quoted `className` literals shaped like utility-framework classes (Tailwind,
 * Bootstrap) that no stylesheet defines. Both conditions are needed: many unstyled
 * classes are legitimate markers or test hooks. Template expressions are skipped.
 */
const HERE = dirname(fileURLToPath(import.meta.url));

function filesUnder(dir: string, extension: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return filesUnder(path, extension);
        return path.endsWith(extension) ? [path] : [];
    });
}

/** A closed list of shapes, not "anything with a digit": `cloud-book-rank-2` is this app's own. */
const UTILITY_SHAPES = [
    /^[mp][trblxyse]?-\d+$/,
    /^(gap|space)-[xy]?-?\d+$/,
    /^[wh]-(full|screen|auto|\d+)$/,
    /^text-(xs|sm|base|lg|xl|\d?xl|left|center|right)$/,
    /^font-(thin|light|normal|medium|semibold|bold|black)$/,
    /^flex-(1|auto|none|row|col|wrap)$/,
    /^(items|justify|self)-(start|end|center|between|around|evenly|stretch|baseline)$/,
    /^(rounded|shadow|border)-(none|sm|md|lg|xl|full|\d+)$/,
];

function looksLikeAUtility(className: string): boolean {
    return UTILITY_SHAPES.some((shape) => shape.test(className));
}

function quotedClassNames(source: string): string[] {
    return Array.from(source.matchAll(/className="([^"{}$]*)"/g))
        .flatMap((match) => match[1].split(/\s+/))
        .filter((name) => /^[a-zA-Z][\w-]*$/.test(name));
}

/** `.name` anywhere in a selector, comments stripped so a mention is not a rule. */
function definedClassNames(css: string): Set<string> {
    return new Set(
        Array.from(css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g), (match) => match[1])
    );
}

const cssPaths = filesUnder(HERE, '.css');
const tsxPaths = filesUnder(HERE, '.tsx').filter((path) => !path.endsWith('.test.tsx'));
const defined = definedClassNames(cssPaths.map((path) => readFileSync(path, 'utf8')).join('\n'));
const applied = new Map<string, string[]>();
for (const path of tsxPaths) {
    for (const name of quotedClassNames(readFileSync(path, 'utf8'))) {
        applied.set(name, [...(applied.get(name) ?? []), path]);
    }
}

describe('class names', () => {
    it('has markup and stylesheets to check, so an empty pass cannot look like a clean one', () => {
        expect(cssPaths.length).toBeGreaterThan(3);
        expect(tsxPaths.length).toBeGreaterThan(5);
        expect(applied.size).toBeGreaterThan(200);
    });

    it('applies no utility class that nothing defines', () => {
        const dead = [...applied]
            .filter(([name]) => looksLikeAUtility(name) && !defined.has(name))
            .map(([name, paths]) => `${name} (${paths.join(', ')})`)
            .sort();
        expect(dead, `inert utility classes: ${dead.join('; ')}`).toEqual([]);
    });

    it('would notice one, and leaves this app own names alone', () => {
        // The guard on the guard: the shapes have to separate the two cases.
        expect(['mt-4', 'p-2', 'w-full', 'text-sm', 'justify-between'].filter(looksLikeAUtility))
            .toHaveLength(5);
        expect(
            ['cloud-book-rank-2', 'captured-piece-black', 'mobile-action-btn', 'quality-mistake', 'lib-result--red']
                .filter(looksLikeAUtility)
        ).toEqual([]);
    });

    it('reads a quoted className and skips a template expression', () => {
        expect(quotedClassNames('<div className="a-b c-d" />')).toEqual(['a-b', 'c-d']);
        expect(quotedClassNames('<div className={`x ${on ? "y" : "z"}`} />')).toEqual([]);
    });

    it('does not count a class named only inside a comment as defined', () => {
        expect(definedClassNames('/* .ghost was removed */ .real { color: red; }').has('ghost')).toBe(false);
        expect(definedClassNames('/* .ghost was removed */ .real { color: red; }').has('real')).toBe(true);
    });
});
