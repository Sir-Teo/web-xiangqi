import { detectLocale, type Locale } from '../i18n/core';
import { readStoredPreferences, writeStoredPreferences } from './preferences';

/** The landing pages (`public/zh/`, `zh-hant/`, `vi/`) open the app with `?lang=<locale>`. */
export const LAUNCH_LANGUAGE_PARAM = 'lang';

/** A language the app speaks, from a tag such as `zh-Hans`, `zh-TW` or `vi`; null for any other. */
export function launchLocale(value: string | null): Locale | null {
    if (!value || !/^(?:en|zh|vi)(?:-[a-z0-9]+)*$/i.test(value)) return null;
    return detectLocale([value]);
}

/**
 * Before the first render: a `?lang=` link sets the language for a reader who has not chosen
 * one in Settings, and never overrides one who has. The parameter comes off the address either
 * way, so a bookmark or a shared link does not carry it.
 */
export function applyLaunchLanguage(location: Pick<Location, 'href'> = window.location, history: Pick<History, 'state' | 'replaceState'> = window.history): Locale | null {
    let url: URL;
    try {
        url = new URL(location.href);
    } catch {
        return null;
    }
    if (!url.searchParams.has(LAUNCH_LANGUAGE_PARAM)) return null;
    const locale = launchLocale(url.searchParams.get(LAUNCH_LANGUAGE_PARAM));
    let applied: Locale | null = null;
    const stored = readStoredPreferences();
    if (locale && !stored.locale) {
        writeStoredPreferences({ ...stored, locale });
        applied = locale;
    }
    url.searchParams.delete(LAUNCH_LANGUAGE_PARAM);
    try {
        history.replaceState(history.state, '', url.href);
    } catch {
        // The parameter stays on the address, which changes nothing once a language is stored.
    }
    return applied;
}
