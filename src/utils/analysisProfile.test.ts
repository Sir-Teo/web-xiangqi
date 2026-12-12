import { describe, expect, it } from 'vitest';
import {
    detectDeviceScreen,
    ENGINE_PTHREAD_POOL_SIZE,
    ENGINE_THREAD_HEADROOM,
    HIGH_TIER_MAX_THREADS,
    APPLE_WEBKIT_USER_AGENT,
    HANDHELD_MAX_THREADS,
    hashChoicesForProfile,
    hashChoicesForTier,
    resolveDeepDiveBudget,
    threadChoicesForProfile,
    isThreadedVariant,
    MAX_ENGINE_THREADS,
    detectDeviceTier,
    resolveEngineBootConfig,
    resolveLiveAnalysisPolicy,
    threadsForCores,
    QUAD_CORE_DESKTOP_THREADS,
    REVIEW_ALTERNATIVE_DEPTH,
    REVIEW_HASH_MB,
    REVIEW_SAFETY_CAP_MS,
    REVIEW_SEARCH_DEPTH,
    REVIEW_THREADS,
    resolveReviewPolicy,
} from './analysisProfile';

// Browsers disagree on deviceMemory's top (the spec clamps to 8, Chromium reports 32),
// so fixtures use 8 and a test below pins that 8 and 32 agree.
const DESKTOP = { viewportWidth: 1680, viewportHeight: 1050, hardwareConcurrency: 16, deviceMemoryGB: 8 };
const LAPTOP = { viewportWidth: 1440, viewportHeight: 900, hardwareConcurrency: 8, deviceMemoryGB: 8 };
// Chrome buckets a phone's memory to 4 or less, so a capable phone reads 4.
const PHONE = { viewportWidth: 390, viewportHeight: 844, hardwareConcurrency: 6, deviceMemoryGB: 4, coarsePointer: true };
const BUDGET_PHONE = { ...PHONE, hardwareConcurrency: 4, deviceMemoryGB: 2 };
// Safari reports a clamped core count and no memory at all.
const IPHONE = { viewportWidth: 390, viewportHeight: 844, hardwareConcurrency: 4, coarsePointer: true, appleWebKit: true };
const IPAD = { viewportWidth: 1024, viewportHeight: 1366, hardwareConcurrency: 8, coarsePointer: true, appleWebKit: true };
const MAC_SAFARI = { ...LAPTOP, deviceMemoryGB: 0, appleWebKit: true };

