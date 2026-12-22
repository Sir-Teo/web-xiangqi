export type DeviceTier = 'low' | 'mid' | 'high';
export type AnalysisMode = 'stable' | 'optimized';
/**
 * The relaxed-SIMD variants are never requested by the profile: the engine wrapper upgrades a
 * `-simd` request to them when `WebAssembly.validate` accepts relaxed SIMD, and reports them back.
 */
export type EngineRuntimeVariant =
    | 'auto'
    | 'threaded'
    | 'single'
    | 'threaded-simd'
    | 'single-simd'
    | 'threaded-relaxed-simd'
    | 'single-relaxed-simd';

export interface DeviceProfileInput {
    viewportWidth?: number;
    viewportHeight?: number;
    hardwareConcurrency?: number;
    deviceMemoryGB?: number;
    coarsePointer?: boolean;
    appleWebKit?: boolean;
}

export interface DeviceProfile {
    tier: DeviceTier;
    mobileLike: boolean;
    hardwareConcurrency: number;
    deviceMemoryGB: number;
    viewportWidth: number;
    viewportHeight: number;
    coarsePointer: boolean;
    /** Safari, or any browser on iPhone and iPad: see {@link APPLE_WEBKIT_USER_AGENT}. */
    appleWebKit: boolean;
    signature: string;
}

export interface EngineBootConfig {
    tier: DeviceTier;
    mobileLike: boolean;
    variant: EngineRuntimeVariant;
    threads: number;
    hashMB: number;
    allowSIMD: boolean;
    saferBoot: boolean;
    signature: string;
}

export interface SearchBudget {
    depth: number;
    moveTimeMs: number;
    goCmd: string;
}

export interface LiveAnalysisPolicy {
    tier: DeviceTier;
    mode: AnalysisMode;
    detailEnabled: boolean;
    debounceMs: number;
    primary: SearchBudget;
    deepen: (SearchBudget & { delayMs: number }) | null;
    signature: string;
}

export interface ReviewPolicy {
    /** The device the review runs on; the budget is the same on every tier. */
    tier: DeviceTier;
    /** A fixed depth; `moveTimeMs` is only the safety cap. */
    base: SearchBudget;
    /** The search without the move played, which only has to show a much worse second choice. */
    alternative: SearchBudget;
    threads: number;
    hashMB: number;
    signature: string;
}

function hasLowMemory(deviceMemoryGB: number, maxGB: number) {
    return deviceMemoryGB > 0 && deviceMemoryGB <= maxGB;
}

function finiteNumber(value: unknown, fallback: number) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function buildGoCmd(depth: number, moveTimeMs: number) {
    return `go depth ${depth} movetime ${moveTimeMs}`;
}

function resolveSingleVariant(allowSIMD: boolean): EngineRuntimeVariant {
    return allowSIMD ? 'single-simd' : 'single';
}

function resolveThreadedVariant(allowSIMD: boolean): EngineRuntimeVariant {
    return allowSIMD ? 'threaded-simd' : 'threaded';
}

/** Cores kept back for the page, the compositor and everything else running. */
const CORES_RESERVED_FOR_THE_REST_OF_THE_MACHINE = 2;

/**
 * Hard thread ceiling, mirroring `WASM_PTHREAD_POOL_SIZE` in `scripts/build-pikafish.sh`.
 * Asking for more threads than the pool holds blocks in `pthread_create` and the engine
 * never answers `readyok`, so raise both together.
 */
export const ENGINE_PTHREAD_POOL_SIZE = 12;

/**
 * Pool slots never asked for: Pikafish needs spare threads of its own, and exhausting
 * the pool hangs silently rather than erroring.
 */
export const ENGINE_THREAD_HEADROOM = 4;

/** The most threads any device may ask the shipped core for. */
export const MAX_ENGINE_THREADS = ENGINE_PTHREAD_POOL_SIZE - ENGINE_THREAD_HEADROOM;

export const MID_TIER_MAX_THREADS = 6;
export const HIGH_TIER_MAX_THREADS = 8;

/**
 * Threads for a machine with this many cores. Clamped to `MAX_ENGINE_THREADS` here so no
 * caller can ask past the build's pool.
 */
export function threadsForCores(hardwareConcurrency: number, min: number, max: number): number {
    const cores = Math.max(1, Math.trunc(finiteNumber(hardwareConcurrency, 1)));
    const usable = cores - CORES_RESERVED_FOR_THE_REST_OF_THE_MACHINE;
    const wanted = Math.max(min, Math.min(max, usable));
    return Math.max(1, Math.min(MAX_ENGINE_THREADS, wanted));
}

