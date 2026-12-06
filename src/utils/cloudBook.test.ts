import { describe, expect, it } from 'vitest';
import {
    CloudBookCache,
    buildCloudBookUrl,
    describeCloudForcedResult,
    formatCloudBookScore,
    parseCloudBookResponse,
    readCloudForcedResult,
} from './cloudBook';

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

describe('buildCloudBookUrl', () => {
    it('asks for every known move of the position', () => {
        const url = new URL(buildCloudBookUrl(START));
        expect(url.origin).toBe('https://www.chessdb.cn');
        expect(url.searchParams.get('action')).toBe('queryall');
        expect(url.searchParams.get('board')).toBe(START);
    });
});

describe('parseCloudBookResponse', () => {
    // Recorded from the live service for the start position, first entries.
    const live = 'move:c3c4,score:1,rank:2,note:! (44-02),winrate:50.08|move:g3g4,score:1,rank:2,note:! (44-02),winrate:50.08|move:b2e2,score:0,rank:1,note:* (45-02),winrate:50.00|move:h2e2,score:-3,rank:0,note:? (45-02),winrate:49.92';

    it('reads the recorded reply, note and all', () => {
        const reading = parseCloudBookResponse(live);
        expect(reading.status).toBe('ok');
        if (reading.status !== 'ok') return;
        expect(reading.moves.map((m) => m.uci)).toEqual(['c3c4', 'g3g4', 'b2e2', 'h2e2']);
        expect(reading.moves[0]).toEqual({ uci: 'c3c4', score: 1, rank: 2, note: '! (44-02)', winrate: 50.08 });
        expect(reading.moves[3].score).toBe(-3);
    });

    it('keeps the best score first even if the service reorders', () => {
        const reading = parseCloudBookResponse('move:h2e2,score:-3,rank:0,note:?,winrate:49|move:c3c4,score:5,rank:2,note:!,winrate:51');
        expect(reading.status === 'ok' && reading.moves[0].uci).toBe('c3c4');
    });

    it('reads an empty winrate as unknown rather than as zero', () => {
        // `winrate:` with nothing after it is not a 0% move. Found by
        // mutation: only the absent-key half of the guard was covered, and
        // `Number('')` is 0, so the empty field would have drawn a 0% bar.
        const reading = parseCloudBookResponse('move:c3c4,score:1,rank:2,note:!,winrate:');
        expect(reading.status === 'ok' && reading.moves[0].winrate).toBeNull();
        // The control: a real figure in the same position is still read.
        const filled = parseCloudBookResponse('move:c3c4,score:1,rank:2,note:!,winrate:50.5');
        expect(filled.status === 'ok' && filled.moves[0].winrate).toBe(50.5);
    });

    it('tolerates a missing winrate and an unknown key', () => {
        const reading = parseCloudBookResponse('move:c3c4,score:1,rank:2,note:,extra:x');
        expect(reading.status === 'ok' && reading.moves[0].winrate).toBeNull();
    });

    it('names the replies that are not move lists', () => {
        expect(parseCloudBookResponse('unknown')).toEqual({ status: 'unknown' });
        expect(parseCloudBookResponse('nobestmove')).toEqual({ status: 'unknown' });
        expect(parseCloudBookResponse('invalid board')).toEqual({ status: 'invalid' });
        expect(parseCloudBookResponse('checkmate')).toEqual({ status: 'terminal' });
        expect(parseCloudBookResponse('')).toEqual({ status: 'unreadable' });
        expect(parseCloudBookResponse('<html>rate limited</html>')).toEqual({ status: 'unreadable' });
    });

    it('drops an entry whose move is not a square pair', () => {
        const reading = parseCloudBookResponse('move:zz99,score:1,rank:2,note:|move:c3c4,score:1,rank:2,note:');
        expect(reading.status === 'ok' && reading.moves.map((m) => m.uci)).toEqual(['c3c4']);
    });
});

describe('formatCloudBookScore', () => {
    it('writes the side-to-move score Red-positive in pawns', () => {
        expect(formatCloudBookScore(40, 'w')).toBe('+0.4');
        expect(formatCloudBookScore(40, 'b')).toBe('-0.4');
        expect(formatCloudBookScore(0, 'b')).toBe('0.0');
        expect(formatCloudBookScore(-1, 'b')).toBe('0.0');
        expect(formatCloudBookScore(3, 'w')).toBe('0.0');
        expect(formatCloudBookScore(-6, 'w')).toBe('-0.1');
    });

    it('writes a proved mate the way the engine panel does, Red-positive', () => {
        expect(formatCloudBookScore(29991, 'w', '! (W-M-0009)')).toBe('+M5');
        expect(formatCloudBookScore(-29988, 'b', '! (L-M-0012)')).toBe('+M6');
        expect(formatCloudBookScore(29991, 'b')).toBe('-M5');
        expect(formatCloudBookScore(0, 'w', '! (D-M-0000)')).toBe('0.0');
    });
});

