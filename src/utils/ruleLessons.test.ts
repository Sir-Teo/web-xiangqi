import { describe, expect, it } from 'vitest';
import { RULE_LESSONS, attemptRuleLesson, completeRuleLesson, readRuleLessonProgress, ruleLessonText, saveRuleLessonProgress, type RuleLessonId } from './ruleLessons';
import { describeSetupProblem } from './positionSetup';
import { hasAnyLegalMove, isInCheck, legalMovesFrom, parseFenBoard, squareToUci, validateMoveStr, type BoardState } from './xiangqi';
import { RULE_LESSONS_STORAGE_KEY } from './storageKeys';
import type { KeyValueStorage } from './storage';
import { createTranslator } from '../i18n/core';
import { catalogue as zhHans } from '../i18n/zh-Hans';

function memoryStorage(initial: string | null = null): KeyValueStorage {
    const values = new Map(initial === null ? [] : [[RULE_LESSONS_STORAGE_KEY, initial]]);
    return { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: key => { values.delete(key); } };
}

const lessonById = (id: RuleLessonId) => RULE_LESSONS.find(item => item.id === id)!;
/** Every legal Red move on the board, in UCI. */
function redMoves(board: BoardState): string[] {
    return board.flatMap((rank, r) => rank.flatMap((piece, f) => /[A-Z]/.test(piece)
        ? legalMovesFrom(board, f, r, 'w').map(to => squareToUci(f, r) + squareToUci(to.file, to.rank)) : []));
}

describe('guided rule lessons', () => {
    it('covers every piece, check, stalemate and two mates, each once', () => {
        expect(RULE_LESSONS.map(item => item.id)).toEqual(['chariot', 'horse', 'cannon', 'elephant', 'advisor', 'general',
            'soldier', 'generals', 'check', 'stalemate', 'doubleChariots', 'horseCannon']);
    });
    it.each(RULE_LESSONS)('$id starts in a valid position and accepts its legal solution', lesson => {
        const board = parseFenBoard(lesson.fen);
        expect(describeSetupProblem(board, 'w')).toBeNull();
        expect(validateMoveStr(lesson.solution, board, 'w').ok).toBe(true);
        const attempt = attemptRuleLesson(lesson, lesson.solution);
        expect(attempt.solved).toBe(true);
        expect(attempt.message).toBe(ruleLessonText(lesson).success);
        expect(attempt.board).not.toEqual(board);
        expect(parseFenBoard(lesson.fen)).toEqual(board);
    });
    it.each([
        ['horse', 'e4f6'], ['elephant', 'c4e6'], ['advisor', 'd0c1'],
        ['general', 'e0f1'], ['soldier', 'e5e4'], ['generals', 'e5d5'],
        ['check', 'a6a7'],
    ])('%s explains an illegal attempt without advancing the board', (id, move) => {
        const lesson = lessonById(id as RuleLessonId);
        const attempt = attemptRuleLesson(lesson, move);
        expect(validateMoveStr(move, parseFenBoard(lesson.fen), 'w').ok).toBe(false);
        expect(attempt.solved).toBe(false);
        expect(attempt.message.length).toBeGreaterThan(10);
        expect(attempt.board).toEqual(parseFenBoard(lesson.fen));
    });
    it('keeps a legal alternative available to retry without claiming it is illegal', () => {
        const lesson = RULE_LESSONS[0];
        const attempt = attemptRuleLesson(lesson, 'a4a5');
        expect(attempt.solved).toBe(false);
        expect(attempt.message).toMatch(/That move is legal/);
        expect(attempt.board).toEqual(parseFenBoard(lesson.fen));
    });
    it('teaches in the reader\'s language', () => {
        const t = createTranslator(zhHans.messages);
        const lesson = RULE_LESSONS[0];
        expect(ruleLessonText(lesson, t).title).toBe('车：直线畅通');
        expect(attemptRuleLesson(lesson, lesson.solution, t).message).toBe(ruleLessonText(lesson, t).success);
        expect(attemptRuleLesson(lesson, 'a4a5', t).message).toBe(`这步棋合法。但本练习要求：${ruleLessonText(lesson, t).task}`);
    });
    it('requires the cannon screen', () => {
        const lesson = RULE_LESSONS[2];
        const board = parseFenBoard(lesson.fen);
        board[6][4] = '';
        expect(validateMoveStr(lesson.solution, board, 'w').ok).toBe(false);
    });
    it('really ends in stalemate, without check', () => {
        const lesson = lessonById('stalemate');
        expect(hasAnyLegalMove(parseFenBoard(lesson.fen), 'b')).toBe(true);
        const { board } = attemptRuleLesson(lesson, lesson.solution);
        expect(isInCheck(board, 'b')).toBe(false);
        expect(hasAnyLegalMove(board, 'b')).toBe(false);
    });
    it('starts in check and accepts a capture, a block or a step aside, but nothing that ignores the check', () => {
        const lesson = lessonById('check');
        const board = parseFenBoard(lesson.fen);
        expect(isInCheck(board, 'w')).toBe(true);
        expect(redMoves(board).sort()).toEqual(['a6e6', 'd0e1', 'e0f0']);
        for (const move of redMoves(board)) {
            const attempt = attemptRuleLesson(lesson, move);
            expect(attempt.solved, move).toBe(true);
            expect(isInCheck(attempt.board, 'w'), move).toBe(false);
        }
        expect(validateMoveStr('a6a7', board, 'w').reason).toBe('move leaves general in check');
        expect(validateMoveStr('e0e1', board, 'w').ok).toBe(false);
    });
    it.each(['doubleChariots', 'horseCannon'] as const)('%s accepts every checkmate and only checkmate', id => {
        const lesson = lessonById(id);
        const board = parseFenBoard(lesson.fen);
        expect(isInCheck(board, 'b')).toBe(false);
        const solving = redMoves(board).filter(move => attemptRuleLesson(lesson, move).solved);
        // One mate in each, so the hint and the closing words always describe the move played.
        expect(solving).toEqual([lesson.solution]);
        const { board: mated } = attemptRuleLesson(lesson, lesson.solution);
        expect(isInCheck(mated, 'b')).toBe(true);
        expect(hasAnyLegalMove(mated, 'b')).toBe(false);
        // A legal move that does not mate is called legal, and the task is repeated.
        const other = redMoves(board).find(move => move !== lesson.solution)!;
        expect(attemptRuleLesson(lesson, other).message).toContain(ruleLessonText(lesson).task);
    });
    it('needs both chariots, and both the horse and the cannon', () => {
        const chariots = lessonById('doubleChariots');
        const single = parseFenBoard(chariots.fen);
        single[8][0] = '';
        single[9][1] = 'R'; single[1][1] = '';
        expect(hasAnyLegalMove(single, 'b')).toBe(true);
        const horse = attemptRuleLesson(lessonById('horseCannon'), 'h3e3').board;
        horse[7][4] = 'P';
        expect(isInCheck(horse, 'b')).toBe(true);
        expect(hasAnyLegalMove(horse, 'b')).toBe(true);
    });
});

