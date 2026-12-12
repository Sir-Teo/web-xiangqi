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
  `coi-sw.js` keeps a network-first copy of the app shell so the app opens
  offline after one visit. The weights are prefetched when idle on fast,
  unmetered links, and `navigator.storage.persist()` is requested once ready.

## Review and training

`useGameReview` searches every ply, converts scores to win percentages and
grades each move (`utils/review.ts`); a side's accuracy is the
volatility-weighted mean of its moves (`utils/accuracyAggregate.ts`). Mate
scores are excluded from centipawn averages. Mistakes and blunders become
cards in `utils/mistakeQueue.ts` (five-box Leitner schedule);
`utils/classicEndgames.ts` holds eleven positions whose results
`npm run check:endgames` reproduces with the shipped engine.

Puzzles live in `src/data/puzzles.json`, a lazy chunk loaded when the Train
tab's puzzle section opens. They come from self-play by the shipped engine
(`scripts/mine-puzzles.cjs`, collected by `scripts/build-puzzle-set.cjs`):
a line is kept only if, at every solver move, a MultiPV search finds the best
move clearly ahead of the second (win chance `tanh(cp/500)`, mates ±1). The
last move of a mate puzzle may be any mate; otherwise a puzzle with a second
mating path is dropped. `npm run check:puzzles` replays every line through the
rules and re-verifies a spread sample deeper (`--all` for the whole set).
`utils/puzzles.ts` judges moves and picks the daily puzzle: local dates map to
day numbers, and each cycle through the set is a fixed shuffle, so everyone
gets the same puzzle on the same local date and none repeats within a cycle.
`components/Puzzles/` holds the Train section and the runner, which drives
the main board; its strings are in `puzzleText.ts`. `utils/puzzleProgress.ts`
keeps the daily records (a streak counts consecutive local dates, and today's
or yesterday's must be solved), results and the best streak.

## Storage

| What | Key | Module |
| --- | --- | --- |
| Saved games | `xiangqi:library:v1` | `utils/gameLibrary.ts` |
| Game in progress | `xiangqi:auto-saved-game:v1` | `utils/autoSave.ts`, `autoSaveDrafts.ts` |
| Preferences | `xiangqi:preferences:v1` | `utils/preferences.ts` |
| Mistake cards | `xiangqi:mistake-queue:v1` | `utils/mistakeQueue.ts` |
| Puzzle progress | `xiangqi:puzzles:v1` | `utils/puzzleProgress.ts` |

All localStorage and size-capped. Writes to the library take a cross-tab lock
in IndexedDB (`utils/libraryMutation.ts`). Every reader validates and drops bad
records instead of throwing; a saved start position must be legal. Old
unversioned keys are migrated on first read (`utils/storageKeys.ts`). A
library backup also carries the mistake cards and puzzle progress
(`utils/trainingBackup.ts`); restoring merges them into what is stored, and
backups without them restore games as before.

## Formats

- **PGN** (`gameExport.ts`, `moveImport.ts`, `pgnCollection.ts`): review
  quality as NAGs (`$2`/`$4`/`$6`) and `[%eval]` in comments, read back only
  when they match the imported line. Mates are written as `#n`.
- **XQF** (`xqf.ts`): 象棋桥 / XQStudio binary, versions 10–18 including keyed
  files.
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
  fails. Non-English catalogues are lazy chunks.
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
