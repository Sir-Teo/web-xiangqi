/**
 * Cross-origin isolation for a host that will not send the headers itself.
 *
 * A browser only hands out `SharedArrayBuffer` -- and therefore WebAssembly
 * threads, and therefore the threaded Pikafish core -- to a page that is
 * cross-origin isolated, which means one served with `Cross-Origin-Opener-Policy`
 * and `Cross-Origin-Embedder-Policy`. `vite.config.ts` sends both, so every dev
 * server and every browser check in this repo is isolated. **GitHub Pages sends
 * neither and cannot be configured to**, so the deployed app -- the only build
 * a player actually loads -- ran the single-threaded core.
 *
 * A service worker sees every same-origin response before the page does, so it
 * can add the headers the host omitted. Measured on the built app, same machine,
 * same position, MultiPV 3:
 *
 *   without   single-simd, 1 thread,  479k nps, seldepth 31, hash 4%
 *   with      threaded-simd, 8 threads, 3.9M nps, seldepth 41, hash 26%
 *
 * Every request still goes to the network first. A copy of what it returns is
 * kept (see `OFFLINE_CACHE` below) and used only when the network cannot be
 * reached at all, so an online visit always gets the current build and an
 * offline one gets the last build that loaded. The engine's core and weights
 * are versioned by the wrapper, in its own hash-pinned cache, so an offline
 * load cannot pair one build's core with another's network.
 *
 * If this worker fails, is blocked, or is never installed, every request still
 * goes to the network unchanged and the app runs single-threaded -- which is
 * exactly what it did before this file existed.
 */

self.addEventListener('install', () => {
    // Take over as soon as possible; the page reloads once to become isolated.
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

/**
 * The engine's weights, kept out of the way of Chrome's cache size limit.
 *
 * `pikafish.nnue` is 53MB, and a browser HTTP cache will not store a single
 * entry that large -- measured: the 710KB core is served from cache on a second
 * fetch and never reaches the server again, while the weights are requested
 * unconditionally every time, at full size, on every visit. GitHub Pages sends
 * an ETag and `max-age=600` and neither helps, because the response is never
 * stored to revalidate against. A player on a phone pays 53MB each time they
 * open the board.
 *
 * Cache Storage has no per-entry limit, so the weights live there instead.
 *
 * **It always revalidates**, which is the whole reason this is safe. The
 * failure this repo's `serviceWorkerCleanup` exists for is a cached engine
 * artifact outliving a deploy, so a copy is never served on its own authority:
 * every load sends a conditional request carrying the stored validator, and the
 * cached body is used only when the server answers 304. A redeployed net
 * answers 200 and replaces it. What is saved is the 53MB body, not the
 * round-trip.
 *
 * A response with no validator is not cached at all -- there would be no way to
 * ask whether it had changed.
 */
const WEIGHTS_CACHE = 'pikafish-weights-v1';

/**
 * The last build that loaded, for when there is no network.
 *
 * Network first, always: a response is stored on its way to the page and read
 * back only when `fetch` itself fails, which is what being offline looks like
 * from here. An HTTP error is the network answering and is passed through.
 * Vite's asset names carry their content hash, so a stored page and the
 * scripts it names arrive together and agree; the oldest entries are dropped
 * past `OFFLINE_LIMIT`, which keeps a few builds' worth. Engine files are left
 * to the wrapper's own cache (they carry `pikafish-sha256`), and the bare
 * weights to `serveWeights`, so nothing 53MB is stored twice.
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
    } catch (_) { /* no Cache Storage, or over quota: online use is unaffected */ }
}

async function networkFirst(event) {
    const request = event.request;
    const url = new URL(request.url);
    const keep = !url.searchParams.has('pikafish-sha256') && !request.headers.has('range');
    try {
        const response = await fetch(request);
        // An opaque response (status 0) has headers that cannot be read
        // or replaced, and constructing a Response from one throws.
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
        // Let the failure surface as the network failure it is, rather than
        // as a worker that swallowed the request.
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
        // No Cache Storage (private mode, no quota): fall through to the network.
    }

    const validators = new Headers();
    const etag = cached && cached.headers.get('ETag');
    const lastModified = cached && cached.headers.get('Last-Modified');
    if (etag) validators.set('If-None-Match', etag);
    else if (lastModified) validators.set('If-Modified-Since', lastModified);

    // A failed request cannot prove that cached weights match the current
    // core. Keep the body for a later revalidation, but surface this failure.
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

    // Handle as little as possible. Everything this app loads is a same-origin
    // GET, and those are the only responses that need the headers -- so anything
    // else is passed straight to the network untouched rather than rebuilt.
    // Returning without calling respondWith() is not a fallback path, it is the
    // browser's own path, which is the one worth preferring for requests this
    // worker has no reason to be in the middle of.
    if (request.method !== 'GET') return;
    if (new URL(request.url).origin !== self.location.origin) return;

    // `only-if-cached` outside same-origin mode throws if passed to fetch().
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

    // The wrapper owns hash-verified, versioned assets in its bounded cache.
    // Legacy callers retain conditional revalidation here.
    if (WEIGHTS_PATTERN.test(new URL(request.url).pathname) && !new URL(request.url).searchParams.has('pikafish-sha256')) {
        event.respondWith(serveWeights(request));
        return;
    }

    event.respondWith(networkFirst(event));
});