/**
 * Safari's engine, which every browser on iPhone and iPad uses too. By user agent: Safari
 * and every iOS browser say AppleWebKit and never Chrome/ or Chromium/; Chromium browsers
 * and Android WebViews say Chrome/; Firefox says neither. An iPad reports itself as a Mac,
 * so this is a test for the engine, not for "mobile".
 */
export const APPLE_WEBKIT_USER_AGENT = /^(?!.*Chrom(?:e|ium)\/).*AppleWebKit\//;

/** Threads for a phone that gets the threaded core: two, or three with eight cores. */
export const HANDHELD_MAX_THREADS = 3;

/**
 * Which tier a phone is. The desktop rule reads core count and memory, and phones report
 * neither usefully: Safari clamps `hardwareConcurrency` and has no `deviceMemory`, and
 * Chrome buckets `deviceMemory` so that most phones read 4 or less. So a phone is `mid`
 * unless it says it is weak (four cores or fewer, or 2GB or less), and never `high`:
 * sustained load on a phone is a battery and heat cost the desktop budgets ignore.
 */
function handheldTier(hardwareConcurrency: number, deviceMemoryGB: number, appleWebKit: boolean): DeviceTier {
    if (appleWebKit) return 'mid';
    return hardwareConcurrency <= 4 || hasLowMemory(deviceMemoryGB, 2) ? 'low' : 'mid';
}

export function detectDeviceTier(input: DeviceProfileInput = {}): DeviceProfile {
    const viewportWidth = Math.max(0, Math.trunc(finiteNumber(input.viewportWidth, 1280)));
    const viewportHeight = Math.max(0, Math.trunc(finiteNumber(input.viewportHeight, 800)));
    const minViewport = Math.min(viewportWidth || 1280, viewportHeight || 800);
    const hardwareConcurrency = Math.max(1, Math.trunc(finiteNumber(input.hardwareConcurrency, 4)));
    const deviceMemoryGB = Math.max(0, finiteNumber(input.deviceMemoryGB, 0));
    const coarsePointer = Boolean(input.coarsePointer);
    const appleWebKit = Boolean(input.appleWebKit);
    // Touch and screen size describe interaction, not CPU; require both for the handheld policy.
    const mobileLike = coarsePointer && minViewport < 700;

    let tier: DeviceTier;
    if (mobileLike) {
        tier = handheldTier(hardwareConcurrency, deviceMemoryGB, appleWebKit);
    } else if (hardwareConcurrency <= 4 || hasLowMemory(deviceMemoryGB, 4)) {
        tier = 'low';
    } else if (hardwareConcurrency <= 8) {
        // No memory clause: browsers disagree on navigator.deviceMemory's upper clamp,
        // so it would tier the same machine differently per browser.
        tier = 'mid';
    } else {
        tier = 'high';
    }

    return {
        tier,
        mobileLike,
        hardwareConcurrency,
        deviceMemoryGB,
        viewportWidth,
        viewportHeight,
        coarsePointer,
        appleWebKit,
        signature: `${tier}:${mobileLike ? 'mobile' : 'desktop'}:${hardwareConcurrency}:${deviceMemoryGB || 'na'}${appleWebKit ? ':webkit' : ''}`,
    };
}

/**
 * The hash sizes a tier may be asked for, smallest first. Ceilings leave room under the
 * core's 1GB `MAXIMUM_MEMORY` for the engine, its threads and NNUE.
 */
const HASH_CHOICES_BY_TIER: Record<DeviceTier, readonly number[]> = {
    low: [16, 24, 48],
    mid: [32, 64, 128, 256],
    high: [64, 128, 256, 512],
};

export function hashChoicesForTier(tier: DeviceTier): readonly number[] {
    return HASH_CHOICES_BY_TIER[tier];
}

const HANDHELD_HASH_CHOICES: readonly number[] = [16, 32, 64];

/**
 * The most hash a touch device may hold, or null for no limit beyond its tier. Lichess's
 * numbers: budget Android phones crash at 128MB, and iOS reclaims a tab's memory sooner
 * than Android does, iPads (which report themselves as Macs) a little later than iPhones.
 */
function handheldHashCeilingMB(profile: DeviceProfile): number | null {
    if (profile.appleWebKit && profile.coarsePointer) return profile.mobileLike ? 32 : 64;
    return profile.mobileLike ? 64 : null;
}

