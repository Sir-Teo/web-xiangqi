import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * An area's English loads only with the modules that import it (`englishRegistry.ts`), so a
 * module that shows an area's key without importing it would show the key itself. This
 * reads every source module for area keys, written whole or as a template prefix.
 */
const SRC = join(__dirname, '..');
const AREA_DIR = join(SRC, 'i18n', 'messages', 'en');
const SKIPPED = new Set(['i18n/en.ts', 'i18n/zh-Hans.ts', 'i18n/zh-Hant.ts', 'i18n/vi.ts']);

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return path === join(SRC, 'i18n', 'messages') ? [] : sourceFiles(path);
        return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

const areas = readdirSync(AREA_DIR).filter((file) => file.endsWith('.ts')).map((file) => ({
    name: file.slice(0, -3),
    keys: new Set([...readFileSync(join(AREA_DIR, file), 'utf8').matchAll(/^\s*'([^']+)':/gm)].map((match) => match[1])),
}));

describe('English areas', () => {
    it('load with every module that uses their keys', () => {
        const missing: string[] = [];
        for (const path of sourceFiles(SRC)) {
            const file = relative(SRC, path).split('\\').join('/');
            if (SKIPPED.has(file)) continue;
            const source = readFileSync(path, 'utf8');
            const literals = [...source.matchAll(/['"]([A-Za-z][\w-]*\.[\w.-]+)['"]/g)].map((match) => match[1]);
            const prefixes = [...source.matchAll(/`([A-Za-z][\w-]*\.[\w.-]*)\$\{/g)].map((match) => match[1]);
            let importPath = relative(dirname(path), AREA_DIR).split('\\').join('/');
            if (!importPath.startsWith('.')) importPath = `./${importPath}`;
            for (const area of areas) {
                const uses = literals.some((key) => area.keys.has(key))
                    || prefixes.some((prefix) => [...area.keys].some((key) => key.startsWith(prefix)));
                if (uses && !source.includes(`import '${importPath}/${area.name}';`)) missing.push(`${file} needs import '${importPath}/${area.name}'`);
            }
        }
        expect(missing).toEqual([]);
    });
});
