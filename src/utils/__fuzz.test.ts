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
import { canonicaliseNotationToken } from './xiangqiNotation';
import { parseNotationRecord } from './notationRecordParse';
import { parseDhtmlXqRecord } from './dhtmlxq';
import { parseCloudBookResponse, parseCloudRuleResponse } from './cloudReads';
import { parseCloudPvResponse } from './cloudPv';
import { normalizeStoredPreferencesValue } from './preferences';
import { readAutoSavedGame } from './autoSave';
import { planMoveLineImport } from './moveLineImportPlan';
import { CcBridgeError, parseCbr } from './cbr';
import { readCcBridgeCollection } from './cbrCollection';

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

/** A CCBridge record header (back ranks, cannons and a pawn between the generals) followed by `moves`. */
function ccbridgeRecord(moves: Uint8Array): Uint8Array {
    const out = new Uint8Array(2214 + moves.length);
    out.set(Array.from('CCBridge Record\0', (char) => char.charCodeAt(0)));
    out[19] = 2;
    out.set([0x21, 0x22, 0x23, 0x24, 0x25, 0x24, 0x23, 0x22, 0x21], 2120);
    out.set([0x11, 0x12, 0x13, 0x14, 0x15, 0x14, 0x13, 0x12, 0x11], 2120 + 81);
    out.set([0x16, 0, 0, 0, 0, 0, 0x16], 2120 + 64);
    out[2120 + 58] = 0x17;
    out.set(moves, 2214);
    return out;
}

function ccbridgeLibrary(slots: number, entry: (slot: number) => number[], data: Uint8Array): Uint8Array {
    const directoryEnd = 66624 + slots * 276;
    const out = new Uint8Array(directoryEnd + data.length);
    out.set(Array.from('CCBridgeLibrary\0', (char) => char.charCodeAt(0)));
    new DataView(out.buffer).setUint32(60, slots, true);
    for (let slot = 0; slot < slots; slot++) {
        entry(slot).forEach((value, index) => new DataView(out.buffer).setUint32(66624 + slot * 276 + index * 4, value, true));
    }
    out.set(data, directoryEnd);
    return out;
}

/** Binary readers bound their work by the study limits and the file length, never the input's claims. */
const NASTY_BINARY: Array<[string, () => Uint8Array]> = [
    ['cbr, endless line of refused moves', () => ccbridgeRecord(new Uint8Array(400_000).map((_, i) => (i % 4 === 3 ? 81 : 0)))],
    ['cbr, every record branches', () => ccbridgeRecord(new Uint8Array(400_000).map((_, i) => (i % 4 === 0 ? 2 : i % 4 === 2 ? 70 : i % 4 === 3 ? 67 : 0)))],
    ['cbr, notes claiming the whole file', () => ccbridgeRecord(new Uint8Array(200_000).map((_, i) => (i % 8 === 0 ? 4 : i % 8 === 4 ? 0xff : i % 8 === 7 ? 0x7f : 0)))],
    ['cbr, random bytes', () => { let seed = 1; return ccbridgeRecord(new Uint8Array(200_000).map(() => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24)); }],
    ['cbl, empty slots to the end of a large file', () => ccbridgeLibrary(80_000, () => [0, 0, 0, 0], new Uint8Array(0))],
    ['cbl, slots claiming more blocks than the file', () => ccbridgeLibrary(80_000, (slot) => [7, slot, 0xffffffff, 4096], new Uint8Array(0))],
    ['cbl, thousands of one-move games', () => {
        const record = ccbridgeRecord(Uint8Array.from([0, 0, 0, 0, 1, 0, 70, 67]));
        const data = new Uint8Array(3000 * 4096);
        for (let slot = 0; slot < 3000; slot++) data.set(record, slot * 4096);
        return ccbridgeLibrary(3000, (slot) => [7, slot, 1, record.length], data);
    }],
];

it('the CCBridge fixture is a game the reader accepts', () => {
    const game = parseCbr(ccbridgeRecord(Uint8Array.from([0, 0, 0, 0, 1, 0, 70, 67])));
    expect(game.moves).toEqual(['h2e2']);
    expect(game.mainLineComplete).toBe(true);
});

for (const [name, build] of NASTY_BINARY) {
    it(`survives: ${name}`, () => {
        const input = build();
        const started = performance.now();
        try { parseCbr(input); } catch (error) { expect(error).toBeInstanceOf(CcBridgeError); }
        try { readCcBridgeCollection(input); } catch (error) { expect(error).toBeInstanceOf(Error); }
        const elapsed = performance.now() - started;
        expect(elapsed, `${name} took ${elapsed.toFixed(0)}ms`).toBeLessThan(1000);
    });
}
