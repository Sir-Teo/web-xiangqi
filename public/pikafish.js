"use strict";

(function() {
  // Set by build-pikafish.sh; runtime SIMD support does not imply these files exist.
  const BUILD_HAS_SIMD = true;
  let wasmThreadsSupportCache;
  let wasmSIMDSupportCache;
  let wasmRelaxedSIMDSupportCache;
  let hardwareThreadsCache;
  let memoryHintMBCache;

  function wasmThreadsSupported() {
    if (typeof wasmThreadsSupportCache === "boolean") return wasmThreadsSupportCache;
    try {
      const source = Uint8Array.of(0x0, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);
      if (typeof WebAssembly !== "object" || typeof WebAssembly.validate !== "function") return (wasmThreadsSupportCache = false);
      if (!WebAssembly.validate(source)) return (wasmThreadsSupportCache = false);
      if (typeof SharedArrayBuffer !== "function") return (wasmThreadsSupportCache = false);
      if (typeof Atomics !== "object") return (wasmThreadsSupportCache = false);
      const mem = new WebAssembly.Memory({ shared: true, initial: 8, maximum: 16 });
      if (!(mem.buffer instanceof SharedArrayBuffer)) return (wasmThreadsSupportCache = false);
      // WebKit refuses this, though it does share memory with workers. Leave it so: its engine (2.52)
      // crashes in most runs of the threaded SIMD core (docs/engine-build.md, WebKit).
      if (typeof window !== "undefined" && typeof window.postMessage === "function") {
        try { window.postMessage(mem, "*"); } catch (_) { return (wasmThreadsSupportCache = false); }
      }
      return (wasmThreadsSupportCache = true);
    } catch (_) {
      return (wasmThreadsSupportCache = false);
    }
  }

  function wasmSIMDSupported() {
    if (typeof wasmSIMDSupportCache === "boolean") return wasmSIMDSupportCache;
    try {
      if (typeof WebAssembly !== "object" || typeof WebAssembly.validate !== "function") return (wasmSIMDSupportCache = false);
      // Minimal module using the v128 value type. Validation fails when SIMD is unsupported.
      return (wasmSIMDSupportCache = WebAssembly.validate(Uint8Array.of(
        0x00,0x61,0x73,0x6d, 0x01,0x00,0x00,0x00,
        0x01,0x05, 0x01,0x60,0x00,0x01,0x7b
      )));
    } catch (_) {
      return (wasmSIMDSupportCache = false);
    }
  }

  // Safari, and every browser on iPhone and iPad: AppleWebKit without Chrome/ or Chromium/, as
  // APPLE_WEBKIT_USER_AGENT in src/utils/analysisProfile.ts. Workers have a navigator too.
  function isAppleWebKit() {
    return !isNode() && typeof navigator !== "undefined" &&
      /^(?!.*Chrom(?:e|ium)\/).*AppleWebKit\//.test(String(navigator.userAgent || ""));
  }

  function wasmRelaxedSIMDSupported() {
    if (typeof wasmRelaxedSIMDSupportCache === "boolean") return wasmRelaxedSIMDSupportCache;
    try {
      if (!wasmSIMDSupported()) return (wasmRelaxedSIMDSupportCache = false);
      // Safari 27.3 accepts the instruction below, but on ARM64 it returned a wrong result "in some
      // cases" until a fix in Safari Technology Preview 257 (WebKit 191511930): the engine would
      // misjudge positions without an error. Plain SIMD until a fixed release is known.
      if (isAppleWebKit()) return (wasmRelaxedSIMDSupportCache = false);
      // i32x4.relaxed_dot_i8x16_i7x16_add_s, the instruction the relaxed cores are built around.
      return (wasmRelaxedSIMDSupportCache = WebAssembly.validate(Uint8Array.of(
        0x00,0x61,0x73,0x6d, 0x01,0x00,0x00,0x00,
        0x01,0x08, 0x01,0x60,0x03,0x7b,0x7b,0x7b,0x01,0x7b,
        0x03,0x02, 0x01,0x00,
        0x0a,0x0d, 0x01,0x0b,0x00, 0x20,0x00,0x20,0x01,0x20,0x02, 0xfd,0x93,0x02, 0x0b
      )));
    } catch (_) {
      return (wasmRelaxedSIMDSupportCache = false);
    }
  }

  function isNode() {
    return typeof process !== "undefined" &&
      process.versions &&
      process.versions.node;
  }

  function isWorker() {
    return typeof self !== "undefined" &&
      typeof importScripts === "function" &&
      (typeof document === "undefined");
  }

  function dirname(p) {
    return p.replace(/[\\/][^\\/]*$/, "");
  }

  function reportProgress(onProgress, loaded, total, done) {
    if (typeof onProgress !== "function") return;
    // A reporting failure must never be able to stop the engine booting.
    try { onProgress({ loaded: loaded, total: total, done: done }); } catch (_) {}
  }

  /**
   * Streams the body so the UI can show download progress. `content-length` is the encoded
   * (gzipped) size, so it is only a capacity hint: the buffer grows if needed, and callers
   * showing a percentage must clamp.
   */
  async function readBytes(input, onProgress, signal) {
    if (input instanceof Uint8Array) return input;
    if (isNode()) {
      const fs = require("fs");
      const bytes = fs.readFileSync(input);
      reportProgress(onProgress, bytes.length, bytes.length, true);
      return bytes;
    }
    const res = await fetch(input, { signal });
    if (!res.ok) throw new Error("Failed to fetch NNUE: " + input);
    return readResponseBytes(res, onProgress);
  }

  async function readResponseBytes(res, onProgress) {
    const declared = Number(res.headers.get("content-length"));
    const total = Number.isFinite(declared) && declared > 0 ? declared : 0;
    const canStream = typeof onProgress === "function" && res.body && typeof res.body.getReader === "function";
    if (!canStream) {
      const whole = new Uint8Array(await res.arrayBuffer());
      reportProgress(onProgress, whole.length, whole.length, true);
      return whole;
    }

    const reader = res.body.getReader();
    // Preallocate rather than join chunks, which would hold two 50MB copies at once.
    let bytes = new Uint8Array(total || 1 << 20);
    let loaded = 0;
    reportProgress(onProgress, 0, total, false);
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      const chunk = step.value;
      if (loaded + chunk.length > bytes.length) {
        const grown = new Uint8Array(Math.max(loaded + chunk.length, bytes.length * 2));
        grown.set(bytes.subarray(0, loaded));
        bytes = grown;
      }
      bytes.set(chunk, loaded);
      loaded += chunk.length;
      reportProgress(onProgress, loaded, total, false);
    }
    reportProgress(onProgress, loaded, total || loaded, true);
    return loaded === bytes.length ? bytes : bytes.subarray(0, loaded);
  }

  // The manifest names the matching core/network pair; only hash-verified bodies are reused.
  // Cores are kept per build (two builds per app path); the network is kept by its SHA-256
  // alone, so a core-only rebuild never downloads it again. Quota/private-mode failures just
  // disable caching.
  // `requested` is the manifest if the page asked for it already, else null. `allowQuick` lets a
  // slow first download start on the small network (see QUICK_NETWORK).
  async function loadPublishedAssets(basePath, variant, onProgress, signal, loadWeights, timing, requested, allowQuick) {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const response = (await requested) || await fetch(joinPath(basePath, "engine-assets.json"), { cache: "no-cache", signal });
    if (response.status === 404 || (response.ok && !/json/i.test(response.headers.get("content-type") || ""))) return null;
    if (!response.ok) throw new Error("Failed to fetch engine asset manifest");
    const manifest = await response.json();
    const jsFile = coreMeta(variant).jsFile;
    const wasmFile = jsFile.replace(/\.js$/, ".wasm");
    if (manifest.version !== 1 || !/^[a-f0-9]{64}$/.test(manifest.buildId || "")) throw new Error("Invalid engine asset manifest");
    for (const name of [jsFile, wasmFile, ...(loadWeights ? ["pikafish.nnue"] : [])]) {
      const entry = manifest.assets && manifest.assets[name];
      if (!entry || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.size) || entry.size <= 0) throw new Error("Missing engine asset: " + name);
    }
    timing("manifest-ready");
    const names = engineCacheNames(basePath);
    const full = { cached: false, done: false, loaded: 0 };
    let cache = null;
    let weightsCache = null;
    let legacy = [];
    try {
      cache = await caches.open(names.buildPrefix + manifest.buildId);
      weightsCache = await caches.open(names.weights);
      const keys = await caches.keys();
      const previous = keys.filter(name => name.startsWith(names.buildPrefix) && name !== names.buildPrefix + manifest.buildId);
      await Promise.all(previous.slice(0, Math.max(0, previous.length - 1)).map(name => caches.delete(name)));
      legacy = keys.filter(name => name.startsWith(names.legacyPrefix));
    } catch (_) {}
    async function find(store, href, searchLegacy) {
      if (store) {
        const hit = await store.match(href);
        if (hit) return { response: hit, store, owned: true };
      }
      // Caches from before the network had its own still hold it under the same URL.
      for (const name of searchLegacy ? legacy : []) {
        const old = await caches.open(name);
        const hit = await old.match(href);
        if (hit) return { response: hit, store: old, owned: false };
      }
      return null;
    }
    async function get(name, progress) {
      const entry = manifest.assets[name];
      const url = new URL(joinPath(basePath, name), self.location.href);
      url.searchParams.set("pikafish-sha256", entry.sha256);
      const isWeights = name === "pikafish.nnue";
      // The small network is of no use once the full one is here, so it is not kept.
      const store = isWeights ? weightsCache : name === QUICK_NETWORK ? null : cache;
      let cached = null;
      try { cached = await find(store, url.href, isWeights); } catch (_) {}
      if (isWeights) full.cached = Boolean(cached);
      const result = cached ? cached.response : await fetch(url.href, { cache: "no-cache", signal });
      if (!result.ok) throw new Error("Failed to fetch engine asset: " + name);
      const bytes = await readResponseBytes(result, progress);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
      if (bytes.length !== entry.size || hash !== entry.sha256) {
        try { if (cached) await cached.store.delete(url.href); } catch (_) {}
        throw new Error("Engine asset integrity mismatch: " + name + ". Reload to fetch the current build.");
      }
      if (!(cached && cached.owned) && store) {
        try { await store.put(url.href, new Response(bytes, { headers: { "Content-Length": String(bytes.length) } })); } catch (_) {}
      }
      if (isWeights && store && (legacy.length || !(cached && cached.owned))) {
        // One network per app path: drop superseded ones and the pre-split caches. Only after storing
        // one: WebKit reads the whole 50MB entry to list a cache, 0.3s of every warm start.
        try {
          for (const request of await store.keys()) if (request.url !== url.href) await store.delete(request);
          await Promise.all(legacy.map(old => caches.delete(old)));
        } catch (_) {}
      }
      return bytes;
    }
    // Attach all rejection handlers immediately, including for a failed sibling.
    const weights = loadWeights ? get("pikafish.nnue", progress => { full.loaded = progress.loaded; reportProgress(onProgress, progress.loaded, progress.total, progress.done); })
      .then(bytes => { full.done = true; timing("weights-ready"); return { bytes }; }, error => { full.done = true; return { error }; }) : null;
    const quick = allowQuick && weights && manifest.assets[QUICK_NETWORK] ? new Promise(resolve => { setTimeout(resolve, QUICK_NETWORK_AFTER_MS); })
      .then(() => full.cached || full.done || full.loaded * 2 > manifest.assets["pikafish.nnue"].size ? null : get(QUICK_NETWORK))
      .catch(() => null) : null;
    const all = await Promise.all([get(jsFile), get(wasmFile)]);
    timing("core-download-ready");
    const coreUrl = URL.createObjectURL(new Blob([all[0]], { type: "application/javascript" }));
    return { coreUrl, wasmBinary: all[1], nnuePromise: weights, quickPromise: quick };
  }

  // A 3MB network the engine can start on while the 50MB one downloads; the full one replaces it
  // between searches. Only asked for when the full one is not cached and not half here by then.
  const QUICK_NETWORK = "pikafish-quick.nnue";
  const QUICK_NETWORK_AFTER_MS = 1500;

  // Mirrored by src/utils/engineAssetPrefetch.ts, which fills the weights cache while idle.
  function engineCacheNames(basePath) {
    const scope = encodeURIComponent(new URL(basePath, self.location.href).pathname);
    return {
      buildPrefix: "pikafish-assets-v2-" + scope + "-",
      weights: "pikafish-weights-sha256-v1-" + scope,
      legacyPrefix: "pikafish-assets-v1-" + scope + "-"
    };
  }

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new Error("Expected Uint8Array, ArrayBuffer, or TypedArray view");
  }

  function linePredicate(matcher) {
    if (typeof matcher === "function") return matcher;
    if (matcher instanceof RegExp) return function(line) { return matcher.test(line); };
    return function(line) { return line === String(matcher); };
  }

  function defaultBasePath() {
    if (isNode()) return __dirname;
    if (typeof self !== "undefined" && self.location) {
      const url = self.location.href.split("#")[0];
      return dirname(url);
    }
    return ".";
  }

  function joinPath(base, file) {
    if (isNode()) {
      const path = require("path");
      return path.join(base, file);
    }
    return String(base).replace(/\/+$/, "") + "/" + file;
  }

  // A request names the threading; SIMD is the best the browser and build allow, so
  // "threaded-simd" becomes "threaded-relaxed-simd" unless `allowRelaxedSIMD` is false.
  // A caller's own core was built for the variant it named, so it moves to relaxed SIMD
  // only when `allowRelaxedSIMD` is true.
  function resolveVariant(opts) {
    const requested = String((opts && opts.variant) || "auto").trim();
    const simdOK = BUILD_HAS_SIMD && !(opts && opts.allowSIMD === false) && wasmSIMDSupported();
    const ownCore = !!(opts && (opts.coreFactory || opts.coreJsPath || opts.coreScript || opts.coreScripts));
    const relaxedAllowed = ownCore ? opts.allowRelaxedSIMD === true : !(opts && opts.allowRelaxedSIMD === false);
    const relaxedOK = simdOK && relaxedAllowed && wasmRelaxedSIMDSupported();
    const threadOK = isNode() ? true : wasmThreadsSupported();
    const threaded = requested.indexOf("single") !== 0 && threadOK;
    const base = threaded ? "threaded" : "single";
    return relaxedOK ? base + "-relaxed-simd" : simdOK ? base + "-simd" : base;
  }

  function coreMeta(variant) {
    switch (variant) {
      case "single":
        return { jsFile: "pikafish-core-single.js", globalName: "PikafishCoreSingle" };
      case "single-simd":
        return { jsFile: "pikafish-core-single-simd.js", globalName: "PikafishCoreSingleSimd" };
      case "single-relaxed-simd":
        return { jsFile: "pikafish-core-single-relaxed-simd.js", globalName: "PikafishCoreSingleRelaxedSimd" };
      case "threaded-simd":
        return { jsFile: "pikafish-core-simd.js", globalName: "PikafishCoreSimd" };
      case "threaded-relaxed-simd":
        return { jsFile: "pikafish-core-relaxed-simd.js", globalName: "PikafishCoreRelaxedSimd" };
      case "threaded":
      default:
        return { jsFile: "pikafish-core.js", globalName: "PikafishCore" };
    }
  }

  function isThreadedVariant(variant) {
    return String(variant || "").indexOf("threaded") === 0;
  }

  function clampInt(n, min, max) {
    const v = Number(n);
    if (!Number.isFinite(v)) return min;
    return Math.min(max, Math.max(min, Math.trunc(v)));
  }

  function createLineHistory(limit) {
    const capacity = clampInt(limit, 1, 20000);
    const ring = new Array(capacity);
    let size = 0;
    let head = 0;

    function push(line) {
      if (size < capacity) {
        ring[size++] = line;
        return;
      }
      ring[head] = line;
      head = (head + 1) % capacity;
    }

    function find(pred) {
      const start = size === capacity ? head : 0;
      for (let i = 0; i < size; i++) {
        const line = ring[(start + i) % capacity];
        if (pred(line)) return line;
      }
      return null;
    }

    return { push, find };
  }

  function detectHardwareThreads() {
    if (Number.isFinite(hardwareThreadsCache) && hardwareThreadsCache >= 1) {
      return hardwareThreadsCache;
    }
    if (isNode()) {
      try {
        const os = require("os");
        hardwareThreadsCache = Math.max(1, os.cpus().length || 1);
        return hardwareThreadsCache;
      } catch (_) {
        hardwareThreadsCache = 1;
        return hardwareThreadsCache;
      }
    }
    if (typeof navigator !== "undefined" && Number.isFinite(navigator.hardwareConcurrency)) {
      hardwareThreadsCache = Math.max(1, Math.trunc(navigator.hardwareConcurrency));
      return hardwareThreadsCache;
    }
    hardwareThreadsCache = 1;
    return hardwareThreadsCache;
  }

  function detectMemoryHintMB() {
    if (Number.isFinite(memoryHintMBCache) && memoryHintMBCache >= 0) {
      return memoryHintMBCache;
    }
    if (isNode()) {
      try {
        const os = require("os");
        memoryHintMBCache = Math.max(256, Math.trunc(os.totalmem() / (1024 * 1024)));
        return memoryHintMBCache;
      } catch (_) {
        memoryHintMBCache = 0;
        return memoryHintMBCache;
      }
    }
    if (typeof navigator !== "undefined" && Number.isFinite(navigator.deviceMemory)) {
      memoryHintMBCache = Math.max(256, Math.trunc(navigator.deviceMemory * 1024));
      return memoryHintMBCache;
    }
    memoryHintMBCache = 0;
    return memoryHintMBCache;
  }

  function recommendedHashMB(opts) {
    if (opts && opts.autoHashMB === false) return null;
    if (opts && Number.isFinite(Number(opts.hashMB))) {
      return clampInt(Number(opts.hashMB), 1, 4096);
    }
    const memMB = detectMemoryHintMB();
    if (!memMB) return 64;
    // Keep defaults browser-safe while allowing larger desktop caches.
    return clampInt(Math.floor(memMB / 16), 32, 256);
  }

  /**
   * Pthread pool size of the threaded cores; must match `WASM_PTHREAD_POOL_SIZE` in
   * build-pikafish.sh (checked by test-engine-contract). In a browser, more threads than the
   * pool silently hangs the engine (no `readyok`). Node is not clamped.
   */
  const WASM_PTHREAD_POOL_SIZE = 12;

  /** Kept below the pool: Pikafish needs spare threads, and going over hangs silently. */
  const MAX_BROWSER_THREADS = WASM_PTHREAD_POOL_SIZE - 4;

  /**
   * Workers to prewarm for an engine that will run at most `threads` threads. A resize starts the
   * new threads before the old ones are back in the pool, and a review that starts and stops at
   * once goes N -> 1 -> N, so 2N + 1 can be out together. Phones run two or three threads, and
   * each idle worker costs them memory.
   */
  function poolSizeFor(threads) {
    return Math.min(WASM_PTHREAD_POOL_SIZE, 2 * threads + 2);
  }

  function recommendedThreads(opts, variant) {
    if (!isThreadedVariant(variant)) return 1;
    // Clamp explicit requests too, or a too-high value gives a worker that never becomes ready.
    const ceiling = isNode() ? 64 : MAX_BROWSER_THREADS;
    if (opts && Number.isFinite(Number(opts.threads))) {
      return clampInt(Number(opts.threads), 1, ceiling);
    }
    const defaultMaxThreads = isNode() ? 8 : MAX_BROWSER_THREADS;
    const maxAutoThreads = clampInt((opts && opts.maxAutoThreads) || defaultMaxThreads, 1, ceiling);
    const hw = detectHardwareThreads();
    const target = isNode() ? hw : Math.max(1, hw - 1);
    return clampInt(target, 1, maxAutoThreads);
  }

  function getCoreFactory(opts) {
    if (opts && opts.coreFactory) return opts.coreFactory;
    const meta = coreMeta(opts.variant);
    if (isNode()) {
      const path = require("path");
      const corePath = (opts && opts.coreJsPath) || path.join(opts.basePath || __dirname, meta.jsFile);
      return require(corePath);
    }
    if (typeof self !== "undefined" && typeof self[meta.globalName] !== "undefined") return self[meta.globalName];
    throw new Error(meta.globalName + " not found. Load " + meta.jsFile + " first.");
  }

  async function createEngine(opts) {
    // A copy: what the engine no longer needs is dropped from it below.
    opts = { ...opts };
    const variant = resolveVariant(opts);
    const basePath = opts.basePath || defaultBasePath();
    const coreFactory = getCoreFactory({ ...opts, basePath, variant });
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const timing = phase => {
      if (typeof opts.onStartupTiming === "function") {
        try { opts.onStartupTiming({ phase, elapsedMs: (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt }); } catch (_) {}
      }
    };
    const downloadAbort = typeof AbortController === "function" ? new AbortController() : null;
    timing("core-start");
    let prefetched = opts.nnuePromise || (opts.nnueBytes ? Promise.resolve({ bytes: opts.nnueBytes }) :
      !isNode() && opts.autoLoadNNUE !== false ? readBytes(opts.nnuePath || joinPath(basePath, "pikafish.nnue"), opts.onAssetProgress, downloadAbort && downloadAbort.signal)
        .then(bytes => { timing("weights-ready"); return { bytes }; }, error => ({ error })) : null);
    const listeners = new Set();
    const messageEventListeners = new Set();
    const maxLineHistory = clampInt((opts && opts.lineHistoryMax) || 2000, 10, 20000);
    const lineHistory = createLineHistory(maxLineHistory);
    const pending = [];
    let pendingHead = 0;
    let searching = false;
    let quitting = false;
    let mod;
    let onmessageHandler = null;

    function emit(line) {
      const text = String(line);
      lineHistory.push(text);
      for (const fn of listeners) fn(text);
      if (typeof onmessageHandler !== "function" && messageEventListeners.size === 0) return;
      const evt = { data: text };
      if (typeof onmessageHandler === "function") {
        try { onmessageHandler(evt); } catch (_) {}
      }
      for (const fn of messageEventListeners) {
        try { fn(evt); } catch (_) {}
      }
    }

    function maybeFlush() {
      if (searching || pendingHead >= pending.length) return;
      while (pendingHead < pending.length && !searching) {
        const cmd = pending[pendingHead++];
        if (typeof cmd === "function") cmd();
        else rawSend(cmd);
      }
      if (pendingHead && (pendingHead === pending.length || (pendingHead >= 64 && pendingHead * 2 >= pending.length))) {
        pending.splice(0, pendingHead);
        pendingHead = 0;
      }
    }

    function onLine(line) {
      emit(line);
      if (/^bestmove\b/.test(line)) {
        searching = false;
        maybeFlush();
      }
    }

    const meta = coreMeta(variant);
    try { mod = await coreFactory({
      listener: onLine,
      // Pthread workers must load the core script, not this wrapper.
      mainScriptUrlOrBlob: !isNode() ? opts.coreUrl || joinPath(basePath, meta.jsFile) : undefined,
      ...(opts.wasmBinary ? { wasmBinary: opts.wasmBinary } : {}),
      // Only when the caller fixed the thread count: an engine may be resized up to its pool.
      ...(!isNode() && isThreadedVariant(variant) && Number.isFinite(Number(opts.threads))
        ? { pthreadPoolSize: poolSizeFor(recommendedThreads(opts, variant)) } : {}),
      locateFile: function(file) {
        if (file.endsWith(".wasm") || file.endsWith(".worker.js")) {
          return joinPath(basePath, file);
        }
        return file;
      }
    }); } catch (error) {
      if (downloadAbort) downloadAbort.abort();
      throw error;
    }
    timing("core-ready");

    let networksLoaded = 0;
    async function loadNNUE(nnueSource, initialBytes) {
      // The engine ignores an EvalFile with the name it already has, so a replacement gets its own.
      const target = "/pikafish" + (networksLoaded++ || "") + ".nnue";
      const source = nnueSource || opts.nnuePath || joinPath(basePath, "pikafish.nnue");
      const bytes = initialBytes || await readBytes(
        source,
        opts.onAssetProgress
      );
      try {
        mod.FS.unlink(target);
      } catch (_) {}
      // Let MEMFS adopt the downloaded buffer instead of copying it, but never caller-owned data
      // or a buffer with lots of spare capacity from a grown stream.
      const canOwn = !(source instanceof Uint8Array)
        && bytes.buffer.byteLength - bytes.byteLength <= 64 * 1024;
      mod.FS.writeFile(target, bytes, { canOwn });
      rawSend("setoption name EvalFile value " + target);
      // The engine has unpacked it into its own memory; the file would hold 50MB for nothing.
      try { mod.FS.unlink(target); } catch (_) {}
      return target;
    }

    function rawSend(cmd) {
      mod.ccall("command", null, ["string"], [cmd]);
      if (/^quit\b/.test(cmd)) quitting = true;
    }

    function postMessage(cmd) {
      cmd = String(cmd).trim();
      if (!cmd) return;
      if (/^go\b/.test(cmd)) {
        searching = true;
        rawSend(cmd);
        return;
      }
      if (searching && (/^setoption\b/.test(cmd) || /^position\b/.test(cmd) || /^ucinewgame\b/.test(cmd))) {
        pending.push(cmd);
        return;
      }
      rawSend(cmd);
    }

    if (opts.autoTune !== false) {
      const threads = recommendedThreads(opts, variant);
      const hashMB = recommendedHashMB(opts);
      if (threads >= 1) rawSend("setoption name Threads value " + threads);
      if (hashMB && hashMB >= 1) rawSend("setoption name Hash value " + hashMB);
    }

    let quickNetwork = false;
    if (opts.autoLoadNNUE !== false) {
      const full = prefetched;
      // Never settles without a small network: the full one, or its failure, then decides.
      const quick = full && opts.quickPromise ? opts.quickPromise.then(bytes => bytes ? { bytes, quick: true } : new Promise(() => {})) : null;
      let downloaded = quick ? await Promise.race([full, quick]) : full ? await full : null;
      // Every reference to the 50MB download has to go for it to be freed.
      prefetched = null;
      opts.nnuePromise = opts.nnueBytes = opts.wasmBinary = opts.quickPromise = null;
      if (downloaded && downloaded.error) throw downloaded.error;
      await loadNNUE(opts.nnuePath, downloaded && downloaded.bytes);
      quickNetwork = Boolean(downloaded && downloaded.quick);
      if (quickNetwork) full.then(({ bytes, error }) => {
        if (!error) {
          // Before any search asked for from now on; one that is running ends on the small network.
          pending.push(() => { loadNNUE(opts.nnuePath, bytes); rawSend("setoption name Clear Hash"); bytes = null; });
          maybeFlush();
          quickNetwork = false;
        }
        if (typeof opts.onFullNetwork === "function") opts.onFullNetwork(error || null);
      });
      downloaded = null;
      timing("network-installed");
    }

    function waitForLine(matcher, waitOpts) {
      const pred = linePredicate(matcher);
      const timeoutMs = (waitOpts && waitOpts.timeoutMs) || 30000;
      // `fresh` barriers must see a new acknowledgment, not one already in history.
      const cached = waitOpts && waitOpts.fresh ? null : lineHistory.find(pred);
      if (cached !== null) return Promise.resolve(cached);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error("Timed out waiting for engine output"));
        }, timeoutMs);

        function onLine(line) {
          let matched = false;
          try { matched = !!pred(line); } catch (e) {
            cleanup();
            reject(e);
            return;
          }
          if (!matched) return;
          cleanup();
          resolve(line);
        }

        function cleanup() {
          clearTimeout(timer);
          listeners.delete(onLine);
        }

        listeners.add(onLine);
      });
    }

    function readFile(path, fsOpts) {
      const encoding = fsOpts && fsOpts.encoding === "utf8" ? "utf8" : "binary";
      const out = mod.FS.readFile(path, { encoding: encoding === "utf8" ? "utf8" : "binary" });
      if (encoding === "utf8") return String(out);
      return out instanceof Uint8Array ? out : new Uint8Array(out);
    }

    function writeFile(path, data, fsOpts) {
      const encoding = fsOpts && fsOpts.encoding === "utf8" ? "utf8" : (typeof data === "string" ? "utf8" : "binary");
      if (encoding === "utf8") {
        mod.FS.writeFile(path, String(data));
      } else {
        mod.FS.writeFile(path, toUint8Array(data));
      }
      return path;
    }

    function unlink(path) {
      mod.FS.unlink(path);
    }

    function mkdir(path) {
      if (!path) return;
      if (typeof mod.FS.mkdirTree === "function") {
        mod.FS.mkdirTree(path);
        return;
      }
      const parts = String(path).split("/").filter(Boolean);
      let cur = "";
      for (const part of parts) {
        cur += "/" + part;
        try { mod.FS.mkdir(cur); } catch (_) {}
      }
    }

    function readdir(path) {
      return mod.FS.readdir(path);
    }

    return {
      variant,
      /** Whether the engine still runs on the small network. */
      get quickNetwork() { return quickNetwork; },
      postMessage,
      command: postMessage,
      send: postMessage,
      loadNNUE,
      waitForLine,
      async uci(waitOpts) {
        const p = waitForLine(/^uciok$/, { ...waitOpts, fresh: true });
        postMessage("uci");
        await p;
      },
      async isReady(waitOpts) {
        const p = waitForLine(/^readyok$/, { ...waitOpts, fresh: true });
        postMessage("isready");
        await p;
      },
      setOption(name, value) {
        if (typeof value === "boolean") value = value ? "true" : "false";
        postMessage("setoption name " + name + (typeof value === "undefined" ? "" : " value " + value));
      },
      readFile,
      writeFile,
      unlink,
      mkdir,
      readdir,
      addMessageListener(fn) { listeners.add(fn); },
      removeMessageListener(fn) { listeners.delete(fn); },
      addEventListener(type, fn) {
        if (type === "message") messageEventListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === "message") messageEventListeners.delete(fn);
      },
      get onmessage() { return onmessageHandler; },
      set onmessage(fn) { onmessageHandler = typeof fn === "function" ? fn : null; },
      async terminate() {
        if (!quitting) {
          try { postMessage("quit"); } catch (_) {}
        }
        try {
          if (typeof mod.terminate === "function") mod.terminate();
        } catch (_) {}
      }
    };
  }

  async function createWorkerEngine(opts) {
    if (isNode()) {
      throw new Error("createWorkerEngine() is browser-only");
    }
    if (typeof Worker !== "function") {
      throw new Error("Web Workers are not supported in this environment");
    }

    opts = opts || {};
    const basePath = opts.basePath || defaultBasePath();
    const wrapperScript = opts.workerScript || joinPath(basePath, "pikafish.js");
    const requestedVariant = opts.variant || "auto";
    const bootstrapVariant = resolveVariant({ variant: requestedVariant, allowSIMD: opts.allowSIMD, allowRelaxedSIMD: opts.allowRelaxedSIMD,
      coreScript: opts.coreScript, coreScripts: opts.coreScripts });
    const coreScript = opts.coreScript || joinPath(basePath, coreMeta(bootstrapVariant).jsFile);
    const coreScripts = opts.coreScripts || null;

    const listeners = new Set();
    const messageEventListeners = new Set();
    const errorEventListeners = new Set();
    const maxLineHistory = clampInt((opts && opts.lineHistoryMax) || 2000, 10, 20000);
    const lineHistory = createLineHistory(maxLineHistory);
    const pendingRequests = new Map();
    let worker;
    let terminated = false;
    let activeVariant = bootstrapVariant;
    let quickNetwork = false;
    let nextRequestId = 1;
    let onmessageHandler = null;
    let onerrorHandler = null;

    function emit(line) {
      const text = String(line);
      lineHistory.push(text);
      for (const fn of listeners) fn(text);
      if (typeof onmessageHandler !== "function" && messageEventListeners.size === 0) return;
      const evt = { data: text };
      if (typeof onmessageHandler === "function") {
        try { onmessageHandler(evt); } catch (_) {}
      }
      for (const fn of messageEventListeners) {
        try { fn(evt); } catch (_) {}
      }
    }

    function emitError(errorLike) {
      const err = errorLike instanceof Error ? errorLike : new Error(String(errorLike));
      if (typeof onerrorHandler === "function") {
        try { onerrorHandler(err); } catch (_) {}
      }
      for (const fn of errorEventListeners) {
        try { fn(err); } catch (_) {}
      }
    }

    function rejectPendingRequests(err) {
      const e = err instanceof Error ? err : new Error(String(err));
      for (const req of pendingRequests.values()) {
        clearTimeout(req.timer);
        req.reject(e);
      }
      pendingRequests.clear();
    }

    function callWorker(op, payload, callOpts) {
      if (terminated && !(callOpts && callOpts.allowTerminated)) {
        return Promise.reject(new Error("Worker engine already terminated"));
      }
      const requestId = nextRequestId++;
      const timeoutMs = (callOpts && callOpts.timeoutMs) || 30000;
      const transfer = (callOpts && callOpts.transfer) || [];

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingRequests.delete(requestId);
          reject(new Error("Timed out in worker op: " + op));
        }, timeoutMs);

        pendingRequests.set(requestId, { resolve, reject, timer });

        try {
          worker.postMessage({ type: "rpc", op, requestId, ...(payload || {}) }, transfer);
        } catch (e) {
          clearTimeout(timer);
          pendingRequests.delete(requestId);
          reject(e);
        }
      });
    }

    let cleanupStartup = function() {};
    const started = new Promise((resolve, reject) => {
      let settled = false;
      let timer;
      let startupBytes = 0;
      const signal = opts.signal;

      function armStartupTimeout() {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("Timed out initializing Pikafish worker"));
        }, opts.initTimeoutMs || 60000);
      }

      function cleanup() {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", abortStartup);
      }
      cleanupStartup = cleanup;

      function abortStartup() {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new DOMException("Pikafish startup cancelled", "AbortError"));
      }

      if (signal && signal.aborted) { abortStartup(); return; }
      worker = new Worker(wrapperScript);
      if (signal) signal.addEventListener("abort", abortStartup, { once: true });

      worker.onmessage = function(event) {
        const data = event.data;
        if (data && typeof data === "object" && data.type) {
          if (data.type === "rpcResult" && typeof data.requestId === "number") {
            const req = pendingRequests.get(data.requestId);
            if (req) {
              pendingRequests.delete(data.requestId);
              clearTimeout(req.timer);
              if (data.ok) req.resolve(data);
              else req.reject(new Error(data.message || ("Worker RPC failed: " + (data.op || "unknown"))));
            }
            return;
          }
          if (data.type === "assetProgress") {
            // Opt-in inactivity deadline; only a larger byte count renews it.
            if (!settled && opts.extendInitTimeoutOnProgress === true &&
                Number.isFinite(data.loaded) && data.loaded > startupBytes) {
              startupBytes = data.loaded;
              armStartupTimeout();
            }
            // Worker fetches are invisible to the page, so this is the only progress signal.
            if (typeof opts.onAssetProgress === "function") {
              try {
                opts.onAssetProgress({ loaded: data.loaded, total: data.total, done: data.done });
              } catch (_) {}
            }
            return;
          }
          if (data.type === "startupTiming") {
            if (typeof opts.onStartupTiming === "function") {
              try { opts.onStartupTiming({ phase: data.phase, elapsedMs: data.elapsedMs }); } catch (_) {}
            }
            return;
          }
          if (data.type === "inited") {
            activeVariant = data.variant || activeVariant;
            quickNetwork = data.quickNetwork === true;
            settled = true;
            cleanup();
            resolve();
            return;
          }
          if (data.type === "fullNetwork") {
            quickNetwork = false;
            if (typeof opts.onFullNetwork === "function") {
              try { opts.onFullNetwork(); } catch (_) {}
            }
            return;
          }
          if (data.type === "error") {
            const err = new Error(data.message || "Worker engine error");
            if (!settled) {
              settled = true;
              cleanup();
              reject(err);
            } else {
              emit("[worker-error] " + err.message);
              emitError(err);
            }
            return;
          }
          return;
        }
        emit(String(data));
      };

      worker.onerror = function(err) {
        if (err && typeof err.preventDefault === "function") {
          try { err.preventDefault(); } catch (_) {}
        }
        const e = err && err.error ? err.error : new Error(err.message || "Worker error");
        if (!settled) {
          settled = true;
          cleanup();
          reject(e);
        } else {
          emit("[worker-error] " + e.message);
          emitError(e);
        }
        return true;
      };

      armStartupTimeout();

      worker.postMessage({
        type: "init",
        basePath,
        nnuePath: opts.nnuePath || joinPath(basePath, "pikafish.nnue"),
        variant: requestedVariant,
        bootstrapVariant,
        allowSIMD: opts.allowSIMD,
        // The page chose the core (and named its script); the worker must not choose again.
        allowRelaxedSIMD: bootstrapVariant.indexOf("relaxed-simd") !== -1,
        autoLoadNNUE: opts.autoLoadNNUE !== false,
        autoTune: opts.autoTune !== false,
        maxAutoThreads: opts.maxAutoThreads,
        threads: opts.threads,
        autoHashMB: opts.autoHashMB,
        hashMB: opts.hashMB,
        reportAssetProgress: typeof opts.onAssetProgress === "function" || opts.extendInitTimeoutOnProgress === true,
        reportStartupTiming: typeof opts.onStartupTiming === "function",
        useAssetManifest: opts.assetManifest === true || (opts.assetManifest !== false && !opts.coreScript && !opts.coreScripts && !opts.nnuePath && !opts.workerScript),
        manifestFromPage: Boolean(opts.manifestResponse),
        quickNetwork: opts.quickNetwork === true,
        coreScript,
        coreScripts
      });
      // A page that asked for the manifest while this script loaded saves the worker a round trip.
      // Whatever goes wrong here, the worker asks for it itself.
      if (opts.manifestResponse) {
        const target = worker;
        Promise.resolve(opts.manifestResponse)
          .then(async response => response && (response.status === 200 || response.status === 404) && { status: response.status, type: response.headers.get("content-type") || "", body: await response.text() })
          .catch(() => null)
          .then(manifest => { target.postMessage({ type: "manifest", manifest }); });
      }
    });

    await started.catch(function(error) {
      cleanupStartup();
      // The caller has no handle to terminate until startup resolves, so clean up here.
      terminated = true;
      if (worker) {
        worker.onmessage = null;
        // WebKit can deliver a cancelled load's error after termination.
        worker.onerror = function(event) { event.preventDefault(); };
        try { worker.terminate(); } catch (_) {}
      }
      rejectPendingRequests(error);
      throw error;
    });

    return {
      get variant() { return activeVariant; },
      /** With `quickNetwork: true`: whether the full network is still on its way. `onFullNetwork` says when it has come. */
      get quickNetwork() { return quickNetwork; },
      postMessage(cmd) {
        if (terminated) throw new Error("Worker engine already terminated");
        worker.postMessage(String(cmd));
      },
      command(cmd) { this.postMessage(cmd); },
      send(cmd) { this.postMessage(cmd); },
      waitForLine(matcher, waitOpts) {
        const pred = linePredicate(matcher);
        const timeoutMs = (waitOpts && waitOpts.timeoutMs) || 30000;
        // Mirror the direct engine's fresh command-barrier semantics.
        const cached = waitOpts && waitOpts.fresh ? null : lineHistory.find(pred);
        if (cached !== null) return Promise.resolve(cached);
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            cleanup();
            reject(new Error("Timed out waiting for engine output"));
          }, timeoutMs);

          function onLine(line) {
            let matched = false;
            try { matched = !!pred(line); } catch (e) {
              cleanup();
              reject(e);
              return;
            }
            if (!matched) return;
            cleanup();
            resolve(line);
          }

          function cleanup() {
            clearTimeout(timer);
            listeners.delete(onLine);
          }

          listeners.add(onLine);
        });
      },
      async uci(waitOpts) {
        const p = this.waitForLine(/^uciok$/, { ...waitOpts, fresh: true });
        this.postMessage("uci");
        await p;
      },
      async isReady(waitOpts) {
        const p = this.waitForLine(/^readyok$/, { ...waitOpts, fresh: true });
        this.postMessage("isready");
        await p;
      },
      setOption(name, value) {
        if (typeof value === "boolean") value = value ? "true" : "false";
        this.postMessage("setoption name " + name + (typeof value === "undefined" ? "" : " value " + value));
      },
      async loadNNUE(nnuePath) {
        await callWorker("loadNNUE", { path: nnuePath || joinPath(basePath, "pikafish.nnue") }, { timeoutMs: 120000 });
      },
      async readFile(path, fsOpts) {
        const encoding = fsOpts && fsOpts.encoding === "utf8" ? "utf8" : "binary";
        const res = await callWorker("fsRead", { path, encoding }, { timeoutMs: 120000 });
        if (encoding === "utf8") return String(res.text || "");
        if (res.buffer instanceof ArrayBuffer) return new Uint8Array(res.buffer);
        return new Uint8Array(0);
      },
      async writeFile(path, data, fsOpts) {
        const encoding = fsOpts && fsOpts.encoding === "utf8" ? "utf8" : (typeof data === "string" ? "utf8" : "binary");
        if (encoding === "utf8") {
          await callWorker("fsWrite", { path, encoding, text: String(data) }, { timeoutMs: 120000 });
          return path;
        }
        const bytes = toUint8Array(data);
        const copy = bytes.slice();
        await callWorker("fsWrite", { path, encoding, buffer: copy.buffer }, { timeoutMs: 120000, transfer: [copy.buffer] });
        return path;
      },
      async unlink(path) {
        await callWorker("fsUnlink", { path });
      },
      async mkdir(path) {
        await callWorker("fsMkdir", { path });
      },
      async readdir(path) {
        const res = await callWorker("fsReaddir", { path });
        return Array.isArray(res.entries) ? res.entries : [];
      },
      addMessageListener(fn) { listeners.add(fn); },
      removeMessageListener(fn) { listeners.delete(fn); },
      addEventListener(type, fn) {
        if (type === "message") messageEventListeners.add(fn);
        else if (type === "error") errorEventListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === "message") messageEventListeners.delete(fn);
        else if (type === "error") errorEventListeners.delete(fn);
      },
      get onmessage() { return onmessageHandler; },
      set onmessage(fn) { onmessageHandler = typeof fn === "function" ? fn : null; },
      get onerror() { return onerrorHandler; },
      set onerror(fn) { onerrorHandler = typeof fn === "function" ? fn : null; },
      async terminate() {
        if (terminated) return;
        terminated = true;
        try {
          await callWorker("terminate", {}, { allowTerminated: true, timeoutMs: 5000 });
        } catch (_) {}
        rejectPendingRequests(new Error("Worker engine terminated"));
        try { worker.terminate(); } catch (_) {}
      }
    };
  }

  createEngine.wasmThreadsSupported = wasmThreadsSupported;
  createEngine.wasmSIMDSupported = wasmSIMDSupported;
  createEngine.wasmSimdSupported = wasmSIMDSupported;
  createEngine.wasmRelaxedSIMDSupported = wasmRelaxedSIMDSupported;
  createEngine.createWorkerEngine = createWorkerEngine;

  if (isNode()) {
    module.exports = createEngine;
    module.exports.createWorkerEngine = createWorkerEngine;
    module.exports.wasmThreadsSupported = wasmThreadsSupported;
    module.exports.wasmSIMDSupported = wasmSIMDSupported;
    module.exports.wasmSimdSupported = wasmSIMDSupported;
    module.exports.wasmRelaxedSIMDSupported = wasmRelaxedSIMDSupported;
    return;
  }

    if (isWorker()) {
      let enginePromise = null;
      let basePathOverride = null;
      let nnuePathOverride = null;
      let variantOverride = "auto";
      let allowSIMDOverride = undefined;
      let allowRelaxedSIMDOverride = undefined;
      let autoLoadNNUEOverride = true;
      let autoTuneOverride = true;
      let maxAutoThreadsOverride = undefined;
      let threadsOverride = undefined;
      let autoHashMBOverride = true;
      let hashMBOverride = undefined;
      let reportAssetProgressOverride = false;
      let publishedAssets = null;
      let receiveManifest = null;
      let startupBegan = 0;
      let reportStartupTimings = false;
      let lastPostedAssetProgress = null;
      let forwardAttached = false;

    function postStartupTiming(phase) {
      if (reportStartupTimings) self.postMessage({ type: "startupTiming", phase, elapsedMs: performance.now() - startupBegan });
    }

    function postAssetProgress(progress) {
      if (!reportAssetProgressOverride) return;
      // Throttle to the UI's 1 MiB step to avoid flooding the main thread; always post
      // start, completion, total changes and resets.
      const previous = lastPostedAssetProgress;
      if (previous && progress.done === previous.done && progress.total === previous.total &&
          progress.loaded >= previous.loaded && progress.loaded - previous.loaded < 1024 * 1024) return;
      try {
        self.postMessage({
          type: "assetProgress",
          loaded: progress.loaded,
          total: progress.total,
          done: progress.done
        });
        lastPostedAssetProgress = progress;
      } catch (_) {}
    }

    function ensureEngine() {
      if (!enginePromise) {
        enginePromise = createEngine({
            basePath: basePathOverride || defaultBasePath(),
            nnuePath: nnuePathOverride || null,
            variant: variantOverride,
            allowSIMD: allowSIMDOverride,
            allowRelaxedSIMD: allowRelaxedSIMDOverride,
            autoLoadNNUE: autoLoadNNUEOverride,
            autoTune: autoTuneOverride,
            maxAutoThreads: maxAutoThreadsOverride,
            threads: threadsOverride,
            autoHashMB: autoHashMBOverride,
            hashMB: hashMBOverride,
            ...(publishedAssets || {}),
            onStartupTiming: entry => postStartupTiming(entry.phase),
            onFullNetwork: error => error ? postWorkerError(error) : self.postMessage({ type: "fullNetwork" }),
            onAssetProgress: reportAssetProgressOverride ? postAssetProgress : undefined
          });
        }
        return enginePromise;
    }

    function attachForwarder(engine) {
      if (forwardAttached) return;
      forwardAttached = true;
      engine.addMessageListener(function(line) {
        self.postMessage(String(line));
      });
    }

    function postRpcOk(requestId, op, payload, transfer) {
      self.postMessage({ type: "rpcResult", requestId, op, ok: true, ...(payload || {}) }, transfer || []);
    }

    /** Message and stack: Firefox and Safari leave the message out of `stack`, Chromium starts it with it. */
    function errorText(errorLike) {
      const message = errorLike && errorLike.message ? String(errorLike.message) : "";
      const stack = errorLike && errorLike.stack ? String(errorLike.stack) : "";
      if (message && stack && !stack.includes(message)) return message + "\n" + stack;
      return stack || message;
    }

    function postRpcErr(requestId, op, error) {
      self.postMessage({
        type: "rpcResult",
        requestId,
        op,
        ok: false,
        message: errorText(error) || String(error)
      });
    }

    let lastWorkerErrorMessage = "";
    let lastWorkerErrorAt = 0;

    function workerErrorMessage(errorLike, fallback) {
      const text = errorText(errorLike);
      if (text) return text;
      if (typeof fallback !== "undefined") return String(fallback);
      return String(errorLike);
    }

    function postWorkerError(errorLike, fallback) {
      const message = workerErrorMessage(errorLike, fallback);
      const now = Date.now();
      if (message === lastWorkerErrorMessage && now - lastWorkerErrorAt < 500) {
        return;
      }
      lastWorkerErrorMessage = message;
      lastWorkerErrorAt = now;
      try {
        self.postMessage({ type: "error", message });
      } catch (_) {}
    }

    self.onerror = function(eventOrMessage, source, lineno, colno, error) {
      postWorkerError(error || eventOrMessage, eventOrMessage && eventOrMessage.message ? eventOrMessage.message : eventOrMessage);
      if (eventOrMessage && typeof eventOrMessage.preventDefault === "function") {
        try { eventOrMessage.preventDefault(); } catch (_) {}
      }
      return true;
    };

    self.onunhandledrejection = function(event) {
      postWorkerError(event && "reason" in event ? event.reason : event);
      if (event && typeof event.preventDefault === "function") {
        try { event.preventDefault(); } catch (_) {}
      }
      return true;
    };

    /**
     * importScripts() does not throw when a 200 response carries the wrong body (captive portal,
     * error page), so check the core's global and retry once with a cache-busting query.
     */
    function importCoreScripts(scripts, variant) {
      importScripts.apply(null, scripts);

      let expectedGlobal = null;
      try { expectedGlobal = coreMeta(variant).globalName; } catch (_) { expectedGlobal = null; }
      if (!expectedGlobal || typeof self[expectedGlobal] !== "undefined") return;

      const retried = scripts.map(function (url) {
        return url + (url.indexOf("?") === -1 ? "?" : "&") + "pikafish-retry=1";
      });
      importScripts.apply(null, retried);
      if (typeof self[expectedGlobal] === "undefined") {
        throw new Error(
          expectedGlobal + " was not defined after loading " + scripts.join(", ") +
          " (twice). The request succeeded but did not return the engine core."
        );
      }
    }

    self.onmessage = async function(event) {
      try {
        const data = event.data;
        if (data && typeof data === "object" && data.type === "manifest") {
          const sent = data.manifest;
          if (receiveManifest) receiveManifest(sent ? new Response(sent.body, { status: sent.status, headers: { "Content-Type": sent.type } }) : null);
          return;
        }
        if (data && typeof data === "object" && data.type === "init") {
          startupBegan = performance.now();
          reportStartupTimings = data.reportStartupTiming === true;
          reportAssetProgressOverride = data.reportAssetProgress === true;
          if (data.useAssetManifest) {
            const requested = data.manifestFromPage ? new Promise(resolve => { receiveManifest = resolve; }) : null;
            publishedAssets = await loadPublishedAssets(data.basePath || defaultBasePath(), data.bootstrapVariant || data.variant,
              reportAssetProgressOverride ? postAssetProgress : undefined, undefined, data.autoLoadNNUE !== false, postStartupTiming, requested, data.quickNetwork === true);
          }
          const coreScripts = Array.isArray(data.coreScripts) && data.coreScripts.length
            ? data.coreScripts
            : (data.coreScript ? [data.coreScript] : []);
          if (publishedAssets) {
            importCoreScripts([publishedAssets.coreUrl], data.bootstrapVariant || data.variant);
          } else if (coreScripts.length) {
            importCoreScripts(coreScripts, data.bootstrapVariant || data.variant);
          }
          basePathOverride = data.basePath || basePathOverride;
          nnuePathOverride = data.nnuePath || nnuePathOverride;
          variantOverride = data.bootstrapVariant || data.variant || variantOverride;
          allowSIMDOverride = data.allowSIMD;
          allowRelaxedSIMDOverride = data.allowRelaxedSIMD;
          autoLoadNNUEOverride = data.autoLoadNNUE !== false;
          autoTuneOverride = data.autoTune !== false;
          maxAutoThreadsOverride = data.maxAutoThreads;
          threadsOverride = data.threads;
          autoHashMBOverride = data.autoHashMB !== false;
          hashMBOverride = data.hashMB;
          reportAssetProgressOverride = data.reportAssetProgress === true;
          const engine = await ensureEngine();
          publishedAssets = null; // it holds the 50MB network, which the engine has unpacked
          attachForwarder(engine);
          postStartupTiming("engine-created");
          self.postMessage({ type: "inited", variant: engine.variant, quickNetwork: engine.quickNetwork });
          return;
        }

        const engine = await ensureEngine();
        attachForwarder(engine);

        if (data && typeof data === "object" && data.type === "rpc") {
          const requestId = data.requestId;
          const op = data.op;
          try {
            if (op === "terminate") {
              await engine.terminate();
              postRpcOk(requestId, op);
              try { self.close(); } catch (_) {}
              return;
            }

            if (op === "loadNNUE") {
              const path = await engine.loadNNUE(data.path);
              postRpcOk(requestId, op, { path });
              return;
            }

            if (op === "fsRead") {
              const encoding = data.encoding === "utf8" ? "utf8" : "binary";
              const out = engine.readFile(data.path, { encoding });
              if (encoding === "utf8") {
                postRpcOk(requestId, op, { text: String(out) });
              } else {
                const bytes = (out instanceof Uint8Array) ? out : new Uint8Array(out);
                const copy = bytes.slice();
                postRpcOk(requestId, op, { buffer: copy.buffer }, [copy.buffer]);
              }
              return;
            }

            if (op === "fsWrite") {
              const encoding = data.encoding === "utf8" ? "utf8" : "binary";
              if (encoding === "utf8") {
                engine.writeFile(data.path, data.text || "", { encoding: "utf8" });
              } else {
                engine.writeFile(data.path, new Uint8Array(data.buffer || new ArrayBuffer(0)), { encoding: "binary" });
              }
              postRpcOk(requestId, op, { path: data.path });
              return;
            }

            if (op === "fsUnlink") {
              engine.unlink(data.path);
              postRpcOk(requestId, op);
              return;
            }

            if (op === "fsMkdir") {
              engine.mkdir(data.path);
              postRpcOk(requestId, op);
              return;
            }

            if (op === "fsReaddir") {
              postRpcOk(requestId, op, { entries: engine.readdir(data.path) });
              return;
            }

            throw new Error("Unknown RPC op: " + op);
          } catch (e) {
            postRpcErr(requestId, op, e);
            return;
          }
        }

        if (data && typeof data === "object" && data.type === "terminate") {
          await engine.terminate();
          self.postMessage({ type: "terminated" });
          try { self.close(); } catch (_) {}
          return;
        }

        if (data && typeof data === "object" && data.type === "loadNNUE") {
          await engine.loadNNUE(data.path);
          self.postMessage({ type: "nnueLoaded" });
          return;
        }

        engine.postMessage(String(data));
      } catch (e) {
        postWorkerError(e);
      }
    };
    self.Pikafish = createEngine;
    return;
  }

  self.Pikafish = createEngine;
})();
