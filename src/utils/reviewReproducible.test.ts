import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { detectDeviceTier, resolveEngineBootConfig, resolveReviewPolicy, type DeviceProfileInput } from './analysisProfile';
import { MATE_SCORE_BASE, type EvaluationScoreKind } from './engineEvalReading';
import { makeEnginePositionCommand } from './engineTags';
import { type ReviewTreeNodeLike } from './review';
import { computeReviewArtifacts } from './reviewArtifacts';
import { startReviewHelpers } from './reviewHelpers';
import { recordReviewSearch, reviewEngineSummaryForPolicy, startReviewController, takeNextReviewSearch } from './reviewRun';
import { START_POSITION_FEN, boardToFen, parseFenBoard, validateMoveStr, type BoardState, type Side } from './xiangqi';

/**
 * A review grades a game the same on every device tier (docs/grading.md). Each tier boots
 * the shipped engine its own way (variant, threads, table size) and analyses a position
 * first; the review then searches through the app's own controller, on one thread with a
 * cleared table. Before, the tiers reviewed to different depths and times on 1 to 8
 * threads, and grades differed by machine. Drop the `Clear Hash` below (App.tsx sends it
 * before every review search) and what the analysis left in the table changes the readings.
 */
const PUBLIC = join(process.cwd(), 'public');
const shipped = existsSync(join(PUBLIC, 'pikafish.nnue')) && existsSync(join(PUBLIC, 'pikafish-core-simd.js'));
const require = createRequire(import.meta.url);

/** Shallower than the app's depth so the suite stays quick; the regime is what is tested. */
const DEPTH = 9;
/**
 * Self-play with a weaker move every ninth ply, so it has inaccuracies, and an only move
 * (31. e3d5) that needs the alternative search.
 */
const GAME = [
    'b2e2', 'b9c7', 'b0c2', 'c6c5', 'h0g2', 'a9b9', 'a0b0', 'b7b3', 'g3g4', 'g9e7',
    'h2h9', 'i9h9', 'i0h0', 'g6g5', 'g4g5', 'h7h3', 'g2f4', 'h3h2', 'g5g6', 'd9e8',
    'f4g2', 'h2h1', 'g6f6', 'c7d5', 'f6e6', 'h9h7', 'b0b1', 'b3e3', 'c2e3', 'b9b1',
    'e3d5', 'b1d1',
];

type NodeEngine = {
    postMessage(command: string): void;
    addMessageListener(listener: (line: string) => void): void;
    removeMessageListener(listener: (line: string) => void): void;
    uci(options: { timeoutMs: number }): Promise<void>;
    isReady(options: { timeoutMs: number }): Promise<void>;
    terminate(): Promise<void>;
};

const engines: NodeEngine[] = [];
afterAll(async () => {
    await Promise.all(engines.map((engine) => engine.terminate().catch(() => {})));
});

async function bootEngine(variant: string, threads: number, hashMB: number): Promise<NodeEngine> {
    const { loadPikafishNode } = require('../../scripts/load-pikafish-node.cjs');
    const pikafish = loadPikafishNode(PUBLIC, variant, `review-reproducible-${variant}`);
    const engine: NodeEngine = await pikafish.createPikafish({
        basePath: PUBLIC,
        nnuePath: join(PUBLIC, 'pikafish.nnue'),
        variant: pikafish.variant,
        coreFactory: pikafish.coreFactory,
        allowSIMD: pikafish.variant.includes('simd'),
        autoTune: false,
        threads,
        hashMB,
    });
    engines.push(engine);
    await engine.uci({ timeoutMs: 60_000 });
    await engine.isReady({ timeoutMs: 60_000 });
    return engine;
}

/** One search, read the way `useEngine` reads it: the last exact first line sets the score. */
function search(engine: NodeEngine, commands: string[]) {
    return new Promise<{ bestMove: string; score: number; scoreKind?: EvaluationScoreKind; lines: Array<{ moves: string[]; depth: string; multipv: number }> }>((resolve) => {
        let reading: { score: number; scoreKind?: EvaluationScoreKind; moves: string[]; depth: string } | null = null;
        const listener = (line: string) => {
            if (line.startsWith('info') && / pv /.test(line) && !/\b(?:lower|upper)bound\b/.test(line)) {
                if (Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1) !== 1) return;
                const cp = line.match(/\bscore cp (-?\d+)/);
                const mate = line.match(/\bscore mate (-?\d+)/);
                if (!cp && !mate) return;
                const mateIn = mate ? Number(mate[1]) : 0;
                reading = {
                    score: cp ? Number(cp[1]) : mateIn > 0 ? MATE_SCORE_BASE - mateIn : -MATE_SCORE_BASE - mateIn,
                    ...(mate ? { scoreKind: 'mate' as const } : {}),
                    moves: line.split(' pv ')[1].trim().split(/\s+/),
                    depth: line.match(/\bdepth (\d+)/)![1],
                };
            } else if (line.startsWith('bestmove')) {
                engine.removeMessageListener(listener);
                const final = reading!;
                resolve({ bestMove: line.split(/\s+/)[1], score: final.score, scoreKind: final.scoreKind,
                    lines: [{ moves: final.moves, depth: final.depth, multipv: 0 }] });
            }
        };
        engine.addMessageListener(listener);
        for (const command of commands) engine.postMessage(command);
    });
}

