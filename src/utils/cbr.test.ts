import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CcBridgeError, CcBridgePageError, cbrTitle, isCblFile, isCbrFile, isCcBridgeFile, parseCbr, readCblLibrary, readCcBridgeGame,
} from './cbr';
import { readCcBridgeCollection } from './cbrCollection';
import { collectionNoticeText, fileProblemText, type CollectionNotice } from './fileProblem';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';
import { normalizeSavedGame, previewGameCollection } from './gameLibrary';
import { unpackCollectionGames } from './moveTreeTransfer';
import { START_FEN } from './xiangqi';

/**
 * Test-only CBR/CBL writer following the layout in cbr.ts. Real CCBridge files cannot ship here
 * (no licence covers them), so every fixture is built from scratch.
 */
interface WriteStep {
    uci: string;
    comment?: string;
    children?: WriteStep[];
}

interface CbrOptions {
    title?: string;
    event?: string;
    round?: string;
    date?: string;
    site?: string;
    red?: string;
    black?: string;
    result?: number;
    /** 1 Red, 2 Black. */
    side?: number;
    /** FEN piece placement. */
    board?: string;
    rootComment?: string;
    tree?: WriteStep[];
    layout?: number;
}

const PIECE_CODES: Record<string, number> = {
    R: 0x11, N: 0x12, B: 0x13, A: 0x14, K: 0x15, C: 0x16, P: 0x17,
    r: 0x21, n: 0x22, b: 0x23, a: 0x24, k: 0x25, c: 0x26, p: 0x27,
};

function utf16(text: string): number[] {
    const out: number[] = [];
    for (let i = 0; i < text.length; i += 1) out.push(text.charCodeAt(i) & 0xff, text.charCodeAt(i) >> 8);
    return out;
}