describe('device tiering', () => {
    it('separates a workstation, a laptop, and a phone', () => {
        expect(detectDeviceTier(DESKTOP).tier).toBe('high');
        expect(detectDeviceTier(LAPTOP).tier).toBe('mid');
        expect(detectDeviceTier(PHONE).tier).toBe('mid');
        expect(detectDeviceTier(BUDGET_PHONE).tier).toBe('low');
    });

    it('does not read every phone as low because phones under-report', () => {
        // Bucketed memory and a clamped core count are what a capable phone reports.
        expect(detectDeviceTier({ ...PHONE, hardwareConcurrency: 8, deviceMemoryGB: 4 }).tier).toBe('mid');
        expect(detectDeviceTier({ ...PHONE, deviceMemoryGB: 0 }).tier).toBe('mid');
        expect(detectDeviceTier(IPHONE).tier).toBe('mid');
        // A phone that says it is weak still is.
        expect(detectDeviceTier({ ...PHONE, deviceMemoryGB: 2 }).tier).toBe('low');
        expect(detectDeviceTier({ ...PHONE, deviceMemoryGB: 1 }).tier).toBe('low');
        expect(detectDeviceTier({ ...PHONE, hardwareConcurrency: 4 }).tier).toBe('low');
    });

    it('never puts a phone in the high tier', () => {
        expect(detectDeviceTier({ ...DESKTOP, viewportWidth: 390, coarsePointer: true }).tier).toBe('mid');
        expect(detectDeviceTier({ ...IPHONE, hardwareConcurrency: 8 }).tier).toBe('mid');
    });

    it('requires both a small screen and touch for handheld defaults', () => {
        expect(detectDeviceTier(PHONE).mobileLike).toBe(true);
        expect(detectDeviceTier({ ...DESKTOP, coarsePointer: true }).mobileLike).toBe(false);
        expect(detectDeviceTier({ ...DESKTOP, viewportWidth: 600 }).mobileLike).toBe(false);
        expect(detectDeviceTier(DESKTOP).mobileLike).toBe(false);
    });

    it('drops to the low tier on little memory however many cores there are', () => {
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 4 }).tier).toBe('low');
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 2 }).tier).toBe('low');
        expect(detectDeviceTier({ ...DESKTOP, hardwareConcurrency: 4 }).tier).toBe('low');
    });

    it('sorts the same machine the same way whatever the browser reports', () => {
        // 8, 32 and nothing reported can all be the same hardware, so they must share a tier.
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 8 }).tier).toBe('high');
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 32 }).tier).toBe('high');
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 0 }).tier).toBe('high');
        expect(detectDeviceTier({ ...DESKTOP, hardwareConcurrency: 32, deviceMemoryGB: 8 }).tier).toBe('high');
    });

    it('falls back to a mid-range desktop when the browser tells us nothing', () => {
        const unknown = detectDeviceTier();
        expect(unknown.hardwareConcurrency).toBe(4);
        expect(unknown.viewportWidth).toBe(1280);
        expect(unknown.deviceMemoryGB).toBe(0);
        expect(unknown.mobileLike).toBe(false);
    });

    it('ignores nonsense readings instead of propagating NaN', () => {
        const profile = detectDeviceTier({
            viewportWidth: Number.NaN,
            hardwareConcurrency: Number.POSITIVE_INFINITY,
            deviceMemoryGB: Number.NaN,
        });
        expect(Number.isFinite(profile.hardwareConcurrency)).toBe(true);
        expect(Number.isFinite(profile.viewportWidth)).toBe(true);
        expect(profile.signature).not.toContain('NaN');
    });

    it('gives matching devices the same signature and differing ones different', () => {
        expect(detectDeviceTier(LAPTOP).signature).toBe(detectDeviceTier(LAPTOP).signature);
        expect(detectDeviceTier(LAPTOP).signature).not.toBe(detectDeviceTier(DESKTOP).signature);
    });
});

