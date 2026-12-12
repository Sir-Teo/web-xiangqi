/**
 * The app's languages and pure translation helpers. English is the fallback: its core
 * messages ship in the main bundle and each area's with the code that uses it
 * (`englishRegistry.ts`); the other languages load whole, on demand (see `react.tsx`).
 */
import { en, type MessageKey, type Messages } from './en';

export type { MessageKey, Messages };
export type Locale = 'en' | 'zh-Hans' | 'zh-Hant' | 'vi';

/**
 * Each language named in itself, which is how a reader looks for it. The translations are
 * machine-drafted and not yet checked by native speakers, so the picker says "draft" in each.
 */
export const LOCALES: readonly { id: Locale; name: string; draft?: string }[] = [
    { id: 'en', name: 'English' },
    { id: 'zh-Hans', name: '简体中文', draft: '简体中文（草稿）' },
    { id: 'zh-Hant', name: '繁體中文', draft: '繁體中文（草稿）' },
    { id: 'vi', name: 'Tiếng Việt', draft: 'Tiếng Việt (bản nháp)' },
];

export function isLocale(value: unknown): value is Locale {
    return value === 'en' || value === 'zh-Hans' || value === 'zh-Hant' || value === 'vi';
}

/**
 * The first browser language the app speaks. Traditional Chinese also covers region-only
 * tags (`zh-TW`, `zh-HK`, `zh-MO`).
 */
export function detectLocale(languages: readonly string[] | undefined): Locale {
    for (const tag of languages ?? []) {
        const lower = String(tag).toLowerCase();
        if (lower === 'zh' || lower.startsWith('zh-')) {
            return /-hant\b|-tw\b|-hk\b|-mo\b/.test(lower) ? 'zh-Hant' : 'zh-Hans';
        }
        if (lower === 'vi' || lower.startsWith('vi-')) return 'vi';
        if (lower === 'en' || lower.startsWith('en-')) return 'en';
    }
    return 'en';
}

export interface EndgameText {
    name: string;
    lesson: string;
}

export interface Catalogue {
    messages: Messages;
    /** Names and lessons for `utils/classicEndgames`, by id. */
    endgames: Record<string, EndgameText>;
}

/** A language's text for one area catalogue in `messages/en`: every key, as a string. */
export type AreaTranslation<T> = { readonly [K in keyof T]: string };

export type MessageParams = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: MessageParams) => string;

/** Fill `{name}` from params; a name with no value is left as written. */
export function formatMessage(template: string, params?: MessageParams): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole);
}

export function createTranslator(messages: Partial<Messages>): Translate {
    return (key, params) => formatMessage(messages[key] ?? en[key] ?? key, params);
}

/** The `{names}` a template uses, for checking translations keep them. */
export function placeholdersOf(template: string): string[] {
    return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort();
}

/** English reads the registry, which fills as areas load, so it is complete for any key in use. */
export const ENGLISH: Catalogue = { messages: en as Messages, endgames: {} };

export function loadCatalogue(locale: Locale): Promise<Catalogue> {
    switch (locale) {
        case 'zh-Hans': return import('./zh-Hans').then((module) => module.catalogue);
        case 'zh-Hant': return import('./zh-Hant').then((module) => module.catalogue);
        case 'vi': return import('./vi').then((module) => module.catalogue);
        default: return Promise.resolve(ENGLISH);
    }
}
