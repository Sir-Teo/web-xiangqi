# Checks and deployment

## Gates

`npm run verify` is the gate: typecheck, lint, unit tests, openings, library,
build publication, engine contract, Node smoke and parity, production build and
server headers. It needs no browser, so it runs anywhere.

| Where | Runs |
| --- | --- |
| `ci.yml` (pull requests) | `npm run verify` |
| `deploy-pages.yml` (push to `main`) | `npm run verify`, then build and publish to GitHub Pages |
| Local, before pushing | `npm run verify:local` = `verify` + `test:performance` + `test:prod:smoke` |

Browser suites stay local so a flaky browser cannot block a merge or a deploy.
CI pins Node 20; check with Node 20 too, and read the exit code rather than
grepping output.

## Browser suites

Build first (`npm run build:react`); they load `dist/`. Install browsers once
with `npm run test:ui:install` (or `npx playwright install chromium firefox webkit`).

```bash
npm run test:ui:audit                       # focused regressions (scripts/ui-audit-suites.cjs)
npm run test:ui:audit -- --shard=3/8        # one shard
npm run test:ui:layout                      # layout checks; --only=NAME[,NAME]
npm run test:ui:cross-browser -- --smoke    # Chromium, Firefox, WebKit
npm run test:ui:soak                        # seeded random walk; not a gate
npm run test:prod:smoke                     # built app, isolated and Pages-style hosts
npm run test:performance                    # startup budget + timing regressions
npm audit --audit-level=moderate            # dependencies; needs network
```

Results are written to `.cache/ui-audit-*.json` and `.cache/ui-layout-*.json`.

## Deployment

The deploy builds all four engine variants only when the exact engine cache key
(platform, emsdk, build scripts, templates, patches, weights) is missing — a
cold build takes about five minutes. It then regenerates the asset manifest,
builds the app and publishes `dist/`. Re-run it from the workflow's
**Run workflow** button.