describe('engine boot configuration', () => {
    it('asks for many threads on a roomy desktop and few on a phone', () => {
        expect(resolveEngineBootConfig(detectDeviceTier(DESKTOP)).threads).toBe(8);
        expect(resolveEngineBootConfig(detectDeviceTier(LAPTOP)).threads).toBe(6);
        expect(resolveEngineBootConfig(detectDeviceTier(PHONE)).threads).toBe(2);
        expect(resolveEngineBootConfig(detectDeviceTier(BUDGET_PHONE)).threads).toBe(1);
    });

    it('scales with the cores instead of handing every desktop the same number', () => {
        const nine = resolveEngineBootConfig(detectDeviceTier({ ...DESKTOP, hardwareConcurrency: 9 }));
        const sixtyFour = resolveEngineBootConfig(detectDeviceTier({ ...DESKTOP, hardwareConcurrency: 64 }));
        expect(nine.threads).toBeGreaterThan(1);
        expect(sixtyFour.threads).toBeGreaterThanOrEqual(nine.threads);
    });

    it('never asks for more threads than the shipped core was built to hold', () => {
        // Past the pool the engine blocks in pthread_create and never answers readyok,
        // so the ask stops ENGINE_THREAD_HEADROOM below the pool.
        const enormous = [16, 32, 64, 128, 1024];
        for (const hardwareConcurrency of enormous) {
            const config = resolveEngineBootConfig(detectDeviceTier({ ...DESKTOP, hardwareConcurrency }));
            expect(config.threads).toBeLessThanOrEqual(MAX_ENGINE_THREADS);
        }
        expect(threadsForCores(1024, 8, 64)).toBeLessThanOrEqual(MAX_ENGINE_THREADS);
    });

    it('keeps the ask clear of the pool the core was built with', () => {
        expect(MAX_ENGINE_THREADS).toBe(ENGINE_PTHREAD_POOL_SIZE - ENGINE_THREAD_HEADROOM);
        expect(ENGINE_THREAD_HEADROOM).toBeGreaterThan(0);
        expect(MAX_ENGINE_THREADS).toBeGreaterThanOrEqual(HIGH_TIER_MAX_THREADS);
    });

    it('leaves cores for the rest of the machine', () => {
        // A 6-core machine gives the engine 4, not 6.
        expect(threadsForCores(6, 1, 16)).toBe(4);
        expect(threadsForCores(2, 1, 16)).toBe(1);
        expect(threadsForCores(1, 1, 16)).toBe(1);
    });

    it('uses measured resources for touch laptops and tablets', () => {
        for (const input of [{ ...DESKTOP, coarsePointer: true }, { ...DESKTOP, viewportWidth: 600 }, { ...DESKTOP, viewportWidth: 1024, coarsePointer: true }]) {
            const profile = detectDeviceTier(input);
            expect(profile.tier).toBe('high');
            expect(resolveEngineBootConfig(profile).threads).toBe(8);
        }
    });

    it('limits sustained handheld load separately from CPU tier', () => {
        const strongPhone = detectDeviceTier({ ...DESKTOP, viewportWidth: 390, coarsePointer: true });
        expect(strongPhone.mobileLike).toBe(true);
        const config = resolveEngineBootConfig(strongPhone);
        expect(isThreadedVariant(config.variant)).toBe(true);
        expect(config.threads).toBe(HANDHELD_MAX_THREADS);
        expect(config.hashMB).toBe(64);
        expect(threadChoicesForProfile(strongPhone)).toEqual([1, 2, 3]);
        expect(resolveEngineBootConfig(detectDeviceTier(PHONE)).threads).toBe(2);
        expect(resolveEngineBootConfig(strongPhone, { allowThreads: false }).threads).toBe(1);
        expect(detectDeviceTier({ ...DESKTOP, deviceMemoryGB: 3 }).mobileLike).toBe(false);
    });

    it('picks the plain core when SIMD is unavailable', () => {
        expect(resolveEngineBootConfig(detectDeviceTier(DESKTOP), { allowSIMD: false }).variant).toBe('threaded');
        expect(resolveEngineBootConfig(detectDeviceTier(PHONE), { allowSIMD: false }).variant).toBe('threaded');
        expect(resolveEngineBootConfig(detectDeviceTier(BUDGET_PHONE), { allowSIMD: false }).variant).toBe('single');
    });

    it('defaults the desktop tiers to a table a deep search does not fill', () => {
        // A deep search fills 128MB, so the defaults are one rung up each ladder, not the top.
        const high = resolveEngineBootConfig(detectDeviceTier(DESKTOP));
        expect(high.tier).toBe('high');
        expect(high.hashMB).toBe(256);
        expect(hashChoicesForTier('high').indexOf(256)).toBeLessThan(hashChoicesForTier('high').length - 1);
        const mid = resolveEngineBootConfig(detectDeviceTier({ ...DESKTOP, hardwareConcurrency: 8 }));
        expect(mid.tier).toBe('mid');
        expect(mid.hashMB).toBe(128);
    });

    it('retreats to one thread and half the hash after a bad boot', () => {
        const normal = resolveEngineBootConfig(detectDeviceTier(DESKTOP));
        const safer = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { saferBoot: true });
        expect(safer.threads).toBe(1);
        expect(safer.variant).toBe('single-simd');
        expect(safer.hashMB).toBeLessThan(normal.hashMB);
        expect(safer.hashMB).toBeGreaterThanOrEqual(16);
        expect(safer.signature).not.toBe(normal.signature);
    });

    it('never hands the engine less than 16MB of hash', () => {
        for (const input of [DESKTOP, LAPTOP, PHONE, BUDGET_PHONE, IPHONE, IPAD, { ...DESKTOP, deviceMemoryGB: 2 }]) {
            for (const saferBoot of [false, true]) {
                const config = resolveEngineBootConfig(detectDeviceTier(input), { saferBoot });
                expect(config.hashMB).toBeGreaterThanOrEqual(16);
                expect(config.threads).toBeGreaterThanOrEqual(1);
            }
        }
    });
});

