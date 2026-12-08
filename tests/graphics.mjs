/**
 * The 3D and the motion of 0.34.0, read from the files: the front door's
 * coin, badge and chore card, the reward moments, the real screens under
 * the door, the parent dashboard's numbers. tests/graphicsui.mjs watches
 * them in a browser; tests/gxbuilt.mjs weighs them in a real build.
 *
 *   - three.js is a package pinned to one exact version, its licence noted,
 *     and only one file imports it: src/gfx/rankScene.js, which nothing
 *     imports except by import(), so it is a piece of its own;
 *   - the still pictures exist, are small, and are what the door shows
 *     first, in the box the 3D will use; the canvas comes only after;
 *   - the 3D asks first: reduce motion (the device's and RankUp's own),
 *     saving data, under 4 GB of memory, no WebGL 2 and WebGL drawn in
 *     software all keep the picture;
 *   - it draws at most at 2x (1.5x on a phone), stops off screen and in a
 *     hidden tab, and lets go when the door closes;
 *   - canvases are decoration: hidden from screen readers, no taps, no touch;
 *   - a reward moment's 3D lasts at most 1.5 s and the first tap ends it;
 *   - nothing is fetched from another site.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

let fails = 0
const ok = (label, cond, detail = '') => {
  if (cond) console.log(`  PASS ${label}`)
  else { console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`); fails += 1 }
}
const read = (f) => readFileSync(f, 'utf8')
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n)
  return statSync(p).isDirectory() ? walk(p) : [p]
})

console.log('\n=== three.js: one pinned version, one file, fetched apart ===')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const three = pkg.dependencies.three
ok(`three is pinned to an exact version (${three})`, /^\d+\.\d+\.\d+$/.test(three || ''), three)
ok('and the lock file has that version', lock.packages?.['node_modules/three']?.version === three, lock.packages?.['node_modules/three']?.version)
ok('its licence is noted (MIT), with the version', new RegExp(`three\\.js ${three.replace(/\./g, '\\.')}[^\\n]*MIT`).test(read('README.md')))
const sources = walk('src').filter((f) => /\.(js|jsx)$/.test(f))
const importers = sources.filter((f) => /from 'three(\/[^']*)?'/.test(read(f)))
ok('only src/gfx/rankScene.js imports three', importers.length === 1 && importers[0].endsWith(join('gfx', 'rankScene.js')), importers.join(', '))
const staticScene = sources.filter((f) => /import [^(]*from '[^']*rankScene(\.js)?'/.test(read(f)))
ok('nothing imports the 3D directly: it is fetched by import() only', staticScene.length === 0, staticScene.join(', '))
const gate = read('src/gfx/gate.js')
ok('and import() is in one place, src/gfx/gate.js', /import\('\.\/rankScene\.js'\)/.test(gate)
  && sources.filter((f) => /import\([^)]*rankScene/.test(read(f))).length === 1)

console.log('\n=== The still pictures come first ===')
const posters = { 'hero-flank-left.webp': 24, 'hero-flank-right.webp': 24, 'hero-band.webp': 100, 'shot-dashboard.webp': 80, 'shot-quests.webp': 60 }
for (const [f, kb] of Object.entries(posters)) {
  const p = join('public/gx', f)
  const buf = existsSync(p) ? readFileSync(p) : null
  ok(`public/gx/${f} is a webp under ${kb} KB`, buf && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP' && buf.length < kb * 1024,
    buf ? `${Math.round(buf.length / 1024)} KB` : 'missing')
}
const hero = read('src/gfx/HeroStage.jsx')
ok('the door shows the pictures (both arrangements) before any 3D', /hero-flank-left\.webp/.test(hero) && /hero-flank-right\.webp/.test(hero) && /hero-band\.webp/.test(hero))
ok('the canvas is drawn only once the 3D is on its way ({near && <canvas)', (hero.match(/\{near && <canvas/g) || []).length === 2)
ok('and the picture stays if the 3D never comes (a failed fetch keeps it)', /\.catch\(\(\) => \{ \/\* no 3D: the picture stays/.test(hero))
ok('the 3D is asked for only after the page has loaded, near the screen', /readyState === 'complete'/.test(hero) && /addEventListener\('load'/.test(hero) && /rootMargin: '200px'/.test(hero))
const css = read('src/gfx/gx.css')
ok('the pictures hold fixed boxes: the canvas covers exactly the same box', /\.gx-flank \.gx-poster \{[^}]*width: var\(--gx-p\);[^}]*height: var\(--gx-p\);/.test(css) && /aspect-ratio: 640 \/ 150/.test(css) && /\.gx-canvas \{[^}]*inset: 0;[^}]*width: 100%;[^}]*height: 100%;/.test(css))
ok('the phone\'s pictures are over the title row, not in the flow (the door keeps its height)', /\.gx-flank \{[^}]*position: absolute;/.test(css))
ok('and never wider than the window', /width: min\(calc\(100vw - 8px\), 380px\)/.test(css))
ok('the posters are pictures of the 3D itself, made by scripts/gx-capture.mjs', existsSync('scripts/gx-capture.mjs') && /createHero/.test(read('scripts/gx-poster.js')))
ok('the poster page is for development only (not an entry of the build)', !/gx-poster/.test(read('vite.config.js')) && !/gx-poster/.test(read('index.html')))

console.log('\n=== The 3D asks first ===')
ok('reduce motion, the device\'s', /prefers-reduced-motion: reduce/.test(gate))
ok('reduce motion, RankUp\'s own setting', /dataset\.reduceMotion === 'true'/.test(gate) && /if \(still \|\|/.test(gate))
ok('saving data', /connection && connection\.saveData/.test(gate))
ok('under 4 GB of memory', /memory < 4/.test(gate))
ok('no WebGL 2', /getContext\('webgl2'/.test(gate) && /return hasWebGL2\(\)/.test(gate))
ok('or WebGL drawn in software (it would hold the page up)', /failIfMajorPerformanceCaveat: true/.test(gate) && /swiftshader\|llvmpipe/.test(gate))
ok('the door and every reward moment ask it', /gfxAllowed\(\)/.test(hero) && /gfxAllowed\(still\)/.test(read('src/gfx/RewardBurst.jsx')))

console.log('\n=== Light on the phone ===')
ok('at most 2x pixels, 1.5x on a phone', /Math\.min\(window\.devicePixelRatio \|\| 1, phone \? 1\.5 : 2\)/.test(gate))
ok('stops drawing off screen and in a hidden tab', /setActive\(onScreen && !document\.hidden\)/.test(hero) && /visibilitychange/.test(hero))
ok('lets go of the 3D when the door closes', /hero\?\.dispose\(\)/.test(hero) && /renderer\.dispose\(\)/.test(read('src/gfx/rankScene.js')) && /forceContextLoss/.test(read('src/gfx/rankScene.js')))
ok('motion turned down while it runs: back to the picture', /onMotion = \(e\) => \{ if \(e\.matches\)/.test(hero))

console.log('\n=== Decoration, never in the way ===')
ok('every canvas is hidden from screen readers', /className="gx-flank" aria-hidden="true"/.test(hero) && /className="gx-band" aria-hidden="true"/.test(hero) && /aria-hidden="true" data-testid="gx-burst"/.test(read('src/gfx/RewardBurst.jsx')))
ok('takes no taps and no touches: a thumb on it scrolls the page', /\.gx-canvas \{[^}]*pointer-events: none;[^}]*touch-action: pan-y;/.test(css) && /\.gx-burst \{[^}]*pointer-events: none;[^}]*touch-action: pan-y;/.test(read('src/gfx/gx-burst.css')))
ok('the mouse turns it a few degrees; touch does nothing', /pointerType !== 'mouse'/.test(hero))

console.log('\n=== Reward moments: short, and a tap ends them ===')
const scene = read('src/gfx/rankScene.js')
const burstMs = Number(scene.match(/export const BURST_MS = (\d+)/)?.[1])
ok(`at most 1.5 s (${burstMs} ms)`, burstMs > 0 && burstMs <= 1500)
const burst = read('src/gfx/RewardBurst.jsx')
ok('the first tap anywhere ends it, and still reaches the page', /addEventListener\('pointerdown', skip, true\)/.test(burst) && !/stopPropagation|preventDefault/.test(burst))
ok('laid over the celebration, never instead of it: the level-up keeps its confetti, rays and stars', /\{!still && <Confetti \/>\}/.test(read('src/components/LevelUpOverlay.jsx')) && /kind="level"/.test(read('src/components/LevelUpOverlay.jsx')))
ok('the coins and the goal on Home', /kind="coins"/.test(read('src/screens/kid/KidHome.jsx')) && /kind="goal"/.test(read('src/screens/kid/KidHome.jsx')))
ok('none of them under reduce motion', /\{!still && \(\s*<RewardBurst kind="level"/.test(read('src/components/LevelUpOverlay.jsx')) && /\{flight && !still && \(/.test(read('src/screens/kid/KidHome.jsx')))

console.log('\n=== Nothing from another site ===')
const gfxFiles = [...walk('src/gfx'), 'scripts/gx-poster.js', 'scripts/gx-poster.html', 'src/components/charts/charts.css']
const external = gfxFiles.filter((f) => /\b(https?:)?\/\/[a-z0-9-]+\.[a-z]/i.test(read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')))
ok('no address of another site in the 3D or its pictures\' code', external.length === 0, external.join(', '))
ok('the policy is unchanged: no script from anywhere new (tests/bundle.mjs holds the list)', !/three/i.test(read('vite.config.js').match(/function contentSecurityPolicy[\s\S]*?\n}\n/)?.[0] || ''))

console.log('\n=== The dashboard: light motion only ===')
const dash = read('src/screens/parent/ParentDashboard.jsx')
ok('its numbers count up (CountIn) and no 3D comes near it', /<CountIn id="review"/.test(dash) && !/gfx\/(RewardBurst|HeroStage|rankScene|gate)/.test(dash))
const count = read('src/gfx/CountIn.jsx')
ok('the real number is in the page from the first frame (what counts is drawn over it)', /className="gx-count">\{format\(value\)\}/.test(count) && /content: attr\(data-n\)/.test(read('src/gfx/dash.css')))
ok('and it does not count under reduce motion', /prefers-reduced-motion: reduce/.test(count) && /reduceMotion !== 'true'/.test(count))

console.log(fails === 0 ? '\nALL CHECKS PASSED' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
