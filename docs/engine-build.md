# Engine build

How the Pikafish WebAssembly artifacts are built and shipped. The built files
are checked in under `public/`, so the app runs without this step.

## Contents

- `patches/pikafish-wasm.patch` — upstream Makefile and Emscripten UCI/runtime changes.
- `templates/emscripten/` — build overrides injected into the upstream checkout.
- `templates/pikafish.js` — the wrapper: variant selection, hashed asset
  loading, NNUE loading and `createWorkerEngine`.
- `scripts/build-pikafish.sh` — clone, patch, build and publish to `dist/` and `public/`.
- `public/THIRD_PARTY_NOTICES.md`, `public/Pikafish-Copying.txt` — engine licence and source.

## Build

```bash
bash scripts/install-emsdk.sh   # once; pins EMSDK_VERSION
npm run build                   # all four variants
npm run test:smoke:all          # threaded and single-threaded, in Node
```

For a clean rebuild, `rm -rf .deps/pikafish` first.

- The upstream commit (`PIKAFISH_UPSTREAM_REF`) and `public/pikafish.nnue` are
  pinned, so builds do not follow upstream `master`.
- Variants are staged and published only when all succeed; a failed build
  leaves the served files untouched (`npm run test:build:publication`).
- `scripts/write-engine-manifest.cjs` writes `engine-assets.json` (SHA-256 and
  size of each asset); the wrapper refuses a mismatch.

| Variable | Default | |
| --- | --- | --- |
| `WASM_PROFILE` | `release` | `debug` adds debug info and assertions |
| `WASM_BUILD_SIMD` | `yes` | `no` builds only scalar cores |
| `WASM_ENABLE_LTO` / `WASM_DISABLE_RTTI` | `yes` | smaller, faster core |
| `WASM_PTHREAD_POOL_SIZE` | `12` | must stay in step with `MAX_ENGINE_THREADS` |
| `EMSDK_VERSION` | `6.0.1` | newer releases drop `mainScriptUrlOrBlob`, which threaded cores need |

## Threads and delivery

- The threaded core prewarms 12 pthreads; the app uses at most 8. Asking past
  the pool hangs the engine before `readyok`, and
  `npm run test:engine:contract` fails if build and app disagree.
- Threads need cross-origin isolation. Vite sends COOP/COEP; on GitHub Pages
  `public/coi-sw.js` adds them (about 0.5M nodes/s single-threaded vs 3.9M
  threaded on the deployed site).
- The same worker keeps the 53 MB weights in Cache Storage (revalidated on
  every load) and stores the rest of the build for offline use. The engine is
  never precached: it is cached when analysis first starts, the cores and
  weights by hash.

## Benchmarks

```bash
npm run bench:nps                 # Node nodes/second per variant
npm run bench:nps:threaded-simd
npm run bench:resources           # nodes/second across thread and hash settings
npm run bench:active-engine       # UI responsiveness during a real browser search
```
