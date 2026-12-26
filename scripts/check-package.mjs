// Installs the packed tarball in an empty project, the way a user gets it, and
// checks what a user would try first:
//   1. every subpath in `exports` imports;
//   2. the README quick start type-checks against the shipped declarations;
//   3. with --live: the README quick start runs against the real overlay
//      (reads only) and prints posts.
// Run after `npm run build`. A tarball path as argument skips packing:
//   node scripts/check-package.mjs [--live] [path/to/package.tgz]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const live = args.includes('--live')
const given = args.find((a) => !a.startsWith('--'))
const dir = mkdtempSync(join(tmpdir(), 'overlay-sdk-'))
const npm = (cwd, ...a) => execFileSync('npm', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const node = (...a) => execFileSync(process.execPath, a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 60_000 })

try {
  // npm 10 builds again here and prints the build output, so find the file instead of reading stdout.
  if (!given) npm(root, 'pack', '--ignore-scripts', '--pack-destination', dir)
  const tarball = given ? resolve(given) : join(dir, readdirSync(dir).find((f) => f.endsWith('.tgz')))
  writeFileSync(join(dir, 'package.json'), '{ "private": true, "type": "module" }\n')
  npm(dir, 'install', '--no-audit', '--no-fund', '--loglevel=error', tarball)

  const installed = join(dir, 'node_modules/@overlay-social/sdk')
  const pkg = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'))
  for (const f of ['LICENSE', 'README.md', 'CHANGELOG.md']) {
    if (!existsSync(join(installed, f))) throw new Error(`${f} is not in the package`)
  }

  const subpaths = Object.keys(pkg.exports).filter((s) => s !== './package.json')
  writeFileSync(join(dir, 'imports.mjs'), subpaths
    .map((s) => `if (!Object.keys(await import('${pkg.name}${s.slice(1)}')).length) throw new Error('${s} is empty')`)
    .join('\n'))
  node('imports.mjs')

  const quickStart = readFileSync(join(installed, 'README.md'), 'utf8').match(/## Quick start\s+```ts\n([\s\S]*?)```/)?.[1]
  if (!quickStart) throw new Error('no quick start block in README.md')
  // TypeScript is a dev dependency of this repository, not of the package.
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  if (existsSync(tsc)) {
    writeFileSync(join(dir, 'quickstart.ts'), quickStart)
    node(tsc, '--noEmit', '--strict', '--skipLibCheck', '--target', 'es2022', '--lib', 'es2022,dom',
      '--module', 'nodenext', '--moduleResolution', 'nodenext', 'quickstart.ts')
  }
  if (live) {
    writeFileSync(join(dir, 'quickstart.mjs'), quickStart)
    const lines = node('quickstart.mjs').trim().split('\n').length
    if (lines < 5) throw new Error(`the quick start printed ${lines} line(s)`)
    console.log(`quick start: ${lines} lines from the live overlay`)
  }
  console.log(`package check ok: ${pkg.name}@${pkg.version}, ${subpaths.length} subpaths, Node ${process.version}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
