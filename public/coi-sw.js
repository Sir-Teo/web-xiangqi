/**
 * Adds COOP/COEP headers for hosts (GitHub Pages) that cannot send them, so the page is
 * cross-origin isolated and can run the threaded engine. Network first; a cached copy is
 * served only when the network is unreachable. If this worker is absent, the app runs single-threaded.
 */

self.addEventListener('install', () => {
    // The page reloads once to become isolated.
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

/**
 * The 53MB weights exceed the browser HTTP cache's per-entry limit, so they live in Cache
 * Storage. Always revalidated: the cached body is used only on a 304; a response without
 * ETag/Last-Modified is not cached.
 */
const WEIGHTS_CACHE = 'pikafish-weights-v1';

/**
 * Last loaded build, read only when fetch() itself fails (offline). Engine files with
 * `pikafish-sha256` and the bare weights are cached elsewhere, so nothing is stored twice.
 */
const OFFLINE_CACHE = 'web-xiangqi-offline-v1';
const OFFLINE_LIMIT = 80;

function offlineKey(request) {
    const url = new URL(request.url);
    // One copy of the page, whatever a share link put after it.
    if (request.mode === 'navigate') return new URL('./', self.registration.scope).href;
    return url.href;
}

async function remember(request, response) {
    try {
        const cache = await caches.open(OFFLINE_CACHE);
        const key = offlineKey(request);
        await cache.delete(key);
        await cache.put(key, response);
        const keys = await cache.keys();
        for (const stale of keys.slice(0, Math.max(0, keys.length - OFFLINE_LIMIT))) await cache.delete(stale);
    } catch (_) { /* best effort */ }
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
        return isolated(response);
    } catch (error) {
        let cached = null;
        try {
            const cache = await caches.open(OFFLINE_CACHE);
            cached = await cache.match(offlineKey(request));
        } catch (_) { /* fall through to the original failure */ }
        if (cached) return isolated(cached);
        throw error;
    }
}
const WEIGHTS_PATTERN = /\/pikafish\.nnue$/;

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

    // Only same-origin GETs need the headers; leave everything else to the browser.
    if (request.method !== 'GET') return;
    if (new URL(request.url).origin !== self.location.origin) return;

    // `only-if-cached` outside same-origin mode throws if passed to fetch().
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

    // Versioned (`pikafish-sha256`) requests are cached by the wrapper; revalidate the rest here.
    if (WEIGHTS_PATTERN.test(new URL(request.url).pathname) && !new URL(request.url).searchParams.has('pikafish-sha256')) {
        event.respondWith(serveWeights(request));
        return;
    }

    event.respondWith(networkFirst(event));
});
