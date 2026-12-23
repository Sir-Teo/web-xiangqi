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

- `src/App.tsx` — the shell: board, panels, dialogs and their wiring. Keep it
  under 3,000 lines; state and commands with one concern live in hooks.
- `src/hooks/` — `useXiangqi` (rules, move tree), `useEngine` (worker and UCI),
  `useGameReview`, `useGameLibrary`, the cloud hooks, and smaller helpers.
  App's own concerns are hooks too: `usePreferences`, `usePanelLayout`,
  `useStudyStorage` (snapshot, save, delete and undo), `useAutoSaveRecovery`
  (autosave, checkpoints, the recovery prompt), `useGameImports`,
  `useExportActions`, `useEngineTools` (threat, deep search, candidates, hint),
  `useEngineSearches` (engine options, live analysis and the computer's move),
  `useAppShortcuts`, `useMoveCommentDraft`, `useMistakeDrill` and
  `useTrainingQueue`. Commands that run only on a click or an engine answer are
  plain functions in `*Actions.ts` modules (`appActions`, `engineOutputActions`,
  `engineToolsActions`, `exportActions`, `gameImportActions`,
  `studyStorageActions`, `trainingActions`), bound with `useLazyActions` (see
  Startup budget).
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
core and the NNUE, so the board paints before the engine arrives. The hook is
a thin React adapter: the worker, the UCI protocol and the search queue live in
`utils/engineSession.ts`, which loads with the engine (`engineSessionModule`
in `utils/lazyModules.ts`), not at first paint. Output is batched on an
interval, not per line.

- **Output store.** The engine's lines are an external store
  (`recommendations`, a `utils/selectorStore.ts` store) and its search figures
  another (`telemetry`); only readiness and search status are React state.
  App never subscribes to the lines: it hands the views a `LiveAnalysisSource`
  (the store plus the search on screen) and an `EvalDisplayContext`, and each
  view reads what it shows with `useLiveAnalysis` / `useEvalDisplay`
  (`hooks/useLiveAnalysis.ts`, wording in `utils/liveAnalysis.ts`). The eval
  bar, phone chip and strip, arrows and the selection card's arrow hint
  (`components/shell/LiveAnalysisViews.tsx`), the WDL bar and graph point
  (`LeftPanel`), the engine panel and the command palette each re-render only
  when their own reading changes. Handlers and saves read the moment's value
  with `peekLiveAnalysis`. A batch of engine output therefore renders none of
  App, TopBar, the panels' shells or BottomBar.

- **Variants.** Threaded or single-threaded, each scalar, SIMD or relaxed SIMD.
  `utils/analysisProfile.ts` grades the device `low`/`mid`/`high` and picks the
  core, threads and hash; the wrapper upgrades a SIMD request to relaxed SIMD
  where `WebAssembly.validate` accepts it. Four-core desktops get the threaded
  core with two threads.
- **Phones.** Phones under-report (Safari clamps the core count, Chrome buckets
  memory), so a phone is `mid` unless it says it is weak (four cores or fewer,
  or 2GB or less), and never `high`. A `mid` phone gets the threaded core with
  two or three threads and a 64MB hash; a `low` one the single-threaded core.
  On touch devices a search stops while the page is hidden and runs again on
  return.
- **Apple WebKit.** Safari, and every browser on iPhone and iPad, gets the
  single-threaded core (`APPLE_WEBKIT_RUNS_THREADS`): the threaded SIMD core
  crashes WebKit's own WebAssembly engine in most runs (`docs/engine-build.md`,
  WebKit). iPhones keep a 32MB hash, iPads 64MB.
- **Thread ceiling.** The app asks for at most 8 threads. The wrapper prewarms
  2N + 2 pthreads for N threads, up to 12, since each idle worker costs memory.
  Asking past the pool hangs the engine, so an engine may be resized down and
  back but never above the count it was created with
  (`scripts/test-engine-contract.cjs`, `scripts/test-engine-pool-browser.cjs`).
