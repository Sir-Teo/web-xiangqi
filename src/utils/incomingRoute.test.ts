import { describe, expect, it } from 'vitest';
import {
    appLinkTarget,
    fenFromText,
    holdsSeveralGames,
    incomingFileKind,
    linksIn,
    routeIncoming,
    routeIncomingFile,
    routeSharedFields,
    sniffGameFile,
} from './incomingRoute';
import { MAX_MOVE_IMPORT_TEXT_LENGTH } from './moveImport';

const APP = 'https://example.test/web-xiangqi/';
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const ONE_GAME = '[Event "Club"]\n[Red "A"]\n[Black "B"]\n\n1. h2e2 h9g7 2. h0g2 i9h9 1-0\n';
const TWO_GAMES = `${ONE_GAME}\n[Event "Club"]\n[Red "C"]\n[Black "D"]\n\n1. b2e2 b9c7 0-1\n`;

const bytes = (text: string) => new TextEncoder().encode(text);

describe('incomingFileKind', () => {
    it.each([
        ['game.PGN', '', 'pgn'],
        ['game.xqf', '', 'xqf'],
        ['library.CBL', '', 'cbl'],
        ['game.cbr', 'application/octet-stream', 'cbr'],
        ['position.fen', '', 'fen'],
        ['notes.txt', '', 'text'],
        ['download', 'application/x-chess-pgn', 'pgn'],
        ['download', 'application/vnd.chess-pgn', 'pgn'],
        ['clipboard', 'text/plain', 'text'],
        ['photo.jpg', 'image/jpeg', 'unknown'],
        ['noname', '', 'unknown'],
    ] as const)('%s (%s) is %s', (name, type, kind) => {
        expect(incomingFileKind(name, type)).toBe(kind);
    });
});

describe('sniffGameFile', () => {
    it('tells the binary formats by their first bytes', () => {
        expect(sniffGameFile(bytes('CCBridgeLibrary\0...'))).toBe('cbl');
        expect(sniffGameFile(bytes('CCBridge Record'))).toBe('cbr');
        expect(sniffGameFile(bytes('XQ\x12\x00'))).toBe('xqf');
        expect(sniffGameFile(bytes('[Event "x"]'))).toBeNull();
        expect(sniffGameFile(new Uint8Array())).toBeNull();
    });
});

describe('fenFromText', () => {
    it('reads a FEN on its own, with or without the move fields', () => {
        expect(fenFromText(`  ${START}\n`)).toBe(START);
        expect(fenFromText('4k4/9/9/9/9/9/9/9/9/4K4 b')).toBe('4k4/9/9/9/9/9/9/9/9/4K4 b');
        expect(fenFromText('FEN: 4k4/9/9/9/9/9/9/9/9/4K4')).toBe('4k4/9/9/9/9/9/9/9/9/4K4');
    });

    it('takes the first of several positions, one per line', () => {
        expect(fenFromText(`${START}\r\n4k4/9/9/9/9/9/9/9/9/4K4 w\n`)).toBe(START);
    });

    it('refuses records, tags and broken placements', () => {
        expect(fenFromText(ONE_GAME)).toBeNull();
        expect(fenFromText(`[FEN "${START}"]\n1. h2e2`)).toBeNull();
        expect(fenFromText(`${START}\n1. h2e2 h9g7`)).toBeNull();
        expect(fenFromText('rnbakabnr/9/1c5c1 w')).toBeNull();
        expect(fenFromText('4k4/9/9/9/9/9/9/9/9/4K4 x')).toBeNull();
        expect(fenFromText('')).toBeNull();
    });
});

describe('holdsSeveralGames', () => {
    it('finds a second game after the first', () => {
        expect(holdsSeveralGames(TWO_GAMES)).toBe(true);
        expect(holdsSeveralGames('1. h2e2 h9g7 1-0\n1. b2e2 b9c7 0-1')).toBe(true);
    });

    it('reads one game as one, whatever trails it', () => {
        expect(holdsSeveralGames(ONE_GAME)).toBe(false);
        expect(holdsSeveralGames(`${ONE_GAME}\n\n`)).toBe(false);
        expect(holdsSeveralGames('1. 炮二平五 马8进7')).toBe(false);
    });
});

describe('appLinkTarget', () => {
    it('rebases a share link onto the running app', () => {
        expect(appLinkTarget('https://example.test/web-xiangqi/?moves=h2e2%20h9g7', APP))
            .toBe('https://example.test/web-xiangqi/?moves=h2e2%20h9g7');
        expect(appLinkTarget('https://teozeng.dev/web-xiangqi/?fen=4k4%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F4K4+w', APP))
            .toBe('https://example.test/web-xiangqi/?fen=4k4%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F9%2F4K4+w');
        expect(appLinkTarget('https://teozeng.dev/web-xiangqi/index.html#share=1&moves=h2e2', APP))
            .toBe('https://example.test/web-xiangqi/#share=1&moves=h2e2');
    });

    it('ignores other sites, other pages and links without a position', () => {
        expect(appLinkTarget('https://elsewhere.test/web-xiangqi/?moves=h2e2', APP)).toBeNull();
        expect(appLinkTarget('https://example.test/web-xiangqi/vi/?moves=h2e2', APP)).toBeNull();
        expect(appLinkTarget('https://example.test/web-xiangqi/?lang=vi', APP)).toBeNull();
        expect(appLinkTarget('https://teozeng.dev/web-xiangqi/', APP)).toBeNull();
        expect(appLinkTarget('not a link', APP)).toBeNull();
    });
});

