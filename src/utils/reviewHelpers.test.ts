import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveReviewPolicy } from './analysisProfile';
import { createReviewSearchReading, reviewHelperCount, startReviewHelpers, type HelperEngine } from './reviewHelpers';
import { startReviewController, takeNextReviewSearch } from './reviewRun';
import { START_POSITION_FEN } from './xiangqi';

const policy = resolveReviewPolicy({ tier: 'high' });
const desktop = { mobileLike: false, coarsePointer: false, hardwareConcurrency: 8, deviceMemoryGB: 8 };

describe('how many helper engines a review gets', () => {
    it('gives a desktop with spare cores up to three, fewer for a short game', () => {
        expect(reviewHelperCount(desktop, 80)).toBe(3);
        expect(reviewHelperCount(desktop, 20)).toBe(2);
        expect(reviewHelperCount(desktop, 7)).toBe(0);
        expect(reviewHelperCount({ ...desktop, hardwareConcurrency: 4 }, 80)).toBe(1);
        expect(reviewHelperCount({ ...desktop, hardwareConcurrency: 2 }, 80)).toBe(0);
    });

    it('gives none to phones and tablets, and little to a machine with little memory', () => {
        expect(reviewHelperCount({ ...desktop, mobileLike: true, coarsePointer: true }, 80)).toBe(0);
        expect(reviewHelperCount({ ...desktop, coarsePointer: true }, 80)).toBe(0);
        expect(reviewHelperCount({ ...desktop, deviceMemoryGB: 4 }, 80)).toBe(1);
        expect(reviewHelperCount({ ...desktop, deviceMemoryGB: 2 }, 80)).toBe(0);
        // Safari and Firefox do not report memory.
        expect(reviewHelperCount({ ...desktop, deviceMemoryGB: 0 }, 80)).toBe(3);
    });

    it('never runs more engines than the threads the reader chose', () => {
        expect(reviewHelperCount(desktop, 80, 1)).toBe(0);
        expect(reviewHelperCount(desktop, 80, 2)).toBe(1);
        expect(reviewHelperCount(desktop, 80, 0)).toBe(3);
    });
});

describe('reading a helper search', () => {
    it('keeps the last exact score and line, not a later bound at the same depth', () => {
        const reading = createReviewSearchReading();
        reading.take('info depth 13 seldepth 20 multipv 1 score cp 30 nodes 10 pv h2e2 h9g7');
        reading.take('info depth 14 multipv 1 score cp 42 pv b2e2 b9c7');
        reading.take('info depth 14 multipv 1 score cp 60 lowerbound pv h2e2');
        reading.take('info depth 14 currmove a0a1 currmovenumber 3');
        const result = reading.finish('bestmove b2e2 ponder b9c7');
        expect(result).toMatchObject({ bestMove: 'b2e2', score: 42 });
        expect(result?.lines[0]).toMatchObject({ depth: '14', moves: ['b2e2', 'b9c7'] });
    });

    it('stores mates as the session does, and refuses a search with no exact score', () => {
        const mate = createReviewSearchReading();
        mate.take('info depth 9 multipv 1 score mate -3 pv e9e8');
        expect(mate.finish('bestmove e9e8')?.score).toBe(-29_997);
        const bound = createReviewSearchReading();
        bound.take('info depth 9 multipv 1 score cp 90 lowerbound pv e9e8');
        expect(bound.finish('bestmove e9e8')).toBeNull();
    });
});

/** Answers `go` when told to, like a worker engine. */
function fakeEngine() {
    const listeners = new Set<(line: string) => void>();
    const sent: string[] = [];
    const emit = (line: string) => { for (const listener of [...listeners]) listener(line); };
    const engine: HelperEngine & { sent: string[]; answer: (score?: number) => void; emit: typeof emit; terminate: ReturnType<typeof vi.fn<() => void>> } = {
        sent, emit,
        postMessage: (command) => { sent.push(command); },
        addMessageListener: (listener) => { listeners.add(listener); },
        removeMessageListener: (listener) => { listeners.delete(listener); },
        terminate: vi.fn<() => void>(),
        answer(score = 10) { emit(`info depth 14 multipv 1 score cp ${score} pv a0a1 a9a8`); emit('bestmove a0a1'); },
    };
    return engine;
}