- **Repetition rulings.** When the position on the board stands a third time
  and an engine is already running, `hooks/useEngineRuling.ts` asks it to rule
  (`rulejudge`, `docs/engine-build.md`) and adds the answer to the repetition
  notice, labelled "Asian rules (approximate)". In Play, at the end of the
  line, a ruling that decides the game ends it (a loss is recorded with PGN
  `Termination "rules infraction"`), and the computer waits for the ruling
  before it moves. The session's `requestRuleJudge` sends a ruling only while
  the engine is idle: during a search the threaded core answers `none`
  whatever the moves, and the single-threaded core reads nothing until the
  search ends. A ruling asked during a fixed search therefore waits for its
  `bestmove`; endless analysis is paused for it and run again. The last search
  position is set again after a ruling. Rulings are cached per line, and the
  ruling's code and words load at the second occurrence
  (`scripts/test-engine-ruling-browser.cjs`).
- **Cross-origin isolation.** Threads need `SharedArrayBuffer`. Vite sends
  COOP/COEP; GitHub Pages cannot, so `index.html` registers `public/coi-sw.js`,
  which adds the headers, and reloads once. Every failure path leaves the
  single-threaded engine working.
- **Caching and offline.** `engine-assets.json` lists hashes for the JS, WASM
  and NNUE; the wrapper verifies them and reuses Cache Storage copies. Cores
  are cached per build, the NNUE by its SHA-256, so a core-only rebuild does
  not download the 50MB network again. The page asks for the manifest while the
  wrapper loads and hands it to the worker, which asks itself only if that failed.
  The build writes `build-files.json` (every file but the engine, which loads
  only on request, plus a hash of their contents) and fills the same list into
  `dist/coi-sw.js`, so each deploy changes the worker. It stores the whole build
  in `web-xiangqi-build-<hash>` once active (an update stores it before taking
  over) and keeps the previous build for tabs still running it. Files under
  `assets/` have their hash in their name, so a stored one is served without
  asking the network; pages and everything else are network-first, so a deploy
  shows on the next visit. Every lazy panel, dialog and language opens offline
  after one visit (`npm run test:offline:browser`). Storing never fails the install. The
  weights are prefetched when idle on fast, unmetered links, and
  `navigator.storage.persist()` is requested once ready.
- **Quick start on a slow first visit.** When the NNUE is not cached and less than half of it has
  come 1.5 s after the download began, the worker also fetches `pikafish-quick.nnue` (3 MB) and
  starts the engine on it. The full network replaces it between searches, on the same engine:
  `onFullNetwork` clears the session's cached results, and `quickNetwork` is part of the analysis
  request in `App.tsx`, so the position is searched again. Until then the status reads "Quick
  engine", and a review waits, so its figures never depend on the connection. An `EvalFile` with
  the name the engine already has is ignored, so each installed network gets its own name.
  `scripts/quick-network/` holds the tools that made the small one
  (`scripts/test-quick-network-browser.cjs`).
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
score counts as 1,000; the annotation keeps the raw swing. The review searches the same way
on every device (fixed depth, one thread, a table cleared per position), so a
game gets the same grades anywhere; `utils/reviewRun.ts` orders the searches,
`utils/reviewHelpers.ts` shares them with up to three helper engines on a desktop,
`utils/reviewLabels.ts` adds Only move, Missed win and Slower mate, and
`utils/reviewWhy.ts` explains each mistake. The method and every threshold are
in [grading.md](grading.md). The reader's own mistakes and blunders become
cards in `utils/mistakeQueue.ts` (five-box Leitner schedule).
`utils/playerSide.ts` knows which side that is: in Play the reader's own side,
otherwise the one matching a name they have played under, else the review asks
once and keeps the answer with the game (`metadata.yourSide`).

