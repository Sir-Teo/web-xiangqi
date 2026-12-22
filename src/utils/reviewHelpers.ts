import type { DeviceProfile, ReviewPolicy } from './analysisProfile';
import { REVIEW_HASH_MB, REVIEW_THREADS } from './analysisProfile';
import { ENGINE_WEIGHTS_FILE, engineWeightsCacheName } from './engineAssetPrefetch';
import { getEngineAssetUrl, isBoundedScoreLine, parseBestMoveUci, parsePvUciMoves, shouldReplacePvLine } from './engineSession';
import { MATE_SCORE_BASE } from './engineEvalReading';
import { emptyEvalReading, takeEvalReading } from './evalReadingCompare';
import type { ReviewController } from './reviewController';
import { recordReviewSearch, returnReviewSearch, takeQueuedReviewSearch, type QueuedReviewSearch, type ReviewSearchResult } from './reviewRun';
import type { PvLine } from '../hooks/useEngine';

/**
 * Extra engines for a review. Every review search is one thread on a table cleared first
 * (docs/grading.md), so its reading depends on the position alone and any engine may do it:
 * helpers take positions from the main engine's own queue and the review ends the same,
 * only sooner. They are a bonus: one that cannot start, stalls or crashes gives its position
 * back and the review goes on without it.
 */

/** A worker engine as `createWorkerEngine` returns it, as far as a helper needs one. */
export interface HelperEngine {
    postMessage(command: string): void;
    addMessageListener(listener: (line: string) => void): void;
    removeMessageListener(listener: (line: string) => void): void;
    terminate(): unknown;
}

/** Positions each helper should have ahead of it to be worth its half second of starting. */
const SEARCHES_PER_HELPER = 8;
/** A helper that says nothing for this long after a search's own time limit is given up. */
const STALL_GRACE_MS = 10_000;

/**
 * How many helpers a device gets. Each holds its own copy of the network and table, about
 * 185MB in Chromium, so phones and tablets get none and a machine that reports little memory
 * at most one; two cores stay free on every machine. `chosenThreads` is the reader's own
 * thread setting, which caps the engines working at once; unset when they left it to the app.
 */
export function reviewHelperCount(
    profile: Pick<DeviceProfile, 'mobileLike' | 'coarsePointer' | 'hardwareConcurrency' | 'deviceMemoryGB'>,
    searches: number,
    chosenThreads?: number,
): number {
    const { hardwareConcurrency: cores, deviceMemoryGB: memory } = profile;
    if (profile.mobileLike || profile.coarsePointer || (memory > 0 && memory <= 2)) return 0;
    const byCores = Math.min(3, cores - 3);
    const byMemory = memory > 0 && memory <= 4 ? 1 : 3;
    const byChoice = chosenThreads ? chosenThreads - 1 : 3;
    return Math.max(0, Math.min(byCores, byMemory, byChoice, Math.floor(searches / SEARCHES_PER_HELPER)));
}

/**
 * One helper: the single-threaded core with the review's settings. Null unless the network is
 * already in the wrapper's cache, where the main engine put it: a helper never downloads it again.
 */
export async function createReviewHelperEngine(allowSIMD: boolean, signal: AbortSignal): Promise<HelperEngine | null> {
    const wrapper = (window as Window & { Pikafish?: { createWorkerEngine?: (options: object) => Promise<HelperEngine & {
        uci(): Promise<void>; isReady(): Promise<void>;
    }> } }).Pikafish;
    if (!wrapper?.createWorkerEngine || typeof caches === 'undefined') return null;
    const basePath = getEngineAssetUrl();
    const name = engineWeightsCacheName(basePath);
    if (!(await caches.has(name)) || (await (await caches.open(name)).keys()).length === 0 || signal.aborted) return null;
    const engine = await wrapper.createWorkerEngine({
        signal,
        basePath,
        workerScript: getEngineAssetUrl('pikafish.js'),
        nnuePath: getEngineAssetUrl(ENGINE_WEIGHTS_FILE),
        assetManifest: true,
        variant: allowSIMD ? 'single-simd' : 'single',
        allowSIMD,
        threads: REVIEW_THREADS,
        hashMB: REVIEW_HASH_MB,
    });
    try {
        await engine.uci();
        await engine.isReady();
        return engine;
    } catch (error) {
        void Promise.resolve(engine.terminate()).catch(() => {});
        throw error;
    }
}

