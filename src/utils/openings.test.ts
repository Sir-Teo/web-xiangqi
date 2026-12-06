import { describe, expect, it } from 'vitest';
import { OPENINGS, OPENING_BOOK_START_FEN, getOpeningCandidates, isOpeningBookStart, matchOpening } from './openings';
import { START_FEN, parseFenBoard, validateMoveStr } from './xiangqi';

describe('the opening book itself', () => {
    it('only lists lines that can actually be played', () => {
        for (const entry of OPENINGS) {
            const board = parseFenBoard(START_FEN);
            let side: 'w' | 'b' = 'w';
            for (const [index, move] of entry.moves.entries()) {
                const result = validateMoveStr(move, board, side);
                expect(result.ok, `${entry.name} move ${index + 1} (${move}): ${result.reason}`).toBe(true);
                const parsed = result.mv!;
                board[parsed.toRank][parsed.toFile] = board[parsed.fromRank][parsed.fromFile];
                board[parsed.fromRank][parsed.fromFile] = '';
                side = side === 'w' ? 'b' : 'w';
            }
        }
    });

    it('writes every move in the lowercase UCI the matcher expects', () => {
        for (const entry of OPENINGS) {
            for (const move of entry.moves) {
                expect(move).toMatch(/^[a-i][0-9][a-i][0-9]$/);
            }
        }
    });

    it('names each line once, so the board is not choosing between two names', () => {
        // matchOpening returns the first longest match, so a duplicated line's name would depend on array order.
        const seen = new Map<string, string>();
        for (const entry of OPENINGS) {
            const line = entry.moves.join(' ');
            expect(seen.get(line), `${line} is also ${seen.get(line)}`).toBeUndefined();
            seen.set(line, entry.name);
        }
    });

    it('does not reuse an English name for two different lines', () => {
        const seen = new Map<string, string>();
        for (const entry of OPENINGS) {
            expect(seen.get(entry.name), `${entry.name} is also ${seen.get(entry.name)}`).toBeUndefined();
            seen.set(entry.name, entry.moves.join(' '));
        }
    });

    it('reads 順炮 as same-direction and 列炮 as opposite-direction', () => {
        // 順炮: both central cannons from the same flank (h2e2 h7e7); 列炮: from opposite flanks (h2e2 b7e7).
        for (const entry of OPENINGS) {
            if (entry.chinese.includes('順炮')) expect(entry.name).toContain('Same-Direction');
            if (entry.chinese.includes('列炮')) expect(entry.name).toContain('Opposite-Direction');
        }
        expect(matchOpening(['h2e2', 'h7e7'])?.chinese).toBe('順炮');
        expect(matchOpening(['h2e2', 'b7e7'])?.chinese).toBe('列炮');
    });

    it('gives every line at least one move and a name', () => {
        for (const entry of OPENINGS) {
            expect(entry.moves.length).toBeGreaterThan(0);
            expect(entry.name.trim()).not.toBe('');
            expect(entry.chinese.trim()).not.toBe('');
        }
    });
});

describe('matching a line', () => {
    it('has no opinion before a move is played', () => {
        expect(matchOpening([])).toBeNull();
    });

    it('names the longest line that matches the moves so far', () => {
        expect(matchOpening(['h2e2'])?.name).toBe('Central Cannon');
        expect(matchOpening(['h2e2', 'h9g7', 'b0c2', 'b9c7'])?.name)
            .toBe('Central Cannon vs Screen Horse Defence');
    });

    it('keeps the name once the game leaves the book', () => {
        const deep = matchOpening(['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0a1', 'a9a8']);
        expect(deep?.name).toBe('Central Cannon vs Screen Horse Defence');
    });

    it('says nothing for a first move the book does not cover', () => {
        expect(matchOpening(['a0a1'])).toBeNull();
    });

    it('reads the same line whatever case it arrives in', () => {
        expect(matchOpening(['H2E2'])?.name).toBe(matchOpening(['h2e2'])?.name);
    });
});

