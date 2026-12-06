import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { readdirSync } from 'node:fs';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');

/** Every `aria-modal` dialog actually rendered by the app, comments and CSS-selector strings excluded. */
function modalRenderSites(): number {
    const root = new URL('./', import.meta.url);
    const walk = (dir: URL): number => readdirSync(dir, { withFileTypes: true }).reduce((count, entry) => {
        if (entry.isDirectory()) return count + walk(new URL(`${entry.name}/`, dir));
        if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) return count;
        const source = readFileSync(new URL(entry.name, dir), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/^\s*\/\/.*$/gm, '');
        // `[aria-modal="true"]` inside a querySelector is a lookup, not a dialog.
        return count + [...source.matchAll(/aria-modal="true"/g)]
            .filter((match) => source[match.index - 1] !== '[').length;
    }, 0);
    return walk(root);
}

/**
 * `aDialogIsOpen` (holds off game shortcuts) and the `inert` effect's dependencies list the
 * same dialog flags by hand in `App.tsx`; they must agree.
 */
function flagsIn(expression: string): string[] {
    return [...expression.matchAll(/[A-Za-z_$][\w$]*/g)]
        .map((match) => match[0])
        .filter((name) => name !== 'Boolean' && name !== 'aDialogIsOpen');
}

describe('the dialog flag list', () => {
    const openMatch = /const aDialogIsOpen = Boolean\(([\s\S]*?)\);/.exec(appSource);
    const inertMatch = /\}, \[aDialogIsOpen,([\s\S]*?)\]\);/.exec(appSource);

    it('is named in both of the places that need it', () => {
        expect(openMatch, 'aDialogIsOpen has been renamed or reshaped').not.toBeNull();
        expect(inertMatch, 'the inert effect no longer depends on aDialogIsOpen').not.toBeNull();
    });

    it('holds the same flags in the condition and in the inert effect', () => {
        const condition = flagsIn(openMatch![1]);
        const dependencies = flagsIn(inertMatch![1]);
        // Only membership has to match.
        expect([...condition].sort()).toEqual([...dependencies].sort());
        // Guards against both lists being emptied into agreement.
        expect(condition.length).toBeGreaterThanOrEqual(8);
    });

    it('covers every modal dialog the app can show', () => {
        // Count real render sites to catch a dialog with no flag. Nine dialogs, eight flags:
        // DeferredDialogs' notice renders only inside dialogs that already have one.
        expect(modalRenderSites()).toBe(flagsIn(openMatch![1]).length + 1);
    });
});