/** The hash sizes this device may be asked for, smallest first: its tier's, under its ceiling. */
export function hashChoicesForProfile(profile: DeviceProfile): readonly number[] {
    const ceiling = handheldHashCeilingMB(profile);
    if (ceiling === null) return HASH_CHOICES_BY_TIER[profile.tier];
    const ladder = profile.tier === 'low' ? HASH_CHOICES_BY_TIER.low : HANDHELD_HASH_CHOICES;
    return ladder.filter((size) => size <= ceiling);
}

/**
 * An asked-for hash size, held inside what the device allows. Off-ladder values (e.g. a
 * preference stored on another machine) fall back to the default, not the nearest rung.
 */
export function resolveHashMB(profile: DeviceProfile, requested: unknown, fallback: number): number {
    const wanted = Math.trunc(finiteNumber(requested, Number.NaN));
    return hashChoicesForProfile(profile).includes(wanted) ? wanted : fallback;
}

/**
 * The thread counts a machine may be asked for, smallest first: never above the tier's
 * own choice, and always including 1.
 */
export function threadChoicesForProfile(profile: DeviceProfile, allowThreads = true): readonly number[] {
    const ceiling = resolveEngineBootConfig(profile, { allowThreads }).threads;
    const rungs = [1, 2, 3, 4, 6, 8].filter((count) => count <= ceiling);
    if (!rungs.includes(ceiling)) rungs.push(ceiling);
    return rungs;
}

/** Whether a resolved variant is one that can hold more than one thread. */
export function isThreadedVariant(variant: EngineRuntimeVariant): boolean {
    return variant.startsWith('threaded');
}

/**
 * Apple WebKit gets the single-threaded core, threaded or not. The threaded build has
 * crashed in it (stockfish.js #93 on iOS, Safari 26.2 in lichess #18894), iOS shared memory
 * has failed with a 2GB maximum (WebKit bug 255103), and the core prewarms 12 workers, which
 * iOS counts against the tab. In WebKitGTK 2.52.6 the threaded SIMD core crashed the page in
 * most runs, and the threaded scalar one is slower than one SIMD thread (docs/engine-build.md,
 * WebKit). So this stays until repeated runs on Apple hardware say otherwise.
 */
export const APPLE_WEBKIT_RUNS_THREADS = false;

/** Threads for a three- or four-core machine that is not a phone. */
export const QUAD_CORE_DESKTOP_THREADS = 2;

function quadCoreDesktop(profile: DeviceProfile): boolean {
    return !profile.mobileLike
        && profile.hardwareConcurrency >= 3
        && profile.hardwareConcurrency <= 4
        && !hasLowMemory(profile.deviceMemoryGB, 4);
}

