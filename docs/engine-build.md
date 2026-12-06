# Engine build and delivery notes

How the Pikafish WebAssembly artifacts are built, published, loaded and
benchmarked. The app side is in [architecture.md](architecture.md).

## What this repo contains

- `patches/pikafish-wasm.patch`: upstream patch set (Makefile + Emscripten UCI/runtime compatibility)
- `templates/emscripten/*`: Emscripten build overrides injected into upstream `Pikafish`
- `templates/pikafish.js`: JS wrapper with auto flavor selection, NNUE loading, and browser worker helper (`createWorkerEngine`)
- `scripts/build-pikafish.sh`: clone, patch, build, copy artifacts to `dist/`
- `scripts/test-smoke.cjs`: Node smoke tests for threaded/single flavors
- `scripts/serve-demo.cjs`: local static server with COOP/COEP headers
- `demo/index.html`: simple playable Xiangqi board UI + engine controls (worker-based)
- `src/`: production React analysis app with board, engine, review, library, and opening-study UI
- `public/THIRD_PARTY_NOTICES.md`: shipped engine license/source notice for bundled Pikafish artifacts

## Quick start (engine)

1. Install emsdk locally (once):

```bash
bash scripts/install-emsdk.sh
```

2. Build artifacts:

```bash
npm run build
```

If you want a completely clean/reproducible rebuild (recommended after patch/build failures), remove the cached upstream checkout first:

```bash
rm -rf .deps/pikafish
npm run build
```

3. Run smoke tests:

```bash
npm run test:smoke:all
```

4. Run the browser demo (with correct headers for threaded WASM):

```bash
npm run serve:demo
# open http://localhost:8080/web-xiangqi/
```

Note: `npm run serve:demo` serves files already in `dist/` and does not rebuild automatically. It also maps the Vite `/web-xiangqi/` base path locally and uses conditional caching so large engine artifacts can revalidate without downloading again on every visit.

## Build, delivery and benchmark notes

- `scripts/build-pikafish.sh` is now idempotent for the local upstream checkout:
  - it pins the upstream Pikafish checkout by default so CI and GitHub Pages builds do not break when upstream `master` changes
  - it publishes the checked-in `public/pikafish.nnue` by default so CI does not pair an older engine with a moving `master-net`
  - it also copies those pinned weights into the clean upstream checkout before compiling, avoiding an unnecessary `master-net` download during upstream configuration
  - set `PIKAFISH_UPSTREAM_REF=<commit-or-ref>` to test a newer upstream revision after updating `patches/pikafish-wasm.patch` and `public/pikafish.nnue`
  - it falls back to `grep` if `rg` (ripgrep) is not installed
  - it skips patch application if the patch was already applied
  - it stages requested variants and supporting files before publication, so compilation or staging failures leave the served engine files unchanged; `npm run test:build:publication` checks this with isolated compiler/git stubs
  - `WASM_BUILD_SIMD=no` builds only the scalar cores, records that availability in the generated wrapper and removes obsolete SIMD JS/WASM/worker files after successful publication. Runtime selection then stays scalar even on SIMD-capable browsers; threading still depends on browser support. The default is `yes`; other values fail. Use `--variant single` or `--variant threaded` for scalar-only Node benchmarks.
  - the wrapper explicitly selects threading and SIMD for each flavor during cleaning and compilation; inherited `WASM_SINGLE_THREADED` or `WASM_SIMD` settings cannot change the requested artifacts. Use `WASM_BUILD_SIMD` to control whether the wrapper includes SIMD variants.
