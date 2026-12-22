# Checks and deployment

## Gates

`npm run verify` is the gate: typecheck, lint, unit tests, openings, library,
build publication, engine contract, Node smoke, network switch and parity, production build,
built CSS (`check:css`: no `-webkit-` property without its standard form, which
the minifier would otherwise drop) and server headers. It needs no browser, so
it runs anywhere.

| Where | When | Runs |
| --- | --- | --- |
| `ci.yml` (Verify) | pull requests | `npm run verify` |
| `deploy-pages.yml` | push to `main` | `npm run verify`, then build and publish to GitHub Pages |
| `browser.yml` (Browser) | pull requests, push to `main` | the browser smoke suites, offline and axe, in four shards |
| `live-site.yml` (Live site) | after each successful deploy, daily, on demand | `scripts/check-live-site.cjs` against https://teozeng.dev/web-xiangqi/ |
| Local, before pushing | | `npm run verify:local` = `verify` + `test:performance` + `test:prod:smoke` |

Only `verify` gates a merge or a deploy. Browser runs are separate workflows,
so a flaky browser cannot block a deploy, but a red Browser run on a pull
request is a real failure until shown otherwise. CI pins Node 20; check with
Node 20 too, and read the exit code rather than grepping output.

## Browser suites in CI

`browser.yml` installs Chromium, builds, and runs
`node scripts/test-ui-audit.cjs --smoke --shard=N/4`, which serves `dist/` with
`vite preview` and runs its suites one at a time. The smoke set (`smoke` in
`scripts/ui-audit-suites.cjs`) is a fast, reliable cross-section of the full
audit:

- the board, keyboard and control names;
- lazy dialogs and panels;
- engine delivery, weights cache and the isolation reload;
- saving, backup and PGN/XQF/DhtmlXQ import;
- recovery, phone tabs, languages and themes;
- `test-offline-browser.cjs`: one visit online, then every lazy panel, dialog
  and language offline, a new deploy over an open tab, and a failed precache;
- `test-a11y-browser.cjs`: axe-core (WCAG 2.2 A/AA) on Analysis, Settings, the
  import dialog, Review, Library, Train and Play, dark and light, desktop and
  phone. It fails on serious or critical violations; `KNOWN` in the script
  lists the ones waiting on a layout change.

Add a suite to `smoke` only if it is quick and has never flaked. Failed shards
upload their results and screenshots.

## Live site

`npm run check:live [url]` checks that the page and every file it references
answer 200 with the right type; that every engine file in
`engine-assets.json` exists at its listed size (the cores also by SHA-256);
that `coi-sw.js` and the files in `build-files.json` are served; and that the
page renders in Chromium, becomes cross-origin isolated and logs no errors. A
failure is retried, since a deploy takes a minute to reach every CDN edge.
Behind a proxy, run it with `NODE_USE_ENV_PROXY=1`.

## Browser suites locally

Build first (`npm run build:react`); they load `dist/`. Install browsers once
with `npm run test:ui:install` (or `npx playwright install chromium firefox webkit`).

```bash
npm run test:ui:audit -- --smoke            # what CI runs (--shard=2/4 for one shard)
npm run test:ui:audit                       # every focused regression (scripts/ui-audit-suites.cjs)
npm run test:ui:audit -- --shard=3/8        # one shard
npm run test:offline:browser                # offline after one visit (OFFLINE_TEST_PORT)
npm run test:a11y:browser                   # axe; needs XIANGQI_QA_URL
npm run test:ui:layout                      # layout checks; --only=NAME[,NAME]
npm run test:ui:cross-browser -- --smoke    # Chromium, Firefox, WebKit
npm run test:ui:soak                        # seeded random walk; not a gate
npm run test:prod:smoke                     # built app, isolated and Pages-style hosts
npm run test:performance                    # startup budget + timing regressions
npm audit --audit-level=moderate            # dependencies; needs network
```

Results are written to `.cache/ui-audit-*.json`, `.cache/ui-smoke-*.json` and
`.cache/ui-layout-*.json`.

### Firefox and WebKit

Any suite runs in another browser with `XIANGQI_QA_BROWSER=firefox` or
`XIANGQI_QA_BROWSER=webkit` (`scripts/qa-browser.cjs`). Playwright cannot emulate
a mobile Firefox, so phone-size passes run there with touch but without the
mobile flag.

Checked on Linux in December 2026, against the built app:

- **Both browsers:** the production smoke test (the threaded core boots with two
  threads; engine ready in about 4–5 s), engine assets (Firefox), deferred review, engine on
  demand, engine line, board interaction, analysis resume, hint restart, analysis
  bounds, review fixtures, puzzles, game clock, Train, i18n, a11y (axe), opening
  practice, board looks and PGN collections.
- **Firefox only:** offline after one visit.

Two suites cannot pass in Playwright's Linux WebKit, for reasons outside the
app. A minimal page with nothing of ours shows the same failures:

- `test-offline-browser.cjs`: `context.setOffline(true)` followed by a reload
  of a page that a service worker controls fails with "WebKit encountered an
  internal error". The same minimal page reloads offline in Chromium and Firefox.
- `test-engine-assets-browser.cjs` (warm boot): an automated session is private,
  and there a cache is dropped once nothing holds it open, such as the engine's
  when its worker ends.

Both work in WebKitGTK 2.52.6 with an ordinary on-disk profile (a WebKit2 window
from Python, `python3-gi` and `gir1.2-webkit2-4.1`, December 22, 2026): the
engine files survive closing the browser, and with the server stopped the app
opens and the engine starts. Not yet checked on Apple hardware.

## Deployment

The deploy builds all six engine variants only when the exact engine cache key
(platform, emsdk, build scripts, templates, patches, weights) is missing — a
cold build takes about five minutes. It then regenerates the asset manifest,
builds the app and publishes `dist/`. Re-run it from the workflow's
**Run workflow** button. The build also writes `build-files.json` and fills it
into `dist/coi-sw.js`, so the service worker stores the whole new build.