export function resolveEngineBootConfig(
    profile: DeviceProfile,
    options: { allowSIMD?: boolean; allowThreads?: boolean; saferBoot?: boolean; hashMB?: number; threads?: number } = {}
): EngineBootConfig {
    const allowSIMD = options.allowSIMD !== false;
    const allowThreads = options.allowThreads !== false;

    let variant: EngineRuntimeVariant;
    let threads: number;
    let hashMB: number;

    if (profile.tier === 'low' && quadCoreDesktop(profile)) {
        // A four-core desktop is low tier by core count, but two threads still leave two
        // cores free; phones and low-memory devices keep the single core.
        variant = resolveThreadedVariant(allowSIMD);
        threads = QUAD_CORE_DESKTOP_THREADS;
        hashMB = 24;
    } else if (profile.tier === 'low') {
        variant = resolveSingleVariant(allowSIMD);
        threads = 1;
        hashMB = hasLowMemory(profile.deviceMemoryGB, 4) ? 16 : 24;
    } else if (profile.tier === 'mid') {
        variant = resolveThreadedVariant(allowSIMD);
        threads = threadsForCores(profile.hardwareConcurrency, 2, MID_TIER_MAX_THREADS);
        hashMB = 128;
    } else {
        variant = resolveThreadedVariant(allowSIMD);
        threads = threadsForCores(profile.hardwareConcurrency, 4, HIGH_TIER_MAX_THREADS);
        // Sized so a 30s deep search does not fill the table; two rungs below the top.
        hashMB = 256;
    }

    // Keep sustained phone load modest: a capable phone gets two or three threads, like Lichess.
    if (profile.mobileLike && profile.tier !== 'low') {
        variant = resolveThreadedVariant(allowSIMD);
        threads = profile.hardwareConcurrency >= 8 ? HANDHELD_MAX_THREADS : 2;
    }
    const hashCeiling = handheldHashCeilingMB(profile);
    if (hashCeiling !== null && profile.tier !== 'low') hashMB = hashCeiling;

    // Applied before the safer boot halves it, so a crash retry backs off from what was in use.
    hashMB = resolveHashMB(profile, options.hashMB, hashMB);
    // Checked against the tier's own number: threadChoicesForProfile derives from it and would recurse.
    const wantedThreads = Math.trunc(finiteNumber(options.threads, Number.NaN));
    if (Number.isFinite(wantedThreads) && wantedThreads >= 1 && wantedThreads <= threads) {
        threads = wantedThreads;
    }

    // Without cross-origin isolation the threaded core cannot load; resolve it here so the
    // dashboard and thread picker, which read this config, agree with the wrapper.
    if (!allowThreads || (profile.appleWebKit && !APPLE_WEBKIT_RUNS_THREADS)) {
        variant = resolveSingleVariant(allowSIMD);
        threads = 1;
    }

    if (options.saferBoot) {
        variant = resolveSingleVariant(allowSIMD);
        threads = 1;
        hashMB = Math.max(16, Math.floor(hashMB / 2));
    }

    return {
        tier: profile.tier,
        mobileLike: profile.mobileLike,
        variant,
        threads,
        hashMB,
        allowSIMD,
        saferBoot: Boolean(options.saferBoot),
        signature: `${profile.signature}:${variant}:${threads}:${hashMB}:${options.saferBoot ? 'safe' : 'normal'}`,
    };
}

export function resolveLiveAnalysisPolicy(input: {
    tier: DeviceTier;
    mode: AnalysisMode;
    searchDepth: number;
    detailEnabled: boolean;
}): LiveAnalysisPolicy {
    const normalizedDepth = Math.max(1, Math.trunc(input.searchDepth));
    const debounceMs = input.tier === 'low' ? 300 : 150;

    // Depth is a ceiling; `moveTimeMs` is the budget and should be what binds, since time
    // adapts to the position and machine where depth does not.
    const primaryByTier = {
        stable: {
            low: { depth: Math.min(12, normalizedDepth), moveTimeMs: 700 },
            mid: { depth: Math.min(16, normalizedDepth), moveTimeMs: 1000 },
            high: { depth: Math.min(18, normalizedDepth), moveTimeMs: 1200 },
        },
        optimized: {
            low: { depth: Math.min(14, normalizedDepth), moveTimeMs: 900 },
            mid: { depth: Math.min(18, normalizedDepth), moveTimeMs: 1400 },
            high: { depth: Math.min(22, normalizedDepth), moveTimeMs: 1800 },
        },
    } as const;

    const primaryBudget = primaryByTier[input.mode][input.tier];
    const primary: SearchBudget = {
        ...primaryBudget,
        goCmd: buildGoCmd(primaryBudget.depth, primaryBudget.moveTimeMs),
    };

    let deepen: LiveAnalysisPolicy['deepen'] = null;
    if (input.mode === 'optimized' && input.detailEnabled) {
        if (input.tier === 'mid') {
            const depth = Math.min(22, normalizedDepth);
            deepen = { delayMs: 1200, depth, moveTimeMs: 2200, goCmd: buildGoCmd(depth, 2200) };
        } else if (input.tier === 'high') {
            const depth = Math.min(26, normalizedDepth);
            deepen = { delayMs: 1000, depth, moveTimeMs: 3200, goCmd: buildGoCmd(depth, 3200) };
        }
    }

    return {
        tier: input.tier,
        mode: input.mode,
        detailEnabled: input.detailEnabled,
        debounceMs,
        primary,
        deepen,
        signature: `${input.mode}:${input.tier}:${input.detailEnabled ? 'detail' : 'compact'}:${primary.depth}:${primary.moveTimeMs}:${deepen ? `${deepen.depth}:${deepen.moveTimeMs}` : 'nodeepen'}`,
    };
}

/**
 * The user-requested deep search on one position. Bounded rather than `go infinite`, so
 * it ends with a `bestmove` on its own; time is the budget, depth a ceiling.
 */
