import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { aiStrengthLabel, AI_STRENGTH_LABELS } from '../utils/aiOpponent';
import { describeAiStrength } from '../utils/aiMoveChoice';
import { describeAnalysisActivity, formatAnalysisActivity } from '../utils/analysisActivity';
import { describeCaptureFree, formatCaptureFreeHeadline, formatCaptureFreeRule } from '../utils/captureFreeRule';
import { describeCloudForcedResult } from '../utils/cloudBookText';
import { formatEngineDepthLabel, formatEngineTelemetry, formatEngineTelemetryDetail } from '../utils/engineTelemetry';
import { describeEvalBar } from '../utils/evalBar';
import { gameModeDescription, GAME_MODES } from '../utils/gameModes';
import { formatCapturedTrayLabel, pieceName } from '../utils/material';
import { describeGlyph, describeMoveGlyphs } from '../utils/moveGlyphs';
import { describeMoveWithCheck } from '../utils/moveNotation';
import { formatMoveRuleHint } from '../utils/moveRuleHints';
import { narrativeTags } from '../utils/narrativeTags';
import { matchOpening, openingName, openingNameKey, OPENINGS } from '../utils/openings';
import { pieceStyleDescription } from '../utils/pieceStyle';
import { describeAdvantage, describeStandingPlain } from '../utils/plainEval';
import { localizePvStanding } from '../utils/pvStanding';
import { formatRepetitionHeadline, formatRepetitionRule } from '../utils/repetition';
import { attemptRuleLesson, RULE_LESSONS, ruleLessonText } from '../utils/ruleLessons';
import { resultLabel } from '../utils/savedGameLabels';
import { describeShareLinkFailure, shareLinkHeadline } from '../utils/shareLinkNotice';
import { studyCapacityMessage } from '../utils/studyLimits';
import { createTranslator } from './core';
import { en } from './en';
import { englishTranslate } from './english';
import { catalogue as vi } from './vi';
import { catalogue as zhHans } from './zh-Hans';
import { catalogue as zhHant } from './zh-Hant';

const zh = createTranslator(zhHans.messages);
const zhTw = createTranslator(zhHant.messages);
const viT = createTranslator(vi.messages);
const HAN = /[一-鿿]/;