**Piece values** (Engine panel, or the command) put a number on every piece: the network's
evaluation of the position less its evaluation with that piece gone, from the owner's side
(`utils/pieceValues.ts`, drawn by the lazy `Board/PieceValuesLayer.tsx`). It uses the engine's
`eval` command, about 10 ms for a whole board, sent only between searches like `rulejudge`
(`requestStaticEval` in `engineSession.ts`). The engine exits on a position whose king can be
captured, so a piece that shields a king gets no number, and in check nothing does. Green and
red mark a piece outside the middle 80% of its kind over 474 positions from master games.

A mistake, puzzle, opening line or endgame borrows the board: `loadExercise`
in `hooks/trainingActions.ts` parks the reader's game, review and engine
state, `leaveExercise` puts them back, and the recovery copy stays the parked
game's meanwhile (`RecoveryHold`). Loading another game drops the parked one.

`utils/classicEndgames.ts` holds 32 positions in three levels.
`npm run check:endgames` has the shipped engine play each one out against
itself: a win must end in mate or stalemate, and a draw must stay level for 100
plies with no mate found (`--only id,id` checks a few).

`utils/ruleLessons.ts` holds the twelve rule lessons. A lesson asks for one
move, for any way out of check, or for any checkmate, judged by the same rules
as play; its test proves what the words claim.

Review in the game-over dialog opens the Review panel at once and starts the
review when the engine is ready; a panel the reader opens while it gets ready
is left showing. The Run Review buttons do the same (`requestGameReview` in
`App.tsx`), so one press starts the engine and then the review. View board, or
Escape, only closes the dialog. Reaching a finished position stops the engine, except for a running review's
search: stepping onto the final position while a review runs would otherwise
cut that search short and end the review with "no evaluation"
(`scripts/test-review-final-position-browser.cjs`).

**Playing like a person** (New Game, levels 1 to 5) draws the computer's move from
`src/data/humanNet.bin` (425 KB), a small network trained to guess the move a person played. One
input says whose: a casual online player's or a master's. `utils/humanNet.ts` runs it in
`workers/humanMoves.worker.ts`, about 60 ms a position. The first level plays from it alone; the
others also run a shallow engine search over every move and make a move less likely the more it
loses (`HUMAN_LEVELS` in `utils/humanOpponent.ts`). `hooks/useHumanMoves.ts` holds the search until
the network has answered; if it cannot load, the computer plays as the engine does. The review asks
the same network about each mistake and blunder, and says so when at least 25% of casual players
would have made it (`utils/temptingMistakes.ts`). `scripts/train-human-net.py` trains the network.

**Master games** (graph tab) are counts from 134,962 games of the MoonRiver Masters database:
`src/data/masterOpenings.bin.gz` (290 KB) holds the 32,802 positions that at least 8 games reached
in their first 50 plies, with each move played at least twice and its results. A position and its
mirror image are one entry, and any move order finds it. `scripts/build-master-openings.mjs`
builds the file, `utils/masterOpenings.ts` reads it (about 30 ms, once, when the card first
shows), and both share `utils/masterOpeningsFormat.ts`, whose hash the file depends on.

