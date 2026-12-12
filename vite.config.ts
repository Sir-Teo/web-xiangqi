import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'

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
  'src/utils/reviewReproducible.test.ts',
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

/**
 * Left out of the service worker's precache: the engine (wrapper, cores, weights and their
 * manifest), which downloads only when analysis is first asked for and is cached then, the cores
 * and weights by hash (the 50 MB weights must never download on install); and the worker itself.
 */
const NOT_PRECACHED = /^(?:pikafish[^/]*|engine-assets\.json|coi-sw\.js)$/
/** The line in public/coi-sw.js that the build fills in. */
const BUILD_PLACEHOLDER = 'const BUILD = null;'

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return entries.filter(entry => entry.isFile())
    .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
}

/**
 * Writes `build-files.json` ({ build, files }: every file of the build but the engine, and a hash
 * of their contents) and fills the same list into dist/coi-sw.js. Each deploy therefore changes
 * the worker, so the browser installs it again and it stores the whole new build, including
 * chunks the page has not loaded yet.
 */
function buildFileList(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'build-file-list',
    apply: 'build',
    configResolved(resolved) { config = resolved },
    async writeBundle(options, bundle) {
      const outDir = options.dir ?? config.build.outDir
      const contents = new Map<string, string | Uint8Array>()
      for (const [name, item] of Object.entries(bundle)) contents.set(name, item.type === 'chunk' ? item.code : item.source)
      if (config.publicDir) {
        for (const name of await listFiles(config.publicDir)) contents.set(name, await readFile(join(config.publicDir, name)))
      }
      const files = [...contents.keys()].filter(name => !NOT_PRECACHED.test(name) && !name.endsWith('.map')).sort()
      const hash = createHash('sha256')
      for (const name of files) hash.update(name).update('\0').update(contents.get(name)!).update('\0')
      const list = { build: hash.digest('hex').slice(0, 16), files }
      await writeFile(join(outDir, 'build-files.json'), `${JSON.stringify(list, null, 2)}\n`)

      const workerPath = join(outDir, 'coi-sw.js')
      const worker = await readFile(workerPath, 'utf8')
      if (!worker.includes(BUILD_PLACEHOLDER)) throw new Error(`${workerPath} has no "${BUILD_PLACEHOLDER}" line to fill in`)
      await writeFile(workerPath, worker.replace(BUILD_PLACEHOLDER, `const BUILD = ${JSON.stringify(list)};`))
    },
  }
}

export default defineConfig({
  base: '/web-xiangqi/',
  plugins: [react(), {
    name: 'isolation-headers-on-revalidation',
    configureServer: installIsolationHeaders,
    configurePreviewServer: installIsolationHeaders,
  }, buildFileList()],
  build: {
    emptyOutDir: false, // WASM artifacts in dist/ are built first; don't wipe them
    // The startup chunk is one file by design (below); `test:performance` holds its budget.
    chunkSizeWarningLimit: 640,
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Everything the first paint imports goes in one chunk. Left alone, the bundler
          // splits each module that a lazy chunk shares with startup into its own small file:
          // more requests, and each compresses on its own.
          groups: [{ name: 'startup', tags: ['$initial'] }],
        },
      },
    },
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