describe('live analysis policy', () => {
    const base = { mode: 'stable' as const, searchDepth: 12, detailEnabled: true };

    it('waits longer before searching on a slow device', () => {
        expect(resolveLiveAnalysisPolicy({ ...base, tier: 'low' }).debounceMs)
            .toBeGreaterThan(resolveLiveAnalysisPolicy({ ...base, tier: 'high' }).debounceMs);
    });

    it('never asks for more depth than the user requested', () => {
        for (const tier of ['low', 'mid', 'high'] as const) {
            const policy = resolveLiveAnalysisPolicy({ ...base, tier, searchDepth: 3 });
            expect(policy.primary.depth).toBeLessThanOrEqual(3);
            expect(policy.primary.depth).toBeGreaterThanOrEqual(1);
        }
    });

    it('builds a go command that matches the budget it reports', () => {
        const policy = resolveLiveAnalysisPolicy({ ...base, tier: 'high' });
        expect(policy.primary.goCmd).toBe(`go depth ${policy.primary.depth} movetime ${policy.primary.moveTimeMs}`);
    });

    it('refuses a depth below one however odd the request', () => {
        const policy = resolveLiveAnalysisPolicy({ ...base, tier: 'mid', searchDepth: 0 });
        expect(policy.primary.depth).toBeGreaterThanOrEqual(1);
    });
});

describe('one sizing policy, read from the machine', () => {
    /** Engine sizing must not depend on window size. */
    it('does not shrink the engine because the window is short', () => {
        const desktop = { hardwareConcurrency: 18, deviceMemoryGB: 32, coarsePointer: false };
        const wide = detectDeviceTier({ ...desktop, viewportWidth: 1600, viewportHeight: 1000 });
        const short = detectDeviceTier({ ...desktop, viewportWidth: 1600, viewportHeight: 720 });

        expect(wide.tier).toBe('high');
        expect(short.tier, 'a short desktop window is the same machine').toBe('high');
        expect(resolveEngineBootConfig(short).threads).toBe(resolveEngineBootConfig(wide).threads);
    });

    it('does not read an unmeasured viewport as the weakest device there is', () => {
        // An off-screen or unlaid-out tab reports 0x0; that must fall back to a desktop-shaped default.
        const unmeasured = detectDeviceTier({
            viewportWidth: 0,
            viewportHeight: 0,
            hardwareConcurrency: 18,
            deviceMemoryGB: 32,
            coarsePointer: false,
        });

        expect(unmeasured.mobileLike).toBe(false);
        expect(unmeasured.tier).toBe('high');
        expect(resolveEngineBootConfig(unmeasured).threads).toBeGreaterThan(1);
    });
});

