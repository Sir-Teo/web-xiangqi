import { boardToFen, parseFenBoard, uciToSquare, validateMoveStr } from './xiangqi';
import { formatMoveRuleHint } from './moveRuleHints';
import { getLocalStorage, readStorage, writeStorage, type KeyValueStorage } from './storage';
import { RULE_LESSONS_STORAGE_KEY } from './storageKeys';
import { createTranslator, type Translate } from '../i18n/core';

function position(pieces: Record<string, string>, blackGeneral = 'd9') {
    const board = Array.from({ length: 10 }, () => Array<string>(9).fill(''));
    for (const [square, piece] of Object.entries({ e0: 'K', [blackGeneral]: 'k', ...pieces })) {
        const point = uciToSquare(square)!; board[point.rank][point.file] = piece;
    }
    return boardToFen(board, 'w');
}

// Original teaching positions, checked against the same legality rules as play. The text is
// in the message catalogue under `dlg.lesson.<id>.*`.
export const RULE_LESSONS = [
    { id: 'chariot', fen: position({ a4: 'R', a7: 'n' }), solution: 'a4a7' },
    { id: 'horse', fen: position({ e4: 'N', e5: 'P' }), solution: 'e4g5' },
    { id: 'cannon', fen: position({ e4: 'C', e6: 'P', e8: 'r' }), solution: 'e4e8' },
    { id: 'elephant', fen: position({ c4: 'B' }), solution: 'c4a2' },
    { id: 'advisor', fen: position({ d0: 'A' }), solution: 'd0e1' },
    { id: 'general', fen: position({}), solution: 'e0f0' },
    { id: 'soldier', fen: position({ e5: 'P' }), solution: 'e5d5' },
    { id: 'generals', fen: position({ e5: 'P' }, 'e9'), solution: 'e5e6' },
    { id: 'stalemate', fen: position({ e7: 'R' }), solution: 'e7e8' },
] as const;
export type RuleLesson = typeof RULE_LESSONS[number];

const englishTranslate = createTranslator({});

export function ruleLessonText(lesson: RuleLesson, t: Translate = englishTranslate) {
    return {
        title: t(`dlg.lesson.${lesson.id}.title`),
        rule: t(`dlg.lesson.${lesson.id}.rule`),
        task: t(`dlg.lesson.${lesson.id}.task`),
        hint: t(`dlg.lesson.${lesson.id}.hint`),
        success: t(`dlg.lesson.${lesson.id}.success`),
    };
}

export function attemptRuleLesson(lesson: RuleLesson, move: string, t: Translate = englishTranslate) {
    const board = parseFenBoard(lesson.fen);
    const checked = validateMoveStr(move, board, 'w');
    if (!checked.ok || !checked.mv) return { solved: false, board, message: formatMoveRuleHint(checked.reason) };
    if (move !== lesson.solution) return { solved: false, board, message: t('dlg.lessons.legalButNotTask', { task: t(`dlg.lesson.${lesson.id}.task`) }) };
    const mv = checked.mv;
    board[mv.toRank][mv.toFile] = board[mv.fromRank][mv.fromFile]; board[mv.fromRank][mv.fromFile] = '';
    return { solved: true, board, message: t(`dlg.lesson.${lesson.id}.success`) };
}

export function readRuleLessonProgress(storage: KeyValueStorage | null = getLocalStorage()): string[] {
    const raw = readStorage(RULE_LESSONS_STORAGE_KEY, storage);
    if (!raw || raw.length > 4096) return [];
    try {
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? RULE_LESSONS.filter(lesson => value.includes(lesson.id)).map(lesson => lesson.id) : [];
    } catch { return []; }
}

export function saveRuleLessonProgress(current: string[], storage: KeyValueStorage | null = getLocalStorage()) {
    const known = new Set([...readRuleLessonProgress(storage), ...current]);
    const completed = RULE_LESSONS.filter(lesson => known.has(lesson.id)).map(lesson => lesson.id);
    return { completed, saved: writeStorage(RULE_LESSONS_STORAGE_KEY, JSON.stringify(completed), storage) };
}

export function completeRuleLesson(id: string, current: string[], storage: KeyValueStorage | null = getLocalStorage()) {
    return saveRuleLessonProgress([...current, id], storage);
}
