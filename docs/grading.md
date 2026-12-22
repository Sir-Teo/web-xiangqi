# How grading works

Game Review grades every move of the line on the board. This page is the whole
method: the search budget, the thresholds, the labels, the accuracy formula,
and what is and is not reproducible. The numbers live in code, named below; a
change there must change this page.

## The search

Every position on the line, the start included, gets one search:

| Setting | Value | Where |
| --- | --- | --- |
| Depth | 14 | `REVIEW_SEARCH_DEPTH` |
| Threads | 1 | `REVIEW_THREADS` |
| Hash table | 16 MB, cleared before every search | `REVIEW_HASH_MB` |
| Safety cap | 20 s per search | `REVIEW_SAFETY_CAP_MS` |

All in `src/utils/analysisProfile.ts`. The budget is the same on a phone and a
workstation. While a review runs the engine is set to one thread and a 16 MB
table; afterwards it gets back the threads and table it had for analysis
(`src/hooks/useReviewEngineRegime.ts`).

Because each search starts from a cleared table, the positions do not depend
on each other, so a desktop reviews several at once: up to three helper
engines, each one thread and 16 MB, take positions from the same queue
(`src/utils/reviewHelpers.ts`). The readings are the same, only sooner; on 61
positions one engine took 14.1 s, four took 4.2 s. A helper holds its own copy
of the network, about 185 MB in Chromium, so phones, tablets, machines
reporting 2 GB or less and the safer engine mode get none, one reporting 4 GB
at most one, two cores always stay free, a short game gets fewer, and a
thread count the reader chose caps the engines too. A helper that crashes,
stalls or cannot start gives its position back to the main engine.

Depth, not time, ends a search. The safety cap only stops a position that
would otherwise take far too long; a review lists how many positions it
stopped ("2 capped" beside the engine line), because those readings depend on
the device. A 100-ply game normally has none: the slowest search on the test
game takes about 2 s.

When the move played was the engine's own first choice, the position is
searched again without that move (`searchmoves` with every other legal move)
at depth 12 (`REVIEW_ALTERNATIVE_DEPTH`). That second choice is what tells an
only move from one of several good moves. It is skipped when the mover's
winning chances are already 20 or less, since no only move is possible there.

A 100-ply game takes about 140 searches and one to one and a half minutes on
one core.

## Readings and winning chances

Scores are kept from Red's side. A score becomes the mover's winning chances
with

    win% = 100 / (1 + exp(-0.00368208 * cp))

with `cp` clamped to ±3000, so a forced mate reads as about 100% or 0%.

A move's loss is the drop in the mover's centipawns and in the mover's winning
chances, from the reading before the move to the reading after it (never below
zero).

## Grades

Each loss is placed on its own ladder; the move gets the milder of the two
grades, so a big centipawn swing in a position that was already decided is not
called a blunder.

| Grade | Centipawn loss | Winning chances lost |
| --- | --- | --- |
| Best | ≤ 40 | ≤ 2 |
| Good | ≤ 90 | ≤ 5 |
| Inaccuracy | ≤ 180 | ≤ 20 |
| Mistake | ≤ 320 | ≤ 30 |
| Blunder | more | more |

`REVIEW_THRESHOLDS` and `REVIEW_WIN_PERCENT_LOSS_THRESHOLDS` in
`src/utils/review.ts`. Inaccuracies, mistakes and blunders are the key moments.
A mistake that leaves the mover at least 600 centipawns ahead is described as
"still winning".

## Labels

Labels sit beside a grade; they never change accuracy. Every threshold is in
`REVIEW_LABEL_THRESHOLDS` (`src/utils/reviewLabels.ts`). A standing reads the
mover's winning chances: winning at 90 or more (or any forced mate for the
mover), better at 65 or more, level above 35, worse above 10, and lost at 10
or less (or any forced mate against the mover).

- **Only move**: the engine's first choice was played, graded best or good,
  and the best other move both drops the standing a step and gives up more
  than 20 points of winning chances.
- **Missed win**: a mistake or blunder from a winning standing to anything
  less.
- **Slower mate**: the mover had a forced mate and still has one after the
  move, but no closer (best play brings it one move nearer). Graded good, not
  best, and never an error.

In PGN an only move is `$7` (forced), unless the reader gave the move a
judgement of their own; a missed win or slower mate is written in the move's
comment and stripped again on import.

## Why a move was a mistake

Mistakes and blunders get one sentence built from the engine's facts only: the
readings before and after, the engine's move, and its line after the move
played. The first rule that holds is used:

| Id | Sentence | When |
| --- | --- | --- |
| `misses-mate` | Misses mate in {mate}: {best} forces it. | the mover had a forced mate and lost it |
| `allows-mate` | Allows mate in {mate}; {best} was the move. | the opponent now has a forced mate |
| `loses-piece` | Loses {piece}; {best} was the move. | the first 4 plies of the opponent's line win at least 3 points of material, net (chariot 9, cannon 4.5, horse 4, advisor and elephant 2, soldier 1) |
| `drops-standing` | Goes from {from} to {to}; {best} was the move. | the standing fell |
| `gives-up-chances` | Gives up {points} points of winning chances; {best} was the move. | otherwise |

The rules and piece values are in `src/utils/reviewWhy.ts`, the templates in
`src/utils/reviewText.ts`; a saved reason keeps its id and parameters, with
moves as UCI, and is shown in the reader's notation.

## Accuracy

Each move scores

    accuracy = 103.1668 * exp(-0.04354 * winPercentLoss) - 3.1669

clamped to 0..100. A side's accuracy is the mean of its moves weighted by how
much the winning chances were swinging around each move (the standard
deviation over a sliding window of n/10 moves, 2 to 8, each weight held
between 0.5 and 12), so one blunder in a sharp position is not averaged away
by many quiet moves (`src/utils/accuracyAggregate.ts`). The series starts at
the reading of the start position, which a saved review keeps so its accuracy
reads the same when reloaded.

Average centipawn loss counts at most 1000 per move.

## What is reproducible

The same game, reviewed by the same version of the app, gets the same
readings, grades, labels and accuracy on any device: one thread, a fixed
table cleared before every search, and a fixed depth leave nothing to the
machine. `src/utils/reviewReproducible.test.ts` boots the shipped engine the
way four different devices would, lets each analyse first, and checks that
their reviews of one game are identical, also when three helper engines share
the positions. `scripts/test-parallel-review-browser.cjs` checks the same in
the app.

What can still differ:

- A position the safety cap stopped; the review says how many.
- A different engine build or network, or a change to the numbers on this
  page.
- Reviews saved before this method, which were time-limited and searched on
  as many threads as the device had. Their engine line reads like
  "mid · D14/1.2s"; re-run the review to replace it.