describe('linksIn', () => {
    it('finds links in prose without their trailing punctuation', () => {
        expect(linksIn('Look (https://a.test/x?y=1). And https://b.test/z, too')).toEqual(['https://a.test/x?y=1', 'https://b.test/z']);
        expect(linksIn('看这局：https://a.test/x）')).toEqual(['https://a.test/x']);
        expect(linksIn(undefined)).toEqual([]);
    });
});

describe('routeSharedFields', () => {
    const link = 'https://teozeng.dev/web-xiangqi/?moves=h2e2';

    it('opens a link to this board, wherever the sharing app put it', () => {
        expect(routeSharedFields({ url: link }, APP)).toEqual({ kind: 'link', href: `${APP}?moves=h2e2` });
        expect(routeSharedFields({ text: `Look at this: ${link}` }, APP)).toEqual({ kind: 'link', href: `${APP}?moves=h2e2` });
        expect(routeSharedFields({ title: link, text: 'Look' }, APP)).toEqual({ kind: 'link', href: `${APP}?moves=h2e2` });
    });

    it('sends a FEN to the board, a game to the import box and several games to the library', () => {
        expect(routeSharedFields({ text: START }, APP)).toEqual({ kind: 'fen', fen: START });
        expect(routeSharedFields({ text: ONE_GAME, url: 'https://elsewhere.test/game' }, APP)).toEqual({ kind: 'text', text: ONE_GAME.trim() });
        const several = routeSharedFields({ text: TWO_GAMES }, APP);
        expect(several.kind).toBe('collection');
        expect(several.kind === 'collection' && several.file.name).toBe('shared.pgn');
    });

    it('explains a link to another site, and reports an empty share', () => {
        expect(routeSharedFields({ url: 'https://elsewhere.test/game/1' }, APP)).toEqual({ kind: 'foreign-link', href: 'https://elsewhere.test/game/1' });
        expect(routeSharedFields({ text: 'https://elsewhere.test/game/1' }, APP)).toEqual({ kind: 'foreign-link', href: 'https://elsewhere.test/game/1' });
        expect(routeSharedFields({ title: 'Shared', text: '   ' }, APP)).toEqual({ kind: 'empty' });
        expect(routeSharedFields({}, APP)).toEqual({ kind: 'empty' });
    });
});

describe('routeIncomingFile', () => {
    const file = (content: BlobPart, name: string, type = '') => new File([content], name, { type });

    it('opens XQF and CBR files on the board through the import box', async () => {
        const xqf = file(bytes('XQ\x12\0rest'), 'game.xqf');
        expect(await routeIncomingFile(xqf)).toEqual({ kind: 'file', file: xqf });
        const cbr = file(bytes('CCBridge Record'), 'game.cbr');
        expect(await routeIncomingFile(cbr)).toEqual({ kind: 'file', file: cbr });
    });

    it('lists a CBL library, named or not, in the collection import', async () => {
        const named = file(bytes('CCBridgeLibrary\0'), 'club.cbl');
        expect(await routeIncomingFile(named)).toEqual({ kind: 'collection', file: named });
        const unnamed = file(bytes('CCBridgeLibrary\0'), 'shared-1', 'application/octet-stream');
        expect(await routeIncomingFile(unnamed)).toEqual({ kind: 'collection', file: unnamed });
    });

    it('sends one game to the import box and several, or too many characters, to the library', async () => {
        const one = file(ONE_GAME, 'one.pgn');
        expect(await routeIncomingFile(one)).toEqual({ kind: 'file', file: one });
        const two = file(TWO_GAMES, 'two.pgn');
        expect(await routeIncomingFile(two)).toEqual({ kind: 'collection', file: two });
        const huge = file('x'.repeat(MAX_MOVE_IMPORT_TEXT_LENGTH + 1), 'huge.pgn');
        expect(await routeIncomingFile(huge)).toEqual({ kind: 'collection', file: huge });
    });

    it('loads a FEN file onto the board, and a FEN typed into a text file too', async () => {
        expect(await routeIncomingFile(file(`${START}\n`, 'start.fen'))).toEqual({ kind: 'fen', fen: START });
        expect(await routeIncomingFile(file(START, 'note.txt'))).toEqual({ kind: 'fen', fen: START });
    });

    it('keeps a text file that starts with XQ as text', async () => {
        const text = file('XQ notes: 1. h2e2', 'notes.txt');
        expect(await routeIncomingFile(text)).toEqual({ kind: 'file', file: text });
    });

    it('refuses a binary file it cannot name', async () => {
        expect(await routeIncomingFile(file(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]), 'photo.png', 'image/png')))
            .toEqual({ kind: 'unsupported', name: 'photo.png' });
    });
});

describe('routeIncoming', () => {
    it('opens the first file it can and counts the rest', async () => {
        const photo = new File([new Uint8Array([0, 1, 2])], 'photo.bin');
        const game = new File([ONE_GAME], 'game.pgn');
        const other = new File([ONE_GAME], 'other.pgn');
        expect(await routeIncoming({ files: [photo, game, other] }, APP)).toEqual({ route: { kind: 'file', file: game }, skipped: 2 });
    });

    it('reports the first refusal when no file opens', async () => {
        const photo = new File([new Uint8Array([0, 1, 2])], 'photo.bin');
        expect(await routeIncoming({ files: [photo] }, APP)).toEqual({ route: { kind: 'unsupported', name: 'photo.bin' }, skipped: 0 });
    });

    it('reads the text fields when no file came', async () => {
        expect(await routeIncoming({ files: [], text: START }, APP)).toEqual({ route: { kind: 'fen', fen: START }, skipped: 0 });
    });
});
