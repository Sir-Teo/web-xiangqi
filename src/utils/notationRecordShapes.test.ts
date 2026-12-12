import { describe, expect, it } from 'vitest';
import { canonicaliseNotationToken } from './xiangqiNotation';
import { parseNotationRecord } from './notationRecordParse';

/**
 * Common ways a record is written, all naming one game. Skipping a token that carries a
 * move leaves the board a ply behind, and the next token often reads as a legal move for
 * the other side.
 */

/** Red's central cannon and Black's horse: the first two plies, whatever the spelling. */
const TRUTH = ['h2e2', 'h9g7'];

const RECORDS: Array<[string, string]> = [
    ['a number and a space', '1. C2=5 H8+7'],
    ['a number against the move', '1.C2=5 H8+7'],
    ['a number against a Chinese move', '1.炮二平五 马8进7'],
    ['full-width numbering', '１． C2=5 H8+7'],
    ['full-width numbering against the move', '１．炮二平五 马8进7'],
    ['no numbering at all', 'C2=5 H8+7'],
    ['an ellipsis before black', '1. C2=5 1... H8+7'],
    ['an ellipsis against the move', '1. C2=5 1...H8+7'],
    ['a bracketed number', '1) C2=5 H8+7'],
    ['a result on the end', '1. C2=5 H8+7 1-0'],
    ['a Chinese result on the end', '1. 炮二平五 马8进7 红胜'],
    ['tabs between', '1.\tC2=5\tH8+7'],
    ['a line break between', '1. C2=5\nH8+7'],
    ['a dot for the traverse', '1. C2.5 H8+7'],
    ['annotations on both moves', '1. C2=5! H8+7?!'],
    ['a check mark on the reply', '1. C2=5 H8+7+'],
];

describe('one game, written the ways records write it', () => {
    for (const [name, text] of RECORDS) {
        it(`reads it with ${name}`, () => {
            const parsed = parseNotationRecord(undefined, text);
            expect(parsed.rejected, name).toEqual([]);
            expect(parsed.moves, name).toEqual(TRUTH);
        });
    }

    it('still refuses the punctuation on its own', () => {
        // Stripping must not turn a move number into a move.
        for (const token of ['1.', '2...', '10.', '１．', '1)', '1-0', '0-1', '$1', '红胜']) {
            expect(canonicaliseNotationToken(token), token).toBeNull();
        }
    });

    it('leaves a numeral that belongs to the move alone', () => {
        // Four-deep soldiers open with a count (四兵進一, WXF `45+1`), so a numeral is a move
        // number only when a full stop or bracket follows it.
        expect(canonicaliseNotationToken('四兵進一')).not.toBeNull();
        expect(canonicaliseNotationToken('45+1')).not.toBeNull();
        expect(canonicaliseNotationToken('15+1')).not.toBeNull();
    });
});
