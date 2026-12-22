/**
 * Adds COOP/COEP headers for hosts (GitHub Pages) that cannot send them, so the page is
 * cross-origin isolated and can run the threaded engine. Content-hashed files come from the stored
 * build; everything else is network first, with a cached copy only when the network is unreachable.
 * If this worker is absent, the app runs single-threaded.
 *
 * Offline, it serves the whole build, stored when the worker installs, so a panel or dialog never
 * opened online still opens offline.
 */

/**
 * This build's files, filled in by vite.config.ts: `{ build, files }`, where `build` hashes their
 * contents, so every deploy changes this script and the browser installs it again. The engine is
 * not listed: it downloads only when analysis is asked for (the 50MB weights must never download
 * on install), and is cached then. null when served unbuilt (dev server, tests): nothing is precached.
 */
const BUILD = null;
const BUILD_CACHE_PREFIX = 'web-xiangqi-build-';
const BUILD_CACHE = BUILD ? BUILD_CACHE_PREFIX + BUILD.build : null;
const BUILD_FILES = new Set(BUILD ? BUILD.files : []);
const PRECACHE_PARALLEL = 4;
/** Content-hashed names: the same name always holds the same bytes. */
const HASHED = /^assets\//;
/** vite preview sends `Vary: Origin`; entries are stored by URL alone, so ignore it. */
const MATCH = { ignoreVary: true };

self.addEventListener('install', (event) => {
    // The page reloads once to become isolated.
    self.skipWaiting();
    // An update stores the new build before taking over; the old worker serves meanwhile. A first
    // install does not wait, or the isolation reload would wait behind the downloads: it stores
    // the build once active. Storing never fails the install, so isolation never depends on it.
    if (self.registration.active) event.waitUntil(precacheBuild());
});

self.addEventListener('activate', (event) => {
    // Only the claim is waited for: requests wait until activation ends, and the reloaded page
    // must not wait behind the downloads. Fetch events keep the worker alive while it stores.
    event.waitUntil(self.clients.claim().then(() => { precacheBuild(); }));
});

/**
 * The 50MB weights exceed the browser HTTP cache's per-entry limit, so they live in Cache
 * Storage. Always revalidated: the cached body is used only on a 304; a response without
 * ETag/Last-Modified is not cached.
 */
const WEIGHTS_CACHE = 'pikafish-weights-v1';

/**
 * What the page loaded, read only when fetch() itself fails (offline) and the build's own copy
 * is missing. Engine files with `pikafish-sha256` and the bare weights are cached elsewhere, so
 * nothing is stored twice.
 */
const OFFLINE_CACHE = 'web-xiangqi-offline-v1';
const OFFLINE_LIMIT = 80;

function scopeUrl(path) {
    return new URL(path, self.registration.scope).href;
}

function offlineKey(request) {
    const url = new URL(request.url);
    if (request.mode === 'navigate') return pageKey(url);
    return url.href;
}

/**
 * A page's one stored copy. The app is the page at the scope root, whatever a share link put
 * after it; the landing pages under it (zh/, zh-hant/, vi/) are their own index.html, as listed
 * in the build.
 */
function pageKey(url) {
    const scope = self.registration.scope;
    const path = url.origin + url.pathname;
    const rest = path.startsWith(scope) ? path.slice(scope.length) : '';
    if (rest === '' || rest === 'index.html') return scopeUrl('./');
    if (rest.endsWith('/')) return scopeUrl(rest + 'index.html');
    return scopeUrl(/\.[a-z0-9]+$/i.test(rest) ? rest : rest + '/index.html');
}

/** Where a listed file is stored: the page under the scope root, as navigations look it up. */
function buildKey(file) {
    return file === 'index.html' ? scopeUrl('./') : scopeUrl(file);
}

let precaching = null;
let precached = false;

/**
 * Stores every listed file the build's cache lacks. Runs once at a time; again after each
 * navigation to the app until one pass completes. Never rejects.
 */
function precacheBuild() {
    if (!BUILD_CACHE || precached) return Promise.resolve();
    if (!precaching) {
        precaching = storeBuild()
            .then((complete) => { precached = complete; }, () => {})
            .finally(() => { precaching = null; });
    }
    return precaching;
}

