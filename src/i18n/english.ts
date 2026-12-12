/**
 * English for text helpers called without a translator, so existing callers keep their exact
 * output. Pass the `t` from `useI18n()` instead to get the reader's language.
 *
 * It reads the registry, with the core messages and whichever areas the caller imported, and
 * not `core.ts`, so a web worker that imports a helper bundles no translator, no other
 * language and only the areas that helper uses.
 */
import type { MessageParams, Translate } from './core';
import { englishMessages } from './englishRegistry';
import './en';

/** `formatMessage` from `core.ts`, repeated so that module is not imported. */
function fill(template: string, params?: MessageParams): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole);
}

export const englishTranslate: Translate = (key, params) => fill(englishMessages[key] ?? key, params);