- Default build now uses a release-style Emscripten profile (`WASM_PROFILE=release`) while keeping Pikafish's host-specific `optimize` path disabled (`optimize=no`) to avoid upstream LTO/clang incompatibilities on current Emscripten.
- The wasm core build enables Emscripten/LLVM LTO by default (`WASM_ENABLE_LTO=yes`) and strips RTTI (`WASM_DISABLE_RTTI=yes`) for a smaller/faster core. Both are opt-out build env vars.
- `WASM_PROFILE` accepts `release` (default) or `debug` (debug information and Emscripten assertions). `WASM_ENABLE_LTO`, `WASM_DISABLE_RTTI`, and `WASM_ALLOW_MEMORY_GROWTH` accept `yes/no`, `true/false`, or `1/0`. Explicitly empty or unknown values fail before checkout or publication; direct Makefile builds validate these settings too.
- Threaded builds prewarm a pthread worker pool (`WASM_PTHREAD_POOL_SIZE=12`), and the app never asks for more than `MAX_ENGINE_THREADS` (8) of it. The pool is a hard ceiling rather than a preference: asking past it blocks the engine in `pthread_create` and it never answers `readyok`. Measured in the browser at depth 18, 18-core machine: 435k nps at 1 thread, 1.92M at 4, 3.74M at 8. Raising it means raising the build *and* rebuilding the artifacts together — `scripts/test-engine-contract.cjs` fails if they drift apart.
- Settings explains the CPU/memory tradeoffs of engine threads and hash without requiring hover. **Use device defaults** clears both manual overrides while preserving other preferences; a changed configuration restarts the engine once. The choices remain within the device's existing limits.
- `EMSDK_VERSION` is pinned. Emscripten 6.0.2 dropped `mainScriptUrlOrBlob`, which `templates/pikafish.js` needs to spawn pthread workers from the core rather than from an undefined script URL; without it the threaded core loads, answers `uci`, and never becomes ready. Node tests do not take that path and release builds say nothing, so the pin is the guard.
- Browser threaded mode requires cross-origin isolation (`COOP`/`COEP`). `vite.config.ts` and `npm run serve:demo` both send these headers, so development is always isolated. **GitHub Pages sends neither and cannot be configured to**, so the deployed app registers `public/coi-sw.js`, a service worker that adds them, and reloads once to pick them up — 479k nodes/second without it against 3.9M with. The wrapper refreshes a small asset manifest, verifies the JS/WASM/NNUE hashes, and reuses matching bodies from Cache Storage on both isolated hosts and Pages. A failed manifest fetch or hash mismatch surfaces a load error. Legacy unversioned weights still use service-worker conditional revalidation. After one visit the app also opens offline: the same worker keeps a network-first copy of the app shell, used only when the network cannot be reached. Where the host already sends the headers, no worker is registered at all.
- Browser demo shows header/thread support status, lets you force `threaded`/`single`/`auto`, and provides a simple click-to-move Xiangqi board UI.
- Deployed builds expose `THIRD_PARTY_NOTICES.md` and `Pikafish-Copying.txt` under the `/web-xiangqi/` base path so users can trace the bundled engine source and license.
- Wrapper usage supports `variant: "auto" | "threaded" | "single"`.
- Browser wrapper helper supports `Pikafish.createWorkerEngine(...)` to keep UI responsive in both threaded and single-thread modes.
- `createWorkerEngine` supports `extendInitTimeoutOnProgress: true` to renew `initTimeoutMs` only when downloaded bytes increase. Its default remains a hard deadline. The app opts in so a slow, advancing first download can finish; stalled downloads and the later UCI-ready handshake still time out.
- Pass an optional `signal: controller.signal` to cancel a pending `createWorkerEngine` call. Cancellation rejects with `AbortError` and releases the worker; failed initialization and timeouts release it too. After startup succeeds, use the returned engine's `terminate()` method. The app cancels pending startup when restarting or disabling analysis.
- Worker `onAssetProgress` callbacks are coalesced at roughly one-MiB steps, plus initial, completion, reset, and changed-total notifications. Download bytes and completion counts are unchanged; callers must not depend on a callback for every network chunk.
- Completed automatic analysis is reused for up to 128 recent searches in the current engine session, following the sibling chess app's navigation-cache pattern. Identity includes the full move history, search budget and analysis policy. Cached revisits skip the search debounce and still wait for an active search to stop. Interrupted or bound-only answers are excluded; option changes and worker replacement clear the cache. Manual deep/infinite searches, reviews, hints and opponent moves remain fresh.
- Settings, new-game forms, and the engine panel load on demand. New-game fields and engine recommendations use independent subscriptions: typing and depth-only updates do not rerender the root app. Board recommendations update when scores, bounds, WDL, or moves change.
- Move lists with more than 100 rows use measured variable-height windows. Active/focused rows remain mounted; rendering and keyboard navigation share the complete row model. Row/focus models and virtual windows are reused across score and note updates, while move records and measured row heights stay current. Returning to the root reveals the first rows even after viewing a distant move. Breadcrumbs show at most 50 move chips, with gap controls and full Home/End/arrow navigation.
- Libraries larger than 64K characters of JSON parse/normalize in a worker on startup. Publication rechecks storage bytes and discards stale replies. Mutations still read current storage under the existing lock. Annotated autosaves over 128 tree nodes or 32K characters of node text prepare in a cancellable worker; pagehide/hidden/replacement saves remain synchronous and cancel pending preparation.
- A healthy engine can remain idle for up to 15 seconds when disabling analysis on a desktop reporting at least 8 GB RAM, with hash at most 128 MB. Only one worker is retained; reuse requires identical runtime options and restart token. Searching workers must acknowledge stop within one second. Expiry, failure, hidden pages, unmount, and mismatched options release it; phones and unknown/low-memory devices release immediately.
- Engine JS, WASM, and NNUE downloads start together, and core initialization overlaps the network download. Optional `onStartupTiming` reports manifest, core download/start/ready, weights-ready, network-installed and engine-created phases. `scripts/write-engine-manifest.cjs` regenerates the manifest whenever engine artifacts change. Cache Storage keeps at most two builds per app path; quota failures fall back to verified downloads.
- Recovery startup scans readable drafts and damaged copies together. Identical owned slots and compatibility mirrors share one parse and validation during that scan; later reads still inspect current storage bytes. Original damaged copies remain available for download.
- The React app preloads the lightweight `pikafish.js` wrapper, then lazy-loads the selected core/NNUE through `useEngine` instead of parser-blocking the app shell before first paint.
- The React app unregisters legacy demo service workers and clears `pikafish-demo-*` caches at startup so older cached demo shells do not keep serving stale engine/app assets.
- Current bundled Pikafish build requires the NNUE net (`pikafish.nnue`) to run; disabling NNUE causes engine termination.
- `npm run test:performance` starts a production preview and enforces startup JS budgets (560 kB raw / 175 kB computed gzip), board readiness (1.5 s fresh / 3 s for 1,024 plies), input-to-paint p95 below 100 ms, interaction tasks below 100 ms, and retained heap growth below 8 MiB across repeated input. Browser timing uses Chromium at 4× CPU throttling and excludes engine boot/search; these local ceilings are regression guards, not guarantees for every device. It also verifies zero warm asset requests, bounded DOM, subscription isolation, worker cancellation, and idle-engine policy.
- `npm run bench:resources` compares 1/2/4/8 search threads and 16/64/128/256 MB hash at the same recorded depth/FEN. Set `PIKAFISH_RESOURCE_DEPTH` and `PIKAFISH_RESOURCE_OUT` to customize depth/save full artifact-fingerprinted snapshots. NPS and wall time are descriptive across this matrix: thread counts change search work, and host load changes results. Keep the existing device limits and choose lower resources when needed.
- Local Node benchmark helper: `npm run bench:nps -- --variant threaded-simd --depth 8 --repeats 3 --out /tmp/pika-before.json` (and `--compare <file>` for before/after deltas). Benchmark runs fail if they do not return a best move, usable NPS, or the requested depth; use `--min-median-nps`, `--max-median-wall-ms`, or `--max-cold-start-ms` for machine-specific performance gates.
- The benchmark reads the loaded core's UCI Threads limits. Its default uses one fewer CPU, capped by those limits (and 64); single-thread cores use one thread. Explicit unsupported or malformed `--threads` values and unknown variants fail without producing a new snapshot. Run `npm run test:bench:config` to verify configuration against all four built cores. Node thread counts do not establish browser thread capacity.
- Benchmark variant names select the exact core: `single` and `threaded` disable automatic SIMD selection so the reported variant matches the loaded artifact.
- Benchmark JSON includes the FEN, reported engine name, and file sizes/SHA-256 fingerprints for the wrapper, selected core JS/WASM, and evaluation network. Fingerprinting streams files after timed work; file-stat changes during the run reject the snapshot. Runs use separate temporary modules and clean them on completion or failure. Failed performance gates do not write a new snapshot. Compare the recorded inputs before attributing an NPS change to an implementation change.
- `--compare` takes a snapshot saved with `--out`. Text and JSON comparisons identify differing or missing FEN/depth and withhold search deltas in those cases; legacy snapshots without a FEN remain readable. Changed or missing runtime settings and artifact hashes are listed separately, so intentional thread, SIMD and engine comparisons remain possible. Startup deltas are independent of search workload. Matching recorded inputs do not establish equal hardware, system load or cache state; these deltas describe individual runs.
- Study snapshot reuse skips normalization/allocation when only automatic scores or runtime recommendations change. Recovery and saved-study status share the same immutable snapshot; real persisted edits rebuild it, and returning to a compact game releases the cache. Nearby virtual-list navigation leaves an already visible row in place, and ResizeObserver measurements replace per-row layout reads.
- `npm run bench:study-snapshots` compares automatic-score updates with uncached serialization, verifying identical output. On this runner, a balanced 8,192-node annotated tree took 3.10 ms uncached versus 1.06 ms with reuse (medians, 50 alternating samples); this measures serialization only, excluding UI, state copying, JSON/storage and engine work.
- `npm run bench:active-engine` opens a 1,024-ply study while a dedicated real Pikafish worker continuously searches the starting position. It reports selection/navigation-to-paint latency at 4× main-thread CPU throttling, checks that search nodes advance, and reuses verified assets across cases. Set `PIKAFISH_BROWSER_THREADS=1,2,4,8` to compare resource tradeoffs. These are descriptive measurements, not automated timing gates. On the four-CPU runner, two search threads had 76 ms navigation p95 versus 110 ms with four; this supports keeping CPU headroom rather than raising defaults for every machine.
- Study serialization benchmark: `node scripts/bench-study-serialization.mjs` compares the current traversal with the former algorithm on 128-, 512-, and 1,024-move chains. It verifies matching output and reports medians/p95 from interleaved samples; measurements exclude rendering, JSON encoding, storage, and engine search.
- Board selection updates immediately, and single moves use a 100 ms transform animation instead of animating layout coordinates. Graph updates yield to board input; automatic scrolling uses observer geometry and cached viewport sizes. Audio device creation stays off the first gesture's path, including when it beats idle preparation. `node scripts/test-performance.mjs test-board-interaction-browser.cjs` checks actual mouse/touch selection and moves, captures, rapid successive moves, landing alignment and reduced motion in fresh and 1,000-ply studies. It reports selection/move-to-paint timings at 4× Chromium CPU throttling; these descriptive measurements exclude engine startup/search.
- Board interaction benchmark: `node scripts/bench-board-interaction.cjs` measures piece selection in a 1,024-ply study at 4× CPU throttling. Serve a production build at `XIANGQI_QA_URL` (default port 8196); set `XIANGQI_QA_BASELINE_URL` to compare another build in alternating fresh contexts. It reports click-to-DOM medians and p90, excluding engine startup/search; these observations are not physical-phone measurements or CI thresholds.
- Controlled local comparison against the build before this pass (1,024 plies, Chromium, 4× CPU): previous-move click-to-DOM median 50.1 → 29.7 ms and selection median 8.1 → 7.2 ms, with 48 samples per build and alternating fresh contexts. These observations exclude engine search and do not establish physical-device latency.
- Recovery startup benchmark: `node scripts/bench-recovery-startup.cjs` uses the same URL variables to compare a mirrored 8,192-node recovery fixture at 4× CPU throttling. It reports JSON parse counts/time, first-content paint and the longest startup task across three alternating contexts per build. Timings include fixture setup and UI initialization; the engine remains off.
- Move import benchmark: `node scripts/bench-move-import.mjs 5fbf7b9` checks 2,000 generated trees against that baseline, then compares parsing costs on long plain/annotated records and a large malformed comment. Measurements exclude move validation, board reconstruction, rendering, storage, and engine search.
- Worker progress benchmark: `node scripts/bench-progress-browser.cjs [baseline-wrapper-path]` runs five real-engine startup samples per implementation, interleaved in fresh browser contexts. Set `XIANGQI_QA_BROWSER` to select a browser. It reports progress-message counts and startup time, not application-rendering or search-speed measurements.
- Cross-browser audit: after `npx playwright install chromium firefox webkit` and `npm run build:react`, run `npm run test:ui:cross-browser`. Use `XIANGQI_QA_BROWSER=firefox` to select one browser. The built-app matrix covers engine recovery, beginner play, and study workflows; see [the findings and scope](docs/cross-browser-audit-2026-09-11.md).

## Demo defaults (performance-first)

- The demo now starts in an auto-tuned browser configuration that still preserves responsiveness:
  - bundled Pikafish worker
  - `auto` runtime variant by default (resolves to the strongest supported core)
  - `auto` preset (device-aware thread/hash sizing)
  - optional `max-strength` preset for stronger desktop analysis (higher threads/hash)
  - `MultiPV = 1`
  - `UCI_ShowWDL = false`
  - service worker disabled by default (and unregistered for the demo scope)
- If the page still feels sluggish, hard refresh once after updating the demo so any older cached assets/service worker are cleared.

## Future improvements

- Add minified production bundle variants and optional WASM compression
- Add historical benchmark baselines and threshold alerts for threaded, SIMD, and single-thread engine flavors
- Add a larger curated master-game/opening corpus for deeper book coverage