async function storeBuild() {
    const cache = await caches.open(BUILD_CACHE);
    const pending = BUILD.files.slice();
    let complete = true;
    const next = async () => {
        for (let file = pending.shift(); file !== undefined; file = pending.shift()) {
            if (!(await storeFile(cache, file))) complete = false;
        }
    };
    await Promise.all(Array.from({ length: PRECACHE_PARALLEL }, next));
    if (complete) await dropOldBuilds();
    return complete;
}

async function storeFile(cache, file) {
    const key = buildKey(file);
    try {
        if (await cache.match(key, MATCH)) return true;
        // An earlier build's copy of a hashed file is the same file: no need to download it again.
        const earlier = HASHED.test(file) ? await matchOtherBuilds(key) : null;
        if (earlier) {
            await cache.put(key, earlier);
            return true;
        }
        const response = await fetch(scopeUrl(file), {
            cache: HASHED.test(file) ? 'default' : 'no-cache',
            credentials: 'same-origin',
        });
        if (response.status !== 200 || response.type !== 'basic') return false;
        // A page from a newer deploy would point at chunks this build does not have.
        if (file === 'index.html' && !belongsToBuild(await response.clone().text())) return false;
        await cache.put(key, response);
        return true;
    } catch (_) {
        // Offline, gone or over quota; the next navigation tries again.
        return false;
    }
}