describe('the engine hash a device may be asked for', () => {
    it('offers a ladder that grows with the tier', () => {
        expect(hashChoicesForTier('low')).toEqual([16, 24, 48]);
        expect(hashChoicesForTier('mid')).toEqual([32, 64, 128, 256]);
        expect(hashChoicesForTier('high')).toEqual([64, 128, 256, 512]);
    });

    it('honours a size the tier offers', () => {
        const config = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { hashMB: 512 });
        expect(config.hashMB).toBe(512);
    });

    it('falls back to the tier default rather than to the nearest rung', () => {
        // A preference saved on another machine is not clamped into this tier.
        const desktop = detectDeviceTier(DESKTOP);
        const untouched = resolveEngineBootConfig(desktop).hashMB;
        expect(resolveEngineBootConfig(desktop, { hashMB: 4096 }).hashMB).toBe(untouched);
        expect(resolveEngineBootConfig(desktop, { hashMB: 100 }).hashMB).toBe(untouched);
        expect(resolveEngineBootConfig(desktop, { hashMB: Number.NaN }).hashMB).toBe(untouched);
        expect(resolveEngineBootConfig(desktop, { hashMB: undefined }).hashMB).toBe(untouched);
    });

    it('still backs off from whatever was in use when a boot has to be retried', () => {
        const safer = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { hashMB: 512, saferBoot: true });
        expect(safer.hashMB).toBe(256);
        expect(safer.threads).toBe(1);
    });

    it('never offers a phone a size a phone should not take', () => {
        for (const size of hashChoicesForTier('low')) expect(size).toBeLessThanOrEqual(48);
        // Lichess's ceilings: 64MB on Android and iPad, 32MB on iPhone.
        expect(hashChoicesForProfile(detectDeviceTier(PHONE))).toEqual([16, 32, 64]);
        expect(hashChoicesForProfile(detectDeviceTier(BUDGET_PHONE))).toEqual([16, 24, 48]);
        expect(hashChoicesForProfile(detectDeviceTier(IPHONE))).toEqual([16, 32]);
        expect(hashChoicesForProfile(detectDeviceTier(IPAD))).toEqual([16, 32, 64]);
        expect(resolveEngineBootConfig(detectDeviceTier(PHONE)).hashMB).toBe(64);
        expect(resolveEngineBootConfig(detectDeviceTier(IPHONE)).hashMB).toBe(32);
        expect(resolveEngineBootConfig(detectDeviceTier(IPAD)).hashMB).toBe(64);
    });

    it('ignores a desktop-sized hash asked of a phone', () => {
        // The thread and hash pickers may still offer the tier's ladder.
        const phone = detectDeviceTier(PHONE);
        expect(resolveEngineBootConfig(phone, { hashMB: 256 }).hashMB).toBe(64);
        expect(resolveEngineBootConfig(phone, { hashMB: 32 }).hashMB).toBe(32);
        expect(resolveEngineBootConfig(detectDeviceTier(IPHONE), { hashMB: 64 }).hashMB).toBe(32);
    });

    it('leaves a desktop its tier ladder', () => {
        expect(hashChoicesForProfile(detectDeviceTier(DESKTOP))).toEqual(hashChoicesForTier('high'));
        expect(hashChoicesForProfile(detectDeviceTier(MAC_SAFARI))).toEqual(hashChoicesForTier('mid'));
    });
});

describe('the second, deeper pass live analysis schedules', () => {
    /** `deepen` is extra engine work, so its mode and tier conditions are pinned. */
    const policy = (over: Partial<Parameters<typeof resolveLiveAnalysisPolicy>[0]>) =>
        resolveLiveAnalysisPolicy({ tier: 'high', mode: 'optimized', searchDepth: 99, detailEnabled: true, ...over });

    it('schedules one for a desktop asking for detail', () => {
        expect(policy({ tier: 'high' }).deepen).toMatchObject({ delayMs: 1000, depth: 26, moveTimeMs: 3200 });
        expect(policy({ tier: 'mid' }).deepen).toMatchObject({ delayMs: 1200, depth: 22, moveTimeMs: 2200 });
    });

    it('schedules none for a phone, whatever it asks for', () => {
        expect(policy({ tier: 'low' }).deepen).toBeNull();
    });

    it('schedules none unless the reader is looking at the detail', () => {
        expect(policy({ detailEnabled: false }).deepen).toBeNull();
        expect(policy({ tier: 'mid', detailEnabled: false }).deepen).toBeNull();
    });

    it('schedules none outside the optimized mode', () => {
        expect(policy({ mode: 'stable' }).deepen).toBeNull();
    });

    it('never deepens past the depth the reader chose', () => {
        expect(policy({ tier: 'high', searchDepth: 8 }).deepen).toMatchObject({ depth: 8 });
        expect(policy({ tier: 'mid', searchDepth: 8 }).deepen).toMatchObject({ depth: 8 });
    });
});

