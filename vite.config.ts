import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import type { ViteDevServer } from 'vite'

const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
}

const parserTimingTests = [
  'src/__fuzz.test.ts',
  'src/utils/__fuzz.test.ts',
  'src/utils/moveImport.performance.test.ts',
]

const cpuHeavyUnitTests = [
  'src/utils/perft.test.ts',
  'src/utils/attackConsistency.test.ts',
  'src/utils/notationRecordRoundTrip.test.ts',
  'src/utils/pgnCollection.test.ts',
  'src/utils/savedMoveTree.test.ts',
]

function installIsolationHeaders(server: Pick<ViteDevServer, 'middlewares'>) {
  // Vite can answer 304 before applying configured headers, and WebKit rejects
  // cached workers without COEP, so set the headers first.
  server.middlewares.use((_request, response, next) => {
    for (const [name, value] of Object.entries(crossOriginIsolationHeaders)) {
      response.setHeader(name, value)
    }
    next()
  })
}

export default defineConfig({
  base: '/web-xiangqi/',
  plugins: [react(), {
    name: 'isolation-headers-on-revalidation',
    configureServer: installIsolationHeaders,
    configurePreviewServer: installIsolationHeaders,
  }],
  build: {
    emptyOutDir: false, // WASM artifacts in dist/ are built first; don't wipe them
  },
  test: {
    // emsdk in .deps/ ships its own *.test.js suites, and .claude/ holds agent worktrees
    // (whole copies of the repository); neither belongs to this checkout's run.
    exclude: [...configDefaults.exclude, '**/.deps/**', '.claude/**'],
    // Heavy and timing-sensitive suites run after the parallel unit suite, one file at a time.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: [...configDefaults.exclude, '**/.deps/**', '.claude/**', ...parserTimingTests, ...cpuHeavyUnitTests],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: 'unit-heavy',
          include: cpuHeavyUnitTests,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: 'parser-limits',
          include: parserTimingTests,
          fileParallelism: false,
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
})
