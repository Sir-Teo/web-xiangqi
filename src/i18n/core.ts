/**
 * The app's languages, and the pure half of translating into them.
 *
 * English ships in the main bundle and is the fallback for anything a
 * catalogue lacks; the other three load on demand (see `react.tsx`), so a
 * reader who never changes language downloads none of them.
 */
import { en, type MessageKey, type Messages } from './en';

export type { MessageKey, Messages };
export type Locale = 'en' | 'zh-Hans' | 'zh-Hant' | 'vi';

/** Each language named in itself, which is how a reader looks for it. */
export const LOCALES: readonly { id: Locale; name: string }[] = [
    { id: 'en', name: 'English' },
    { id: 'zh-Hans', name: '简体中文' },
    { id: 'zh-Hant', name: '繁體中文' },
    { id: 'vi', name: 'Tiếng Việt' },
];

export function isLocale(value: unknown): value is Locale {
    return value === 'en' || value === 'zh-Hans' || value === 'zh-Hant' || value === 'vi';
}

/**
 * The first of the browser's languages this app speaks. Chinese is split by
 * script, and the regions that write the traditional one count as asking for
 * it even when the tag names only the region (`zh-TW`, `zh-HK`, `zh-MO`).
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

export const ENGLISH: Catalogue = { messages: en, endgames: {} };

export function loadCatalogue(locale: Locale): Promise<Catalogue> {
    switch (locale) {
        case 'zh-Hans': return import('./zh-Hans').then((module) => module.catalogue);
        case 'zh-Hant': return import('./zh-Hant').then((module) => module.catalogue);
        case 'vi': return import('./vi').then((module) => module.catalogue);
        default: return Promise.resolve(ENGLISH);
    }
}