function int32(value: number): number[] {
    return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function squareIndex(square: string): number {
    return (9 - Number(square[1])) * 9 + square.charCodeAt(0) - 97;
}

function moveRecord(flags: number, from: number, to: number, comment?: string): number[] {
    const note = comment === undefined ? [] : utf16(comment);
    return [flags | (comment === undefined ? 0 : 4), 0, from, to, ...(comment === undefined ? [] : [...int32(note.length), ...note])];
}

function writeCbr(options: CbrOptions = {}): Uint8Array {
    const header = new Uint8Array(2214);
    header.set(Array.from('CCBridge Record\0', (char) => char.charCodeAt(0)));
    header[19] = options.layout ?? 2;
    const put = (at: number, text?: string) => { if (text) header.set(utf16(text), at); };
    put(180, options.title); put(692, options.event); put(756, options.round); put(884, options.date);
    put(948, options.site); put(1076, options.red); put(1300, options.black);
    header[2076] = options.result ?? 0;
    header.set(int32(options.side ?? 1), 2112);
    header.set(int32(1), 2116);
    const placement = (options.board ?? START_FEN).split('/');
    placement.forEach((rank, row) => {
        let file = 0;
        for (const char of rank) {
            if (/\d/.test(char)) { file += Number(char); continue; }
            header[2120 + row * 9 + file] = PIECE_CODES[char];
            file += 1;
        }
    });
    header.set(int32(0xffffffff), 2210);
    const tree = options.tree ?? [];
    const body: number[] = moveRecord(tree.length ? 0 : 1, 0, 0, options.rootComment);
    const writeSiblings = (steps: WriteStep[]) => steps.forEach((step, index) => {
        const flags = (step.children?.length ? 0 : 1) | (index < steps.length - 1 ? 2 : 0);
        body.push(...moveRecord(flags, squareIndex(step.uci.slice(0, 2)), squareIndex(step.uci.slice(2)), step.comment));
        if (step.children?.length) writeSiblings(step.children);
    });
    writeSiblings(tree);
    const out = new Uint8Array(header.length + body.length);
    out.set(header);
    out.set(body, header.length);
    return out;
}

/** A single line of `count` moves, written without recursion. */
function deepCbr(count: number, cycle = ['h0g2', 'h9g7', 'g2h0', 'g7h9']): Uint8Array {
    const root = writeCbr();
    const out = new Uint8Array(root.length + count * 4);
    out.set(root);
    out[2214] = 0;
    for (let i = 0; i < count; i += 1) {
        const move = cycle[i % cycle.length];
        out.set([i === count - 1 ? 1 : 0, 0, squareIndex(move.slice(0, 2)), squareIndex(move.slice(2))], root.length + i * 4);
    }
    return out;
}

interface Slot {
    record?: Uint8Array;
    /** Directory flags; 7 is a live record, 5 a deleted one whose blocks remain. */
    flags?: number;
    order?: number;
    blocks?: number;
}

function writeCbl(slots: Slot[], name = 'Test library', capacity = Math.max(slots.length, 4)): Uint8Array {
    const blocksOf = (slot: Slot) => slot.blocks ?? (slot.record ? Math.ceil(slot.record.length / 4096) : 0);
    const directoryEnd = 66624 + capacity * 276;
    const total = directoryEnd + slots.reduce((sum, slot) => sum + blocksOf(slot) * 4096, 0);
    const out = new Uint8Array(total);
    out.set(Array.from('CCBridgeLibrary\0', (char) => char.charCodeAt(0)));
    out.set(int32(3), 16);
    out.set(int32(capacity), 60);
    out.set(utf16(name), 64);
    let offset = directoryEnd;
    slots.forEach((slot, index) => {
        const entry = 66624 + index * 276;
        out.set([...int32(slot.flags ?? (slot.record ? 7 : 0)), ...int32(slot.order ?? index), ...int32(blocksOf(slot)), ...int32(slot.record?.length ?? 0)], entry);
        if (slot.record) out.set(slot.record, offset);
        offset += blocksOf(slot) * 4096;
    });
    return out;
}

const GAME: WriteStep[] = [{
    uci: 'h2e2',
    comment: '中炮。\r\n   Central cannon.',
    children: [
        { uci: 'h9g7', children: [{ uci: 'h0g2', comment: 'Develops.' }] },
        { uci: 'h7e7', comment: 'The same-direction cannon.' },
    ],
}, { uci: 'b2e2' }];

const DETAILS = {
    title: '第一轮 徐天红 先和 徐天利', event: '1989年龙化杯象棋名师邀请赛', round: '第一轮', date: '1989年6月3日',
    site: '柳州市', red: '徐天红', black: '徐天利',
};

describe('recognising a CCBridge file', () => {
    it('reads the record and library signatures', () => {
        const record = writeCbr();
        expect(isCbrFile(record)).toBe(true);
        expect(isCblFile(record)).toBe(false);
        expect(isCcBridgeFile(record)).toBe(true);
        expect(isCblFile(writeCbl([{ record }]))).toBe(true);
        expect(isCcBridgeFile(new TextEncoder().encode('[Event "x"] 1. h2e2'))).toBe(false);
        expect(() => parseCbr(new TextEncoder().encode('[Event "x"] 1. h2e2'))).toThrow('This is not a CCBridge (.cbr) game record.');
        expect(() => readCblLibrary(record)).toThrow('This is not a CCBridge (.cbl) library.');
    });

    it('names older CCBridge layouts instead of misreading them', () => {
        const legacy = new Uint8Array(4096);
        legacy.set(Array.from('CCBridge', (char) => char.charCodeAt(0)));
        legacy[8] = 0x15;
        expect(() => parseCbr(legacy)).toThrow(/older CCBridge file/);
        expect(() => readCcBridgeGame(legacy)).toThrow(/older CCBridge file/);
        expect(() => readCblLibrary(legacy)).toThrow(/older CCBridge library/);
        expect(() => parseCbr(writeCbr({ layout: 1, tree: GAME }))).toThrow(/uses layout 1/);
    });
});

describe('a CBR game', () => {
    it('reads the details, main line, variations and notes', () => {
        const record = parseCbr(writeCbr({ ...DETAILS, result: 3, rootComment: '  开局前。 ', tree: GAME }));
        expect(record).toMatchObject({
            version: 2, title: DETAILS.title, event: DETAILS.event, round: DETAILS.round, date: DETAILS.date, site: DETAILS.site,
            redPlayer: DETAILS.red, blackPlayer: DETAILS.black, result: 'draw', rootComment: '开局前。',
            moves: ['h2e2', 'h9g7', 'h0g2'], mainLineComplete: true, refused: 0,
        });
        expect(record.startFen).toBeUndefined();
        expect(record.moveTree).toEqual([{
            uci: 'h2e2',
            comment: '中炮。 Central cannon.',
            children: [
                { uci: 'h9g7', children: [{ uci: 'h0g2', comment: 'Develops.' }] },
                { uci: 'h7e7', comment: 'The same-direction cannon.' },
            ],
        }, { uci: 'b2e2' }]);
        expect(cbrTitle(writeCbr(DETAILS))).toBe(DETAILS.title);
    });

    it.each([[1, 'red'], [2, 'black'], [3, 'draw'], [0, 'unknown'], [4, 'unknown']] as const)('reads result byte %i as %s', (byte, result) => {
        expect(parseCbr(writeCbr({ result: byte, tree: GAME })).result).toBe(result);
    });

    it('stops text at its NUL and folds controls inside the fixed width', () => {
        const file = writeCbr({ title: 'Line one\tLine two' });
        file.set(utf16('junk'), 180 + 2 * 'Line one\tLine two'.length + 2);
        expect(parseCbr(file).title).toBe('Line one Line two');
        const full = writeCbr({ title: 'x'.repeat(80) });
        expect(parseCbr(full).title).toBe('x'.repeat(64));
    });

    it('reads a set-up position with Black to move', () => {
        const board = '4k4/9/9/9/9/9/9/9/4r4/3K5';
        const record = parseCbr(writeCbr({ board, side: 2, tree: [{ uci: 'e1e0', children: [{ uci: 'd0d1' }] }] }));
        expect(record.startFen).toBe(`${board} b - - 0 1`);
        expect(record.moves).toEqual(['e1e0', 'd0d1']);
    });

    it('keeps Black to move for a diagram with no moves, and for the standard position', () => {
        expect(parseCbr(writeCbr({ board: '4k4/9/9/9/9/9/9/9/4r4/3K5', side: 2, rootComment: 'Black to play and win.' })))
            .toMatchObject({ startFen: '4k4/9/9/9/9/9/9/9/4r4/3K5 b - - 0 1', moves: [], rootComment: 'Black to play and win.' });
        expect(parseCbr(writeCbr({ side: 2, tree: [{ uci: 'h7e7' }] })).startFen).toBe(`${START_FEN} b - - 0 1`);
        expect(parseCbr(writeCbr({ side: 2 })).startFen).toBe(`${START_FEN} b - - 0 1`);
    });

    it('lets the first moved piece overrule a wrong side-to-move field', () => {
        expect(parseCbr(writeCbr({ side: 1, tree: [{ uci: 'h7e7', children: [{ uci: 'h2e2' }] }] })))
            .toMatchObject({ startFen: `${START_FEN} b - - 0 1`, moves: ['h7e7', 'h2e2'], refused: 0 });
    });

    it('stops a branch at a move the rules refuse and counts it', () => {
        const record = parseCbr(writeCbr({ result: 1, tree: [{ uci: 'h2e2', children: [{ uci: 'a9a0', children: [{ uci: 'h0g2' }] }] }] }));
        expect(record).toMatchObject({ moves: ['h2e2'], refused: 1, mainLineComplete: false });
        expect(record.moveTree).toEqual([{ uci: 'h2e2' }]);
        // A refused variation leaves the main line, and with it the declared result, intact.
        expect(parseCbr(writeCbr({ tree: [{ uci: 'h2e2', children: [{ uci: 'h9g7' }, { uci: 'a9a0' }] }] })))
            .toMatchObject({ moves: ['h2e2', 'h9g7'], refused: 1, mainLineComplete: true });
        // So does a refused move whose alternative is legal, though the file's first choice is lost.
        expect(parseCbr(writeCbr({ tree: [{ uci: 'a0a9' }, { uci: 'h2e2' }] })))
            .toMatchObject({ moves: ['h2e2'], refused: 1, mainLineComplete: false });
    });

    it('caps a long note at the app limit', () => {
        const record = parseCbr(writeCbr({ tree: [{ uci: 'h2e2', comment: `${'长'.repeat(5000)}` }] }));
        expect(record.moveTree[0].comment).toHaveLength(500);
    });
});

describe('damaged CBR files', () => {
    const file = writeCbr({ ...DETAILS, rootComment: 'Before.', tree: GAME });

    it('refuses every truncation with a clear error, never a partial game', () => {
        for (let length = 0; length < file.length; length += 1) {
            expect(() => parseCbr(file.subarray(0, length)), `cut at ${length}`).toThrow(CcBridgeError);
        }
        expect(() => parseCbr(file.subarray(0, 2300))).toThrow(/cut short/);
        expect(() => parseCbr(file.subarray(0, 2000))).toThrow('The CCBridge record is cut short before its moves.');
    });

    it('refuses unknown move flags, piece codes and overlong notes', () => {
        const flags = file.slice(); flags[2214 + 4 + 4 + 'Before.'.length * 2] = 0x08;
        expect(() => parseCbr(flags)).toThrow(/unknown move flags 8/);
        const piece = file.slice(); piece[2120] = 0x18;
        expect(() => parseCbr(piece)).toThrow('The CCBridge board holds an unknown piece code 24 at a9.');
        const note = file.slice(); note.set(int32(0x7fffffff), 2218);
        expect(() => parseCbr(note)).toThrow(/runs past the end of the record/);
        const huge = file.slice(); huge.set(int32(0xffffffff), 2218);
        expect(() => parseCbr(huge)).toThrow(/runs past the end of the record/);
    });

    it('refuses a position the rules cannot set up, and moves on an empty board', () => {
        expect(() => parseCbr(writeCbr({ board: '9/9/9/9/9/9/9/9/9/4K4', tree: [] }))).toThrow('The CCBridge position cannot be set up: Black needs exactly one general.');
        expect(() => parseCbr(writeCbr({ board: '9/9/9/9/9/9/9/9/9/9', tree: GAME }))).toThrow('The CCBridge record has moves but no pieces on its board.');
        expect(() => parseCbr(writeCbr({ board: '9/9/9/9/9/9/9/9/9/9', title: 'Chapter 1', rootComment: 'Notes' }))).toThrow(CcBridgePageError);
    });

    it('treats off-board squares as refused moves', () => {
        const offBoard = writeCbr({ tree: [{ uci: 'h2e2' }, { uci: 'b2e2' }] });
        offBoard[2214 + 4 + 2] = 90;
        expect(parseCbr(offBoard)).toMatchObject({ moves: ['b2e2'], refused: 1 });
    });

    it('survives random corruption: a game or a CcBridgeError', () => {
        let seed = 7;
        const random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2 ** 32; };
        for (let round = 0; round < 3000; round += 1) {
            const copy = file.slice();
            for (let hits = 1 + Math.floor(random() * 4); hits > 0; hits -= 1) {
                const at = random() < 0.7 ? 2112 + Math.floor(random() * (copy.length - 2112)) : Math.floor(random() * copy.length);
                copy[at] = Math.floor(random() * 256);
            }
            try { parseCbr(copy); } catch (error) { expect(error).toBeInstanceOf(CcBridgeError); }
        }
    });
});