describe('text built in utils', () => {
    it('reads the same in English with or without a translator', () => {
        const report = { occurrences: 3, verdict: 'unforced' as const, mustVary: null };
        expect(formatRepetitionHeadline(report, englishTranslate)).toBe(formatRepetitionHeadline(report));
        expect(formatRepetitionHeadline(report)).toBe('Position repeated 3 times');
        expect(describeAiStrength(2, englishTranslate)).toBe(describeAiStrength(2));
        expect(describeAiStrength(2)).toBe('Easy: up to 500ms a move, depth 4 at most, up to 5 candidate moves');
        expect(describeAiStrength(6)).toBe('Full strength: up to 4s a move, depth 30 at most, best move only');
        expect(AI_STRENGTH_LABELS).toEqual({ 1: 'Beginner', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Master', 6: 'Full strength' });
        expect(GAME_MODES[1]).toEqual({
            mode: 'PvAI-Black', label: 'You play Red', shortLabel: 'Red vs AI',
            description: 'Red moves first while the engine replies as Black.',
        });
        expect(RULE_LESSONS[0].title).toBe('Chariot: clear lines');
        expect(describeCloudForcedResult({ result: 'win', moves: 5, tablebase: true }, 'w')).toBe('Tablebase: Red mates in 5');
        expect(describeCloudForcedResult({ result: 'draw', moves: null, tablebase: false }, 'b')).toBe('draw');
        expect(describeCloudForcedResult({ result: 'loss', moves: null, tablebase: false }, 'w')).toBe('Black wins');
        expect(formatEngineTelemetryDetail(null, false, true, true)).toBe('Search Pending; waiting for data');
        expect(formatEngineTelemetryDetail({ depth: 12, seldepth: 18, nodes: 1500, nps: 250_000, hashfull: 120, timeMs: 40 }, false, false, true))
            .toBe('Search D12/S18 · 1.5k nodes · 250k nps · hash 12% · 40ms');
        expect(describeMoveGlyphs([1, 14, 200])).toBe('Study annotations: ! (Good move), += (Red has a slight advantage), $200 (PGN annotation $200)');
        expect(describeEvalBar(120, '+1.20')).toBe('Engine evaluation, Red POV +1.20, red advantage indicator 61 out of 100');
    });

    it('names every book opening in every language, English matching the book', () => {
        for (const entry of OPENINGS) {
            const key = openingNameKey(entry.name);
            expect(key, entry.name).toBe(`ut.opening.${entry.moves.join('-')}`);
            expect(en[key!], entry.name).toBe(entry.name);
            expect(openingName(entry)).toBe(entry.name);
            expect(openingName(entry, zhTw)).toBe(entry.chinese);
            expect(openingName(entry, zh)).toMatch(HAN);
            expect(openingName(entry, viT)).not.toMatch(HAN);
        }
        expect(openingName('Not a book opening', zh)).toBe('Not a book opening');
        expect(openingName(matchOpening(['h2e2', 'h9g7', 'b0c2', 'b9c7'])!, zh)).toBe('中炮对屏风马');
        expect(openingName('Central Cannon vs Screen Horse Defence', viT)).toBe('Pháo đầu đối Bình phong mã');
    });

    it('speaks Simplified Chinese when given its translator', () => {
        expect(formatRepetitionHeadline({ occurrences: 2, verdict: 'red-perpetual-check', mustVary: 'w' }, zh)).toBe('红方在长将');
        expect(formatRepetitionRule({ occurrences: 2, verdict: 'black-perpetual-check', mustVary: 'b' }, zh)).toContain('判负');
        const counter = describeCaptureFree(100)!;
        expect(formatCaptureFreeHeadline(counter, zh)).toBe('已计 50 回合无吃子');
        expect(formatCaptureFreeRule(counter, zh)).toContain('还剩 10 回合');
        expect(formatCapturedTrayLabel('Red', [{ piece: 'r', count: 2 }, { piece: 'n', count: 1 }], zh)).toBe('红方吃掉的棋子：2 个黑车、黑马');
        expect(describeMoveWithCheck({ uci: 'h2e2', piece: 'C', inCheck: true }, zh)).toBe('红炮从 H2 走到 E2，将军');
        expect(formatMoveRuleHint('horse leg blocked', zh)).toBe('马腿被绊住了。');
        expect(shareLinkHeadline({ kind: 'variations' }, zh)).toBe('分享的变着未能载入');
        expect(describeShareLinkFailure({ kind: 'illegal-move', moveNumber: 4, reason: 'rook path blocked' }, zh))
            .toBe('着法在黑方第 2 回合起无法继续。车的路线被挡住了。');
        expect(formatAnalysisActivity('background', zh)).toBe('已暂停');
        expect(describeAnalysisActivity('idle', zh)).toMatch(HAN);
        expect(aiStrengthLabel(1, zh)).toBe('入门');
        expect(describeAiStrength(3, zh)).toBe('中等：每步最多 900 毫秒，深度不超过 6，从最多 3 个候选着法中选择');
        expect(pieceStyleDescription('letters', zh)).toMatch(/^WXF 字母/);
        expect(describeAdvantage(150, undefined, zh)).toBe('红方占优');
        expect(describeAdvantage(-29999, 'mate', zh)).toBe('黑方 1 步杀');
        expect(describeStandingPlain('2.0 behind', zh)).toBe('差很多');
        expect(describeStandingPlain('Mate in 3', zh)).toBe('3 步杀');
        expect(localizePvStanding('0.4 ahead', zh)).toBe('领先 0.4');
        expect(describeCloudForcedResult({ result: 'win', moves: 5, tablebase: true }, 'b', zh)).toBe('残局库：黑方 5 步杀');
        expect(resultLabel('draw', zh)).toBe('和棋');
        expect(gameModeDescription('PvP', zh)).toMatch(HAN);
        expect(describeGlyph(3, zh)).toBe('妙着');
        expect(describeGlyph(42, zh)).toBe('PGN 注释 $42');
        expect(formatEngineDepthLabel(null, false, false, false, zh)).toBe('启动中');
        expect(formatEngineTelemetry({ nps: 1_200_000, hashfull: 500 }, false, true, zh)).toBe('1.2M/秒 · 哈希表 50%');
        expect(describeEvalBar(null, null, undefined, zh)).toBe('引擎评估不可用');
        expect(studyCapacityMessage('line-full', zh)).toContain('1024');
        expect(ruleLessonText(RULE_LESSONS[2], zh).title).toBe('炮：隔一子');
        expect(attemptRuleLesson(RULE_LESSONS[0], 'a4a5', zh).message).toBe('这步棋合法。但本练习要求：用 a4 的车吃掉 a7 的黑马。');
        expect(attemptRuleLesson(RULE_LESSONS[0], 'a4a7', zh).message).toBe('车走到马所在的点上，就吃掉了它。');

        const tags = narrativeTags([0, -50, -300, -600, -400, 0, 300, 600, 900, 1200], 'red-wins', zh);
        expect(tags.map((tag) => tag.label)).toEqual(['逆转', '错失胜局']);
        expect(tags.map((tag) => tag.title)).toEqual(['红方从败势中逆转取胜。', '黑方曾取得胜势，最终落败。']);
    });

    it('speaks Traditional Chinese and Vietnamese when given theirs', () => {
        expect(formatRepetitionHeadline({ occurrences: 2, verdict: 'mutual-perpetual-check', mustVary: null }, zhTw)).toBe('雙方都在長將');
        expect(pieceName('N', zhTw)).toBe('紅馬');
        expect(formatMoveRuleHint(undefined, zhTw)).toBe('在這個局面下這步棋不合規則。');
        expect(formatRepetitionHeadline({ occurrences: 2, verdict: 'red-perpetual-check', mustVary: 'w' }, viT)).toBe('Đỏ đang chiếu dai');
        expect(formatCapturedTrayLabel('Black', [], viT)).toBe('Quân bị Đen ăn: không có');
        expect(resultLabel(undefined, viT)).toBe('Chưa có kết quả');
        expect(describeAdvantage(20, undefined, viT)).toBe('Cân bằng');
    });
});

/** Every module a file loads at run time, following relative imports (type-only ones carry no code). */
function runtimeImports(entry: string): Set<string> {
    const seen = new Set<string>();
    const visit = (file: string) => {
        if (seen.has(file)) return;
        seen.add(file);
        const source = readFileSync(file, 'utf8');
        for (const match of source.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\s)[^;]*?from\s*['"](\.[^'"]+)['"]/g)) {
            const target = resolve(dirname(file), match[1]);
            const found = [`${target}.ts`, `${target}.tsx`, join(target, 'index.ts')].find(existsSync);
            if (found) visit(found);
        }
    };
    visit(entry);
    return seen;
}

describe('web workers', () => {
    it('never load the translator or the other languages, only the English their helpers use', () => {
        const src = resolve(dirname(fileURLToPath(import.meta.url)), '..');
        const workers = readdirSync(join(src, 'workers')).filter((name) => /\.worker\.ts$/.test(name));
        expect(workers.length).toBeGreaterThan(0);
        for (const worker of workers) {
            const loaded = [...runtimeImports(join(src, 'workers', worker))].map((file) => relative(src, file));
            expect(loaded.filter((file) => /^i18n[\\/](core|react)\.tsx?$/.test(file)), worker).toEqual([]);
        }
    });
});
