// Opening recognition; move sequences are UCI from the standard start.
import type { MessageKey, Translate } from '../i18n/core';
import { utilsEnglishTranslate } from '../i18n/utilsEnglish';
import { START_FEN } from './xiangqi';
import '../i18n/messages/en/utilsTextStartup';

export interface OpeningEntry {
    name: string;
    chinese: string;
    moves: string[];
}

export interface OpeningCandidate {
    move: string;
    count: number;
    names: string[];
    chinese: string[];
}

// Each line is validated from the start position (in tests) so no book move is unplayable.
// English names are in the utilsText catalogue under `ut.opening.<moves>`, with their translations.
const BOOK: Array<Omit<OpeningEntry, 'name'>> = [
    { chinese: '中炮', moves: ['h2e2'] },
    { chinese: '中炮對屏風馬', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7'] },
    { chinese: '中炮對屏風馬進三兵', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'a9b9'] },
    { chinese: '中炮對馬', moves: ['h2e2', 'h9g7'] },
    { chinese: '順炮', moves: ['h2e2', 'h7e7'] },
    { chinese: '列炮', moves: ['h2e2', 'b7e7'] },
    { chinese: '中炮對夾馬炮', moves: ['h2e2', 'b9c7', 'b0c2', 'h9g7'] },
    { chinese: '中炮七路馬', moves: ['h2e2', 'h9g7', 'h0g2'] },
    { chinese: '飛象局', moves: ['c0e2'] },
    { chinese: '士角炮', moves: ['d0e1'] },
    { chinese: '起馬局', moves: ['b0c2'] },
    { chinese: '起馬對屏風馬', moves: ['b0c2', 'b9c7'] },
    { chinese: '雙起馬', moves: ['b0c2', 'b9c7', 'h0g2'] },
    { chinese: '仙人指路', moves: ['c3c4'] },
    { chinese: '仙人指路對挺卒', moves: ['c3c4', 'c6c5'] },
    { chinese: '仙人指路對中炮', moves: ['c3c4', 'h7e7'] },
    { chinese: '順炮橫車對直車', moves: ['h2e2', 'h7e7', 'b0c2', 'b9c7'] },
    { chinese: '中炮對飛象', moves: ['h2e2', 'c9e7'] },
    { chinese: '中炮對龜背炮', moves: ['h2e2', 'b7d7'] },
    { chinese: '屏風馬進三兵', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c0a2'] },
    { chinese: '右中炮', moves: ['b2e2'] },
    { chinese: '中炮對單提馬', moves: ['h2e2', 'd9e8', 'b0c2', 'b9a7'] },
    { chinese: '對屏風馬', moves: ['b0c2', 'b9c7', 'h0g2', 'h9g7'] },
    { chinese: '中炮對屏風馬左橫車', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'i9h9'] },
    { chinese: '中炮對屏風馬右馬盤河', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'h0g2'] },
    { chinese: '中炮對屏風馬飛象', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c0a2', 'c9e7'] },
    { chinese: '夾馬炮左車', moves: ['h2e2', 'b9c7', 'b0c2', 'h9g7', 'a0b0'] },
    { chinese: '夾馬炮對右馬', moves: ['h2e2', 'b9c7', 'h0g2', 'h9g7'] },
    { chinese: '夾馬炮對象', moves: ['h2e2', 'b9c7', 'b0c2', 'c9e7'] },
    { chinese: '順炮對馬', moves: ['h2e2', 'h7e7', 'b0c2', 'h9g7'] },
    { chinese: '順炮雙馬', moves: ['h2e2', 'h7e7', 'b0c2', 'h9g7', 'h0g2', 'b9c7'] },
    { chinese: '列炮對屏風馬', moves: ['h2e2', 'b7e7', 'b0c2', 'b9c7'] },
    { chinese: '列炮對馬', moves: ['h2e2', 'b7e7', 'b0c2', 'h9g7'] },
    { chinese: '飛象對飛象', moves: ['c0e2', 'c9e7'] },
    { chinese: '飛象對中炮', moves: ['c0e2', 'h7e7'] },
    { chinese: '飛象對馬', moves: ['c0e2', 'h9g7'] },
    { chinese: '左飛象', moves: ['g0e2'] },
    { chinese: '飛象對士', moves: ['c0e2', 'd9e8'] },
    { chinese: '飛象對仙人指路', moves: ['c0e2', 'c6c5'] },
    { chinese: '士角炮對中炮', moves: ['d0e1', 'h7e7'] },
    { chinese: '士角炮對馬', moves: ['d0e1', 'h9g7'] },
    { chinese: '士角炮對象', moves: ['d0e1', 'c9e7'] },
    { chinese: '右士角炮', moves: ['f0e1'] },
    { chinese: '右起馬', moves: ['h0g2'] },
    { chinese: '右馬對屏風馬', moves: ['h0g2', 'h9g7'] },
    { chinese: '右馬對中炮', moves: ['h0g2', 'h7e7'] },
    { chinese: '起馬對中炮', moves: ['b0c2', 'h7e7'] },
    { chinese: '起馬對炮', moves: ['b0c2', 'h7e7', 'h2e2'] },
    { chinese: '起馬對象', moves: ['b0c2', 'c9e7'] },
    { chinese: '起馬對士', moves: ['b0c2', 'd9e8'] },
    { chinese: '仙人指路對馬', moves: ['c3c4', 'h9g7'] },
    { chinese: '仙人指路對屏風馬', moves: ['c3c4', 'b9c7'] },
    { chinese: '仙人指路對象', moves: ['c3c4', 'c9e7'] },
    { chinese: '右仙人指路', moves: ['g3g4'] },
    { chinese: '挺兵', moves: ['e3e4'] },
    { chinese: '挺兵對炮', moves: ['e3e4', 'h7e7'] },
    { chinese: '反宮馬飛象', moves: ['h2e2', 'd9e8', 'b0c2', 'g9e7'] },
    { chinese: '反宮馬右馬', moves: ['h2e2', 'd9e8', 'b0c2', 'h9g7'] },
    { chinese: '反宮馬對炮', moves: ['h2e2', 'd9e8', 'h0g2', 'h7e7'] },
    { chinese: '橫炮', moves: ['h2d2'] },
    { chinese: '邊炮', moves: ['h2i2'] },
    { chinese: '邊炮對邊兵', moves: ['h2i2', 'b9a7'] },
    { chinese: '中炮左炮', moves: ['h2e2', 'h9g7', 'b2d2'] },
    { chinese: '炮兵進攻', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c3c4'] },
    { chinese: '堡壘陣', moves: ['h2e2', 'd9e8', 'f0e1'] },
    { chinese: '龜背炮', moves: ['h2e2', 'b7d7', 'b0c2', 'h9g7'] },
    { chinese: '中炮對仙人指路', moves: ['h2e2', 'c6c5'] },
    { chinese: '中炮對邊馬', moves: ['h2e2', 'i9i8'] },
    { chinese: '中炮對右士', moves: ['h2e2', 'f9e8'] },
    { chinese: '對起馬', moves: ['b0c2', 'b9c7', 'h0g2', 'h9g7', 'a0b0', 'a9b9'] },
    { chinese: '對仙人指路', moves: ['c3c4', 'c6c5', 'g3g4', 'g6g5'] },
];

const bookKey = (moves: string[]) => `ut.opening.${moves.join('-')}` as MessageKey;

export const OPENINGS: OpeningEntry[] = BOOK.map(({ chinese, moves }) => ({ name: utilsEnglishTranslate(bookKey(moves)), chinese, moves }));

/**
 * An opening's name in the reader's language, from the entry or its English name. English gives
 * the English name; Chinese gives the Chinese name in that script; Vietnamese its Sino-Vietnamese
 * reading. Unknown names come back unchanged.
 */
export function openingName(opening: Pick<OpeningEntry, 'name'> | string, t: Translate = utilsEnglishTranslate): string {
    const name = typeof opening === 'string' ? opening : opening.name;
    const key = openingNameKey(name);
    return key ? t(key) : name;
}

let keysByName: Map<string, MessageKey> | null = null;

/** `ut.opening.<moves>`, the message key for a book name. */
export function openingNameKey(name: string): MessageKey | null {
    keysByName ??= new Map(OPENINGS.map((entry) => [entry.name, bookKey(entry.moves)]));
    return keysByName.get(name) ?? null;
}

/** Only games from this position can match the book. */
export const OPENING_BOOK_START_FEN = `${START_FEN} w - - 0 1`;

export function isOpeningBookStart(startFen?: string): boolean {
    if (startFen === undefined) return true;
    return String(startFen).trim() === OPENING_BOOK_START_FEN;
}

/** Longest opening matching a prefix of `moveHistory`; pass `startFen` for non-standard starts. */
export function matchOpening(moveHistory: string[], startFen?: string): OpeningEntry | null {
    if (moveHistory.length === 0) return null;
    if (!isOpeningBookStart(startFen)) return null;
    // The book is lowercase UCI.
    const normalizedHistory = moveHistory.map((move) => String(move).toLowerCase());

    let best: OpeningEntry | null = null;

    for (const entry of OPENINGS) {
        if (entry.moves.length > normalizedHistory.length) continue;
        let match = true;
        for (let i = 0; i < entry.moves.length; i++) {
            if (entry.moves[i] !== normalizedHistory[i]) {
                match = false;
                break;
            }
        }
        if (match && (!best || entry.moves.length > best.moves.length)) {
            best = entry;
        }
    }

    return best;
}

export function getOpeningCandidates(moveHistory: string[], limit = 6, startFen?: string): OpeningCandidate[] {
    if (!isOpeningBookStart(startFen)) return [];
    const normalizedHistory = moveHistory.map((move) => String(move).toLowerCase());
    const byMove = new Map<string, { entries: OpeningEntry[]; longestLine: number }>();

    for (const entry of OPENINGS) {
        if (entry.moves.length <= normalizedHistory.length) continue;

        let prefixMatches = true;
        for (let index = 0; index < normalizedHistory.length; index += 1) {
            if (entry.moves[index] !== normalizedHistory[index]) {
                prefixMatches = false;
                break;
            }
        }
        if (!prefixMatches) continue;

        const nextMove = entry.moves[normalizedHistory.length];
        const current = byMove.get(nextMove);
        if (current) {
            current.entries.push(entry);
            current.longestLine = Math.max(current.longestLine, entry.moves.length);
        } else {
            byMove.set(nextMove, { entries: [entry], longestLine: entry.moves.length });
        }
    }

    return Array.from(byMove.entries())
        .map(([move, { entries, longestLine }]) => ({
            move,
            // Distinct lines, not entries: some lines carry more than one name.
            count: new Set(entries.map((entry) => entry.moves.join(' '))).size,
            names: Array.from(new Set(entries.map((entry) => entry.name))).slice(0, 3),
            chinese: Array.from(new Set(entries.map((entry) => entry.chinese))).slice(0, 3),
            longestLine,
        }))
        .sort((left, right) =>
            right.count - left.count ||
            right.longestLine - left.longestLine ||
            left.move.localeCompare(right.move)
        )
        .slice(0, Math.max(0, Math.trunc(limit)))
        .map(({ longestLine: _longestLine, ...candidate }) => candidate);
}