describe('CBR limits', () => {
    it('reads a 1,024-move line without recursion and refuses one move more', () => {
        expect(parseCbr(deepCbr(1024)).moves).toHaveLength(1024);
        expect(() => parseCbr(deepCbr(1025))).toThrow('A line in this CCBridge game runs past 1,024 moves.');
        expect(parseCbr(deepCbr(30), { maxLineMoves: 30 }).moves).toHaveLength(30);
    });

    it('counts every record, refused ones too, against the tree limit', () => {
        const branches: WriteStep[] = Array.from({ length: 5 }, () => ({ uci: 'h2e2', children: [{ uci: 'h9g7' }] }));
        expect(() => parseCbr(writeCbr({ tree: branches }), { maxNodes: 9 })).toThrow('This CCBridge game has more than 9 moves across its variations.');
        expect(parseCbr(writeCbr({ tree: branches }), { maxNodes: 10 }).moveTree).toHaveLength(5);
        const refused = writeCbr({ tree: [{ uci: 'a0a9', children: [{ uci: 'h9g7' }, { uci: 'h7e7' }] }, { uci: 'h2e2' }] });
        expect(() => parseCbr(refused, { maxNodes: 3 })).toThrow(CcBridgeError);
        expect(parseCbr(refused, { maxNodes: 4 })).toMatchObject({ moves: ['h2e2'], refused: 1 });
    });

    it('stops a hostile endless line at the tree limit', () => {
        expect(() => parseCbr(deepCbr(100_000, ['a0a9']))).toThrow('This CCBridge game has more than 8,192 moves across its variations.');
    });
});