export function resolveDeepDiveBudget(tier: DeviceTier): SearchBudget {
    const byTier = {
        low: { depth: 24, moveTimeMs: 10_000 },
        mid: { depth: 30, moveTimeMs: 20_000 },
        high: { depth: 36, moveTimeMs: 30_000 },
    } as const;
    const budget = byTier[tier];
    return { ...budget, goCmd: buildGoCmd(budget.depth, budget.moveTimeMs) };
}

/**
 * Review searches run one way on every device, so a game gets the same grades anywhere
 * (docs/grading.md): one thread, a fixed table cleared before each position, a fixed depth.
 * The time cap is a safety stop for a position that never reaches the depth; when it
 * fires the review reports it, because that reading then depends on the machine.
 */
export const REVIEW_SEARCH_DEPTH = 14;
export const REVIEW_ALTERNATIVE_DEPTH = 12;
export const REVIEW_THREADS = 1;
export const REVIEW_HASH_MB = 16;
export const REVIEW_SAFETY_CAP_MS = 20_000;

export function resolveReviewPolicy(profile: Pick<DeviceProfile, 'tier'>): ReviewPolicy {
    const base: SearchBudget = {
        depth: REVIEW_SEARCH_DEPTH,
        moveTimeMs: REVIEW_SAFETY_CAP_MS,
        goCmd: buildGoCmd(REVIEW_SEARCH_DEPTH, REVIEW_SAFETY_CAP_MS),
    };
    const alternative: SearchBudget = {
        depth: REVIEW_ALTERNATIVE_DEPTH,
        moveTimeMs: REVIEW_SAFETY_CAP_MS,
        goCmd: buildGoCmd(REVIEW_ALTERNATIVE_DEPTH, REVIEW_SAFETY_CAP_MS),
    };
    return {
        tier: profile.tier,
        base,
        alternative,
        threads: REVIEW_THREADS,
        hashMB: REVIEW_HASH_MB,
        signature: `review:${base.depth}:${alternative.depth}:${base.moveTimeMs}:${REVIEW_THREADS}:${REVIEW_HASH_MB}`,
    };
}

/**
 * Size the engine from the device, not the window: a short window or open devtools must
 * not reboot the engine single-threaded. min() of `screen`'s sides ignores orientation.
 */
export function detectCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
}

export function detectDeviceScreen(): { width: number; height: number } {
    if (typeof window === 'undefined' || typeof window.screen === 'undefined') {
        return { width: 1280, height: 800 };
    }
    return {
        width: Number(window.screen.width) || window.innerWidth,
        height: Number(window.screen.height) || window.innerHeight,
    };
}

export function detectSimdSupport(): boolean {
    try {
        return WebAssembly.validate(new Uint8Array([
            0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0,
            10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
        ]));
    } catch {
        return false;
    }
}

/**
 * Whether this page may run the threaded core. Needs cross-origin isolation (COOP/COEP),
 * which GitHub Pages cannot set, so the deployed app is single-threaded. Mirrors the
 * wrapper's `wasmThreadsSupported`: a shared `WebAssembly.Memory` must actually construct.
 */
export function detectThreadSupport(): boolean {
    try {
        if (typeof SharedArrayBuffer !== 'function') return false;
        if (typeof Atomics !== 'object') return false;
        const memory = new WebAssembly.Memory({ shared: true, initial: 8, maximum: 16 } as WebAssembly.MemoryDescriptor);
        return memory.buffer instanceof SharedArrayBuffer;
    } catch {
        return false;
    }
}

/** The device profile this machine gets, read from the device itself. */
export function detectDeviceProfile(): DeviceProfile {
    const screenSize = detectDeviceScreen();
    const nav = typeof navigator === 'undefined' ? undefined : navigator;
    return detectDeviceTier({
        viewportWidth: screenSize.width,
        viewportHeight: screenSize.height,
        hardwareConcurrency: nav ? Number(nav.hardwareConcurrency) : undefined,
        deviceMemoryGB: nav ? Number((nav as Navigator & { deviceMemory?: number }).deviceMemory ?? 0) : undefined,
        coarsePointer: detectCoarsePointer(),
        appleWebKit: nav ? APPLE_WEBKIT_USER_AGENT.test(String(nav.userAgent ?? '')) : false,
    });
}

/** The boot config for this machine, for callers not handed one. */
export function detectEngineBootConfig(options: { saferBoot?: boolean } = {}): EngineBootConfig {
    return resolveEngineBootConfig(detectDeviceProfile(), {
        allowSIMD: detectSimdSupport(),
        saferBoot: options.saferBoot,
    });
}
