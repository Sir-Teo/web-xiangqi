import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createTranslator, ENGLISH, loadCatalogue, type Catalogue, type EndgameText, type Locale, type Translate } from './core';

export interface I18n {
    locale: Locale;
    t: Translate;
    /** A classic endgame's name and lesson in this language, if translated. */
    endgame: (id: string) => EndgameText | null;
}

function makeI18n(locale: Locale, catalogue: Catalogue): I18n {
    return {
        locale,
        t: createTranslator(catalogue.messages),
        endgame: (id) => catalogue.endgames[id] ?? null,
    };
}

const ENGLISH_I18N = makeI18n('en', ENGLISH);
const loaded = new Map<Locale, Catalogue>([['en', ENGLISH]]);

/** English unless a provider says otherwise, so a component renders alone. */
export const I18nContext = createContext<I18n>(ENGLISH_I18N);

export function useI18n(): I18n {
    return useContext(I18nContext);
}

/**
 * The translator for `locale`, loading its catalogue the first time. Until
 * that arrives the page stays in whatever it was showing, English at first:
 * a fallback for a few milliseconds rather than a blank control.
 */
export function useLocaleCatalogue(locale: Locale): I18n {
    const [catalogue, setCatalogue] = useState<{ locale: Locale; catalogue: Catalogue }>(() => ({
        locale: loaded.has(locale) ? locale : 'en',
        catalogue: loaded.get(locale) ?? ENGLISH,
    }));
    useEffect(() => {
        const ready = loaded.get(locale);
        if (ready) {
            setCatalogue((current) => (current.locale === locale ? current : { locale, catalogue: ready }));
            return;
        }
        let cancelled = false;
        loadCatalogue(locale).then((next) => {
            loaded.set(locale, next);
            if (!cancelled) setCatalogue({ locale, catalogue: next });
        }).catch(() => {
            // A failed chunk leaves the page in English, which still works.
        });
        return () => { cancelled = true; };
    }, [locale]);
    return useMemo(() => makeI18n(catalogue.locale, catalogue.catalogue), [catalogue]);
}
