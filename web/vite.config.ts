import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

export default defineConfig({
  // Relative URLs, so the app works from any path (such as GitHub Pages).
  base: './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  plugins: [serviceWorker()],
})

/** Writes dist/sw.js from sw.js, with the list of every built file to
 * precache and a version that changes whenever any of them does. */
function serviceWorker(): Plugin {
  let outDir = 'dist'
  return {
    name: 'almond-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split('\\').join('/'))
        .sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)))
      const sw = readFileSync('sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(['./', ...files]))
      writeFileSync(join(outDir, 'sw.js'), sw)
    },
  }
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )
}