describe('a CBL library', () => {
    const first = writeCbr({ ...DETAILS, result: 3, tree: GAME });
    const second = writeCbr({ title: 'Endgame', board: '4k4/9/9/9/9/9/9/9/4r4/3K5', side: 2, tree: [{ uci: 'e1e0' }] });
    const page = writeCbr({ title: 'Chapter 2', board: '9/9/9/9/9/9/9/9/9/9', rootComment: 'About endgames.' });
    const long = writeCbr({ title: 'Long notes', tree: [{ uci: 'h2e2', comment: 'n'.repeat(3000) }] });

    it('reads the name and the live records in the library order', () => {
        const library = readCblLibrary(writeCbl([
            { record: second, order: 2 }, { record: first, order: 0 },
            { record: writeCbr({ title: 'Deleted' }), flags: 5, order: 1 },
            { record: long, order: 3 }, { record: page, order: 1 },
        ], '1989年龙化杯'));
        expect(library.name).toBe('1989年龙化杯');
        expect(long.length).toBeGreaterThan(4096);
        expect(library.records.map(cbrTitle)).toEqual([DETAILS.title, 'Chapter 2', 'Endgame', 'Long notes']);
        // Each record is cut to its stated length, not to its blocks.
        expect(library.records[0]).toHaveLength(first.length);
    });

    it('refuses a damaged container', () => {
        const file = writeCbl([{ record: first }, { record: second }]);
        expect(() => readCblLibrary(file.subarray(0, 60000))).toThrow('The CCBridge library is cut short before its list of games.');
        expect(() => readCblLibrary(file.subarray(0, 66700))).toThrow('The CCBridge library is cut short inside its list of games.');
        expect(() => readCblLibrary(file.subarray(0, file.length - 1))).toThrow('The CCBridge library is cut short in game slot 2.');
        const huge = file.slice(); huge.set(int32(0xffffffff), 60);
        expect(() => readCblLibrary(huge)).toThrow(/cut short inside its list/);
        const blocks = file.slice(); blocks.set(int32(0xffffffff), 66624 + 8);
        expect(() => readCblLibrary(blocks)).toThrow(/cut short in game slot 1/);
        const length = file.slice(); length.set(int32(5000), 66624 + 12);
        expect(() => readCblLibrary(length)).toThrow('The CCBridge library is damaged: game slot 1 does not hold a readable record.');
        const magic = file.slice(); magic[66624 + 4 * 276] = 0;
        expect(() => readCblLibrary(magic)).toThrow(/game slot 1 does not hold a readable record/);
    });

    it('opens a one-game library directly and points a larger one to the library', () => {
        expect(readCcBridgeGame(writeCbl([{ record: page }, { record: second }])).moves).toEqual(['e1e0']);
        expect(() => readCcBridgeGame(writeCbl([{ record: first }, { record: second }]))).toThrow(/Library → Import PGN collection/);
        expect(() => readCcBridgeGame(writeCbl([{ record: page }]))).toThrow('This CCBridge library holds no games, only titles or notes.');
        expect(() => readCcBridgeGame(writeCbl([]))).toThrow('This CCBridge library is empty.');
        expect(readCcBridgeGame(first).title).toBe(DETAILS.title);
    });
});

