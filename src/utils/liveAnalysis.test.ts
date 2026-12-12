import { describe, expect, it } from 'vitest';
import type { PvLine } from '../hooks/useEngine';
import { createTranslator } from '../i18n/core';
import { makeCandidateTag } from './candidateCommands';
import { makeAnalysisTag } from './engineTags';
import { makeThreatTag } from './engineTagParsers';
import { readEvalDisplay, readLiveAnalysis, readSnapshotEval, sameEvalDisplay, type EvalDisplayContext, type LiveAnalysisInputs } from './liveAnalysis';

const t = createTranslator({});

function line(tag: string, moves: string[], score = 30, extra: Partial<PvLine> = {}): PvLine {
    return { depth: '12', score, scoreStr: `cp ${score}`, moves, searchTag: tag, ...extra };
}

const inputs: LiveAnalysisInputs = { engineEnabled: true, analysisRequestKey: 'k1', candidate: null, threatActive: false, spotlightPvIndex: null };

const context: EvalDisplayContext = {
    engineEnabled: true, isReady: true, engineRequired: true, engineDetailEnabled: false, sideToMove: 'w',
    candidateActive: false, threatActive: false, storedScore: undefined, storedKind: undefined,
    cloudPv: { status: 'off', line: null }, t,
};

describe('readLiveAnalysis', () => {
    it('keeps only the lines of the search on screen', () => {
        const lines = [
            line(makeAnalysisTag('primary', 'k1'), ['h2e2']),
            line(makeAnalysisTag('primary', 'old'), ['b2e2']),
            line(makeThreatTag('k1'), ['h9g7']),
        ];
        const reading = readLiveAnalysis(lines, inputs);
        expect(reading.current.map((pv) => pv.moves[0])).toEqual(['h2e2']);
        expect(reading.top?.moves[0]).toBe('h2e2');
        expect(reading.threatMove).toBeNull();
        expect(readLiveAnalysis(lines, { ...inputs, threatActive: true }).threatMove).toBe('h9g7');
        expect(readLiveAnalysis(lines, { ...inputs, engineEnabled: false }).top).toBeNull();
    });

    it('draws the compared candidates while a comparison is on screen', () => {
        const lines = [
            line(makeAnalysisTag('primary', 'k1'), ['h2e2']),
            line(makeCandidateTag('c1'), ['b2e2']),
            line(makeCandidateTag('c1'), ['c3c4']),
        ];
        const reading = readLiveAnalysis(lines, { ...inputs, candidate: { key: 'c1', moves: ['b2e2'] } });
        expect(reading.analysisLines.map((pv) => pv.moves[0])).toEqual(['b2e2']);
        expect(reading.top?.moves[0]).toBe('h2e2');
    });
});

describe('readEvalDisplay', () => {
    it('reads the top line from red\'s side', () => {
        const reading = readLiveAnalysis([line(makeAnalysisTag('primary', 'k1'), ['h2e2'], 40)], inputs);
        const red = readEvalDisplay(reading, context);
        expect(red.evalBarScore).toBe(40);
        expect(red.displayEvalClass).toBe('eval-positive');
        const black = readEvalDisplay(reading, { ...context, sideToMove: 'b' });
        expect(black.evalBarScore).toBe(-40);
        expect(black.displayEvalClass).toBe('eval-negative');
    });

    it('falls back to the stored evaluation, then to the cloud line while the engine loads', () => {
        const empty = readLiveAnalysis([], inputs);
        expect(readEvalDisplay(empty, { ...context, storedScore: 25 }).evalBarScore).toBe(25);
        const loading = readEvalDisplay(empty, { ...context, isReady: false, cloudPv: { status: 'ok', line: { score: 12, depth: 20, moves: ['h2e2'] } } });
        expect(loading.cloudStandIn?.moves).toEqual(['h2e2']);
        expect(loading.evalBarScore).toBe(12);
        expect(loading.mobileEngineLoading).toBe(true);
    });

    it('compares only the fields a view picked', () => {
        const a = readEvalDisplay(readLiveAnalysis([line(makeAnalysisTag('primary', 'k1'), ['h2e2'], 40, { depth: '10' })], inputs), context);
        const b = readEvalDisplay(readLiveAnalysis([line(makeAnalysisTag('primary', 'k1'), ['h2e2'], 40, { depth: '14' })], inputs), context);
        expect(sameEvalDisplay(a, b)).toBe(true);
        expect(sameEvalDisplay({ evalBarScore: 40 }, { evalBarScore: 41 })).toBe(false);
        expect(sameEvalDisplay({ phoneStripPv: ['h2e2'] }, { phoneStripPv: ['h2e2'] })).toBe(true);
    });
});

describe('readSnapshotEval', () => {
    it('keeps the stored exact reading while the live line is only a bound', () => {
        const bounded = readLiveAnalysis([line(makeAnalysisTag('primary', 'k1'), ['h2e2'], 90, { bounded: true })], inputs);
        expect(readSnapshotEval(bounded, 'w', { evalScore: 50, evalScoreKind: 'cp' })).toEqual({ score: 50, kind: 'cp' });
        const exact = readLiveAnalysis([line(makeAnalysisTag('primary', 'k1'), ['h2e2'], 90)], inputs);
        expect(readSnapshotEval(exact, 'b', undefined).score).toBe(-90);
        expect(readSnapshotEval(readLiveAnalysis([], inputs), 'w', { evalScore: 50 })).toEqual({ score: undefined, kind: undefined });
    });
});
