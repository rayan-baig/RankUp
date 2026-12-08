/**
 * The 3D of 0.34.0 in a real build: a piece of its own, fetched later, and
 * within its budget. tests/graphics.mjs reads the source; this reads what a
 * phone would download.
 *
 *   - the page names no 3D file: no script tag and no preload for it;
 *   - three.js (its renderer) is in exactly one file, not the first file and
 *     not the front door's own piece, and that file is at most 200 KB
 *     compressed (the budget for the 3D on any one page);
 *   - the first file stays within tests/bundle.mjs's budget, plus the 3D's
 *     small gate (at most 1 KB more than 0.33.1's);
 *   - the still pictures are copied into the build, and the stylesheet asks
 *     for no address outside RankUp.
 *
 *   npm run test:built
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

let fails = 0
const ok = (label, cond, detail = '') => {
  if (cond) console.log(`  PASS ${label}`)
  else { console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`); fails += 1 }
}

const dir = mkdtempSync(join(tmpdir(), 'rankup-gx-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
console.log(`· building into ${dir}`)
const built = spawnSync('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' })
if (built.status !== 0) { console.error('the build failed'); process.exit(1) }

const files = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else files.push(p.slice(dir.length + 1))
  }
}
walk(dir)
const read = (f) => readFileSync(join(dir, f), 'utf8')
const kb = (n) => `${(n / 1024).toFixed(1)} KB`
const html = read('index.html')
const js = files.filter((f) => /^assets\/.*\.js$/.test(f))
const entry = (html.match(/<script type="module" crossorigin src="\/(assets\/index-[^"]+\.js)"/) || [])[1]

console.log('\n=== The 3D is a piece of its own ===')
// three.js marks the page it runs in (window.__THREE__ = its revision), and
// that survives minifying. Tennis Tour's game names three.js too, but as text
// in the game's own page, which loads its own copy; that is not this one.
const pinned = JSON.parse(readFileSync('package.json', 'utf8')).dependencies.three
const isThree = (t) => /__THREE__/.test(t) && new RegExp(`["']${pinned.split('.')[1]}["']`).test(t)
const withThree = js.filter((f) => isThree(read(f)))
ok(`the app's three.js (${pinned}) is in exactly one file`, withThree.length === 1, withThree.join(', ') || 'none')
const scene = withThree[0] || ''
ok('it is the 3D\'s own file (assets/rankScene-…)', /^assets\/rankScene-[^/]+\.js$/.test(scene), scene)
ok('not the first file', entry && scene !== entry && !isThree(read(entry)), entry)
const door = js.filter((f) => /^assets\/Onboarding-[^/]+\.js$/.test(f))
ok('not the front door\'s own piece', door.length === 1 && !isThree(read(door[0])), door.join(', '))
ok('the page names no 3D file (no script, no preload)', !/rankScene/.test(html) && !/<link rel="modulepreload"[^>]*three/i.test(html))
const sceneZipped = scene ? gzipSync(readFileSync(join(dir, scene))).length : Infinity
ok(`and it is at most 200 KB compressed (${kb(sceneZipped)})`, sceneZipped <= 200 * 1024)
// Only these may reach for it: the gate fetches it, Vite's helper lists it.
const naming = js.filter((f) => f !== scene && /rankScene-/.test(read(f)))
ok('only one file names it, the gate that fetches it', naming.length === 1 && naming[0] !== entry && /import\(/.test(read(naming[0])), naming.join(', '))

console.log('\n=== The first load stays light ===')
const entryZipped = entry ? gzipSync(readFileSync(join(dir, entry))).length : Infinity
// 0.33.1's first file was 81,684 bytes compressed (tests/bundle.mjs holds the
// overall budget, 82,422); the 3D's gate and the door's arrangements add
// at most 1 KB of it.
const BEFORE = 81684
ok(`the first file grows by at most 1 KB (${entryZipped} bytes compressed, was ${BEFORE})`, entryZipped <= BEFORE + 1024)

console.log('\n=== The still pictures ===')
for (const f of ['hero-flank-left.webp', 'hero-flank-right.webp', 'hero-band.webp', 'shot-dashboard.webp', 'shot-quests.webp']) {
  ok(`gx/${f} is in the build`, existsSync(join(dir, 'gx', f)) && readFileSync(join(dir, 'gx', f)).equals(readFileSync(join('public/gx', f))))
}
const css = files.filter((f) => f.endsWith('.css')).map(read).join('\n')
ok('the stylesheet asks for no address outside RankUp', !/url\(\s*['"]?(https?:)?\/\//.test(css))
ok('and the 3D asks for none either', scene && !/fetch\(\s*["'`]https?:|new URL\(\s*["'`]https?:\/\/(?!www\.w3\.org)/.test(read(scene)))

console.log(fails === 0 ? '\nALL CHECKS PASSED' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
