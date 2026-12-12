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
npm run build                   # all six variants
npm run test:smoke:all          # every variant, in Node
```

For a clean rebuild, `rm -rf .deps/pikafish` first.

- The upstream commit (`PIKAFISH_UPSTREAM_REF`) and `public/pikafish.nnue` are
  pinned, so builds do not follow upstream `master`. The network is the
  `master-net` release of `official-pikafish/Networks` (50,308,806 bytes); its
  architecture needs an upstream commit from November 2026 or later.
- Six variants: threaded and single-threaded, each scalar, SIMD
  (`-msimd128` with upstream's SSE4.1 code paths, which Emscripten maps to WASM
  SIMD) and relaxed SIMD (adds `-mrelaxed-simd`, so the network's int8 dot
  products use `i32x4.relaxed_dot_i8x16_i7x16_add_s`). Every variant uses
  `popcnt`. The relaxed variants build with `-ffp-contract=off` so their
  floating-point results match the SIMD ones, and all six give the same `bench`
  node count as a native build.
- The wrapper picks relaxed SIMD where `WebAssembly.validate` accepts that
  instruction (Chrome 114+, Firefox 146+, not Safari) and plain SIMD otherwise.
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
| `WASM_MAXIMUM_MEMORY` | `1073741824` | 1GB: 8 threads with a 512MB hash peak at about 920MB |
| `WASM_STACK_SIZE` / `WASM_DEFAULT_PTHREAD_STACK_SIZE` | `3145728` | 3MB, as upstream's `wasm32` target |
| `EMSDK_VERSION` | `7.0.5` | since 6.0.2 `mainScriptUrlOrBlob` and `wasmBinary` must be listed in `INCOMING_MODULE_JS_API` (`wasm-makefile.mk` does) |

## Threads and delivery

- The threaded core prewarms 12 pthreads; the app uses at most 8. Asking past
  the pool hangs the engine before `readyok`, and
  `npm run test:engine:contract` fails if build and app disagree.
- Threads need cross-origin isolation. Vite sends COOP/COEP; on GitHub Pages
  `public/coi-sw.js` adds them (about 0.5M nodes/s single-threaded vs 3.9M
  threaded on the deployed site).
- The same worker keeps the 50 MB weights in Cache Storage (revalidated on
  every load) and stores the rest of the build for offline use. The engine is
  never precached: it is cached when analysis first starts.
- The wrapper caches cores per build and the network by its SHA-256, so a
  rebuild that changes only the cores does not download the network again.

## UCI additions

`rulejudge` reports how Pikafish's own rules code (`Position::rule_judge`, the
one the search uses) rules on the position last set: send `position ... moves
...` first, since repetition needs the moves. A repetition counts on its third
occurrence.

```text
rulejudge none
rulejudge claim outcome <draw|win|loss> value <score> reason <reason>
```

`outcome` is for the side to move; `reason` is `repetition`, `perpetual-check`,
`perpetual-chase`, `rule60` or `material`. `src/utils/engineRuleJudge.ts`
parses it, and `npm run test:parity` checks one position for each reason.

Send it only while the engine is idle. During a search the threaded core
answers `none` whatever the moves, and the single-threaded core reads nothing
until the search ends; after `stop` and `bestmove` both rule correctly. The app
queues rulings for that reason (`docs/architecture.md`, Repetition rulings).

## Benchmarks

```bash
npm run bench:nps                 # Node nodes/second per variant
npm run bench:nps:threaded-simd
npm run bench:nps:threaded-relaxed-simd
npm run bench:resources           # nodes/second across thread and hash settings
npm run bench:active-engine       # UI responsiveness during a real browser search
```

Every core reports 2,431,421 nodes for `bench`, the same as a native build of
the same revision, so the variants search identically and differ only in
speed.

The December 2026 rebuild (Pikafish `908ef41`, Emscripten 7.0.5, 50.3MB net)
against the previous build (`beeca5cc`, Emscripten 6.0.1, 53.7MB net), run
back to back in Node on the same shared machine. Medians of three searches
from the opening; `single` cores search to depth 18 on one thread, threaded
cores to depth 20 on three, with a 64MB hash. The machine was loaded, so the
threaded figures are low in absolute terms; compare within a row.

| Variant | Before (nps) | After (nps) |
| --- | ---: | ---: |
| `single` | 78,277 | 57,693 |
| `single-simd` | 160,682 | 253,844 |
| `single-relaxed-simd` | | 310,168 |
| `threaded` | 73,330 | 75,008 |
| `threaded-simd` | 147,154 | 307,919 |
| `threaded-relaxed-simd` | | 356,090 |

The scalar core counts fewer nodes per second because the new net costs more
to evaluate without SIMD, but it reaches depth 18 in 7.1s against 12.1s
before. On a quiet machine the old cores measured 93,969 (`single`), 197,307
(`single-simd`), 277,594 (`threaded`) and 586,347 (`threaded-simd`).

A second comparison ran on an idle machine (Dec 12, 4 vCPUs, load average
1.1-1.4). It alternated the two builds in four rounds of two searches, so any
drift hits both alike: depth 16 from the opening, one thread, a 256MB hash,
medians of eight searches.

| Variant | Before (nps) | After (nps) | Gain |
| --- | ---: | ---: | ---: |
| `single-simd` | 200,991 | 304,636 | +52% |
| `threaded-simd`, one thread | 195,204 | 307,498 | +58% |
| `threaded-relaxed-simd`, one thread | | 341,080 | +75% on `threaded-simd` before |

Nodes per second are not playing strength: the builds use different nets, so
they search different trees.

| Asset | Before (bytes) | After (bytes) |
| --- | ---: | ---: |
| `pikafish.nnue` | 53,719,310 | 50,308,806 |
| `pikafish-core.wasm` | 705,329 | 766,345 |
| `pikafish-core-simd.wasm` | 710,041 | 772,116 |
| `pikafish-core-relaxed-simd.wasm` | | 771,168 |
| `pikafish-core-single.wasm` | 653,536 | 689,502 |
| `pikafish-core-single-simd.wasm` | 658,620 | 695,568 |
| `pikafish-core-single-relaxed-simd.wasm` | | 694,620 |
| `pikafish.js` | 47,365 | 50,424 |

A browser downloads one core (about 0.7MB plus a 60-80KB loader) and the net.
