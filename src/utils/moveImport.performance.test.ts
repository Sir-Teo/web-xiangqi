import { describe, expect, it } from 'vitest';
import { MAX_MOVE_IMPORT_TEXT_LENGTH, extractUciMoveLine, extractUciMoveTree } from './moveImport';

// Kept out of the parallel suite: a busy worker can exceed the timeout even when parsing is linear.
describe('coordinate import performance', () => {
    // Unclosed brackets make a backtracking strip quadratic; the importer accepts 200k.
    const brackets = (n: number) => '{'.repeat(n);

    it('scans the largest accepted paste quickly', () => {
        const text = brackets(MAX_MOVE_IMPORT_TEXT_LENGTH);
        const started = performance.now();
        extractUciMoveLine(text);
        extractUciMoveTree(text);
        expect(performance.now() - started).toBeLessThan(1000);
    });

    it('grows about linearly rather than quadratically', () => {
        const once = (text: string) => {
            const started = performance.now();
            extractUciMoveLine(text);
            extractUciMoveTree(text);
            return performance.now() - started;
        };
        /** Fastest of several runs, the least noisy estimate. No absolute floor: this tests shape, not speed. */
        const best = (n: number, rounds = 7) => {
            const text = brackets(n);
            once(text);
            let fastest = Infinity;
            for (let round = 0; round < rounds; round += 1) fastest = Math.min(fastest, once(text));
            return fastest;
        };
        const small = best(20_000);
        const large = best(160_000);
        // Eight times the input: linear ~8x, quadratic ~64x.
        expect(large / small).toBeLessThan(24);
    });

});