function belongsToBuild(html) {
    for (const match of html.matchAll(/(?:src|href)="[^"]*?\/(assets\/[^"?#]+)"/g)) {
        if (!BUILD_FILES.has(match[1])) return false;
    }
    return true;
}

async function buildCacheNames() {
    return (await caches.keys()).filter((name) => name.startsWith(BUILD_CACHE_PREFIX) && name !== BUILD_CACHE);
}

async function matchOtherBuilds(key) {
    for (const name of (await buildCacheNames()).reverse()) {
        const hit = await caches.match(key, { ...MATCH, cacheName: name });
        if (hit) return hit;
    }
    return null;
}

/** Keeps this build and the one before it, which a tab opened before the update may still load from. */
async function dropOldBuilds() {
    const older = await buildCacheNames();
    for (const name of older.slice(0, -1)) await caches.delete(name);
}

async function remember(request, response) {
    try {
        const key = offlineKey(request);
        // Already in the build's own cache: one copy is enough.
        if (BUILD_CACHE && isListed(key) && await caches.match(key, { ...MATCH, cacheName: BUILD_CACHE })) return;
        const cache = await caches.open(OFFLINE_CACHE);
        await cache.delete(key);
        await cache.put(key, response);
        const keys = await cache.keys();
        for (const stale of keys.slice(0, Math.max(0, keys.length - OFFLINE_LIMIT))) await cache.delete(stale);
    } catch (_) { /* best effort */ }
}

function isListed(key) {
    if (key === scopeUrl('./')) return BUILD_FILES.has('index.html');
    const scope = self.registration.scope;
    return key.startsWith(scope) && BUILD_FILES.has(key.slice(scope.length));
}

/** The build's copy first (complete, so the page and its chunks match), then what the page loaded, then an older build's. */
async function cachedCopy(request) {
    const key = offlineKey(request);
    for (const cacheName of [BUILD_CACHE, OFFLINE_CACHE]) {
        const hit = cacheName && await caches.match(key, { ...MATCH, cacheName });
        if (hit) return hit;
    }
    return matchOtherBuilds(key);
}

/**
 * A stored copy of a hashed file cannot be out of date, and hosts such as GitHub Pages let the
 * browser's own cache expire after ten minutes, so asking first would cost a round trip per file.
 */
async function cacheFirst(event) {
    let cached = null;
    try {
        cached = await cachedCopy(event.request);
    } catch (_) { /* no Cache Storage: use the network */ }
    return cached ? isolated(cached) : networkFirst(event);
}

function isHashedFile(request, url) {
    const scope = self.registration.scope;
    return url.href.startsWith(scope) && HASHED.test(url.href.slice(scope.length)) && !request.headers.has('range');
}

async function networkFirst(event) {
    const request = event.request;
    const url = new URL(request.url);
    const keep = !url.searchParams.has('pikafish-sha256') && !request.headers.has('range');
    try {
        const response = await fetch(request);
        // Opaque responses: headers can't be read and new Response() from one throws.
        if (response.status === 0) return response;
        if (keep && response.status === 200 && response.type === 'basic') {
            event.waitUntil(remember(request, response.clone()));
        }
        // Each visit finishes storing the build if an earlier pass was cut short.
        if (request.mode === 'navigate') event.waitUntil(precacheBuild());
        return isolated(response);
    } catch (error) {
        let cached = null;
        try {
            cached = await cachedCopy(request);
        } catch (_) { /* fall through to the original failure */ }
        if (cached) return isolated(cached);
        throw error;
    }
}
const WEIGHTS_PATTERN = /\/pikafish\.nnue$/;

/**
 * The manifest's share target: what another app shares arrives as a multipart POST, which GitHub
 * Pages cannot answer. The files and text fields are stored here, one share at a time, and the app
 * opened with `?share-target=<id>`; the page reads them once and clears them. src/utils/shareStash.ts
 * reads this layout and names the same cache and parameter.
 */
const SHARE_CACHE = 'web-xiangqi-share-target';
const SHARE_PARAM = 'share-target';
const SHARE_FILE_LIMIT = 8;

function isShare(request, url) {
    return request.method === 'POST' && url.searchParams.has(SHARE_PARAM) && url.href.split('?')[0] === scopeUrl('./');
}

function shareKey(id, part) {
    return scopeUrl('share-target/' + id + '/' + part);
}

/** Stores the share and sends the page to the app; `failed` tells it nothing was stored. */
async function receiveShare(request) {
    let id = 'failed';
    try {
        const form = await request.formData();
        const field = (name) => {
            const value = form.get(name);
            return typeof value === 'string' ? value : undefined;
        };
        const files = form.getAll('files').filter((file) => typeof file !== 'string').slice(0, SHARE_FILE_LIMIT);
        const stamp = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        await caches.delete(SHARE_CACHE);
        const cache = await caches.open(SHARE_CACHE);
        for (const [index, file] of files.entries()) await cache.put(shareKey(stamp, index), new Response(file));
        const meta = { title: field('title'), text: field('text'), url: field('url'), files: files.map((file) => ({ name: file.name, type: file.type })) };
        await cache.put(shareKey(stamp, 'meta'), new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
        id = stamp;
    } catch (_) { /* unreadable or over quota: the page reports that the share did not arrive */ }
    return Response.redirect(scopeUrl('./?' + SHARE_PARAM + '=' + id), 303);
}

function isolated(response) {
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

async function serveWeights(request) {
    let cache = null;
    let cached = null;
    try {
        cache = await caches.open(WEIGHTS_CACHE);
        cached = await cache.match(request.url);
    } catch (_) {
        // No Cache Storage: use the network.
    }

    const validators = new Headers();
    const etag = cached && cached.headers.get('ETag');
    const lastModified = cached && cached.headers.get('Last-Modified');
    if (etag) validators.set('If-None-Match', etag);
    else if (lastModified) validators.set('If-Modified-Since', lastModified);

    // A failed request can't prove cached weights match the current core, so let it throw.
    const response = await fetch(request.url, {
        headers: validators,
        cache: 'no-cache',
        credentials: 'same-origin',
    });

    if (response.status === 304 && cached) return isolated(cached);

    if (response.ok && cache && (response.headers.get('ETag') || response.headers.get('Last-Modified'))) {
        try { await cache.put(request.url, response.clone()); } catch (_) { /* over quota */ }
    }
    return isolated(response);
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (isShare(request, url)) {
        event.respondWith(receiveShare(request));
        return;
    }

    // Only same-origin GETs need the headers; leave everything else to the browser.
    if (request.method !== 'GET') return;
    if (url.origin !== self.location.origin) return;

    // `only-if-cached` outside same-origin mode throws if passed to fetch().
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

    // Keeps the worker alive while it stores the build.
    if (precaching) event.waitUntil(precaching);

    // Versioned (`pikafish-sha256`) requests are cached by the wrapper; revalidate the rest here.
    if (WEIGHTS_PATTERN.test(url.pathname) && !url.searchParams.has('pikafish-sha256')) {
        event.respondWith(serveWeights(request));
        return;
    }

    event.respondWith(isHashedFile(request, url) ? cacheFirst(event) : networkFirst(event));
});