describe('a deep dive on one position', () => {
    it('gives every tier far more time than live analysis has', () => {
        for (const tier of ['low', 'mid', 'high'] as const) {
            const deep = resolveDeepDiveBudget(tier);
            const live = resolveLiveAnalysisPolicy({ tier, mode: 'optimized', searchDepth: 99, detailEnabled: true });
            expect(deep.moveTimeMs).toBeGreaterThan(live.primary.moveTimeMs * 5);
            expect(deep.depth).toBeGreaterThan(live.primary.depth);
        }
    });

    it('is bounded, so it settles without anyone having to stop it', () => {
        // `go infinite` returns no bestmove until stopped, and paths here wait on bestmove.
        for (const tier of ['low', 'mid', 'high'] as const) {
            const deep = resolveDeepDiveBudget(tier);
            expect(deep.goCmd).toMatch(/^go depth \d+ movetime \d+$/);
            expect(deep.goCmd).not.toContain('infinite');
            expect(deep.moveTimeMs).toBeLessThanOrEqual(30_000);
        }
    });

    it('scales with the tier', () => {
        expect(resolveDeepDiveBudget('high').moveTimeMs).toBeGreaterThan(resolveDeepDiveBudget('mid').moveTimeMs);
        expect(resolveDeepDiveBudget('mid').moveTimeMs).toBeGreaterThan(resolveDeepDiveBudget('low').moveTimeMs);
    });
});

describe('the engine threads a machine may be asked for', () => {
    it('offers a ladder that stops at what the tier already chose', () => {
        // The ceiling is the shipped core's thread pool, so overriding can only go down.
        const desktop = detectDeviceTier(DESKTOP);
        const ceiling = resolveEngineBootConfig(desktop).threads;
        const choices = threadChoicesForProfile(desktop);
        expect(choices[choices.length - 1]).toBe(ceiling);
        expect(Math.max(...choices)).toBeLessThanOrEqual(MAX_ENGINE_THREADS);
    });

    it('always offers one, which is the answer to "stop the fans"', () => {
        for (const device of [DESKTOP, LAPTOP, PHONE]) {
            expect(threadChoicesForProfile(detectDeviceTier(device))).toContain(1);
        }
    });

    it('honours a count the machine offers', () => {
        const config = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { threads: 2 });
        expect(config.threads).toBe(2);
    });

    it('honours the two counts at the ends of the range', () => {
        // One thread is the "stop the fans" answer. The ceiling check cannot be tested:
        // a count equal to the default assigns the value it already had.
        const desktop = detectDeviceTier(DESKTOP);
        const ceiling = resolveEngineBootConfig(desktop).threads;
        expect(ceiling).toBeGreaterThan(1);
        expect(resolveEngineBootConfig(desktop, { threads: 1 }).threads).toBe(1);
        expect(resolveEngineBootConfig(desktop, { threads: ceiling }).threads).toBe(ceiling);
    });

    it('ignores a count above what the machine was going to take', () => {
        const desktop = detectDeviceTier(DESKTOP);
        const untouched = resolveEngineBootConfig(desktop).threads;
        expect(resolveEngineBootConfig(desktop, { threads: 64 }).threads).toBe(untouched);
        expect(resolveEngineBootConfig(desktop, { threads: 0 }).threads).toBe(untouched);
        expect(resolveEngineBootConfig(desktop, { threads: Number.NaN }).threads).toBe(untouched);
    });

    it('offers a budget phone nothing to choose between', () => {
        // The low tier is single-threaded, so there is no ladder to show.
        expect(threadChoicesForProfile(detectDeviceTier(BUDGET_PHONE))).toEqual([1]);
        expect(threadChoicesForProfile(detectDeviceTier(PHONE))).toEqual([1, 2]);
    });

    it('gives a four-core desktop two threads, and a four-core phone one', () => {
        const quad = detectDeviceTier({ ...LAPTOP, hardwareConcurrency: 4, deviceMemoryGB: 8 });
        expect(quad.tier).toBe('low');
        const config = resolveEngineBootConfig(quad);
        expect(config.threads).toBe(QUAD_CORE_DESKTOP_THREADS);
        expect(isThreadedVariant(config.variant)).toBe(true);
        expect(threadChoicesForProfile(quad)).toEqual([1, 2]);
        // Browsers that do not report memory read as 0, which is not "low".
        expect(resolveEngineBootConfig(detectDeviceTier({ ...LAPTOP, hardwareConcurrency: 4, deviceMemoryGB: 0 })).threads).toBe(2);
        expect(resolveEngineBootConfig(detectDeviceTier({ ...PHONE, hardwareConcurrency: 4, deviceMemoryGB: 8 })).threads).toBe(1);
        expect(resolveEngineBootConfig(detectDeviceTier({ ...LAPTOP, hardwareConcurrency: 4, deviceMemoryGB: 4 })).threads).toBe(1);
        expect(resolveEngineBootConfig(detectDeviceTier({ ...LAPTOP, hardwareConcurrency: 2 })).threads).toBe(1);
        expect(resolveEngineBootConfig(quad, { allowThreads: false }).threads).toBe(1);
    });

    it('still drops to one thread on a safer boot', () => {
        expect(resolveEngineBootConfig(detectDeviceTier(DESKTOP), { threads: 4, saferBoot: true }).threads).toBe(1);
    });
});

