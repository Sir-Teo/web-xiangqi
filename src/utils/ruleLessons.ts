import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { boardToFen, cloneBoardState, hasAnyLegalMove, isInCheck, parseFenBoard, uciToSquare, validateMoveStr, type BoardState } from './xiangqi';
import { formatMoveRuleHint } from './moveRuleHints';
import { getLocalStorage, readStorage, writeStorage, type KeyValueStorage } from './storage';
import { RULE_LESSONS_STORAGE_KEY } from './storageKeys';
import '../i18n/messages/en/utilsText';

function position(pieces: Record<string, string>, blackGeneral = 'd9', redGeneral = 'e0') {
    const board = Array.from({ length: 10 }, () => Array<string>(9).fill(''));
    for (const [square, piece] of Object.entries({ [redGeneral]: 'K', [blackGeneral]: 'k', ...pieces })) {
        const point = uciToSquare(square)!; board[point.rank][point.file] = piece;
    }
    return boardToFen(board, 'w');
}

export type RuleLessonId = 'chariot' | 'horse' | 'cannon' | 'elephant' | 'advisor' | 'general' | 'soldier' | 'generals' | 'check' | 'stalemate' | 'doubleChariots' | 'horseCannon';

/** What solves a lesson: its one move, any way out of check (every legal move), or any checkmate. */
export type RuleLessonGoal = 'move' | 'escape' | 'mate';

export interface RuleLessonText {
    title: string;
    rule: string;
    task: string;
    hint: string;
    success: string;
}

/** A lesson's words in the reader's language. */
export function ruleLessonText(lesson: { id: RuleLessonId }, t: Translate = englishTranslate): RuleLessonText {
    const { id } = lesson;
    return {
        title: t(`ut.lesson.${id}.title`),
        rule: t(`ut.lesson.${id}.rule`),
        task: t(`ut.lesson.${id}.task`),
        hint: t(`ut.lesson.${id}.hint`),
        success: t(`ut.lesson.${id}.success`),
    };
}

function lesson(id: RuleLessonId, fen: string, solution: string, goal: RuleLessonGoal = 'move') {
    return { id, ...ruleLessonText({ id }), fen, solution, goal };
}

// Original teaching positions, checked against the same legality rules as play. The words
// here are English; show `ruleLessonText(lesson, t)` instead.
export const RULE_LESSONS = [
    lesson('chariot', position({ a4: 'R', a7: 'n' }), 'a4a7'),
    lesson('horse', position({ e4: 'N', e5: 'P' }), 'e4g5'),
    lesson('cannon', position({ e4: 'C', e6: 'P', e8: 'r' }), 'e4e8'),
    lesson('elephant', position({ c4: 'B' }), 'c4a2'),
    lesson('advisor', position({ d0: 'A' }), 'd0e1'),
    lesson('general', position({}), 'e0f0'),
    lesson('soldier', position({ e5: 'P' }), 'e5d5'),
    lesson('generals', position({ e5: 'P' }, 'e9'), 'e5e6'),
    lesson('check', position({ a6: 'R', d0: 'A', e6: 'r' }), 'a6e6', 'escape'),
    lesson('stalemate', position({ e7: 'R' }), 'e7e8'),
    lesson('doubleChariots', position({ a8: 'R', b1: 'R' }, 'f9', 'd0'), 'b1b9', 'mate'),
    lesson('horseCannon', position({ e7: 'N', h3: 'C' }, 'e9', 'd0'), 'h3e3', 'mate'),
] as const;
export type RuleLesson = typeof RULE_LESSONS[number];

function solves(lesson: RuleLesson, move: string, after: BoardState) {
    if (lesson.goal === 'mate') return isInCheck(after, 'b') && !hasAnyLegalMove(after, 'b');
    return lesson.goal === 'escape' || move === lesson.solution;
}

export function attemptRuleLesson(lesson: RuleLesson, move: string, t: Translate = englishTranslate) {
    const board = parseFenBoard(lesson.fen);
    const checked = validateMoveStr(move, board, 'w');
    if (!checked.ok || !checked.mv) return { solved: false, board, message: formatMoveRuleHint(checked.reason, t) };
    const text = ruleLessonText(lesson, t);
    const mv = checked.mv;
    const after = cloneBoardState(board);
    after[mv.toRank][mv.toFile] = after[mv.fromRank][mv.fromFile]; after[mv.fromRank][mv.fromFile] = '';
    if (!solves(lesson, move, after)) return { solved: false, board, message: t('ut.lesson.wrongMove', { task: text.task }) };
    return { solved: true, board: after, message: text.success };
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