function fixtureTree() {
    const tree: Record<string, ReviewTreeNodeLike & { childrenIds: string[] }> = { root: { parentId: null, childrenIds: [] } };
    const fens: Record<string, string> = { root: START_POSITION_FEN };
    const lineIds: string[] = [];
    let board: BoardState = parseFenBoard(START_POSITION_FEN);
    let side: Side = 'w';
    let parent = 'root';
    for (const [index, uci] of GAME.entries()) {
        const checked = validateMoveStr(uci, board, side);
        if (!checked.ok || !checked.mv) throw new Error(`fixture move ${index + 1} (${uci}) is illegal`);
        const { fromRank, fromFile, toRank, toFile } = checked.mv;
        const piece = board[fromRank][fromFile];
        board = board.map((row) => [...row]);
        board[toRank][toFile] = piece;
        board[fromRank][fromFile] = '';
        side = side === 'w' ? 'b' : 'w';
        const id = `n${index + 1}`;
        tree[id] = { parentId: parent, childrenIds: [], record: { uci, piece, ply: index + 1, board } };
        tree[parent].childrenIds.push(id);
        fens[id] = boardToFen(board, side);
        lineIds.push(id);
        parent = id;
    }
    return { tree, fens, lineIds };
}

async function reviewOnTier(input: DeviceProfileInput, allowSIMD = true) {
    const profile = detectDeviceTier(input);
    const boot = resolveEngineBootConfig(profile, { allowSIMD });
    const policy = resolveReviewPolicy(profile);
    const atDepth = (budget: typeof policy.base, depth: number) => ({ ...budget, depth, goCmd: budget.goCmd.replace(/\bdepth \d+/, `depth ${depth}`) });
    const testPolicy = {
        ...policy,
        base: atDepth(policy.base, DEPTH),
        alternative: atDepth(policy.alternative, DEPTH - (policy.base.depth - policy.alternative.depth)),
    };
    const engine = await bootEngine(boot.variant, boot.threads, boot.hashMB);
    // The reader was analysing before the review, on this device's threads and table.
    await search(engine, [makeEnginePositionCommand(START_POSITION_FEN, GAME.slice(0, 12)), 'go depth 13']);
    // What `useReviewEngineRegime` sends when a review starts.
    engine.postMessage(`setoption name Threads value ${policy.threads}`);
    engine.postMessage(`setoption name Hash value ${policy.hashMB}`);
    await engine.isReady({ timeoutMs: 60_000 });

    const { tree, fens, lineIds } = fixtureTree();
    const controller = startReviewController(['root', ...lineIds]);
    const childOf = (nodeId: string) => tree[nodeId].childrenIds[0];
    for (let next = takeNextReviewSearch(controller, testPolicy); next; next = takeNextReviewSearch(controller, testPolicy)) {
        const moves = lineIds.slice(0, nodeIdsBefore(lineIds, next.nodeId)).map((id) => tree[id].record!.uci);
        const result = await search(engine, [
            'setoption name Clear Hash',
            makeEnginePositionCommand(START_POSITION_FEN, moves),
            next.goCmd,
        ]);
        const child = childOf(next.nodeId);
        recordReviewSearch(controller, {
            phase: next.phase,
            nodeId: next.nodeId,
            fen: fens[next.nodeId],
            child: child ? { nodeId: child, uci: tree[child].record!.uci } : undefined,
            ...result,
        }, testPolicy);
    }

    const reviewed = Object.fromEntries(Object.entries(tree).map(([id, node]) => [id, node.record ? {
        ...node,
        record: { ...node.record, ...controller.recommendations.get(id), evalScoreKind: controller.provisionalKinds.get(id) },
    } : node]));
    const { summary, annotations } = computeReviewArtifacts(lineIds, reviewed, controller.provisionalEvals, 0,
        reviewEngineSummaryForPolicy({ ...testPolicy, tier: 'low' }), controller.provisionalKinds, controller);
    return { boot, summary, annotations, alternatives: [...controller.alternatives] };
}

