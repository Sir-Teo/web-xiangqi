import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCoarsePointer, detectDeviceScreen, detectSimdSupport, detectThreadSupport } from './analysisProfile';

/** Probes stubbed via globals; a coarse pointer is one of the signals that sends a device to the low tier. */
afterEach(() => { vi.unstubAllGlobals(); });

const withWindow = (window: unknown) => vi.stubGlobal('window', window);

describe('detecting a coarse pointer', () => {
    it('asks for the pointer media feature by name', () => {
        const queries: string[] = [];
        withWindow({ matchMedia: (query: string) => { queries.push(query); return { matches: true }; } });
        expect(detectCoarsePointer()).toBe(true);
        expect(queries).toEqual(['(pointer: coarse)']);
    });

    it('reports a fine pointer as not coarse', () => {
        withWindow({ matchMedia: () => ({ matches: false }) });
        expect(detectCoarsePointer()).toBe(false);
    });

    it('answers no rather than throwing where matchMedia is missing', () => {
        withWindow({});
        expect(detectCoarsePointer()).toBe(false);
        withWindow(undefined);
        expect(detectCoarsePointer()).toBe(false);
    });
});

describe('measuring the device screen', () => {
    it('reads the screen rather than the viewport', () => {
        // A half-width window on a large monitor is still a large device; an off-screen
        // tab reports a zero viewport.
        withWindow({ screen: { width: 2560, height: 1440 }, innerWidth: 640, innerHeight: 400 });
        expect(detectDeviceScreen()).toEqual({ width: 2560, height: 1440 });
    });

    it('falls back to the viewport when the screen reports nothing usable', () => {
        withWindow({ screen: { width: 0, height: 0 }, innerWidth: 390, innerHeight: 844 });
        expect(detectDeviceScreen()).toEqual({ width: 390, height: 844 });
    });

    it('assumes a desktop where there is no window at all', () => {
        withWindow(undefined);
        expect(detectDeviceScreen()).toEqual({ width: 1280, height: 800 });
    });
});

/**
 * `detectThreadSupport` checks that a shared `WebAssembly.Memory` actually constructs
 * rather than reading `crossOriginIsolated`: a non-isolated page can expose
 * `SharedArrayBuffer` yet hand back a non-shared buffer.
 */
describe('detecting engine capabilities', () => {
    const sharedMemory = { buffer: new SharedArrayBuffer(8) };

    it('reports threads when a shared memory really constructs', () => {
        vi.stubGlobal('WebAssembly', { Memory: function () { return sharedMemory; } });
        expect(detectThreadSupport()).toBe(true);
    });

    it('refuses threads when the buffer comes back unshared', () => {
        // Not isolated: the constructor returns an ordinary ArrayBuffer; treating this as
        // threaded would hang the engine.
        vi.stubGlobal('WebAssembly', { Memory: function () { return { buffer: new ArrayBuffer(8) }; } });
        expect(detectThreadSupport()).toBe(false);
    });

    it('refuses threads when the constructor throws', () => {
        vi.stubGlobal('WebAssembly', { Memory: function () { throw new Error('shared memory not allowed'); } });
        expect(detectThreadSupport()).toBe(false);
    });

    it.each(['SharedArrayBuffer', 'Atomics'])('refuses threads without %s', (missing) => {
        vi.stubGlobal('WebAssembly', { Memory: function () { return sharedMemory; } });
        vi.stubGlobal(missing, undefined);
        expect(detectThreadSupport()).toBe(false);
    });

    it('reports SIMD where the runtime validates the probe module', () => {
        expect(detectSimdSupport()).toBe(true);
    });

    it('refuses SIMD where it does not, and where validate throws', () => {
        vi.stubGlobal('WebAssembly', { validate: () => false });
        expect(detectSimdSupport()).toBe(false);
        vi.stubGlobal('WebAssembly', { validate: () => { throw new Error('no'); } });
        expect(detectSimdSupport()).toBe(false);
    });
});