describe('suggesting continuations', () => {
    it('offers only moves that continue a line from here', () => {
        const candidates = getOpeningCandidates([]);
        const firstMoves = new Set(OPENINGS.map(entry => entry.moves[0]));
        expect(candidates.length).toBeGreaterThan(0);
        for (const candidate of candidates) {
            expect(firstMoves.has(candidate.move)).toBe(true);
        }
    });

    it('narrows as the game follows a line', () => {
        const afterCentralCannon = getOpeningCandidates(['h2e2']);
        expect(afterCentralCannon.length).toBeGreaterThan(0);
        for (const candidate of afterCentralCannon) {
            expect(matchOpening(['h2e2', candidate.move])).not.toBeNull();
        }
    });

    it('offers nothing once the game is out of book', () => {
        expect(getOpeningCandidates(['a0a1'])).toEqual([]);
    });

    it('honours the limit, including a nonsensical one', () => {
        expect(getOpeningCandidates([], 2).length).toBeLessThanOrEqual(2);
        expect(getOpeningCandidates([], 0)).toEqual([]);
        expect(getOpeningCandidates([], -5)).toEqual([]);
    });

    it('counts distinct lines rather than book entries', () => {
        // Some lines appear under several names; counting entries would over-rank them.
        for (const candidate of getOpeningCandidates([], 50)) {
            const lines = new Set(
                OPENINGS
                    .filter(entry => entry.moves[0] === candidate.move)
                    .map(entry => entry.moves.join(' ')),
            );
            expect(candidate.count).toBe(lines.size);
        }
    });

    it('counts distinct lines from part-way into a line too', () => {
        // Non-empty histories exercise the prefix comparison; the root case never does.
        for (const history of [['h2e2'], ['h2e2', 'h9g7'], ['h2e2', 'b7e7'], ['b0c2']]) {
            const candidates = getOpeningCandidates(history, 50);
            const continuing = OPENINGS.filter(
                entry => entry.moves.length > history.length
                    && history.every((move, index) => entry.moves[index] === move),
            );

            for (const candidate of candidates) {
                const lines = new Set(
                    continuing
                        .filter(entry => entry.moves[history.length] === candidate.move)
                        .map(entry => entry.moves.join(' ')),
                );
                expect(candidate.count, `${history.join(' ')} -> ${candidate.move}`).toBe(lines.size);
            }

            // With no limit, the counts cover every distinct continuing line.
            const counted = candidates.reduce((total, candidate) => total + candidate.count, 0);
            const distinct = new Set(continuing.map(entry => entry.moves.join(' '))).size;
            expect(counted, `${history.join(' ')} total`).toBe(distinct);
        }
    });

    it('shows at most three names for a move', () => {
        for (const candidate of getOpeningCandidates([], 50)) {
            expect(candidate.names.length).toBeGreaterThan(0);
            expect(candidate.names.length).toBeLessThanOrEqual(3);
            expect(new Set(candidate.names).size).toBe(candidate.names.length);
        }
    });

    it('reads the history whatever case it arrives in', () => {
        expect(getOpeningCandidates(['H2E2'])).toEqual(getOpeningCandidates(['h2e2']));
    });
});

describe('a game that did not begin from the standard array', () => {
    // Book names apply only from the opening position; a name would reach saved labels and the `[Opening]` tag.
    const CUSTOM = '2bakab2/9/9/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/2BAKAB2 w - - 0 1';

    it('names nothing when the root is not the opening position', () => {
        expect(matchOpening(['h2e2'], CUSTOM)).toBeNull();
        expect(matchOpening(['h2e2', 'h9g7', 'b0c2', 'b9c7'], CUSTOM)).toBeNull();
    });

    it('offers no continuations from a root it knows nothing about', () => {
        expect(getOpeningCandidates([], 6, CUSTOM)).toEqual([]);
        expect(getOpeningCandidates(['h2e2'], 6, CUSTOM)).toEqual([]);
    });

    it('still answers for the standard root, however it is written', () => {
        expect(matchOpening(['h2e2'], OPENING_BOOK_START_FEN)?.name).toBe('Central Cannon');
        expect(matchOpening(['h2e2'], `  ${OPENING_BOOK_START_FEN}  `)?.name).toBe('Central Cannon');
        expect(getOpeningCandidates([], 6, OPENING_BOOK_START_FEN).length).toBeGreaterThan(0);
    });

    it('assumes the standard root when it is not told one', () => {
        // Every existing caller that never had a custom root keeps working.
        expect(matchOpening(['h2e2'])?.name).toBe('Central Cannon');
        expect(getOpeningCandidates([], 6).length).toBeGreaterThan(0);
    });

    it('agrees with itself about which roots it will answer for', () => {
        expect(isOpeningBookStart(undefined)).toBe(true);
        expect(isOpeningBookStart(OPENING_BOOK_START_FEN)).toBe(true);
        expect(isOpeningBookStart(CUSTOM)).toBe(false);
        expect(isOpeningBookStart('')).toBe(false);
    });
});

/** Most distinct lines first, then the deepest line, then the move. */
describe('ordering the book candidates', () => {
    const after = (history: string[]) => getOpeningCandidates(history, 12);

    it('lists the most-branched move first', () => {
        const counts = after(['h2e2']).map((candidate) => candidate.count);
        expect(counts.length).toBeGreaterThan(3);
        for (let i = 1; i < counts.length; i += 1) {
            expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
        }
    });

    it('breaks a tie on the deeper line, not on the move name', () => {
        // After the central cannon h7e7 and b9c7 tie on count and h7e7 sorts later, so only the depth tie-break puts it first.
        const moves = after(['h2e2']).map((candidate) => candidate.move);
        const counts = new Map(after(['h2e2']).map((candidate) => [candidate.move, candidate.count]));
        expect(counts.get('h7e7')).toBe(counts.get('b9c7'));
        expect('h7e7'.localeCompare('b9c7')).toBeGreaterThan(0);
        expect(moves.indexOf('h7e7')).toBeLessThan(moves.indexOf('b9c7'));
    });
});