/** Without isolation (e.g. GitHub Pages) the config must say one thread, not the threaded default. */
describe('a page that is not cross-origin isolated', () => {
    it('runs the single-threaded core whatever the machine is', () => {
        for (const device of [DESKTOP, LAPTOP, PHONE]) {
            const config = resolveEngineBootConfig(detectDeviceTier(device), { allowThreads: false });
            expect(isThreadedVariant(config.variant), JSON.stringify(device)).toBe(false);
            expect(config.threads, JSON.stringify(device)).toBe(1);
        }
    });

    it('keeps SIMD, which does not need isolation', () => {
        const config = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { allowThreads: false });
        expect(config.variant).toBe('single-simd');
    });

    it('still honours an explicit request for a smaller hash', () => {
        // Hash is a memory choice and has nothing to do with threads.
        const config = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { allowThreads: false, hashMB: 64 });
        expect(config.hashMB).toBe(64);
    });

    it('offers no thread ladder, because every rung would be one', () => {
        expect(threadChoicesForProfile(detectDeviceTier(DESKTOP), false)).toEqual([1]);
        expect(threadChoicesForProfile(detectDeviceTier(LAPTOP), false)).toEqual([1]);
    });

    it('leaves the isolated case exactly as it was', () => {
        const isolated = resolveEngineBootConfig(detectDeviceTier(DESKTOP), { allowThreads: true });
        expect(isolated).toEqual(resolveEngineBootConfig(detectDeviceTier(DESKTOP)));
        expect(isThreadedVariant(isolated.variant)).toBe(true);
        expect(isolated.threads).toBeGreaterThan(1);
    });
});

/**
 * The engine is sized from the screen, not the window: a narrowed window or open devtools
 * must not reboot it single-threaded. The default search depth reads the same call.
 */
describe('detectDeviceScreen', () => {
    const withWindow = <T,>(stub: Record<string, unknown>, run: () => T): T => {
        const globals = globalThis as unknown as Record<string, unknown>;
        const had = 'window' in globals;
        const previous = globals.window;
        globals.window = stub;
        try {
            return run();
        } finally {
            if (had) globals.window = previous;
            else delete globals.window;
        }
    };

    it('reads the screen, so a narrow window does not downgrade the machine', () => {
        const size = withWindow(
            { screen: { width: 1920, height: 1080 }, innerWidth: 390, innerHeight: 500 },
            () => detectDeviceScreen(),
        );
        expect(size).toEqual({ width: 1920, height: 1080 });
        expect(detectDeviceTier({ viewportWidth: size.width, viewportHeight: size.height, hardwareConcurrency: 16, deviceMemoryGB: 8 }).mobileLike).toBe(false);
    });

    it('falls back to the window when the screen reports nothing', () => {
        // `screen.width` is 0 in some embedded contexts.
        expect(withWindow({ screen: { width: 0, height: 0 }, innerWidth: 1440, innerHeight: 900 }, () => detectDeviceScreen()))
            .toEqual({ width: 1440, height: 900 });
    });

    it('assumes a desktop when there is no window at all', () => {
        expect(detectDeviceScreen()).toEqual({ width: 1280, height: 800 });
    });
});

