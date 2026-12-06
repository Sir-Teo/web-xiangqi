# Gates and parity

What has to pass before a change lands here, where each check runs, and how
that compares with the two sibling repos. Written because the checks drifted
apart three times without anyone noticing -- a deploy that ran none of them, a
CI job on a different Node major than the thing it shipped, and a browser suite
wired into no workflow at all.

## Running everything locally

```bash
npm run verify          # typecheck, lint, test, openings, library, engine contract,
                        # smoke, parity, build:react -- and no browser, on purpose
npm run audit           # dependency audit; not part of verify, runs in CI
npm run test:ui:layout        # Playwright, desktop and mobile, fake Pikafish injected
npm run test:ui:soak          # seeded random walk over the app; not a gate, see below
npm run test:prod:smoke       # loads the built dist/ in a browser; needs build:react first
```

**Run it on Node 20.** CI and the deploy both pin 20, and a developer machine
is often several majors ahead; a green run on 26 is not evidence about 20. With
nvm: `export PATH="$HOME/.nvm/versions/node/v20.19.5/bin:$PATH"`.

**Check the exit code, not the output.** `npm run verify | grep -q ...` keys off
grep's status, not the gate's; that mistake put a commit over a failing
typecheck during this work. Run the gate, then read `$?`.

The engine is built from source with emsdk. `npm run build` needs
`bash scripts/install-emsdk.sh` first, and CI caches both.

## Where each check runs

| check | `verify` | `ci.yml` (pull requests) | deploy (push to `main`) |
| --- | --- | --- | --- |
| typecheck / lint / unit tests | yes | via `verify` | via `verify` |
| engine artifact contract, Node smoke and parity | yes | via `verify` | via `verify` |
| production build | yes | via `verify` | via `verify` |
| `audit` | no | no | no |
| browser suites (`test:ui:*`, `test:prod:smoke`, `test:performance`) | no | no | no |

The browser suites are local only (`npm run verify:local`). This table used to
describe a `ci.yml` that ran the layout suite on pull requests and on `main`,
and a deploy that ran the production smoke test; the October 2026 switch to a
deploy-only pipeline removed both, and the doc was not updated. The 2026-12-05
review restored the browser-free gate in both places and left the browser
suites local, because a flaky browser test should not block a merge or a
publish.

The cost of that choice: the bundle in `dist` is only loaded by a browser when
someone runs `test:prod:smoke` locally. The emsdk failure, where Node passed,
release builds were silent and only a browser caught the hung threaded core, is
why `verify:local` includes it. Run it before pushing anything that touches the
engine wrapper, the service worker or the build.

## How the three compare

The sibling repos are `web-chess`, `web-katrain` and `web-xiangqi`. They are
independent apps with the same shape, so most divergence is fine and some is
not. This section lists what actually differs, measured rather than remembered,
and says which side of that line each item falls on.

| | web-chess | web-katrain | web-xiangqi |
| --- | --- | --- | --- |
| `verify` steps | typecheck, lint, test, build | typecheck, test:typecheck, lint, test, build | typecheck, lint, test, openings, library, smoke, parity, build:react |
| Browser suite | `test:ui:browser` (Playwright) | `test:viewport` (raw CDP, no dependency) | `test:ui:layout` (Playwright) |
| Where the browser suite runs | `ci.yml` (PRs + main) | `ci.yml` (PRs + main) | local only (`verify:local`) |
| Node in CI / deploy | 20 / 20 | 24 / 24 | 20 / 20 |
| Deploy gates | audit, lint, test, build | audit, lint, test:typecheck, test, build | build (WASM), verify |
| Hostile-input sweep | `src/__fuzz.test.ts` | `src/__fuzz.test.ts` | `src/__fuzz.test.ts` |
| Undefined CSS token guard | none | none | `src/__cssTokens.test.ts` |
| Randomised UI soak | none | none | `test:ui:soak`, run by hand |
| Where the ceilings sit | search query; library PGN 512KB; backup 8MB; auto-save 2MB | search query; auto-save 5MB; model upload 128MB; verdict scan 4000 nodes | search query; **import text 200KB, UCI moves 1024, tree nodes 1024** |