describe('a CBL collection for the library', () => {
    const first = writeCbr({ ...DETAILS, result: 3, rootComment: 'Round one.', tree: GAME });
    const diagram = writeCbr({ title: '例2', board: '4k4/9/9/9/9/9/9/9/4r4/3K5', side: 2, result: 2 });
    const refused = writeCbr({ title: '例3', result: 1, tree: [{ uci: 'h2e2', children: [{ uci: 'a9a0' }] }] });
    const page = writeCbr({ title: '目录', board: '9/9/9/9/9/9/9/9/9/9', rootComment: 'Contents' });

    it('turns records into library games with titles, details, notes and results', () => {
        const { games, notices } = readCcBridgeCollection(writeCbl([{ record: page }, { record: first }, { record: diagram }, { record: refused }]));
        expect(games).toHaveLength(3);
        expect(games[0]).toMatchObject({
            gameMode: 'PvP', label: DETAILS.title, moves: ['h2e2', 'h9g7', 'h0g2'], rootComment: 'Round one.', result: 'draw',
            metadata: { redPlayer: DETAILS.red, blackPlayer: DETAILS.black, event: DETAILS.event, site: DETAILS.site, date: DETAILS.date, round: DETAILS.round },
        });
        expect(games[0].moveTree?.[0].children?.[0].children?.[0]).toMatchObject({ uci: 'h0g2', recordedResult: 'draw' });
        expect(games[1]).toMatchObject({ label: '例2', moves: [], startFen: '4k4/9/9/9/9/9/9/9/4r4/3K5 b - - 0 1', rootResult: 'black-wins', result: 'black' });
        // A refused main-line move means the file's result no longer describes the line on the board.
        expect(games[2]).toMatchObject({ label: '例3', moves: ['h2e2'], result: 'ongoing' });
        expect(games[2].moveTree?.[0].recordedResult).toBeUndefined();
        expect(notices.map((notice) => collectionNoticeText(notice))).toEqual([
            '1 page holds only a title or note and was left out.',
            'Game 3 “例3” holds moves the rules refuse; each branch stops at the first one.',
        ]);
        const zh = createTranslator(zhHans.messages);
        expect(notices.map((notice) => collectionNoticeText(notice, zh, 'zh-Hans'))).toEqual([
            '有 1 页只有标题或注释，已略去。',
            '第 3 局“例3”含有不合规则的着法；每个分支停在第一步不合规则的着法之前。',
        ]);
        for (const game of games) expect(normalizeSavedGame({ ...game, id: 'x', savedAt: 1 })).not.toBeNull();
        expect(previewGameCollection(games, { games: [], mutationBlocked: false } as never)).toEqual({ added: 3, duplicates: 0, error: null });
    });

    it('reads a single CBR file as a one-game collection', () => {
        expect(readCcBridgeCollection(first)).toMatchObject({ games: [{ label: DETAILS.title }], notices: [] });
    });

    it('names the damaged game and imports nothing', () => {
        const broken = first.slice(0, first.length - 3);
        expect(() => readCcBridgeCollection(writeCbl([{ record: page }, { record: diagram }, { record: broken }])))
            .toThrow(`Game 3 “${DETAILS.title}”: The CCBridge move list is cut short at byte ${broken.length - 1}.`);
        expect(() => readCcBridgeCollection(broken)).toThrow(/^The CCBridge move list is cut short/);
        expect(() => readCcBridgeCollection(writeCbl([{ record: page }]))).toThrow('No games found: this library holds only titles and notes.');
    });

    it('lists at most the library limit and says how many were left out', () => {
        const slots = Array.from({ length: 503 }, (_, index) => ({ record: writeCbr({ title: `Game ${index + 1}`, tree: [{ uci: 'h2e2' }] }) }));
        const { games, notices } = readCcBridgeCollection(writeCbl(slots));
        expect(games).toHaveLength(500);
        expect(games.at(-1)?.label).toBe('Game 500');
        expect(notices.map((notice) => collectionNoticeText(notice))).toEqual(['The library holds 503 games; the first 500 are listed.']);
    });
});

