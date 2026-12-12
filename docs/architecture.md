# Architecture

A single-page React app. Pikafish, compiled to WebAssembly by this repo, runs
in a Web Worker and speaks UCI. Everything runs on the device; the only network
traffic beyond the app's own files is the optional cloud book.

```mermaid
flowchart LR
  User --> App["App.tsx"]
  App --> Game["useXiangqi (rules, move tree)"]
  App --> Engine["useEngine"]
  App --> Review["useGameReview"]
  Engine <--> Worker["Pikafish worker (UCI)"]
  App --> Storage["localStorage"]
  App -. opt-in .-> Cloud["chessdb.cn"]
```

## Layout

| | Engine | App |
| --- | --- | --- |
| Source | `patches/`, `templates/`, `scripts/build-pikafish.sh` | `src/` |
| Build | `npm run build` (needs emsdk) | `npm run build:react` |
| Output | `public/pikafish*`, `dist/pikafish*` | `dist/` |
| Checks | `test:engine:contract`, `test:smoke`, `test:parity` | `npm test`, `npm run lint` |

The engine artifacts in `public/` are checked in; `build:react` never deletes
them. See [engine-build.md](engine-build.md).

- `src/App.tsx` — the shell: board, panels, dialogs and their wiring.
- `src/hooks/` — `useXiangqi` (rules, move tree), `useEngine` (worker and UCI),
  `useGameReview`, `useGameLibrary`, the cloud hooks, and smaller helpers.
- `src/utils/` — pure logic with colocated `*.test.ts`. **New logic goes here**,
  not into `App.tsx`.
- `src/components/` — board, panels, dialogs. Anything not on screen at first
  load goes through `DeferredAnalysisPanels.tsx`, `DeferredDialogs.tsx` or a
  dynamic `import()`.
- `src/workers/` — off-thread parsing, export, library reads, autosave and the
  position explorer.
- `src/i18n/` — typed catalogues (`en`, `zh-Hans`, `zh-Hant`, `vi`).

## Board conventions

- Ranks run bottom to top: rank 0 is Red's back rank. FEN is written top to
  bottom, so `rank = 9 - visualRow`.
- Files `a`–`i` are 0–8. Moves are lowercase UCI (`h2e2`) everywhere.
- Red is `w` (uppercase pieces), Black is `b` (lowercase).
- Evaluations are Red-positive.

## Engine

`useEngine` loads the small `templates/pikafish.js` wrapper, then the chosen
core and the NNUE, so the board paints before the engine arrives. Output is
batched to React on an interval, not per line.

- **Variants.** Threaded or single-threaded, each with and without SIMD.
  `utils/analysisProfile.ts` grades the device `low`/`mid`/`high` and picks the
  core, threads and hash. Phones are always `low` and get the single-threaded
  core; four-core desktops get the threaded core with two threads.
- **Thread ceiling.** The build prewarms 12 pthreads and the app asks for at
  most 8. Asking past the pool hangs the engine, so
  `scripts/test-engine-contract.cjs` fails if the two drift apart.
- **Cross-origin isolation.** Threads need `SharedArrayBuffer`. Vite sends
  COOP/COEP; GitHub Pages cannot, so `index.html` registers `public/coi-sw.js`,
  which adds the headers, and reloads once. Every failure path leaves the
  single-threaded engine working.
- **Caching and offline.** `engine-assets.json` lists hashes for the JS, WASM
  and NNUE; the wrapper verifies them and reuses Cache Storage copies.
  The build writes `build-files.json` (every file but the engine, which loads
  only on request, plus a hash of their contents) and fills the same list into
  `dist/coi-sw.js`, so each deploy changes the worker. It stays network-first,
  but stores the whole build in `web-xiangqi-build-<hash>` once active (an
  update stores it before taking over), keeps the previous build for tabs
  still running it, and serves from there when offline. So every lazy panel,
  dialog and language opens offline after one visit
  (`npm run test:offline:browser`). Storing never fails the install. The
  weights are prefetched when idle on fast, unmetered links, and
  `navigator.storage.persist()` is requested once ready.
- **Opening files and shares.** The manifest's `file_handlers` (`.pgn`, `.fen`,
  `.xqf`, `.cbr`, `.cbl`) arrive through `launchQueue`; its `share_target`
  POSTs to the scope, where `coi-sw.js` keeps the files and text in the
  `web-xiangqi-share-target` cache and redirects to `?share-target=<id>`.
  Once the recovery prompt is answered, and only in a browser with
  `launchQueue` or on an address with a share, `hooks/useIncomingFiles.ts`
  loads `utils/incomingDelivery.ts`, which takes the parameter off the
  address, reads the share once (`utils/shareStash.ts`, then the cache is
  deleted), takes launches one at a time, and routes each
  (`utils/incomingRoute.ts`): one game or an XQF/CBR file to the New Game
  import box, a FEN onto the board, a link to this board as the link, and a
  CBL file or several games to the library's collection import
  (`scripts/test-share-target-browser.cjs`).

