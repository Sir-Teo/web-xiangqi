# Next milestone — December 22, 2026

> A dated plan and its status. How the app works now is in [architecture.md](architecture.md).

**Recommendation: “Learn from your own games.”** Turn the review tools into a
training loop people come back to. Engine speed, review, import and translation
are strong. Training was thin, and had bugs that worked against it.

## Why this one

Measured and read on December 22, at `fa9b9db`. Other apps' figures are their own claims.

| Area | Here, before | Others |
| --- | --- | --- |
| Puzzles | 347, and 74% are one move long | [Mistboard](https://mistboard.com/zh-hans/blog/xiangqi-online) 4,000+; [棋弈江湖](https://github.com/dffge552/xiangqi-pwa-offline) 7,300+ |
| Endgames | 11 | Mistboard 35; [SA Chinese Chess](https://sachess.com/) 120 |
| Rule lessons | 9 | several have full beginner guides |
| Practising your mistakes | yes, no account | [xiangqiai.com](https://xiangqiai.com/guide/): yes, with an account |
| Opening practice on a schedule | no | none found among xiangqi web apps; the search was not exhaustive |
| Photo to position | no | SA Chinese Chess, xiangqiai.com and 棋弈江湖 |

## The plan and where it stands

### 1. Bugs

| Bug | Status |
| --- | --- |
| Opening a puzzle cleared your game and review and turned the engine off | Fixed: the game, review and engine come back when you leave any exercise |
| “Your mistakes” kept the opponent's mistakes too | Fixed: the review asks once which side you played, or knows from your name |
| `npm run verify` failed on a fresh clone, needing a `dist/` not built yet | Fixed: the whole command passes on a fresh clone (checked December 22) |
| The phone board jumped 254 px as the page loaded (layout shift 0.218) | Fixed: a browser suite holds it under 0.05 |
| Overlapping text under the board, a cut-off review summary, an off-centre label | Fixed |

### 2. Features

| Feature | Status |
| --- | --- |
| Your side, used in review, mistakes and statistics | Done |
| Opening trainer: a Red and a Black repertoire, on the mistakes' schedule | Done, with where your games left it and the replies it does not cover |
| Your patterns: accuracy by side, phase and opening, and the commonest mistakes, each with practice | Done |
| 1,500 puzzles or more, at least half of more than one move, no mate in one as the daily | Done: 1,825 puzzles, 1,106 of them (61%) of more than one move, each checked twice by the engine. Puzzles of one move are never the daily |
| About 30 endgames and 10–12 lessons, basic checkmates included | Done: 32 endgames, each played out by the engine to its result, and 12 lessons |

### 3. Interface and speed

| Item | Status |
| --- | --- |
| One “Today” button: mistakes due, opening lines, the daily puzzle | Done |
| Train as a main tab on phones | Done, as a fourth tab: “Save study” stayed, because it is also where a phone shows whether the study is saved |
| Startup under 168,000 gzip bytes | Kept: 167,753 |
| First taps under 100 ms on a phone slowed four times | **Missed.** See below |

**First taps.** Medians of six fresh loads, old and new builds measured in turn on the same
machine: the first tap on a piece took 120 ms before and 116 ms now, and the first
move 196 ms before and 152 ms now. Later taps take 40–100 ms. What is left of the first move is spread
thin: about 60 ms rendering, half of it `App` itself, then 50 ms of layout and
painting. Getting under 100 ms needs the game state out of `App`, the
piece of work left over from December 11.

## Reading a position from a screenshot: a short trial

The question was whether the app could do this with its own model and training data,
since the open models found do not say what they were trained on.

What was tried: screenshots of the app's 16 board and piece styles at five screen sizes (80 boards),
with the board's corners given. Each of the 90 points was cut out and named by a small neural network (one hidden
layer, 170,000 weights, so under 1 MB). One test held back a piece set entirely, to stand in for an app the model
has never seen. “Drawn glyphs” adds 6,000 made-up pieces in two fonts to the training.

| Tested on | Pieces named correctly | Whole boards right |
| --- | --- | --- |
| Styles it was trained on, new positions and a new size | 100% | 16 of 16 |
| A piece set it never saw, trained on the app's others | 11–86% | 0 of 80 |
| The same, with drawn glyphs added | 62–90% | 11 of 80 |

What it shows:

- **Known styles are easy.** A model this small, with no outside data, reads the app's own boards perfectly.
- **Unknown styles are the whole problem.** One wrong piece spoils a position, and the best unseen
  set still got 9 boards of 20. More variety in the drawn pieces helped more than anything
  else, and that data can be made without anyone's rights being involved.
- **Not tested:** finding the board in the picture, other apps' screenshots, and photographs.

Recommendation: worth a small project for screenshots, not yet for photos. Draw training pieces in 20 or more
openly licensed fonts and many colours, ask the reader to drag the corners, and open the result in the board editor with
doubtful pieces marked. Go ahead only if it reads 9 of 10 boards right from apps it was not trained on.

## Not in this milestone

- **Master games.** No collection with clear redistribution rights was found.
- **Online play.** It needs servers and protection against cheating.
- **More engine tuning.** It is no longer the weak point.

## Still open

- **The repository's description and website link are empty.** They need its owner: on GitHub, the gear beside “About”.
- **The new Chinese and Vietnamese text** has not been read by a native speaker.
- **Three endgame results** rest on the engine alone; an exact solver confirmed the other 29.
- **First taps**, as above.