describe('the import workers', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

    async function worker(path: string) {
        vi.resetModules();
        const messages: unknown[] = [];
        const scope = { onmessage: null as ((event: MessageEvent) => void) | null, postMessage: (data: unknown) => messages.push(structuredClone(data)) };
        vi.stubGlobal('self', scope);
        await import(/* @vite-ignore */ path);
        return { send: (data: unknown) => { scope.onmessage!({ data } as MessageEvent); return messages.at(-1); } };
    }

    it('loads a CBR file like an XQF record, by signature or by name', async () => {
        const { send } = await worker('../workers/directImport.worker');
        const file = writeCbr({ ...DETAILS, result: 1, tree: GAME });
        const reply = send({ kind: 'file', bytes: file.slice().buffer, name: 'game.bin' }) as { kind: string; record: { moves: string[]; round: string; flatMoveTree: unknown[] } };
        expect(reply).toMatchObject({ kind: 'xqf', record: { moves: ['h2e2', 'h9g7', 'h0g2'], round: DETAILS.round, result: 'red' } });
        expect(reply.record.flatMoveTree).toHaveLength(5);
        const notRecord = 'This is not a CCBridge (.cbr) game record.';
        expect(send({ kind: 'file', bytes: new Uint8Array(10).buffer, name: 'broken.CBR' }))
            .toEqual({ error: notRecord, problem: { code: 'file', file: { code: 'cbrNotRecord' }, message: notRecord } });
        const several = 'This CCBridge library holds several games. Open it from Library → Import PGN collection to choose one.';
        expect(send({ kind: 'file', bytes: writeCbl([{ record: file }, { record: file }]).buffer, name: 'many.cbl' }))
            .toEqual({ error: several, problem: { code: 'file', file: { code: 'cblSeveral' }, message: several } });
        expect(send({ kind: 'file', bytes: new TextEncoder().encode('1. h2e2 h9g7').buffer, name: 'line.txt' })).toEqual({ kind: 'text', text: '1. h2e2 h9g7' });
    });

    it('reads a CBL library in the collection worker and still reads PGN text', async () => {
        const { send } = await worker('../workers/pgnCollection.worker');
        const page = writeCbr({ title: '目录', board: '9/9/9/9/9/9/9/9/9/9' });
        const reply = send(writeCbl([{ record: page }, { record: writeCbr({ ...DETAILS, tree: GAME }) }]).buffer) as { games: never[]; notices: CollectionNotice[] };
        expect(unpackCollectionGames(reply.games)).toMatchObject([{ label: DETAILS.title, moves: ['h2e2', 'h9g7', 'h0g2'] }]);
        expect(reply.notices).toEqual([{ code: 'pages', count: 1 }]);
        expect(send(new Uint8Array(66624).buffer)).toEqual({ error: 'This is not a CCBridge (.cbr) game record.', problem: { code: 'cbrNotRecord' } });
        const refusal = send('1. h2e2 (1. h9g7) *') as { error: string; problem: never };
        expect(refusal.error).toMatch(/^Game 1: Illegal move h9g7: /);
        expect(fileProblemText(refusal.problem)).toBe(refusal.error);
        expect(fileProblemText(refusal.problem, createTranslator(zhHans.messages), 'zh-Hans')).toMatch(/^第 1 局：着法 h9g7 不合规则：/);
        expect(send('[Red "A"] 1. h2e2 *')).toMatchObject({ games: [{ moves: ['h2e2'] }] });
    });
});