describe('lesson progress', () => {
    it('merges other-tab progress, filters unknown IDs, and deduplicates completions', () => {
        const storage = memoryStorage('["horse","horse","unknown"]');
        expect(readRuleLessonProgress(storage)).toEqual(['horse']);
        expect(completeRuleLesson('chariot', ['cannon', 'unknown'], storage)).toEqual({ completed: ['chariot', 'horse', 'cannon'], saved: true });
        expect(completeRuleLesson('chariot', [], storage).completed).toEqual(['chariot', 'horse', 'cannon']);
        expect(readRuleLessonProgress(storage)).toEqual(['chariot', 'horse', 'cannon']);
    });
    it.each([null, '{broken', '{}', '[false,1,null]', ' '.repeat(4097)])('ignores malformed or excessive progress: %s', value => {
        expect(readRuleLessonProgress(memoryStorage(value))).toEqual([]);
    });
    it('retains in-session completions when storage fails', () => {
        const storage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
        expect(readRuleLessonProgress(storage)).toEqual([]);
        expect(completeRuleLesson('horse', ['chariot'], storage)).toEqual({ completed: ['chariot', 'horse'], saved: false });
        expect(completeRuleLesson('horse', [], null)).toEqual({ completed: ['horse'], saved: false });
    });
    it('retries retained completions and merges another tab without marking an unsolved lesson', () => {
        const target = memoryStorage();
        let blocked = true;
        const storage = { ...target, setItem: (key: string, value: string) => {
            if (blocked) throw new Error('quota');
            target.setItem(key, value);
        } };
        const failed = completeRuleLesson('chariot', [], storage);
        expect(failed).toEqual({ completed: ['chariot'], saved: false });
        // Another tab completed the cannon while this window is on the horse.
        target.setItem(RULE_LESSONS_STORAGE_KEY, '["cannon"]');
        blocked = false;
        expect(saveRuleLessonProgress(failed.completed, storage)).toEqual({ completed: ['chariot', 'cannon'], saved: true });
        expect(readRuleLessonProgress(storage)).toEqual(['chariot', 'cannon']);
    });
});
