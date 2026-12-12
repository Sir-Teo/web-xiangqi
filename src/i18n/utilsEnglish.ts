/**
 * English for `ut.*` keys alone, for text helpers that web workers also import. It reads only
 * the utilsText catalogue, so a worker that never shows text bundles none of the app's English
 * (the full catalogue, behind `english.ts`, is kept whole once imported).
 */
import type { MessageParams, Translate } from './core';
import { utilsText } from './messages/en/utilsText';
import { utilsTextStartup } from './messages/en/utilsTextStartup';

const TEXT: Readonly<Record<string, string>> = { ...utilsTextStartup, ...utilsText };

/** `formatMessage` from `core.ts`, repeated here so that module is not imported. */
function fill(template: string, params?: MessageParams): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole);
}

export const utilsEnglishTranslate: Translate = (key, params) => fill(TEXT[key] ?? key, params);
