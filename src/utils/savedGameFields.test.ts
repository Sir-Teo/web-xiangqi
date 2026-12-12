import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeSavedGame } from './gameLibrary';
import type { SavedGame } from './gameLibrary';

const source = readFileSync(new URL('./savedGameFormat.ts', import.meta.url), 'utf8');

/** The body of the first brace-balanced block after `anchor`. */
function blockAfter(anchor: string, from = 0): string {
    const start = source.indexOf(anchor, from);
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

/** Keys declared at the top level of a type body or object literal. */
function topLevelKeys(body: string): string[] {
    const keys: string[] = [];
    let depth = 0;
    for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (depth === 0) {
            const match = /^(?:\.\.\.\()?([A-Za-z_$][\w$]*)\s*[?]?\s*[:,]/.exec(trimmed);
            if (match) keys.push(match[1]);
            // `...(x ? { key: v } : {})` and its shorthand `...(x ? { key } : {})`.
            const spread = /^\.\.\.\(.*\?\s*\{\s*([A-Za-z_$][\w$]*)\s*[:}]/.exec(trimmed);
            if (spread) keys.push(spread[1]);
            if (/^([A-Za-z_$][\w$]*)\s*,\s*$/.test(trimmed)) keys.push(trimmed.replace(/,$/, '').trim());
        }
        depth += (line.match(/[{([]/g) ?? []).length - (line.match(/[})\]]/g) ?? []).length;
    }
    return [...new Set(keys)];
}

/**
 * Every `SavedGame` field must be written by `normalizeSavedGame`, which rebuilds the
 * untrusted record field by field: a forgotten field is silently dropped on reload.
 */
describe('the saved-game record and its normaliser', () => {
    it('normalises every field the interface declares', () => {
        const declared = topLevelKeys(blockAfter('export interface SavedGame'));
        // The returned literal, not the function body: its keys are nested one level deeper.
        const functionAt = source.indexOf('export function normalizeSavedGame');
        const written = topLevelKeys(blockAfter('return {', functionAt));
        expect(declared.length).toBeGreaterThanOrEqual(15);
        expect(declared.filter((field) => !written.includes(field))).toEqual([]);
    });

    it('returns a fully populated record unchanged', () => {
        // Runtime half: a field normalised to undefined passes the source scan but is still lost.
        const game: SavedGame = {
            id: 'g1',
            savedAt: 1_700_000_000_000,
            gameMode: 'PvP',
            moves: ['h2e2', 'h9g7'],
            result: 'red',
            label: 'My study',
            opening: 'Central Cannon',
            rootComment: 'A note on the start',
            rootResult: 'red-wins',
            mainLinePinned: true,
            // Mate-sentinel range: the only case that records a kind alongside the score.
            finalEval: 20000,
            finalEvalKind: 'cp',
            metadata: { event: 'Club night', redPlayer: 'Red', blackPlayer: 'Black' },
            // The normaliser drops an empty `children` array, so a bare leaf is the canonical form.
            moveTree: [{ uci: 'h2e2', children: [{ uci: 'h9g7' }] }],
        };

        const normalized = normalizeSavedGame(game);
        expect(normalized).not.toBeNull();
        for (const [field, value] of Object.entries(game)) {
            expect(normalized![field as keyof SavedGame], `field ${field}`).toEqual(value);
        }
    });

    it('is idempotent, so a reload never erodes a record', () => {
        // Records are normalised on every read and write, so it must be idempotent.
        const game: SavedGame = {
            id: 'g2',
            savedAt: 1_700_000_000_000,
            gameMode: 'PvP',
            moves: ['h2e2'],
            startFen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
            rootComment: 'Start note',
            label: 'Label',
            opening: 'Opening',
            result: 'ongoing',
            moveTree: [{ uci: 'h2e2', children: [{ uci: 'h9g7', comment: 'reply' }] }],
        };
        const once = normalizeSavedGame(game);
        expect(once).not.toBeNull();
        expect(normalizeSavedGame(once)).toEqual(once);
    });
});

/** The same guard for `SavedMoveTreeNode`; inherited fields are guarded by their own normalisers. */
describe('the saved move-tree node and its normaliser', () => {
    it('normalises every field the node declares itself', () => {
        const declared = topLevelKeys(blockAfter('export interface SavedMoveTreeNode'));
        const functionAt = source.indexOf('export function normalizeSavedMoveTree');
        const written = topLevelKeys(blockAfter('const node: SavedMoveTreeNode =', functionAt));
        expect(declared).toContain('uci');
        expect(declared).toContain('comment');
        expect(declared.filter((field) => !written.includes(field))).toEqual([]);
    });
});
