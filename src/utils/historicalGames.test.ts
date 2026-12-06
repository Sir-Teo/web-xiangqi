import { describe, expect, it } from 'vitest';
import { HISTORICAL_GAMES } from './historicalGames';
import { START_FEN, parseFenBoard, validateMoveStr } from './xiangqi';

/** `loadMoves` stops silently at the first illegal move, so a bad record would load short and look complete. */
describe('the bundled historical games', () => {
    it('only lists lines that can actually be played', () => {
        for (const game of HISTORICAL_GAMES) {
            const board = parseFenBoard(START_FEN);
            let side: 'w' | 'b' = 'w';
            for (const [index, move] of game.moves.entries()) {
                const result = validateMoveStr(move, board, side);
                expect(
                    result.ok,
                    `${game.id} (${game.redPlayer} vs ${game.blackPlayer}) ply ${index + 1} (${move}): ${result.reason}`
                ).toBe(true);
                const parsed = result.mv!;
                board[parsed.toRank][parsed.toFile] = board[parsed.fromRank][parsed.fromFile];
                board[parsed.fromRank][parsed.fromFile] = '';
                side = side === 'w' ? 'b' : 'w';
            }
        }
    });

    it('writes every move in the lowercase UCI the loader expects', () => {
        for (const game of HISTORICAL_GAMES) {
            for (const move of game.moves) {
                expect(move, `${game.id}: ${move}`).toMatch(/^[a-i][0-9][a-i][0-9]$/);
            }
        }
    });

    it('gives every game an id of its own', () => {
        const ids = HISTORICAL_GAMES.map((game) => game.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('names both players, an event and a date on every entry', () => {
        for (const game of HISTORICAL_GAMES) {
            expect(game.redPlayer.trim(), game.id).not.toBe('');
            expect(game.blackPlayer.trim(), game.id).not.toBe('');
            expect(game.event.trim(), game.id).not.toBe('');
            expect(game.date.trim(), game.id).not.toBe('');
            expect(['red', 'black', 'draw']).toContain(game.result);
        }
    });

    it('says where every entry came from', () => {
        // A source makes each record checkable.
        for (const game of HISTORICAL_GAMES) {
            expect(game.source?.trim(), `${game.id} has no source`).toBeTruthy();
        }
    });

    it('does not repeat a long move sequence across entries', () => {
        // Real games share opening theory, so only runs long enough to be more than theory are flagged.
        const RUN = 8;
        const runs = new Map<string, string>();
        for (const game of HISTORICAL_GAMES) {
            for (let start = 0; start + RUN <= game.moves.length; start += 1) {
                const key = game.moves.slice(start, start + RUN).join(' ');
                const seenIn = runs.get(key);
                expect(
                    seenIn,
                    `${game.id} and ${seenIn} share ${RUN} moves in a row: ${key}`
                ).toBeUndefined();
                runs.set(key, game.id);
            }
        }
    });

    it('stays an opening excerpt rather than growing into a claimed whole game', () => {
        // These are excerpts; one long enough to look complete would be scored by Game Review as a whole game.
        for (const game of HISTORICAL_GAMES) {
            expect(game.moves.length, `${game.id} is ${game.moves.length} plies`).toBeGreaterThan(0);
            expect(game.moves.length, `${game.id} is ${game.moves.length} plies`).toBeLessThanOrEqual(30);
        }
    });
});
