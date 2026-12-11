// Opening recognition; move sequences are UCI from the standard start.
import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { START_FEN } from './xiangqi';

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
export const OPENINGS: OpeningEntry[] = [
    { name: 'Central Cannon', chinese: '中炮', moves: ['h2e2'] },
    { name: 'Central Cannon vs Screen Horse Defence', chinese: '中炮對屏風馬', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7'] },
    { name: 'Central Cannon vs Screen Horse — Ranked Chariot', chinese: '中炮對屏風馬進三兵', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'a9b9'] },
    { name: 'Central Cannon vs Horse Defence', chinese: '中炮對馬', moves: ['h2e2', 'h9g7'] },
    { name: 'Central Cannon vs Same-Direction Cannon', chinese: '順炮', moves: ['h2e2', 'h7e7'] },
    { name: 'Opposite-Direction Cannon', chinese: '列炮', moves: ['h2e2', 'b7e7'] },
    { name: 'Central Cannon vs Sandwiched Horse Defence', chinese: '中炮對夾馬炮', moves: ['h2e2', 'b9c7', 'b0c2', 'h9g7'] },
    { name: 'Central Cannon — Seven-Step Pawn Attack', chinese: '中炮七路馬', moves: ['h2e2', 'h9g7', 'h0g2'] },
    { name: 'Elephant Opening', chinese: '飛象局', moves: ['c0e2'] },
    { name: 'Guard Opening', chinese: '士角炮', moves: ['d0e1'] },
    { name: 'Knight Opening', chinese: '起馬局', moves: ['b0c2'] },
    { name: 'Knight Opening — Screen Horse', chinese: '起馬對屏風馬', moves: ['b0c2', 'b9c7'] },
    { name: 'Double Knight Opening', chinese: '雙起馬', moves: ['b0c2', 'b9c7', 'h0g2'] },
    { name: 'Pawn Opening', chinese: '仙人指路', moves: ['c3c4'] },
    { name: 'Pawn Opening — Pawn Counter', chinese: '仙人指路對挺卒', moves: ['c3c4', 'c6c5'] },
    { name: 'Pawn Opening — Cannon Reply', chinese: '仙人指路對中炮', moves: ['c3c4', 'h7e7'] },
    { name: 'Same-Direction Cannon — Pivot Chariot', chinese: '順炮橫車對直車', moves: ['h2e2', 'h7e7', 'b0c2', 'b9c7'] },
    { name: 'Central Cannon — Diagonal Flying Elephant', chinese: '中炮對飛象', moves: ['h2e2', 'c9e7'] },
    { name: 'Central Cannon vs Turtle-Back Formation', chinese: '中炮對龜背炮', moves: ['h2e2', 'b7d7'] },
    { name: 'Screen Horse — Three Pawns', chinese: '屏風馬進三兵', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c0a2'] },
    { name: 'Right Central Cannon', chinese: '右中炮', moves: ['b2e2'] },
    { name: 'Central Cannon vs Single Horse Defence', chinese: '中炮對單提馬', moves: ['h2e2', 'd9e8', 'b0c2', 'b9a7'] },
    { name: 'Screen Horse vs Screen Horse', chinese: '對屏風馬', moves: ['b0c2', 'b9c7', 'h0g2', 'h9g7'] },
    { name: 'Central Cannon vs Screen Horse — Left Ranked Chariot', chinese: '中炮對屏風馬左橫車', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'i9h9'] },
    { name: 'Central Cannon vs Screen Horse — Horse Advance', chinese: '中炮對屏風馬右馬盤河', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'h0g2'] },
    { name: 'Central Cannon vs Screen Horse — Elephant Counter', chinese: '中炮對屏風馬飛象', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c0a2', 'c9e7'] },
    { name: 'Sandwiched Horse Defence — Left Chariot', chinese: '夾馬炮左車', moves: ['h2e2', 'b9c7', 'b0c2', 'h9g7', 'a0b0'] },
    { name: 'Sandwiched Horse Defence — Horse Counter', chinese: '夾馬炮對右馬', moves: ['h2e2', 'b9c7', 'h0g2', 'h9g7'] },
    { name: 'Sandwiched Horse Defence — Elephant Reply', chinese: '夾馬炮對象', moves: ['h2e2', 'b9c7', 'b0c2', 'c9e7'] },
    { name: 'Same-Direction Cannon — Horse Defence', chinese: '順炮對馬', moves: ['h2e2', 'h7e7', 'b0c2', 'h9g7'] },
    { name: 'Same-Direction Cannon — Double Horse', chinese: '順炮雙馬', moves: ['h2e2', 'h7e7', 'b0c2', 'h9g7', 'h0g2', 'b9c7'] },
    { name: 'Opposite-Direction Cannon — Screen Horse Reply', chinese: '列炮對屏風馬', moves: ['h2e2', 'b7e7', 'b0c2', 'b9c7'] },
    { name: 'Opposite-Direction Cannon — Horse Counter', chinese: '列炮對馬', moves: ['h2e2', 'b7e7', 'b0c2', 'h9g7'] },
    { name: 'Elephant Opening — Mirror Elephant', chinese: '飛象對飛象', moves: ['c0e2', 'c9e7'] },
    { name: 'Elephant Opening — Central Cannon Counter', chinese: '飛象對中炮', moves: ['c0e2', 'h7e7'] },
    { name: 'Elephant Opening — Horse Counter', chinese: '飛象對馬', moves: ['c0e2', 'h9g7'] },
    { name: 'Left Elephant Opening', chinese: '左飛象', moves: ['g0e2'] },
    { name: 'Elephant Opening — Guard Counter', chinese: '飛象對士', moves: ['c0e2', 'd9e8'] },
    { name: 'Elephant Opening — Pawn Opening Counter', chinese: '飛象對仙人指路', moves: ['c0e2', 'c6c5'] },
    { name: 'Guard Opening — Cannon Counter', chinese: '士角炮對中炮', moves: ['d0e1', 'h7e7'] },
    { name: 'Guard Opening — Horse Counter', chinese: '士角炮對馬', moves: ['d0e1', 'h9g7'] },
    { name: 'Guard Opening — Elephant Counter', chinese: '士角炮對象', moves: ['d0e1', 'c9e7'] },
    { name: 'Right Guard Opening', chinese: '右士角炮', moves: ['f0e1'] },
    { name: 'Right Horse Opening', chinese: '右起馬', moves: ['h0g2'] },
    { name: 'Right Horse — Screen Horse Counter', chinese: '右馬對屏風馬', moves: ['h0g2', 'h9g7'] },
    { name: 'Right Horse — Central Cannon Counter', chinese: '右馬對中炮', moves: ['h0g2', 'h7e7'] },
    { name: 'Knight Opening — Central Cannon Counter', chinese: '起馬對中炮', moves: ['b0c2', 'h7e7'] },
    { name: 'Knight Opening — Horse + Cannon', chinese: '起馬對炮', moves: ['b0c2', 'h7e7', 'h2e2'] },
    { name: 'Knight Opening — Elephant Counter', chinese: '起馬對象', moves: ['b0c2', 'c9e7'] },
    { name: 'Knight Opening — Guard Counter', chinese: '起馬對士', moves: ['b0c2', 'd9e8'] },
    { name: 'Pawn Opening — Horse Counter', chinese: '仙人指路對馬', moves: ['c3c4', 'h9g7'] },
    { name: 'Pawn Opening — Screen Horse Counter', chinese: '仙人指路對屏風馬', moves: ['c3c4', 'b9c7'] },
    { name: 'Pawn Opening — Elephant Counter', chinese: '仙人指路對象', moves: ['c3c4', 'c9e7'] },
    { name: 'Right Pawn Opening', chinese: '右仙人指路', moves: ['g3g4'] },
    { name: 'High Pawn Opening', chinese: '挺兵', moves: ['e3e4'] },
    { name: 'High Pawn — Cannon Reply', chinese: '挺兵對炮', moves: ['e3e4', 'h7e7'] },
    { name: 'Guard Defence — Elephant Support', chinese: '反宮馬飛象', moves: ['h2e2', 'd9e8', 'b0c2', 'g9e7'] },
    { name: 'Guard Defence — Horse Counter', chinese: '反宮馬右馬', moves: ['h2e2', 'd9e8', 'b0c2', 'h9g7'] },
    { name: 'Guard Defence — Cannon Counter', chinese: '反宮馬對炮', moves: ['h2e2', 'd9e8', 'h0g2', 'h7e7'] },
    { name: 'Lateral Cannon', chinese: '橫炮', moves: ['h2d2'] },
    { name: 'Edge Cannon', chinese: '邊炮', moves: ['h2i2'] },
    { name: 'Edge Cannon — Edge Pawn Counter', chinese: '邊炮對邊兵', moves: ['h2i2', 'b9a7'] },
    { name: 'Central Cannon — Left Cannon', chinese: '中炮左炮', moves: ['h2e2', 'h9g7', 'b2d2'] },
    { name: 'Cannon — Pawn Advance Attack', chinese: '炮兵進攻', moves: ['h2e2', 'h9g7', 'b0c2', 'b9c7', 'c3c4'] },
    { name: 'Fortress Defence', chinese: '堡壘陣', moves: ['h2e2', 'd9e8', 'f0e1'] },
    { name: 'Turtle Back Formation', chinese: '龜背炮', moves: ['h2e2', 'b7d7', 'b0c2', 'h9g7'] },
    { name: 'Central Cannon — Pawn Counter', chinese: '中炮對仙人指路', moves: ['h2e2', 'c6c5'] },
    { name: 'Central Cannon — Edge Pawn Counter', chinese: '中炮對邊馬', moves: ['h2e2', 'i9i8'] },
    { name: 'Central Cannon — Guard Reply', chinese: '中炮對右士', moves: ['h2e2', 'f9e8'] },
    { name: 'Mirror Horse Opening', chinese: '對起馬', moves: ['b0c2', 'b9c7', 'h0g2', 'h9g7', 'a0b0', 'a9b9'] },
    { name: 'Mirror Pawn Opening', chinese: '對仙人指路', moves: ['c3c4', 'c6c5', 'g3g4', 'g6g5'] },
];
/**
 * An opening's name in the reader's language, from the entry or its English name. English gives
 * the English name; Chinese gives the Chinese name in that script; Vietnamese its Sino-Vietnamese
 * reading. Unknown names come back unchanged.
 */
export function openingName(opening: Pick<OpeningEntry, 'name'> | string, t: Translate = englishTranslate): string {
    const name = typeof opening === 'string' ? opening : opening.name;
    const key = openingNameKey(name);
    return key ? t(key) : name;
}

let keysByName: Map<string, MessageKey> | null = null;

/** `ut.opening.<moves>`, the message key for a book name. */
export function openingNameKey(name: string): MessageKey | null {
    keysByName ??= new Map(OPENINGS.map((entry) => [entry.name, `ut.opening.${entry.moves.join('-')}` as MessageKey]));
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
