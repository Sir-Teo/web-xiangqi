import { expect, it } from 'vitest';
import { cpuUsage } from 'node:process';
import {
    extractUciMoveLine,
    extractUciMoveTree,
    extractFenTag,
    stripRecordMetadata,
    isMoveImportTextTooLarge,
    hasTooManyUciMoves,
} from './moveImport';
import { decodeSavedMoveTreeParam } from './shareTree';
import { normalizeSavedGames, normalizeSavedMoveTree } from './gameLibrary';
import { parseFenBoard, parseMove } from './xiangqi';
import { toSearchTerms, matchesSearchTerms } from './searchTerms';
import { canonicaliseNotationToken, parseNotationRecord } from './xiangqiNotation';
import { parseDhtmlXqRecord } from './dhtmlxq';
import { parseCloudBookResponse } from './cloudBook';
import { parseCloudPvResponse } from './cloudPv';
import { parseCloudRuleResponse } from './cloudRule';
import { normalizeStoredPreferencesValue } from './preferences';
import { readAutoSavedGame } from './autoSave';
import { planMoveLineImport } from './moveLineImportPlan';

/**
 * Every entry point that reads text the app did not write (pastes, share links, backups,
 * cloud replies, localStorage) must return within a time bound. Deep nesting is included
 * because backup trees are normalized recursively.
 */
const NASTY: Array<[string, string]> = [
    ['empty', ''],
    ['whitespace', '   \n\t  '],
    ['many open braces', '{'.repeat(20_000)],
    ['many open brackets', '['.repeat(20_000)],
    ['alternating delimiters', '{}[]'.repeat(20_000)],
    ['unclosed comment', '1. h2e2 {never closed'],
    ['unclosed bracket tag', '[Event "never closed'],
    ['long token', 'h'.repeat(200_000)],
    ['many moves', Array.from({ length: 40_000 }, () => 'h2e2').join(' ')],
    ['many numbered moves', Array.from({ length: 20_000 }, (_, i) => `${i}. h2e2 h9g7`).join(' ')],
    ['deep variation nesting', '('.repeat(5_000) + 'h2e2' + ')'.repeat(5_000)],
    ['deep json nesting', '['.repeat(5_000) + ']'.repeat(5_000)],
    ['bad fen tag', '[FEN "' + '/'.repeat(20_000) + '"]'],
    ['nul bytes', '\0\0\0h2e2\0\0'],
    ['lone surrogates', '\ud800\ud800\ud800'],
    ['minified script', 'function f(){return[1,2,3]}'.repeat(20_000)],
    // Move-shaped junk costs the notation reader a full move generation per token.
    // Sized to the import box's 200,000-character limit.
    ['many chinese move tokens', '\u70ae\u4e8c\u5e73\u4e94 '.repeat(40_000)],
    ['many wxf move tokens', 'C2=5 '.repeat(40_000)],
    ['many move-shaped tokens naming nothing', 'C9=9 '.repeat(40_000)],
    ['many numbered notation lines', Array.from({ length: 20_000 }, (_, i) => `${i}. C2=5 C8=5`).join('\n')],
    // Each reader only does real work on input shaped like its own format.
    ['dhtmlxq with many tags', '[DhtmlXQ]' + '[DhtmlXQ_comment1]note[/DhtmlXQ_comment1]'.repeat(20_000) + '[/DhtmlXQ]'],
    ['dhtmlxq unclosed tag', '[DhtmlXQ][DhtmlXQ_movelist]' + '0'.repeat(200_000)],
    ['dhtmlxq huge binit', `[DhtmlXQ][DhtmlXQ_binit]${'9'.repeat(200_000)}[/DhtmlXQ_binit][/DhtmlXQ]`],
    ['dhtmlxq nested open tags', '[DhtmlXQ]'.repeat(20_000)],
    ['cloud reply, many moves', Array.from({ length: 40_000 }, () => 'move:h2e2,score:1,rank:0,note:x,winrate:50').join('|')],
    ['cloud reply, one huge note', `move:h2e2,score:1,rank:0,note:${'a,'.repeat(80_000)},winrate:50`],
    ['cloud reply, bars only', '|'.repeat(200_000)],
    ['cloud reply, key-shaped commas', 'move:h2e2,' + 'score:1,'.repeat(25_000)],
    ['cloud reply, long pv', `score:1,depth:1,pv:${Array.from({ length: 40_000 }, () => 'h2e2').join('|')}`],
    ['stored json, wide object', `{${Array.from({ length: 40_000 }, (_, i) => `"k${i}":1`).join(',')}}`],
    ['stored json, huge array', `[${Array.from({ length: 100_000 }, () => '1').join(',')}]`],
    // Openers with no closer, and tag pairs whose quotes swallow the `]`, are where the
    // `pgnText.ts` scanner would go quadratic. Smaller runs finish in bound even when quadratic.
    ['many open braces at the import limit', '{'.repeat(200_000)],
    ['many escape lines', '%\n'.repeat(100_000)],
    ['many semicolon remarks', ';\n'.repeat(100_000)],
    ['escape line never terminated', '%' + 'a'.repeat(200_000)],
    ['tag openers with no closer', '[A "'.repeat(50_000)],
    ['tag pairs whose quotes eat the bracket', '[A "]" '.repeat(28_000)],
    ['quote run with one bracket at the end', '[A "' + '"'.repeat(100_000) + ']'],
];

for (const [name, input] of NASTY) {
    it(`survives: ${name}`, () => {
        const cpuStarted = cpuUsage();
        const started = performance.now();

        isMoveImportTextTooLarge(input);
        hasTooManyUciMoves(input);
        extractUciMoveLine(input);
        extractUciMoveTree(input);
        extractFenTag(input);
        stripRecordMetadata(input);
        decodeSavedMoveTreeParam(input);
        normalizeSavedGames(input);
        try { parseFenBoard(input); } catch { /* an invalid FEN is expected to throw */ }
        parseMove(input);
        matchesSearchTerms(input, toSearchTerms(input));
        canonicaliseNotationToken(input);
        parseNotationRecord(undefined, input);
        parseDhtmlXqRecord(input);
        parseCloudBookResponse(input);
        parseCloudPvResponse(input);
        parseCloudRuleResponse(input);
        normalizeStoredPreferencesValue(input);
        readAutoSavedGame({ getItem: () => input, setItem: () => {}, removeItem: () => {} });
        planMoveLineImport(input, input, {
            validateMoveSequence: () => ({ ok: true }),
            validateMoveTree: () => ({ ok: true }),
        });

        const elapsed = performance.now() - started;
        const cpu = cpuUsage(cpuStarted);
        const cpuMs = (cpu.user + cpu.system) / 1000;
        expect(elapsed, `${name} took ${elapsed.toFixed(0)}ms wall (${cpuMs.toFixed(0)}ms process CPU)`).toBeLessThan(1000);
    });
}

/** The node cap, not the call stack, must stop the per-node recursive normalizer. */
it('rejects a deeply nested saved tree without overflowing the stack', () => {
    const deep: Record<string, unknown> = { uci: 'h2e2' };
    let tip = deep;
    for (let i = 0; i < 20_000; i++) {
        const child: Record<string, unknown> = { uci: 'h2e2' };
        tip.children = [child];
        tip = child;
    }

    const started = performance.now();
    expect(() => normalizeSavedMoveTree([deep])).not.toThrow();
    expect(normalizeSavedMoveTree([deep])).toBeNull();
    expect(performance.now() - started).toBeLessThan(1000);
});
