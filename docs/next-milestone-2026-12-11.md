# Next milestone — December 11, 2026

> A dated plan, with its status as of December 12. The engine has been rebuilt since; current figures
> are in [engine-build.md](engine-build.md), and how the app works now in [architecture.md](architecture.md).

**Recommendation: “Strong core, every language, a reason to come back.”**
Make the engine fast and current, make the app fully Chinese and Vietnamese,
make review trustworthy, and give players a daily practice habit. Clear the
confirmed bugs and the structural debt first, because the startup budget is
full and `App.tsx` blocks most of the rest.

The December 5 milestone ([audit](audit-2026-12-05.md)) won reach and first
run. Since then a near-clone has appeared, and the sibling apps have moved past
this one on review trust, translation, engine size and test infrastructure:

- **SA Chinese Chess** ([sachess-web.pages.dev](https://sachess-web.pages.dev/), updated 2026-09-01):
  - free Pikafish PWA in the same four languages
  - photo scan, CBR/CBL import
  - a daily puzzle with streaks, 120 classical endgames
  - about 20 SEO landing pages
- **Mistboard** ([mistboard.com](https://mistboard.com/blog)) offers Lichess-style puzzle themes, Streak and Storm.
- **xiangqiai.com** has a perpetual check/chase rule setting, board skins, and “only move” / “missed win” review labels.
- **web-chess** made review grades reproducible across devices, with published grading and “why” lines; it ships a 1.8 MB engine and runs browser tests with axe in CI.
- **web-katrain** translated the whole app (3,685 keys), with a test that fails on English left on screen, and split its 7,016-line store into slices.
- **web-xiangqi** has had no commit since Dec 6.

## Where it stands (measured Dec 11 at `f9a7fc4`)

| What | Result |
| --- | --- |
| Typecheck, lint, unit tests | clean; 2,342 tests in 173 files pass |
| Startup JS (`measure-startup-bundle`) | **174,307 of 175,000** gzip bytes (693 bytes of headroom) |
| Largest startup module | `App.tsx`: 7,205 lines, 320 kB rendered, about 95 `useState` |
| Translation | about 220 keys; 7 of 54 components translated |
| Engine “SIMD” cores | 0 `i32x4.dot_i16x8_s`, 0 `i64.popcnt` (`arch = any`, only `-msimd128`) |
| Network | 53,719,310 B, already a zstd frame (65.8 MB unpacked); upstream master-net is 50,308,806 B |
| Pikafish | pinned before release 2026-09-06 (+25 to +40 Elo vs 2026-01-02) and before upstream's `wasm32` target |
| Board share of screen | 38% at 1440×900, 37% at 1920×1080, 31% at 1280×720, **21% at 1024×768** |
| Default live analysis | about 1.4 s (depth 12 on 4 cores); deepens only while the Engine tab is open |
| Blur in Chromium/Firefox | none drawn: the build keeps only `-webkit-backdrop-filter` |
| Browser suites in CI | none (192 scripts, run by hand) |

Screens checked:
- **Chinese mode:** most panels stay English — the State/Position cards, the opening and cloud books, game details, notes, the status bar and the graph labels.
- **Desktop analysis:** the engine lines and the move tree are alternative tabs, so you can't see both at once.
- **Phones:** about 260 px of height sits empty around the board.
- **Two-player Play on one device:** still shows the graph, the opening book and the cloud book.

## Status (Dec 12, branch `claude/clever-ritchie-m1ie1k`)

Done:
- **Bugs and guardrails.** The five confirmed bugs and the five suspected ones are fixed, each with a test. The docs now match the code. CI runs the browser smoke suites, offline checks and axe, and the live site is checked daily. The browser suites that had fallen behind the app pass again, the performance budget included.
- **Engine.** Rebuilt on Pikafish 908ef41 (Emscripten 7.0.5), with SIMD, popcnt and relaxed-SIMD cores. The net is cached by its SHA-256, and phones are tiered by what they report. On an idle machine it searches 52% more nodes per second than the old build with the SIMD core, and 58% more with the threaded one (`docs/engine-build.md`); the target was +30%. The engine suites pass in Playwright's Firefox and WebKit (`docs/ci.md`).
- **Foundation, in part.** `App.tsx` is 2,783 lines (from 5,410): its work moved into twelve hooks and seven action modules that load after first paint. Engine output is an external store, so a six-second stream of engine lines renders `App` 0 times (was 25). Startup JS is 165,695 gzip bytes (from 174,378), and the check now fails above 168,000.
- **Review.** Grades are reproducible and published in `docs/grading.md`, with labels and reasons.
- **Practice.** 347 engine-checked puzzles, a daily puzzle, a streak, and the mistake deck in backups. The Train tab shows how many mistakes are due.
- **Layout and play.** Two columns below 1,200 px, engine lines above the moves, phone strips, board themes and animation speed. Optional clocks are kept in the recovery copy, so a restored game resumes with its times.
- **Languages and reach.** The strict `scripts/test-no-english-browser.cjs` sweep passes in zh-Hans, zh-Hant and vi, and is now in the audit suite list. Shared and launched files open in the installed app; there are PNG export and language landing pages.
- **Stretch: rule judgement.** At a third occurrence, a running engine rules on the repetition. The ruling is labelled "Asian rules (approximate)" in the repetition notice. In Play it ends the game, and the computer waits for it before moving (`docs/architecture.md`, Repetition rulings).
- **Stretch:** CBR and CBL import.

Not done:
- **Startup JS.** 165,695 gzip bytes against the 150,000 target. React DOM alone is 184 KB of it before compression. Most of the rest is the first screen (board, shell, panels, move list and their English text) and the game state behind it, so cutting more would delay parts of that screen.
- **Game state.** Engine output now lives outside `App`, but game state is still React state in `useXiangqi`, which `App` calls.
- **WXF cases.** The ruling has not been run against the WXF manual's 110 cases. They are published only as diagrams, so there is no machine-readable set to run.
- **Apple hardware.** The engine, its caching and offline use are tested in Playwright's Linux WebKit, not in Safari on a Mac, iPhone or iPad.

## Exit criteria

| Area | Done when |
| --- | --- |
| Bugs | Every confirmed bug below is fixed with a regression test; each suspected one is confirmed and fixed, or ruled out in writing |
| Foundation | Startup JS ≤ 150,000 gzip bytes; engine output and game state live outside `App`; `App.tsx` under 3,000 lines |
| Engine | Cores built from current upstream with the SIMD and popcnt paths, plus a relaxed-SIMD core; 50.3 MB net; `bench:nps` gain recorded (target +30%, unverified) |
| Review | The same fixture games give the same grades on `low` and `high` tiers; the method is published in `docs/grading.md` |
| Languages | A rendered sweep of every panel and dialog finds no English in zh-Hans, zh-Hant or vi |
| Layout | Board ≥ 45% of 1440×900 and ≥ 35% of 1024×768; engine lines and the move list are visible together from 1280 px wide |
| Practice | ≥ 300 engine-checked puzzles from public-domain sources, a daily puzzle and a local streak |
| Safety | Browser smoke tests and axe run in CI; every lazy part opens offline |

## Scope

Effort: S = a day or two, M = about a week, L = more.

### 1. Bugs and guardrails (do first)

Confirmed by running code:

| # | Bug | Where | Severity | Fix |
| --- | --- | --- | --- | --- |
| 1 | Standard notation for two advisors or two elephants on one file is rejected: `A6+5`, `仕六进五`, `相七进五`, `E7-5` parse to nothing, and the app writes `-A+5` / `後仕進五`. An imported Chinese or WXF record stops at that move. | `utils/xiangqiNotation.ts:120-131`, `:166`, `:372` | Medium | Don't use front/rear (前/后) for A/B; accept both forms when reading |
| 2 | A saved review's accuracy changes on reload (start eval −900 with Black to move: 75 → 83). | `utils/review.ts:710` seeds win% with 0, not the root eval | Medium-low | Store the root eval in the snapshot |
| 3 | XQF caps the whole tree at 1,024 moves; the same tree as PGN (limit 8,192) imports. | `workers/directImport.worker.ts:16` | Medium-low | Pass the tree limit; check 1,024 per line |
| 4 | FEN check accepts two soldiers on one file before the river. | `utils/positionSetup.ts:48` | Low | At most one soldier per file on its own side |
| 5 | No blur in Chromium or Firefox: Vite keeps the last of the two forms, and the source writes the prefixed one last. | `App.css:63-64` and 7 more | Low, visible | Write `-webkit-` first; add a built-CSS check (web-chess `scripts/check-built-css.ts`) |

Suspected; confirm before fixing:

- `hooks/useEngine.ts:540` — `queueSearch` drops a re-queued search that matches one already stopped, so the stopped shallow result counts as final.
- `utils/xqf.ts:303/339` — the header's side to move is ignored, so a diagram with no moves and Black to move opens as Red to move.
- `utils/xqf.ts:122-131` — in unkeyed files, a piece byte above 89 other than `0xFF` rejects the whole file.
- `hooks/useMistakeQueue.ts:16` — failed writes are ignored, so memory and storage drift apart.
- `templates/pikafish.js:136` — the engine cache is keyed by `buildId`, so a core-only rebuild depends on HTTP revalidation to avoid re-downloading 53.7 MB. Key the net by its SHA-256.

Docs that disagree with the code:
- `architecture.md` says phones never boot the threaded core; `analysisProfile.ts` gives strong phones 2 threads.
- It says mate scores are left out of centipawn averages; they are capped at 1,000.

Guardrails:
- **CI:**
  - Run the browser smoke tests and axe, sharded (web-chess 93a7c9e, f2db8f3).
  - Add a daily live-site check (web-chess 26d4d31).
- **Offline:**
  - `coi-sw.js` should precache every build file, not only those already fetched (web-chess 3ac5b74).
  - Add a test that opens every lazy panel offline.
- **Repo:** set the GitHub description, homepage and topics (`xiangqi`, `chinese-chess`, `pikafish`, `cotuong`).

### 2. Foundation (M–L, in steps)

The 693-byte headroom means the next feature on the startup path breaks the
budget, and whole-app translation and the layout changes all touch
`App.tsx`.

- Move engine output into an external store read with `useSyncExternalStore`
  selectors, so 200 ms engine batches stop re-rendering `App`.
- Split game, UI and library state into slices (web-katrain `src/store/slices`, b455534).
- Lazy-load every tab body (web-chess `lazyChunk.ts`, 4d571e7).
- Optional, measure first: React Compiler targeting React 18. Others report 10–15% faster interactions; unverified here.

### 3. Engine and first visit (M)

- **Rebuild on current upstream Pikafish:**
  - Use its `wasm32` target: the SSE4.1 path through Emscripten, plus `-DUSE_POPCNT`.
  - Ship the 50.3 MB net: −3.4 MB to download, +25–40 Elo.
  - Emscripten 6.0.2 didn't remove `mainScriptUrlOrBlob`; it only dropped it from the default `INCOMING_MODULE_JS_API`. Re-add it there along with `wasmBinary`, then move off the 6.0.1 pin.
- **Add a relaxed-SIMD core**, chosen with `WebAssembly.validate` (Chrome 114+, Firefox 146+; not yet in Safari).
- **Phones:**
  - 2–3 threads, a 32–64 MB hash, at most 1 GB of memory, 3 MB stacks, and pause when hidden. This is roughly what Lichess does.
  - Add an explicit WebKit rule (web-chess `appleWebKit.ts`): iOS shared memory has failed with a 2 GB maximum.
  - Fix the tiering: Safari clamps `hardwareConcurrency` and Chrome 147 buckets `deviceMemory`, so nearly every phone lands in `low`.
- **Spike only: a small net first, then the full one.**
  - The third-party pikafish-js nets are 25 MB (−127 to −158 Elo) and 12.6 MB (−220).
  - Their licence is unstated. Ship one only after clearing the licence or training our own.
  - At 20 Mbps, the first local evaluation would drop from 24 s to about 6–11 s.

### 4. UI and UX (M)

- **Desktop:**
  - Engine lines above the move list, both visible at once (the Lichess layout).
  - Below 1,200 px, two columns (board plus one panel) instead of three.
  - Move the State/Position cards and the cloud-book explanation into Pro mode or help.
- **Live analysis:** keep deepening while the page is visible and the position is unchanged, up to depth about 22 or about 10 s on desktop, and stop when hidden. Today it stops after about 1.4 s unless the Engine tab is open.
- **Phone:** use the empty height for the best line and a move strip; drop the Turn/Selection/Material tiles from the default view.
- **Play:**
  - Optional clocks.
  - Hide notes and game details during a game.
  - Two-player mode on one device shouldn't show the opening book or the cloud book.
- **Looks:**
  - Board and piece themes from CC0 sets in [xiangqi-setup](https://github.com/hartwork/xiangqi-setup) (playok, ccbridge, retro boards).
  - A move-animation speed setting.
  - Every Chinese-market competitor has skins.

### 5. Review and practice (M–L)

- **Same grades on any device:**
  - Review on one thread, with the hash cleared per position, to a fixed depth or time (web-chess 012d2b4, `reviewReproducible.test.ts`).
  - Publish `docs/grading.md`.
- **Labels and explanations:**
  - “Only move”, “Missed win” and “Slower mate (not an error)” labels.
  - A “why” sentence for each mistake, built from engine facts (web-chess `whyLines.ts`, web-katrain `momentExplanation.ts`) — for example “hangs the chariot” or “allows mate in 3”. No LLM, no free text.
- **Puzzles:**
  - At least 300 positions from public-domain manuals (适情雅趣 1570, 橘中秘, 梅花谱), each checked by the shipped engine like the classic endgames are, and shipped as a lazy static JSON file.
  - A daily puzzle and a local streak.
  - Themes can follow.
- **Backup:** include the mistake deck in the library backup.

### 6. Languages and reach (L, after the foundation work)

- Translate the whole app into zh-Hans, zh-Hant and vi:
  - Use web-katrain's `translate.ts` and its no-English-on-screen test (f7abb82).
  - Label machine-drafted strings as drafts, as web-katrain does.
- Manifest:
  - `share_target` and `file_handlers` for `.pgn`, `.xqf` and `.fen`.
  - A PNG export of the position (web-chess 7eedb15).
- Discoverability:
  - Chinese and Vietnamese landing pages; Vietnamese search results look thin.
  - A pull request to [awesome-xiangqi](https://github.com/lucaferranti/awesome-xiangqi).

## Order

1. Bugs and guardrails (track 1).
2. Foundation (track 2), alongside the engine rebuild (track 3), since they touch different files.
3. Layout (track 4), then whole-app translation (track 6), so strings are translated once, after the layout settles.
4. Review and practice (track 5).

## Stretch

- **On-device perpetual check and chase rulings.**
  - Expose Pikafish's own `rule_judge()` through the engine patch while it is being rebuilt anyway.
  - Label it “Asian rules (approximate)”.
  - Test it against the 110 WXF manual cases.
  - Play against the computer doesn't adjudicate chases today.
- **CBR/CBL import.**
  - Every Chinese-market competitor reads these files.
  - walker8088/cchess is a GPL-3 reference.

## Not in this milestone

| Item | Why not now |
| --- | --- |
| Photo or screenshot to position | Medium–large: needs onnxruntime-web plus models (MIT ONNX models exist in xiangqi-pwa-offline); next milestone |
| Master-game database | The only large set (43,878 PGNs in wukong-xiangqi) was scraped; redistribution rights unclear |
| Library in IndexedDB | No one is near the 500-game cap; costly migration across many suites |
| Cờ úp / 揭棋 | Popular in Vietnam, but Pikafish doesn't play it |
| Online play, accounts | Servers and anti-cheat; out of character for the app |

## Sources

- **Competitors:**
  - [SA Chinese Chess](https://sachess-web.pages.dev/)
  - [xiangqiai.com guide](https://xiangqiai.com/guide/)
  - [Mistboard](https://mistboard.com/blog)
  - [xiangqi.com rules](https://www.xiangqi.com/help/limits)
  - [天天象棋](https://apps.apple.com/cn/app/id403941510)
  - [棋路](https://apps.apple.com/app/id6504705887)
- **Engine:**
  - [Pikafish releases](https://github.com/official-pikafish/Pikafish/releases)
  - [pikafish-js benchmarks](https://github.com/Maicarons/pikafish-js/blob/main/docs/guide/benchmarks.md)
  - [Lichess engines](https://github.com/lichess-org/lila/blob/master/ui/lib/src/ceval/engines/engines.ts)
  - [Lichess ceval controller](https://github.com/lichess-org/lila/blob/master/ui/lib/src/ceval/ctrl.ts)
  - [Emscripten ChangeLog](https://github.com/emscripten-core/emscripten/blob/main/ChangeLog.md)
  - [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)
  - [WebKit bug 255103](https://bugs.webkit.org/show_bug.cgi?id=255103)
  - [React Compiler 1.0](https://react.dev/blog/2025/10/07/react-compiler-1)
- **Assets and rules:**
  - [xiangqi-setup](https://github.com/hartwork/xiangqi-setup)
  - [chessdb (public domain)](https://github.com/noobpwnftw/chessdb)
  - [WXF test cases paper](https://arxiv.org/html/2412.17334v1)
  - [walker8088/cchess](https://github.com/walker8088/cchess)
  - [awesome-xiangqi](https://github.com/lucaferranti/awesome-xiangqi)
- **Sibling apps:**
  - [web-chess](https://github.com/Sir-Teo/web-chess) (`docs/next-milestone-2026-12-06.md`)
  - [web-katrain](https://github.com/Sir-Teo/web-katrain)