/** The same review with helper engines working through the queue and no main engine at all. */
async function reviewOnHelpers(count: number) {
    const policy = resolveReviewPolicy({ tier: 'high' });
    const atDepth = (budget: typeof policy.base, depth: number) => ({ ...budget, depth, goCmd: budget.goCmd.replace(/\bdepth \d+/, `depth ${depth}`) });
    const testPolicy = {
        ...policy,
        base: atDepth(policy.base, DEPTH),
        alternative: atDepth(policy.alternative, DEPTH - (policy.base.depth - policy.alternative.depth)),
    };
    const { tree, fens, lineIds } = fixtureTree();
    const controller = startReviewController(['root', ...lineIds]);
    const searchesBy = new Map<number, number>();
    let started = 0;
    await new Promise<void>((resolve, reject) => startReviewHelpers({
        controller, policy: testPolicy, count,
        createEngine: async () => {
            const engine = await bootEngine('single-simd', policy.threads, policy.hashMB);
            const index = started++;
            engine.addMessageListener((line) => { if (line.startsWith('bestmove')) searchesBy.set(index, (searchesBy.get(index) ?? 0) + 1); });
            // Without a worker this core answers inside `postMessage`; a browser's answers come later.
            const later = new Map<(line: string) => void, (line: string) => void>();
            return {
                postMessage: (command) => engine.postMessage(command),
                addMessageListener: (listener) => {
                    later.set(listener, (line) => { setImmediate(listener, line); });
                    engine.addMessageListener(later.get(listener)!);
                },
                removeMessageListener: (listener) => engine.removeMessageListener(later.get(listener)!),
                terminate: () => {},
            };
        },
        positionCommand: (nodeId) => makeEnginePositionCommand(START_POSITION_FEN, lineIds.slice(0, nodeIdsBefore(lineIds, nodeId)).map((id) => tree[id].record!.uci)),
        position: (nodeId) => {
            const child = tree[nodeId].childrenIds[0];
            return { fen: fens[nodeId], child: child ? { nodeId: child, uci: tree[child].record!.uci } : undefined };
        },
        onRecorded: () => { if (controller.completed === controller.total) resolve(); },
        onReturned: () => reject(new Error('A helper gave up')),
    }));
    const reviewed = Object.fromEntries(Object.entries(tree).map(([id, node]) => [id, node.record ? {
        ...node,
        record: { ...node.record, ...controller.recommendations.get(id), evalScoreKind: controller.provisionalKinds.get(id) },
    } : node]));
    const { summary, annotations } = computeReviewArtifacts(lineIds, reviewed, controller.provisionalEvals, 0,
        reviewEngineSummaryForPolicy({ ...testPolicy, tier: 'low' }), controller.provisionalKinds, controller);
    controller.stopHelpers?.();
    return { summary, annotations, alternatives: [...controller.alternatives], searchesBy };
}

function nodeIdsBefore(lineIds: string[], nodeId: string) {
    return nodeId === 'root' ? 0 : lineIds.indexOf(nodeId) + 1;
}

describe.skipIf(!shipped)('a review on the shipped engine', () => {
    it('grades a game identically on every device tier', async () => {
        const phone = await reviewOnTier({ hardwareConcurrency: 4, deviceMemoryGB: 4, coarsePointer: true, viewportWidth: 390, viewportHeight: 844 });
        const quadDesktop = await reviewOnTier({ hardwareConcurrency: 4, deviceMemoryGB: 8 });
        const workstation = await reviewOnTier({ hardwareConcurrency: 16, deviceMemoryGB: 32 });
        const noSimd = await reviewOnTier({ hardwareConcurrency: 4, deviceMemoryGB: 2 }, false);

        // Four different engines: single and threaded builds, 1 to 8 threads, 16 to 256 MB.
        expect(new Set([phone, quadDesktop, workstation, noSimd].map(({ boot }) => `${boot.variant}/${boot.threads}/${boot.hashMB}`)).size).toBe(4);
        const report = ({ summary, annotations, alternatives }: Awaited<ReturnType<typeof reviewOnTier>>) =>
            JSON.stringify({ summary, annotations, alternatives });
        expect(report(quadDesktop)).toBe(report(phone));
        expect(report(workstation)).toBe(report(phone));
        expect(report(noSimd)).toBe(report(phone));

        // Three helper engines sharing the queue finish positions in another order.
        const { searchesBy, ...shared } = await reviewOnHelpers(3);
        expect(searchesBy.size).toBe(3);
        const byNode = (alternatives: typeof shared.alternatives) => [...alternatives].sort(([a], [b]) => a.localeCompare(b));
        expect(JSON.stringify({ ...shared, alternatives: byNode(shared.alternatives) }))
            .toBe(JSON.stringify({ summary: phone.summary, annotations: phone.annotations, alternatives: byNode(phone.alternatives) }));
        // A real game's worth of grades, not a run of identical ones.
        expect(phone.annotations).toHaveLength(GAME.length);
        expect(phone.summary.keyMoments.length).toBeGreaterThan(0);
        expect(phone.annotations.some((annotation) => annotation.reviewLabel === 'only-move')).toBe(true);
    }, 300_000);
});