/** Reads one search's output the way the engine session does for the main engine. */
export function createReviewSearchReading() {
    let reading = emptyEvalReading();
    let line: PvLine | undefined;
    return {
        take(msg: string): void {
            const cp = msg.match(/\bscore cp ([+-]?\d+)/);
            const mate = cp ? null : msg.match(/\bscore mate ([+-]?\d+)/);
            if (!cp && !mate) return;
            if (Number(msg.match(/\bmultipv (\d+)/)?.[1] ?? 1) !== 1) return;
            const mateIn = mate ? Number(mate[1]) : 0;
            const score = cp ? Number(cp[1]) : mateIn > 0 ? MATE_SCORE_BASE - mateIn : -MATE_SCORE_BASE - mateIn;
            const bounded = isBoundedScoreLine(msg);
            reading = takeEvalReading(reading, score, bounded, cp ? 'cp' : 'mate');
            const depth = msg.match(/\bdepth (\d+)/)?.[1];
            const moves = parsePvUciMoves(msg.match(/\bpv (.*)/)?.[1] ?? '');
            if (!depth || moves.length === 0) return;
            const next: PvLine = { depth, score, scoreStr: '', moves, multipv: 0, searchTag: null, bounded };
            if (shouldReplacePvLine(line, next)) line = next;
        },
        /** Null without an exact score: such a reading cannot be graded. */
        finish(bestMoveLine: string): Pick<ReviewSearchResult, 'bestMove' | 'score' | 'scoreKind' | 'lines'> | null {
            if (reading.score === null || !reading.exact) return null;
            return { bestMove: parseBestMoveUci(bestMoveLine), score: reading.score, ...(reading.kind ? { scoreKind: reading.kind } : {}), lines: line ? [line] : [] };
        },
    };
}

export interface ReviewHelpersInput {
    controller: ReviewController;
    policy: ReviewPolicy;
    count: number;
    /** A started engine with the review's threads and table, or null when this page cannot have one. */
    createEngine: (signal: AbortSignal) => Promise<HelperEngine | null>;
    positionCommand: (nodeId: string) => string;
    position: (nodeId: string) => Pick<ReviewSearchResult, 'fen' | 'child'>;
    /** A search was recorded. */
    onRecorded: () => void;
    /** A position went back to the queue; the main engine may be idle and has to look again. */
    onReturned: () => void;
}

/** Starts the helpers and ties them to the controller: `stopHelpers` ends them, `wakeHelpers` offers new work. */
export function startReviewHelpers(input: ReviewHelpersInput): void {
    const { controller, policy, count, createEngine, positionCommand, position, onRecorded, onReturned } = input;
    if (count <= 0 || !controller.active) return;
    const abort = new AbortController();
    const wakes = new Set<() => void>();
    const running = () => controller.active && !abort.signal.aborted;

    const help = (engine: HelperEngine) => {
        let search: QueuedReviewSearch | null = null;
        let reading = createReviewSearchReading();
        let stall: ReturnType<typeof setTimeout> | undefined;

        const quit = () => {
            clearTimeout(stall);
            wakes.delete(next);
            abort.signal.removeEventListener('abort', quit);
            engine.removeMessageListener(onLine);
            try { void Promise.resolve(engine.terminate()).catch(() => {}); } catch { /* Already gone. */ }
            const unfinished = search;
            search = null;
            if (!unfinished) return;
            controller.helping -= 1;
            if (!running()) return;
            returnReviewSearch(controller, unfinished);
            for (const wake of [...wakes]) wake();
            onReturned();
        };
        const next = () => {
            if (search || !running()) return;
            search = takeQueuedReviewSearch(controller, policy);
            if (!search) return;
            controller.helping += 1;
            reading = createReviewSearchReading();
            stall = setTimeout(quit, (search.phase === 'base' ? policy.base : policy.alternative).moveTimeMs + STALL_GRACE_MS);
            try {
                engine.postMessage('setoption name Clear Hash');
                engine.postMessage(positionCommand(search.nodeId));
                engine.postMessage(search.goCmd);
            } catch { quit(); }
        };
        const onLine = (raw: string) => {
            const line = String(raw).trim();
            if (line.startsWith('[worker-error]')) { quit(); return; }
            if (!search) return;
            if (line.startsWith('info')) { reading.take(line); return; }
            if (!line.startsWith('bestmove')) return;
            const result = reading.finish(line);
            // The main engine searches it again and words the problem if it cannot be graded.
            if (!result) { quit(); return; }
            const { nodeId, phase } = search;
            clearTimeout(stall);
            search = null;
            controller.helping -= 1;
            if (!running()) return;
            recordReviewSearch(controller, { nodeId, phase, ...position(nodeId), ...result }, policy);
            next();
            for (const wake of [...wakes]) wake();
            onRecorded();
        };
        engine.addMessageListener(onLine);
        abort.signal.addEventListener('abort', quit);
        wakes.add(next);
        next();
    };

    controller.stopHelpers = () => abort.abort();
    controller.wakeHelpers = () => { for (const wake of [...wakes]) wake(); };
    for (let index = 0; index < count; index++) {
        void createEngine(abort.signal).then((engine) => {
            if (!engine) return;
            if (running()) help(engine);
            else void Promise.resolve(engine.terminate()).catch(() => {});
        }).catch(() => { /* The review goes on without this helper. */ });
    }
}