// Replies chessdb.cn gave on 2026-12-06 for three classic endgames.
describe('readCloudForcedResult', () => {
    const rookAgainstAdvisors = parseCloudBookResponse(
        'move:a0d0,score:29991,rank:2,note:! (W-M-0009)|move:f0f1,score:29989,rank:1,note:* (W-M-0011)'
    );
    const fullDefence = parseCloudBookResponse('move:d0d1,score:0,rank:2,note:! (D-M-0000)');
    const defending = parseCloudBookResponse('move:e9e8,score:-29988,rank:2,note:! (L-M-0012)');

    it('reads a tablebase win, draw and loss from the note', () => {
        if (rookAgainstAdvisors.status !== 'ok' || fullDefence.status !== 'ok' || defending.status !== 'ok') throw new Error('unparsed');
        const [best, slower] = rookAgainstAdvisors.moves;
        expect(readCloudForcedResult(best.score, best.note)).toEqual({ result: 'win', moves: 5, tablebase: true });
        expect(readCloudForcedResult(slower.score, slower.note)).toEqual({ result: 'win', moves: 6, tablebase: true });
        expect(readCloudForcedResult(fullDefence.moves[0].score, fullDefence.moves[0].note)).toEqual({ result: 'draw', moves: null, tablebase: true });
        expect(readCloudForcedResult(defending.moves[0].score, defending.moves[0].note)).toEqual({ result: 'loss', moves: 6, tablebase: true });
    });

    it('reads a searched mate from the score alone, and nothing from an ordinary score', () => {
        expect(readCloudForcedResult(29997)).toEqual({ result: 'win', moves: 2, tablebase: false });
        expect(readCloudForcedResult(-29999)).toEqual({ result: 'loss', moves: 1, tablebase: false });
        expect(readCloudForcedResult(1, '! (44-02)')).toBeNull();
        expect(readCloudForcedResult(-850)).toBeNull();
        expect(readCloudForcedResult(31000)).toBeNull();
    });

    it('gives no mate distance for a metric other than mate', () => {
        expect(readCloudForcedResult(25000, '! (W-C-0031)')).toEqual({ result: 'win', moves: null, tablebase: true });
        expect(formatCloudBookScore(25000, 'w', '! (W-C-0031)')).toBe('+250.0');
    });

    it('names the winner, not the side to move', () => {
        expect(describeCloudForcedResult({ result: 'win', moves: 5, tablebase: true }, 'w')).toBe('Tablebase: Red mates in 5');
        expect(describeCloudForcedResult({ result: 'loss', moves: 6, tablebase: true }, 'b')).toBe('Tablebase: Red mates in 6');
        expect(describeCloudForcedResult({ result: 'win', moves: 3, tablebase: false }, 'b')).toBe('Black mates in 3');
        expect(describeCloudForcedResult({ result: 'draw', moves: null, tablebase: true }, 'w')).toBe('Tablebase: draw');
        expect(describeCloudForcedResult({ result: 'win', moves: null, tablebase: true }, 'w')).toBe('Tablebase: Red wins');
    });
});

describe('CloudBookCache', () => {
    it('evicts the least recently read entry first', () => {
        const cache = new CloudBookCache(2);
        cache.set('a', { status: 'unknown' });
        cache.set('b', { status: 'unknown' });
        cache.get('a');
        cache.set('c', { status: 'unknown' });
        expect(cache.get('b')).toBeUndefined();
        expect(cache.get('a')).toEqual({ status: 'unknown' });
        expect(cache.size).toBe(2);
    });
});

it.each(['', 'oops', '1.5', '1e2', 'NaN', 'Infinity', '9007199254740993'])('does not turn invalid score %s into a level evaluation', score => {
    expect(parseCloudBookResponse(`move:c3c4,score:${score},rank:2`).status).toBe('unreadable');
});
it.each(['', 'oops', '-1', '3', '1.5'])('rejects invalid rank %s', rank => {
    expect(parseCloudBookResponse(`move:c3c4,score:1,rank:${rank}`).status).toBe('unreadable');
});
it.each(['-1', '200', 'Infinity', 'oops'])('treats invalid percentage %s as unavailable', winrate => {
    const result = parseCloudBookResponse(`move:c3c4,score:1,rank:2,winrate:${winrate}`);
    expect(result.status === 'ok' && result.moves[0].winrate).toBeNull();
});
