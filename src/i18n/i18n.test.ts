import { describe, expect, it } from 'vitest';
import { CLASSIC_ENDGAMES } from '../utils/classicEndgames';
import { createTranslator, detectLocale, formatMessage, isLocale, LOCALES, placeholdersOf, type Catalogue, type MessageKey } from './core';
import { coreMessages } from './en';
import { catalogue as vi } from './vi';
import { catalogue as zhHans } from './zh-Hans';
import { catalogue as zhHant } from './zh-Hant';

const TRANSLATIONS: Array<[string, Catalogue]> = [['zh-Hans', zhHans], ['zh-Hant', zhHant], ['vi', vi]];
/** Every area's English, imported here since the app loads each one with the code using it. */
const AREA_MODULES = import.meta.glob<Record<string, Record<string, string>>>('./messages/en/*.ts', { eager: true });
const en: Record<string, string> = Object.assign({}, coreMessages,
    ...Object.values(AREA_MODULES).flatMap((module) => Object.values(module)));
const KEYS = Object.keys(en) as MessageKey[];

describe('catalogues', () => {
    for (const [name, catalogue] of TRANSLATIONS) {
        it(`${name} translates every key, and nothing else`, () => {
            expect(Object.keys(catalogue.messages).sort()).toEqual([...KEYS].sort());
            for (const key of KEYS) expect(catalogue.messages[key].trim(), `${name} ${key}`).not.toBe('');
        });

        it(`${name} keeps every placeholder`, () => {
            for (const key of KEYS) {
                expect(placeholdersOf(catalogue.messages[key]), `${name} ${key}`).toEqual(placeholdersOf(en[key]));
            }
        });

        it(`${name} names and teaches every classic endgame`, () => {
            expect(Object.keys(catalogue.endgames).sort()).toEqual(CLASSIC_ENDGAMES.map((endgame) => endgame.id).sort());
        });
    }

    it('leaves Chinese text free of the ASCII punctuation it replaces', () => {
        for (const [name, catalogue] of TRANSLATIONS.slice(0, 2)) {
            for (const key of KEYS) {
                // A shortcut in brackets is a key name and keeps its ASCII form.
                const text = catalogue.messages[key].replace(/ \([A-Z]\)$|\(\{shortcut\}\)/, '');
                expect(text, `${name} ${key}`).not.toMatch(/[一-鿿][,.;:!?]|[,.;:!?][一-鿿]/);
            }
        }
    });
});

describe('translator', () => {
    it('fills placeholders and leaves unknown ones alone', () => {
        expect(formatMessage('{a} and {b}', { a: 1 })).toBe('1 and {b}');
        expect(formatMessage('no params')).toBe('no params');
    });

    it('falls back to English for a missing key', () => {
        const t = createTranslator({ 'tab.train': 'Luyện' });
        expect(t('tab.train')).toBe('Luyện');
        expect(t('tab.library')).toBe('Library');
        expect(t('train.practise', { count: 3 })).toBe('Practise 3');
    });
});

describe('detectLocale', () => {
    it.each([
        [['zh-CN', 'en'], 'zh-Hans'],
        [['zh'], 'zh-Hans'],
        [['zh-Hans-SG'], 'zh-Hans'],
        [['zh-TW'], 'zh-Hant'],
        [['zh-HK'], 'zh-Hant'],
        [['zh-Hant'], 'zh-Hant'],
        [['vi-VN'], 'vi'],
        [['fr-FR', 'vi'], 'vi'],
        [['fr-FR', 'de'], 'en'],
        [['en-GB', 'zh-CN'], 'en'],
        [[], 'en'],
    ] as const)('%j reads as %s', (languages, expected) => {
        expect(detectLocale(languages)).toBe(expected);
    });

    it('lists only locales it recognises', () => {
        for (const locale of LOCALES) expect(isLocale(locale.id)).toBe(true);
        expect(isLocale('fr')).toBe(false);
    });

    it('marks every machine-drafted translation as a draft in the picker, in its own language', () => {
        for (const locale of LOCALES) {
            if (locale.id === 'en') expect(locale.draft).toBeUndefined();
            else expect(locale.draft).toMatch(new RegExp(`^${locale.name}(（草稿）| \\(bản nháp\\))$`));
        }
    });
});

describe('area catalogues', () => {
    it('never reuse a key, so a spread cannot silently replace text', async () => {
        const modules = AREA_MODULES;
        const seen = new Map<string, string>();
        const enSource = await import('./en?raw').catch(() => null);
        const frameKeys = new Set(Object.keys(coreMessages) as MessageKey[]);
        for (const [file, module] of Object.entries(modules)) {
            for (const area of Object.values(module)) {
                for (const key of Object.keys(area)) {
                    expect(seen.get(key), `${key} in ${file} and ${seen.get(key)}`).toBeUndefined();
                    seen.set(key, file);
                    frameKeys.delete(key as MessageKey);
                }
            }
        }
        if (enSource) {
            for (const key of frameKeys) {
                expect(enSource.default.split(`'${key}':`).length - 1, `${key} defined once in en.ts`).toBeLessThanOrEqual(1);
            }
        }
    });
});