Puzzles live in `src/data/puzzles.json`, a lazy chunk loaded when the Train
tab's puzzle section opens. They come from self-play by the shipped engine
(`scripts/mine-puzzles.cjs`, collected by `scripts/build-puzzle-set.cjs`):
a line is kept only if, at every solver move, a MultiPV search finds the best
move clearly ahead of the second (win chance `tanh(cp/500)`, mates ±1). A mate
puzzle says how many moves it takes, so there a slower win is no second answer:
it is dropped only if another move mates less than two moves later. Its last
move may be any mate. `npm run check:puzzles` replays every line through the
rules and re-verifies a spread sample deeper (`--all` for the whole set).
`utils/puzzles.ts` judges moves and picks the daily puzzle: local dates map to
day numbers, and each cycle through the set is a fixed shuffle, so everyone
gets the same puzzle on the same local date and none repeats within a cycle.
One-move puzzles are never the daily.
`components/Puzzles/` holds the Train section and the runner, which drives
the main board; its strings are in `puzzleText.ts`. `utils/puzzleProgress.ts`
keeps the daily records (a streak counts consecutive local dates, and today's
or yesterday's must be solved), results and the best streak.

`utils/repertoire.ts` keeps the opening repertoire: one card per side and
position with the move to play, on the mistakes' schedule. It picks the line
with the most moves due, and compares saved games with the repertoire: where
the reader left it, and which replies it has no answer to.
`components/Openings/` holds the Train section and the runner.
`utils/patterns.ts` works out accuracy by side, phase and opening, and counts
the kinds of mistake (`utils/reviewWhy.ts`), over saved reviews whose side is
known. `utils/today.ts` orders today's practice: mistakes due, up to three
opening lines, the daily puzzle; each step carries the call that starts the
next (`runToday`). A puzzle whose solution was shown ends the day's practice
but is not called done.

While an exercise waits for its answer (`answerHidden` in `App.tsx`), nothing
on screen may give it away. A puzzle or an opening line keeps the engine off
until its runner reports `onAnswered`. A mistake drill needs the engine to
judge the move, so there the engine lines, the Review and Engine panels and the
books are hidden, and `utils/hiddenAnswer.ts` takes the engine's move off the
asked move in the tree and the graph. A new view of engine or book output has
to respect it too (`scripts/test-player-trust-browser.cjs`).

## Storage

| What | Key | Module |
| --- | --- | --- |
| Saved games | `xiangqi:library:v1` | `utils/gameLibrary.ts` |
| Game in progress | `xiangqi:auto-saved-game:v1` | `utils/autoSave.ts`, `autoSaveDrafts.ts` |
| Preferences | `xiangqi:preferences:v1` | `utils/preferences.ts` |
| Mistake cards | `xiangqi:mistake-queue:v1` | `utils/mistakeQueue.ts` |
| Puzzle progress | `xiangqi:puzzles:v1` | `utils/puzzleProgress.ts` |
| Opening repertoire | `xiangqi:repertoire:v1` | `utils/repertoire.ts` |
| Names you play under | `xiangqi:player-names:v1` | `utils/playerSide.ts` |

All localStorage and size-capped. Writes to the library take a cross-tab lock
in IndexedDB (`utils/libraryMutation.ts`). Every reader validates and drops bad
records instead of throwing; a saved start position must be legal. Old
unversioned keys are migrated on first read (`utils/storageKeys.ts`). A
library backup also carries the mistake cards, puzzle progress, repertoire and
player names (`utils/trainingBackup.ts`); restoring merges them into what is stored, and
backups without them restore games as before.

## Formats

- **PGN** (`gameExport.ts`, `moveImport.ts`, `pgnCollection.ts`): review
  quality as NAGs (`$2`/`$4`/`$6`, `$7` for an only move) and `[%eval]` in
  comments, read back only when they match the imported line. Mates are
  written as `#n`; "Missed win." and "Slower mate." in a comment are the
  review's and are dropped on import.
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

- Modes: Analysis and Play (against the engine or two people on one board).
  While a person plays, Play hides book moves, the cloud book and the library
  explorer, and until the game ends the notes, game details and result editor. The side panel switches
  between graph, library and Train; phones split the same content into tabs,
  with Train a main tab beside Board and Analysis.
  Every Train tab (the left panel's, the two-column side column's and the
  phone's) counts the saved mistakes due now.
- Phones: the main tabs are Board, Analysis, Train and Library; Save is an icon
  in the board header and beside the analysis tabs. Analysis keeps the real
  board on screen, above the panel in portrait and beside it in landscape
  (`--sheet-board` in `App.css`), so there is no second, small board. In a game
  against the computer `shell/PlayActions.tsx` adds Hint, Take back and Resign
  above the move buttons.
- Resign: `ResignButton` asks once more before it ends the game
  (`handleResign` in `hooks/appActions.ts`), which records the result on the
  current node and `termination: 'resignation'` in the game details
  (`scripts/test-resign-browser.cjs`).
- Share: links, copy and downloads live in one lazy menu, `shell/ShareMenu.tsx`,
  in the top bar; the phone's board menu groups the same actions under Share.
  Browser checks open it with `scripts/share-menu.cjs`.
- First visit: `BeginnerGuide.tsx` offers one way to start and three others.
  With three columns its stylesheet hides the empty graph and the databases
  until it is used or closed.
  Coach shows plain-language readouts; Pro adds engine diagnostics.
- Themes: dark is the reference; `theme-light.css` restates the tokens under
  `:root[data-theme="light"]`. `utils/theme.ts` applies the choice before the
  first render. A rule that hard-codes a colour needs a light counterpart.
- Colour roles: `--accent` (brass) marks the main action and focus,
  `--selected-*` (neutral) what is selected, and green (`--success`,
  `--quality-*`) only evaluations, best moves and where a piece can go.
- Text sizes: six tokens, `--fs-xs` (12px, the floor) to `--fs-2xl`. The board's
  own labels scale with the board instead.
- Languages: `en.ts` defines the keys; the others must match or the typecheck
  fails. Non-English catalogues are lazy chunks. Static pages in
  `public/zh/`, `public/zh-hant/` and `public/vi/` describe the app in those
  languages (with `hreflang` alternates, also in `index.html`) and open it
  with `?lang=<locale>`, which `utils/launchLanguage.ts` stores before the
  first render unless the reader already chose a language (`main.tsx` loads it
  only when the parameter is there). They load nothing
  from elsewhere, since the service worker serves them isolated
  (`src/utils/landingPages.test.ts`, `scripts/test-landing-pages-browser.cjs`).
- Text areas: English text is split by area under `i18n/messages/en/<area>.ts`
  and registers itself when imported, so the English for a lazy panel loads
  with that panel. An area whose name ends in `Startup` (`appStartup`,
  `reviewStartup`, `controlsStartup` and the like), and `shell`, are on screen
  at first paint; the rest load with their components (`book` with the book
  cards, `dialogs` with the dialogs; `appDeferred` and `shellDeferred` hold the
  app and shell text only lazy code shows). A module that uses a key imports its area
  (`src/i18n/englishAreas.test.ts` checks), and a new area is added to
  `en.ts` and spread into each other catalogue. Chinese text uses Chinese
  punctuation next to Chinese characters. `scripts/test-no-english-browser.cjs`
  lists English left on screen in the other languages; names that stay English
  everywhere (formats, the engine, PGN tags) are allowed there.
- Problems as data: code that refuses input in a worker or a shared helper
  returns why as data, not an English sentence, and the page words it with the
  reader's translator. `SetupProblem` (`utils/positionSetup.ts`) covers FEN and
  board-setup problems, `ImportProblem` (`utils/importProblem.ts`) the
  single-game importer, and `FileProblem` (`utils/fileProblem.ts`) CCBridge
  files and PGN collections. Each error keeps the English sentence as its
  `message`, so logs and older callers still read. `fileProblems` text loads
  with the readers and the Library import, not at first paint: the direct
  importer hands its wording to `importProblemText` when it loads
  (`setFileProblemWords`).
- Board looks: `utils/boardLook.ts` holds the board theme, piece set and move
  animation speed. The default wood board and drawn pieces need no assets;
  the other looks are CC0 SVGs from xiangqi-setup under `public/themes/`
  (see `THIRD_PARTY_NOTICES.md`), drawn by `Board/themeArt.ts` and
  `BoardThemes.css`, which load only once such a look is chosen. Hit boxes,
  labels, highlights and arrows stay on the board's own grid, so every look
  flips and reads the same; forced colours fall back to the plain grid.
- Startup budget: `node scripts/measure-startup-bundle.mjs --check` holds the
  static JS closure under 168,000 gzip bytes (and 545,000 bytes before
  compression). Code the first screen does not need waits behind
  `utils/lazyModules.ts`: `deferredModule(loader)` answers
  `get()` at once after its first `load()`, and the export, library, review and
  import-reader modules are fetched when the browser is idle after first paint.
  A shared link's reader (`utils/sharedLinkPlan.ts`) loads before the first
  render only when the address holds a game (`mayHoldSharedGame`), and
  `useGameImports` applies the link in a layout effect, so the shared position
  is the first one painted (`scripts/test-unicode-share-browser.cjs`). The book and
  explorer cards and the phone's board menu are lazy as well.
- Action modules: `hooks/useLazyActions.ts` binds a `*Actions.ts` module's
  functions, each taking a context first, to stable handlers. The hook keeps
  the state, refs and effects and passes a context getter, read when a handler
  runs; the module starts loading in a mount effect, so it is there by the
  first click, and a handler called earlier waits for it. Use it only for
  handlers whose return value no caller reads and that no effect lists as a
  dependency; the autosave recovery buttons stay synchronous since that dialog
  is what a returning reader sees first.
- The bundler keeps a module whole in the startup chunk if first paint imports
  any of it, so a helper only lazy code calls lives in its own module (for
  example `uciMoveLine.ts` beside `moveImport.ts`, `shareLink.ts` beside
  `shareUrl.ts`, `cloudReads.ts` beside the cloud hooks), and text only lazy
  code shows lives in a lazy area (below).

## Clocks

A game started from the New Game dialog with a time control (two players or
against the engine; never engine against engine) gets a clock per side.
`utils/timeControl.ts` is the small part on the startup path; the clock
(`gameClock.ts`, `gameClockSession.ts`), `hooks/useGameClock.ts` and
`BoardClock.tsx` load when a timed game starts.

- Red's first move is free: the clocks start once it is played, and a move
  earns the increment only if its side's clock was running.
- The side to move's clock runs only in Play, at the end of the game's line,
  with the page visible, not paused and the game not over. Stepping back
  through the moves, switching to Analysis, hiding the tab or pausing stops
  it; nothing else does.
- A flag loses, whatever is left on the board (no draw for a lone king); the
  result is recorded on that move with `Termination "time forfeit"`, and the
  PGN carries `TimeControl` (`600+5`).
- The engine's thinking pause is capped at 150 ms and its search time is cut
  to fit its clock (about a thirtieth of what is left, plus most of the
  increment). Loading the engine counts against its clock.
- Rematch from the game-over dialog keeps the time control. Starting from a
  FEN, an import or a saved game is untimed.
- The recovery copy keeps the clock beside the game (`utils/savedClock.ts`),
  never in the library: each side's time as of the last move, or of the moment
  the page was hidden, and the flag. A restored game opens in Analysis with
  its clock stopped; back in Play, the side to move's clock runs again from
  the saved time. The clock is checked only when it resumes (`normalizeSavedClock`,
  loaded with the clock), so the check stays off the startup path; a damaged
  clock costs only the clock, and the game comes back untimed.

## Invariants

- Ranks are bottom-up and evaluations are Red-positive.
- Storage readers never throw on bad data.
- Phones are never the `high` tier, never take more than three threads or a
  64MB hash, and Apple WebKit never boots the threaded core.
- No `backdrop-filter` on anything that stays on screen (panels, tab bar): it is
  redrawn with every move. Dialogs and menus may blur what is behind them.
- A missing CSS custom property silently drops the whole declaration;
  `src/__cssTokens.test.ts` checks every `var(--…)` is defined.
- Check a browser API's documented range before choosing a threshold against
  it (e.g. `navigator.deviceMemory` is clamped differently per browser).
