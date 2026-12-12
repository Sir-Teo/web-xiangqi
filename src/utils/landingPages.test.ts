import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { launchLocale } from './launchLanguage';

/**
 * The static pages that describe the app in Chinese and Vietnamese (`public/zh/`, `zh-hant/`,
 * `vi/`) and the app's own page: each names itself canonical, all name the same alternates, and
 * each opens the app in its language.
 */
const ROOT = join(__dirname, '..', '..');
const SITE = 'https://teozeng.dev/web-xiangqi/';
const PAGES = [
    { lang: 'zh-Hans', folder: 'zh/', ogLocale: 'zh_CN' },
    { lang: 'zh-Hant', folder: 'zh-hant/', ogLocale: 'zh_TW' },
    { lang: 'vi', folder: 'vi/', ogLocale: 'vi_VN' },
] as const;
const ALTERNATES = {
    en: SITE,
    'zh-Hans': `${SITE}zh/`,
    'zh-Hant': `${SITE}zh-hant/`,
    vi: `${SITE}vi/`,
    'x-default': SITE,
};

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

function alternates(html: string): Record<string, string> {
    return Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)" \/>/g)].map((match) => [match[1], match[2]]));
}

function meta(html: string, property: string): string[] {
    return [...html.matchAll(new RegExp(`<meta (?:property|name)="${property}" content="([^"]*)" />`, 'g'))].map((match) => match[1]);
}

/** The words a reader sees: tags, attributes and the style sheet left out. */
function visibleText(html: string): string {
    return html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
}

describe('the app page', () => {
    it('is canonical and names every language page', () => {
        const html = read('index.html');
        expect(html).toContain(`<link rel="canonical" href="${SITE}" />`);
        expect(alternates(html)).toEqual(ALTERNATES);
        expect(meta(html, 'og:url')).toEqual([SITE]);
    });
});

describe.each(PAGES)('the $lang page', ({ lang, folder, ogLocale }) => {
    const html = read(`public/${folder}index.html`);

    it('says its language and is canonical at its own address', () => {
        expect(html).toMatch(new RegExp(`^<!doctype html>\\n<html lang="${lang}">`));
        expect(html).toContain(`<link rel="canonical" href="${SITE}${folder}" />`);
        expect(meta(html, 'og:url')).toEqual([`${SITE}${folder}`]);
        expect(meta(html, 'og:locale')).toEqual([ogLocale]);
        expect(meta(html, 'og:locale:alternate').sort()).toEqual(['en_US', 'vi_VN', 'zh_CN', 'zh_TW'].filter((locale) => locale !== ogLocale));
    });

    it('names the same alternates as every other page', () => {
        expect(alternates(html)).toEqual(ALTERNATES);
    });

    it('has a title, a description and Open Graph text of its own', () => {
        const [title] = [...html.matchAll(/<title>([^<]+)<\/title>/g)].map((match) => match[1]);
        expect(title).toMatch(/Web Xiangqi/);
        const [description] = meta(html, 'description');
        expect(description.length).toBeGreaterThan(40);
        expect(meta(html, 'og:description')).toEqual([description]);
        expect(meta(html, 'og:title')[0]).toMatch(/Web Xiangqi/);
        expect(meta(html, 'og:type')).toEqual(['website']);
    });

    it('opens the app in its language', () => {
        const links = [...html.matchAll(/href="\.\.\/\?lang=([^"]+)"/g)].map((match) => match[1]);
        expect(links.filter((value) => value === lang).length).toBeGreaterThanOrEqual(2);
        expect(launchLocale(lang)).toBe(lang);
        // Each language page is linked from the others, relatively, so the pages work under any path.
        for (const other of PAGES) expect(html).toContain(`href="../${other.folder}"`);
    });

    it('covers what the app does: the engine, review, training and the import formats', () => {
        const text = visibleText(html);
        for (const word of ['Pikafish', 'WebAssembly', 'PGN', 'XQF', 'CBR', 'CBL', 'FEN', 'DhtmlXQ', 'chessdb.cn', 'GitHub']) {
            expect(text).toContain(word);
        }
        expect(html).toContain('https://github.com/Sir-Teo/web-xiangqi/issues');
    });

    it('loads nothing from elsewhere: the service worker serves it cross-origin isolated', () => {
        expect(html).not.toMatch(/<script|<img|<iframe|rel="stylesheet"|@import|url\(/);
    });

    if (lang.startsWith('zh')) {
        it('uses full-width punctuation in Chinese', () => {
            expect(visibleText(html)).not.toMatch(/[一-鿿][,.;:!?]|[,.;:!?][一-鿿]/);
        });
    }
});
