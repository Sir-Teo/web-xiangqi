import { describe, expect, it } from 'vitest';
import type { PvLine } from '../hooks/useEngine';
import { keepLines, keptLinesFor } from './keptLines';

const line = { moves: ['h2e2'], score: 30, depth: '8' } as unknown as PvLine;

describe('kept engine lines', () => {
    it('are offered to a new search of the same position only', () => {
        keepLines('position startpos::multipv:1', [line]);
        keepLines('position startpos::multipv:3', []);
        expect(keptLinesFor('position startpos::multipv:3')).toEqual([line]);
        expect(keptLinesFor('position startpos moves h2e2::multipv:3')).toEqual([]);
    });
});
