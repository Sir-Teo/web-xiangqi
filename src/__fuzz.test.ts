import { expect, it } from 'vitest';
import {
    extractFenTag,
    extractUciMoveLine,
    extractUciMoveTree,
    hasTooManyUciMoves,
    isMoveImportTextTooLarge,
} from './utils/moveImport';
import { normalizeMoveComment } from './utils/moveComment';
import { parseFenBoard, parseMove } from './utils/xiangqi';
import { decodeSavedMoveTreeParam } from './utils/shareTree';
import { normalizeSavedGame, normalizeSavedGames, normalizeSavedMoveTree } from './utils/gameLibrary';
import { matchesSearchTerms, toSearchTerms } from './utils/searchTerms';

/**
 * Pathological input to every module that reads text the app did not write. The assertion
 * is only that nothing hangs or throws: it all runs on the UI thread.
 */

const big = (unit: string, n: number) => unit.repeat(n);

const NASTY: Array<[string, string]> = [
    ['empty', ''],
    ['whitespace', ' \n\t\r '],
    ['lone bracket', '['],
    ['unclosed tag', '[FEN "rnbakabnr/9'],
    ['unclosed comment', '1. h2e2 {never closed'],
    ['unclosed variation', '1. h2e2 (1... h9g7'],
    ['deep nesting', '1. h2e2 ' + big('(', 5000) + 'h9g7' + big(')', 5000)],
    ['many braces', big('{', 20000)],
    ['many brackets', big('[]', 20000)],
    ['long token', '1. ' + big('h', 200000)],
    ['huge movetext', Array.from({ length: 40000 }, () => 'h2e2').join(' ')],
    ['too many uci moves', big('h2e2 ', 50000)],
    ['bad headers', '[[[["""]]]]\n\n1. h2e2 *'],
    ['fen soup', big('rnbakabnr/9/1c5c1/', 20000)],
    ['fen with huge rank', 'r' + big('9', 100000) + '/9 w - - 0 1'],
    ['slashes only', big('/', 100000)],
    ['digits only', big('9', 100000)],
    ['alternating', big('(){}', 20000)],
    ['combining marks', big('á́́', 20000)],
    ['replacement chars', big('�', 40000)],
    ['astral plane', big('\u{1F600}', 20000)],
    ['lone surrogates', big('\uD800', 20000)],
    ['json-ish', '{"games":[' + big('{"a":1},', 20000) + '{}]}'],
    ['nested json', big('{"a":', 5000) + '1' + big('}', 5000)],
    ['base64-ish share param', big('QUJDRA', 40000)],
];

const BUDGET_MS = 1000;

for (const [name, input] of NASTY) {
    it(`survives: ${name}`, () => {
        const started = performance.now();

        // Reachable from the import box, a pasted file, or a shared link.
        isMoveImportTextTooLarge(input);
        hasTooManyUciMoves(input);
        extractUciMoveLine(input);
        extractUciMoveTree(input);
        extractFenTag(input);
        // The annotated pass rescans the text for `{...}` comments and `$` glyphs.
        normalizeMoveComment(input);

        try { parseFenBoard(input); } catch { /* invalid FEN is expected to throw */ }
        parseMove(input);

        decodeSavedMoveTreeParam(input);

        // Storage is outside input too: another tab, an older version, or a hand edit.
        normalizeSavedMoveTree(input);
        normalizeSavedGame(input);
        normalizeSavedGames(input);

        matchesSearchTerms(input, toSearchTerms(input));

        const elapsed = performance.now() - started;
        expect(elapsed, `${name} took ${elapsed.toFixed(0)}ms`).toBeLessThan(BUDGET_MS);
    });
}