describe('Apple WebKit', () => {
    const userAgents = {
        iPhoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
        iPhoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1',
        iPhoneFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15',
        iPadAsMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15',
        macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
        androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
        samsungInternet: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
        desktopFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
        headlessChromium: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36',
    };

    it('is every iOS browser and Safari, and nothing built on Chromium or Gecko', () => {
        for (const name of ['iPhoneSafari', 'iPhoneChrome', 'iPhoneFirefox', 'iPadAsMac'] as const) {
            expect(APPLE_WEBKIT_USER_AGENT.test(userAgents[name]), name).toBe(true);
        }
        for (const name of ['macChrome', 'androidChrome', 'samsungInternet', 'desktopFirefox', 'headlessChromium'] as const) {
            expect(APPLE_WEBKIT_USER_AGENT.test(userAgents[name]), name).toBe(false);
        }
    });

    it('runs the single-threaded core even when the page could hold threads', () => {
        for (const device of [IPHONE, IPAD, MAC_SAFARI]) {
            const config = resolveEngineBootConfig(detectDeviceTier(device), { allowThreads: true });
            expect(isThreadedVariant(config.variant), JSON.stringify(device)).toBe(false);
            expect(config.threads, JSON.stringify(device)).toBe(1);
            expect(config.variant).toBe('single-simd');
            expect(threadChoicesForProfile(detectDeviceTier(device))).toEqual([1]);
        }
    });

    it('changes nothing for the same hardware in another browser', () => {
        const chromeOnMac = detectDeviceTier({ ...MAC_SAFARI, appleWebKit: false });
        expect(isThreadedVariant(resolveEngineBootConfig(chromeOnMac).variant)).toBe(true);
        expect(detectDeviceTier(MAC_SAFARI).tier).toBe(chromeOnMac.tier);
        expect(detectDeviceTier(MAC_SAFARI).signature).not.toBe(chromeOnMac.signature);
    });
});

describe('the review budget', () => {
    it('is the same on every device, so a game gets the same grades anywhere', () => {
        const policies = [BUDGET_PHONE, LAPTOP, DESKTOP].map((input) => resolveReviewPolicy(detectDeviceTier(input)));
        expect(new Set(policies.map((review) => review.tier)).size).toBe(3);
        for (const review of policies) {
            expect(review.base).toEqual(policies[0].base);
            expect(review.alternative).toEqual(policies[0].alternative);
            expect(review.signature).toBe(policies[0].signature);
            expect(review.threads).toBe(REVIEW_THREADS);
            expect(review.hashMB).toBe(REVIEW_HASH_MB);
        }
    });

    it('searches to a fixed depth, with time only as a safety cap', () => {
        const review = resolveReviewPolicy({ tier: 'low' });
        expect(review.base.depth).toBe(REVIEW_SEARCH_DEPTH);
        expect(review.base.goCmd).toBe(`go depth ${REVIEW_SEARCH_DEPTH} movetime ${REVIEW_SAFETY_CAP_MS}`);
        expect(review.alternative.goCmd).toBe(`go depth ${REVIEW_ALTERNATIVE_DEPTH} movetime ${REVIEW_SAFETY_CAP_MS}`);
        expect(REVIEW_ALTERNATIVE_DEPTH).toBeLessThanOrEqual(REVIEW_SEARCH_DEPTH);
        expect(REVIEW_THREADS).toBe(1);
    });
});
