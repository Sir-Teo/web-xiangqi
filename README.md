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
  engine preferred, which mistakes many players would make too, and *Learn from
  mistakes* to replay your errors as exercises.
- **Practise** in the Train tab, or press *Start today's practice* for a bit of
  each: your own mistakes, scheduled to come back until you solve them; an
  opening repertoire for Red and Black on the same schedule, which shows where
  your games left it; 1,800 engine-checked puzzles with a daily one; and 32 classic
  endgames to play out against the engine. *Your patterns* shows your accuracy
  by side, phase and opening, and what goes wrong most.
- **Play the engine** at six levels, from beginner to full strength, with hints
  and take-backs, or a friend on the same board, with an optional clock; then
  review the game in one click. Five of the levels can also play *like a person*:
  moves people tend to choose, their mistakes included.
- **Study**: variations, notes, annotation symbols, tournament details, a saved
  library, an opening explorer over your own games, and practice of saved lines.
- **See more on the board**: what 134,962 master games played from an opening
  position and how they ended, and what each piece is worth to the engine.
- **Import and export** PGN collections, XQF (XQStudio), DhtmlXQ (东萍), FEN,
  and share links; import 象棋桥 (CCBridge) CBR games and CBL libraries; read
  and write WXF or Chinese notation; save or copy a picture of the position as
  a PNG.
- **Cloud book** (象棋云库, chessdb.cn), off until you turn it on: database
  moves, its main line, endgame tablebase results and repetition rulings.
- **In your language**: English, 简体中文, 繁體中文 or Tiếng Việt for the menus
  and main controls, in a dark or light theme, on a choice of boards and piece
  sets. The translations are machine-drafted and not yet checked by native
  speakers, and longer explanations are still in English; corrections are
  welcome as [issues](https://github.com/Sir-Teo/web-xiangqi/issues).
- Works with a keyboard, a mouse or a touch screen, installs as an app that
  opens game files and games shared to it, and opens offline after your first
  visit.

The only thing that ever leaves your machine is what the cloud book sends to
chessdb.cn when you turn it on: the position, and for a repetition ruling the
moves that led to it.

## Run it locally

```bash
npm install
npm run dev        # Vite dev server with the isolation headers threads need
npm run verify     # typecheck, lint, tests, engine checks, production build
```

The Pikafish `.wasm` and network files are checked in under `public/`, so the
app runs without building the engine. Before pushing, run
`npm run verify:local`; every push to `main` is checked and published to GitHub
Pages.

## Docs

- [Architecture](docs/architecture.md) — how the app fits together and where new code goes.
- [Engine build](docs/engine-build.md) — building Pikafish for WebAssembly, and how fast it is.
- [How grading works](docs/grading.md) — how Game Review grades moves and measures accuracy.
- [Checks and deployment](docs/ci.md) — what runs where, and the browser suites.
- Planning notes, kept as written: [competitive review](docs/audit-2026-12-05.md) (December 5, 2026)
  and the milestones of [December 11](docs/next-milestone-2026-12-11.md) and
  [December 22, 2026](docs/next-milestone-2026-12-22.md).

Sibling apps with the same shape: [web-katrain](https://github.com/Sir-Teo/web-katrain)
(Go, KataGo) and [web-chess](https://github.com/Sir-Teo/web-chess) (chess, Stockfish).

## Engine license

The bundled Pikafish engine is GPL-3.0. Its network has a licence of its own that
allows no commercial use without Pikafish's permission; see
[public/THIRD_PARTY_NOTICES.md](public/THIRD_PARTY_NOTICES.md).
