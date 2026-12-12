import { afterEach, expect, it, vi } from 'vitest';
import type { DirectImportRequest, PackedImportResponse } from '../utils/directImport';

const START_SLOTS = [80, 70, 60, 50, 40, 30, 20, 10, 0, 72, 12, 83, 63, 43, 23, 3, 9, 19, 29, 39, 49, 59, 69, 79, 89, 17, 77, 6, 26, 46, 66, 86];

/** A version 10 file from records in stream order: a node, its children, then its next sibling. */
function xqf(records: Array<[uci: string, hasNext: boolean, hasVariation: boolean]>): ArrayBuffer {
    const bytes = new Uint8Array(0x400 + (records.length + 1) * 8);
    bytes.set([0x58, 0x51, 10]);
    bytes.set(START_SLOTS, 0x10);
    const square = (text: string) => (text.charCodeAt(0) - 97) * 10 + Number(text[1]);
    const write = (index: number, from: number, to: number, hasNext: boolean, hasVariation: boolean) => {
        bytes.set([from + 0x18, to + 0x20, (hasNext ? 0xf0 : 0) | (hasVariation ? 0x01 : 0)], 0x400 + index * 8);
    };
    write(0, 0, 0, records.length > 0, false);
    records.forEach(([uci, hasNext, hasVariation], index) => {
        write(index + 1, square(uci.slice(0, 2)), square(uci.slice(2)), hasNext, hasVariation);
    });
    return bytes.buffer;
}

/** Horses out and back, so any length stays legal; each ply's sibling moves the other horse. */
const MAIN = ['h0g2', 'h9g7', 'g2h0', 'g7h9'];
const SIBLING = ['b0c2', 'b9c7'];

function mainLine(length: number, withSiblings = false): ArrayBuffer {
    const records: Array<[string, boolean, boolean]> = [];
    for (let ply = 0; ply < length; ply += 1) records.push([MAIN[ply % 4], ply < length - 1, withSiblings]);
    if (withSiblings) for (let ply = length - 1; ply >= 0; ply -= 1) records.push([SIBLING[ply % 2], false, false]);
    return xqf(records);
}

async function importFile(bytes: ArrayBuffer): Promise<PackedImportResponse | { error: string }> {
    vi.resetModules();
    const replies: Array<PackedImportResponse | { error: string }> = [];
    const scope = {
        onmessage: null as ((event: MessageEvent<DirectImportRequest>) => void) | null,
        postMessage: (reply: PackedImportResponse | { error: string }) => replies.push(reply),
    };
    vi.stubGlobal('self', scope);
    await import('./directImport.worker');
    scope.onmessage!({ data: { kind: 'file', bytes, name: 'game.xqf' } } as MessageEvent<DirectImportRequest>);
    expect(replies).toHaveLength(1);
    return replies[0];
}

afterEach(() => { vi.unstubAllGlobals(); });

it('imports an XQF study past 1,024 moves in all, as PGN may', async () => {
    // 600 main-line moves and a one-move alternative at every ply: 1,200 moves.
    const reply = await importFile(mainLine(600, true));
    expect(reply).toMatchObject({ kind: 'xqf' });
    if (!('kind' in reply) || reply.kind !== 'xqf') return;
    expect(reply.record.moves).toHaveLength(600);
    expect(reply.record.flatMoveTree).toHaveLength(1200);
    expect(reply.record.refused).toBe(0);
});

it('still holds each line to 1,024 moves', async () => {
    expect(await importFile(mainLine(1024))).toMatchObject({ kind: 'xqf' });
    expect(await importFile(mainLine(1025))).toEqual({
        error: 'XQF file is too large. Import up to 1024 moves per line and 8192 across all variations.',
    });
});

it('holds the whole tree to 8,192 moves', async () => {
    const wide = (count: number) => xqf(Array.from({ length: count }, (_, index) => ['h2e2', false, index < count - 1] as [string, boolean, boolean]));
    expect(await importFile(wide(8192))).toMatchObject({ kind: 'xqf' });
    expect(await importFile(wide(8193))).toMatchObject({ error: expect.stringMatching(/^XQF file is too large/) });
});
