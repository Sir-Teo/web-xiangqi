# Web Xiangqi

A free xiangqi (Chinese chess) analysis board that runs the
[Pikafish](https://github.com/official-pikafish/Pikafish) engine on your own
device. No account, no ads, no limits: the engine is WebAssembly in your
browser, and your games stay in your browser.

**Open it: [teozeng.dev/web-xiangqi](https://teozeng.dev/web-xiangqi/)**

![The analysis board: Pikafish's three best lines beside the board with their arrows on it, the win/draw/loss bar and the evaluation graph](docs/screenshot.jpg)

## What it does

- **Analyse** any position with Pikafish: several lines at once, win/draw/loss
  odds, a deep or infinite search, and what the opponent is threatening.
- **Review a game**: accuracy for each side, the key moments, the line the
  engine preferred, and *Learn from mistakes* to replay your errors as exercises.
- **Practise** in the Train tab: puzzles from your own reviewed mistakes,
  scheduled to come back until you solve them, and eleven classic endgames to
  play out against the engine, each result checked by Pikafish.
- **Play the engine** at six levels, from beginner to full strength, with hints
  and take-backs, then review the game in one click.
- **Study**: variations, notes, annotation symbols, tournament details, a saved
  library, an opening explorer over your own games, and practice of saved lines.
- **Import and export** PGN collections, XQF (象棋桥 / XQStudio), DhtmlXQ
  (东萍), FEN, and share links; read and write WXF or Chinese notation.
- **Cloud book** (象棋云库, chessdb.cn), off until you turn it on: database
  moves, its main line, endgame tablebase results and repetition rulings.
- **In your language**: English, 简体中文, 繁體中文 or Tiếng Việt for the menus
  and main controls (longer explanations are still in English), in a dark or
  light theme.
- Works with a keyboard, a mouse or a touch screen, installs as an app, and
  opens offline after your first visit.

The only thing that ever leaves your machine is what the cloud book sends to
chessdb.cn when you turn it on: the position, and for a repetition ruling the
moves that led to it.

## Run it locally

```bash
npm install
npm run dev               # Vite dev server with the isolation headers threads need
npm run verify            # typecheck, lint, tests, engine checks, production build
```

The Pikafish `.wasm` and network files are checked in under `public/`, so the
app runs without building the engine. To rebuild the engine from source, see
[docs/engine-build.md](docs/engine-build.md).

## Testing

The app can be checked without rebuilding Pikafish — the shipped `.wasm` lives
in `public/`, so even the engine scripts run:

```bash
npm install
npm run verify            # typecheck, lint, tests, openings, library, engine
                          # artifact contract, engine smoke + parity, React build
```

`verify` is deliberately **browser-free**, which is what lets it work offline.

`verify` chains everything so the first failure stops it. Run it rather than the
parts: chaining by hand is how a real failure gets reported as success, and
`npm test` typechecks nothing on its own — Vitest transpiles without checking.

`test:prod:smoke` loads the built app under isolation headers, a Pages-style
service-worker host, and legacy-worker recovery. It runs locally as part of
`npm run verify:local` before pushing. The audit and cross-browser runners also serve the existing `dist/`;
run `npm run build:react` after editing the app, or use `npm run verify`, which
includes that build. The cross-browser runner checks Chromium, Firefox, and
WebKit. The layout suite starts a Vite development server.

Not in `verify`:

```bash
npm audit --audit-level=moderate   # left out so verify works offline
npm run test:serve-demo
npm run test:ui:install            # once per machine
npx playwright install --with-deps chromium firefox webkit # for cross-browser QA
npm run test:ui:layout             # drives a real browser
npm run test:ui:audit              # focused regressions; starts its own server
npm run test:ui:soak               # seeded random walk, checks invariants
npm run test:prod:smoke            # loads the built dist/ in a browser
npm run test:performance           # built-app budgets and focused regressions
npm run build                      # rebuilds the WASM; needs emsdk
```

Run `npm run verify:local` before pushing: it chains `verify`, production
performance checks, and real-engine smoke tests. Every push to `main` then
builds and publishes to GitHub Pages; GitHub Actions only handles deployment. See [Deployment](docs/ci.md).


`npm run build:react` cleans only the React HTML/assets/favicon and any legacy demo `sw.js` from `dist/` before building, preserving the checked-in Pikafish JS/WASM/NNUE artifacts.

Artifacts are written to `dist/`:

- `dist/pikafish.js` (wrapper)
- `dist/pikafish-core.js` / `dist/pikafish-core.wasm` (threaded)
- `dist/pikafish-core-single.js` / `dist/pikafish-core-single.wasm` (fallback)
- `dist/pikafish-core.worker.js` (pthread worker; if generated)
- `dist/pikafish.nnue`
- `dist/engine-assets.json` (SHA-256/size manifest for compatible engine assets)
- `dist/index.html` (React analysis app after `npm run build:react`; browser demo after `npm run build`)

## Docs

- [Feature log](docs/features.md): every feature in detail.
- [Architecture](docs/architecture.md): how the React app is put together, the
  board conventions that are easy to get backwards, and where new logic belongs.
- [Engine build and delivery](docs/engine-build.md): building Pikafish for
  WebAssembly, the service worker, asset caching and benchmarks.
- [Deployment](docs/ci.md) and [gates and parity](docs/parity.md).
- Audits: [December 5 competitive review](docs/audit-2026-12-05.md) and the
  [September audits](docs/audit-2026-09-07.md).

Two sibling apps share this one's shape — an engine in a worker, a move tree, a
review pass, a saved-game library — for Go and chess:
[web-katrain](https://github.com/Sir-Teo/web-katrain) (KataGo) and
[web-chess](https://github.com/Sir-Teo/web-chess) (Stockfish).

## Engine license

The bundled Pikafish engine is GPL-3.0; see
[public/THIRD_PARTY_NOTICES.md](public/THIRD_PARTY_NOTICES.md).