## Review and training

`useGameReview` searches every ply, converts scores to win percentages and
grades each move (`utils/review.ts`); a side's accuracy is the
volatility-weighted mean of its moves (`utils/accuracyAggregate.ts`). A move's
centipawn loss is capped at 1,000 before it is averaged, so a swing to a mate
score counts as 1,000; the annotation keeps the raw swing. Mistakes and blunders become
cards in `utils/mistakeQueue.ts` (five-box Leitner schedule);
`utils/classicEndgames.ts` holds eleven positions whose results
`npm run check:endgames` reproduces with the shipped engine.

## Storage

| What | Key | Module |
| --- | --- | --- |
| Saved games | `xiangqi:library:v1` | `utils/gameLibrary.ts` |
| Game in progress | `xiangqi:auto-saved-game:v1` | `utils/autoSave.ts`, `autoSaveDrafts.ts` |
| Preferences | `xiangqi:preferences:v1` | `utils/preferences.ts` |
| Mistake cards | `xiangqi:mistake-queue:v1` | `utils/mistakeQueue.ts` |

All localStorage and size-capped. Writes to the library take a cross-tab lock
in IndexedDB (`utils/libraryMutation.ts`). Every reader validates and drops bad
records instead of throwing; a saved start position must be legal. Old
unversioned keys are migrated on first read (`utils/storageKeys.ts`).

## Formats

- **PGN** (`gameExport.ts`, `moveImport.ts`, `pgnCollection.ts`): review
  quality as NAGs (`$2`/`$4`/`$6`) and `[%eval]` in comments, read back only
  when they match the imported line. Mates are written as `#n`.
- **XQF** (`xqf.ts`): XQStudio binary, versions 10–18 including keyed files.
- **CBR / CBL** (`cbr.ts`, `cbrCollection.ts`): 象棋桥 (CCBridge) games and
  libraries, import only. There is no published spec; the layout in `cbr.ts`
  follows open readers (walker8088/cchess and others) and matches 1,241
  records in seven real files. A `.cbr` opens on the board like an XQF; a
  `.cbl` goes through Library → Import PGN collection, which lists at most 500
  games and leaves out pages that hold only a title or note. Damaged or
  cut-short records are refused with the game's number; a move the rules
  refuse ends its branch, as in XQF. Only record layout 2 (CCBridge 3) is read.
- **DhtmlXQ** (`dhtmlxq.ts`): the 东萍 page block.
- **FEN**, WXF and Chinese notation (`xiangqiNotation.ts`), and share links
  (`shareUrl.ts`, `shareTree.ts`).
- The opening book (`openings.ts`) and bundled games are replayed through the
  rules in tests, so they cannot carry an illegal move.

## Cloud book

Off by default. When on, `useCloudBook`, `useCloudPv` and `useCloudRule` send
the current FEN (and, for a repetition ruling, the moves that led to it) to
`https://www.chessdb.cn/chessdb.php`. Replies are cached per FEN for the page's
lifetime and drawn only for the position they were fetched for. Tablebase
scores (30000 − plies) are shown as forced results, not centipawns.

## UI

- Modes: Analysis and Play (against the engine). The side panel switches
  between graph, library and Train; phones split the same content into tabs.
  Coach shows plain-language readouts; Pro adds engine diagnostics.
- Themes: dark is the reference; `theme-light.css` restates the tokens under
  `:root[data-theme="light"]`. `utils/theme.ts` applies the choice before the
  first render. A rule that hard-codes a colour needs a light counterpart.
- Languages: `en.ts` defines the keys; the others must match or the typecheck
  fails. Non-English catalogues are lazy chunks. Static pages in
  `public/zh/`, `public/zh-hant/` and `public/vi/` describe the app in those
  languages (with `hreflang` alternates, also in `index.html`) and open it
  with `?lang=<locale>`, which `utils/launchLanguage.ts` stores before the
  first render unless the reader already chose a language (`main.tsx` loads it
  only when the parameter is there). They load nothing
  from elsewhere, since the service worker serves them isolated
  (`src/utils/landingPages.test.ts`, `scripts/test-landing-pages-browser.cjs`).
- Startup budget: `node scripts/measure-startup-bundle.mjs --check` holds the
  static JS closure under 175,000 gzip bytes.

## Invariants

- Ranks are bottom-up and evaluations are Red-positive.
- Storage readers never throw on bad data.
- Phones are the `low` tier and never boot the threaded core.
- A missing CSS custom property silently drops the whole declaration;
  `src/__cssTokens.test.ts` checks every `var(--…)` is defined.
- Check a browser API's documented range before choosing a threshold against
  it (e.g. `navigator.deviceMemory` is clamped differently per browser).