function setup(nodeIds: string[], engines: Array<HelperEngine | null>) {
    const controller = startReviewController(nodeIds);
    const onRecorded = vi.fn();
    const onReturned = vi.fn();
    let index = 0;
    startReviewHelpers({
        controller, policy, count: engines.length, onRecorded, onReturned,
        createEngine: async () => engines[index++],
        positionCommand: (nodeId) => `position ${nodeId}`,
        position: () => ({ fen: START_POSITION_FEN }),
    });
    return { controller, onRecorded, onReturned };
}

describe('helpers on a review', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('take positions from the main engine queue, each on a cleared table', async () => {
        const engine = fakeEngine();
        const { controller, onRecorded } = setup(['root', 'n1', 'n2'], [engine]);
        takeNextReviewSearch(controller, policy);
        await vi.advanceTimersByTimeAsync(0);
        expect(engine.sent).toEqual(['setoption name Clear Hash', 'position n1', policy.base.goCmd]);
        expect(controller).toMatchObject({ currentNodeId: 'root', helping: 1, completed: 0 });
        engine.answer(25);
        expect(controller.provisionalEvals.get('n1')).toBe(25);
        expect(controller).toMatchObject({ currentNodeId: 'root', helping: 1, completed: 1 });
        expect(engine.sent[4]).toBe('position n2');
        engine.answer();
        expect(controller).toMatchObject({ helping: 0, completed: 2 });
        expect(onRecorded).toHaveBeenCalledTimes(2);
    });

    it('give the position back when they crash, stall or answer without an exact score', async () => {
        for (const fail of [
            (engine: ReturnType<typeof fakeEngine>) => { engine.emit('[worker-error] memory access out of bounds'); },
            () => { vi.advanceTimersByTime(policy.base.moveTimeMs + 60_000); },
            (engine: ReturnType<typeof fakeEngine>) => { engine.emit('bestmove (none)'); },
        ]) {
            const engine = fakeEngine();
            const { controller, onReturned, onRecorded } = setup(['root', 'n1'], [engine]);
            await vi.advanceTimersByTimeAsync(0);
            expect(controller.baseQueue).toEqual(['n1']);
            fail(engine);
            expect(controller.baseQueue).toEqual(['root', 'n1']);
            expect(controller.helping).toBe(0);
            expect(engine.terminate).toHaveBeenCalledTimes(1);
            expect(onReturned).toHaveBeenCalledTimes(1);
            expect(onRecorded).not.toHaveBeenCalled();
            // A late answer from it changes nothing.
            engine.answer();
            expect(controller.completed).toBe(0);
        }
    });

    it('stop with the review, including one that is still starting', async () => {
        const engine = fakeEngine();
        const { controller, onReturned } = setup(['root', 'n1'], [engine]);
        await vi.advanceTimersByTimeAsync(0);
        controller.active = false;
        controller.stopHelpers?.();
        expect(engine.terminate).toHaveBeenCalledTimes(1);
        expect(onReturned).not.toHaveBeenCalled();

        const late = fakeEngine();
        const second = setup(['root', 'n1'], [late]);
        second.controller.active = false;
        second.controller.stopHelpers?.();
        await vi.advanceTimersByTimeAsync(0);
        expect(late.terminate).toHaveBeenCalledTimes(1);
        expect(late.sent).toEqual([]);
    });

    it('an idle helper takes work that a later search adds', async () => {
        const engine = fakeEngine();
        const { controller } = setup(['root'], [engine]);
        takeNextReviewSearch(controller, policy);
        await vi.advanceTimersByTimeAsync(0);
        expect(engine.sent).toEqual([]);
        controller.alternativeQueue.push({ nodeId: 'root', searchMoves: ['a0a1', 'a0a2'] });
        controller.wakeHelpers?.();
        expect(engine.sent[2]).toBe(`${policy.alternative.goCmd} searchmoves a0a1 a0a2`);
        engine.emit('[worker-error] gone');
        expect(controller.alternativeQueue).toEqual([{ nodeId: 'root', searchMoves: ['a0a1', 'a0a2'] }]);
    });

    it('leave the review to the main engine when they cannot start', async () => {
        const { controller } = setup(['root', 'n1'], [null, null]);
        await vi.advanceTimersByTimeAsync(0);
        expect(controller).toMatchObject({ helping: 0, baseQueue: ['root', 'n1'] });
    });
});