**Deliberate, leave alone.** The `verify` lists differ because the apps differ:
only web-xiangqi has a WASM engine to smoke-test and an opening book to check.
web-katrain drives Chrome over raw CDP instead of Playwright, which is why it
carries no browser dependency at all. Node 24 in web-katrain against 20 in the
other two is a per-repo pin, not drift -- what matters is that CI and deploy
agree *within* a repo, and all three now do.

**Not deliberate, and worth fixing.**

1. **A push to `main` runs no browser suite here.** The siblings run theirs in
   `ci.yml` on pull requests and `main`; this repo dropped its `ci.yml` in
   October 2026 and now runs only the browser-free `verify` in CI and before
   deploy. The browser suites are local (`verify:local`). This is a deliberate
   trade, not drift, but it is the largest gap against the siblings.
2. **Only one repo caps input *before* it parses it.** All three have ceilings,
   but they sit in different places: web-chess and web-katrain bound what they
   *write* (auto-save, backups, uploads), while web-xiangqi also bounds what it
   *reads* -- import text at 200KB, UCI moves and tree nodes at 1024 -- so
   hostile input is rejected by a length check instead of being walked. The
   hostile-input sweeps put numbers on it: the same class of input clears
   web-xiangqi in 7ms and web-katrain in 30ms. Neither is a bug today; 30ms is
   nowhere near a stutter. The read-side ceiling is the cheaper design and is
   the thing to port.
3. **Only this repo checks that its CSS tokens exist.** A `var(--token)` with
   no fallback and no definition is invalid at computed-value time, so the whole
   declaration is dropped and nothing is drawn -- silently, with no warning from
   the build, the linter or the browser. `src/__cssTokens.test.ts` reads every
   stylesheet under `src/` and fails on one. It was written after four rules in
   one sitting all reached for a `--border` that has never existed, found by
   reading a computed style rather than the stylesheet. All three repos are
   hand-written CSS with token palettes, so all three can have this defect and
   only this one would notice.

**Deliberately not a gate.** `test:ui:soak` walks the app at random from a
seed and checks the properties that hold in *any* state -- the FEN parses to
ten ranks of nine with two generals, the board keeps its 9:10 box inside the
viewport, nothing scrolls sideways, no `NaN` reaches the screen, the error
boundary has not fired. It asks the opposite question from `test:ui:layout`,
which knows what it is looking for; this finds the cases nobody wrote down.

It is not in `verify` and not in `ci.yml`, on purpose: a random walk that fails
reports a seed and a round number rather than a behaviour, and a suite that
sometimes fails for reasons nobody has named is worse than no suite. Run it
when changing something structural -- layout, navigation, the review, storage
-- and reproduce any failure from its seed.

**Divergent because only this repo has the problem.** All three size the search
from `hardwareConcurrency`, but only this one also caps it on a *build*
constant: the shipped core is prewarmed with a fixed pthread pool -- twelve, of
which the app may ask for at most eight -- and asking for more than the pool
holds hangs the engine outright, with no error. web-chess and web-katrain have
nothing equivalent because neither builds the engine it ships. Not a gap to
close, but it is the one number here that cannot be changed from `src/` alone
-- see "The thread ceiling is the build" in `docs/architecture.md`.

Only this repo also has to *earn* its threads at runtime. The other two are not
built with a threaded WASM core, so cross-origin isolation costs them nothing;
here it is the difference between 479k and 3.9M nodes per second, and GitHub
Pages does not send the headers that grant it. `public/coi-sw.js` adds them --
isolation, and since December 2026 a network-first offline copy of the app
shell -- which is the one service worker this repo has ever deliberately kept.
Unlike web-chess's `public/sw.js` it never serves a cached file while the
network answers; see "The deployed site is single-threaded" in
[architecture.md](architecture.md).

**The rule this file exists to enforce:** any check that a sibling has and this
repo does not should be either adopted or explained here. The gaps found this
way so far were a deploy that ran no checks at all, a CI/deploy Node split
inside one repo, and a browser suite that ran in no workflow.
