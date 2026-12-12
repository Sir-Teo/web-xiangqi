import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLaunchLanguage, launchLocale } from './launchLanguage';
import { readStoredPreferences, writeStoredPreferences } from './preferences';

let map: Map<string, string>;

beforeEach(() => {
    map = new Map();
    const localStorage = {
        getItem: (key: string) => map.get(key) ?? null,
        setItem: (key: string, value: string) => { map.set(key, value); },
        removeItem: (key: string) => { map.delete(key); },
    };
    vi.stubGlobal('window', { localStorage });
    vi.stubGlobal('localStorage', localStorage);
});
afterEach(() => { vi.unstubAllGlobals(); });

function addressBar(href: string) {
    const history = { state: { kept: true }, replaceState: vi.fn() };
    return { location: { href }, history };
}

describe('launchLocale', () => {
    it('reads the languages the app speaks, by script or by region', () => {
        expect(launchLocale('zh-Hans')).toBe('zh-Hans');
        expect(launchLocale('zh-hant')).toBe('zh-Hant');
        expect(launchLocale('zh')).toBe('zh-Hans');
        expect(launchLocale('zh-CN')).toBe('zh-Hans');
        expect(launchLocale('zh-TW')).toBe('zh-Hant');
        expect(launchLocale('zh-HK')).toBe('zh-Hant');
        expect(launchLocale('vi')).toBe('vi');
        expect(launchLocale('vi-VN')).toBe('vi');
        expect(launchLocale('en')).toBe('en');
    });

    it('is null for anything else', () => {
        for (const value of [null, '', 'fr', 'english', 'zh_CN', 'vi;', 'javascript:']) expect(launchLocale(value)).toBeNull();
    });
});

describe('applyLaunchLanguage', () => {
    it('sets the language of a first visit and takes the parameter off the address', () => {
        const { location, history } = addressBar('https://example.test/web-xiangqi/?lang=zh-Hant');
        expect(applyLaunchLanguage(location, history)).toBe('zh-Hant');
        expect(readStoredPreferences().locale).toBe('zh-Hant');
        expect(history.replaceState).toHaveBeenCalledWith({ kept: true }, '', 'https://example.test/web-xiangqi/');
    });

    it('keeps the other settings and the rest of the address', () => {
        writeStoredPreferences({ orientation: 'black', theme: 'light' });
        const { location, history } = addressBar('https://example.test/web-xiangqi/?moves=h2e2&lang=vi#note');
        expect(applyLaunchLanguage(location, history)).toBe('vi');
        expect(readStoredPreferences()).toMatchObject({ orientation: 'black', theme: 'light', locale: 'vi' });
        expect(history.replaceState).toHaveBeenCalledWith({ kept: true }, '', 'https://example.test/web-xiangqi/?moves=h2e2#note');
    });

    it('never overrides a language the reader chose', () => {
        writeStoredPreferences({ locale: 'en' });
        const { location, history } = addressBar('https://example.test/web-xiangqi/?lang=zh-Hans');
        expect(applyLaunchLanguage(location, history)).toBeNull();
        expect(readStoredPreferences().locale).toBe('en');
        expect(history.replaceState).toHaveBeenCalledWith({ kept: true }, '', 'https://example.test/web-xiangqi/');
    });

    it('drops a language it does not speak, and leaves an address without one alone', () => {
        const unknown = addressBar('https://example.test/web-xiangqi/?lang=fr');
        expect(applyLaunchLanguage(unknown.location, unknown.history)).toBeNull();
        expect(readStoredPreferences().locale).toBeUndefined();
        expect(unknown.history.replaceState).toHaveBeenCalledWith({ kept: true }, '', 'https://example.test/web-xiangqi/');

        const plain = addressBar('https://example.test/web-xiangqi/?moves=h2e2');
        expect(applyLaunchLanguage(plain.location, plain.history)).toBeNull();
        expect(plain.history.replaceState).not.toHaveBeenCalled();
        expect(map.size).toBe(0);
    });
});
