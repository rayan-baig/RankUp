/**
 * The front door's 3D (0.34.0) in a real browser. tests/graphics.mjs reads
 * the files; this watches what a visitor gets.
 *
 *   - the still picture is there first, in the box the 3D will use;
 *   - the 3D is fetched only after the page has loaded, and then takes over
 *     the same box;
 *   - where WebGL is drawn in software (as in this headless browser, unless
 *     told otherwise) the picture stays and nothing is fetched;
 *   - with motion turned down the picture stays and the 3D is never fetched;
 *   - nothing comes from another site;
 *   - at 320 and 375 wide the page does not scroll sideways, and a finger
 *     on the 3D lands on the page, not on the canvas;
 *   - the canvas is hidden from screen readers.
 */
import { chromium } from 'playwright'
import { BASE } from './helpers.mjs'

const fails = []
const ok = (label, cond, detail = '') => {
  if (cond) console.log(`  PASS ${label}`)
  else { console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`); fails.push(label) }
}
// SwiftShader is software WebGL: it lets a headless browser draw at all.
// RankUp keeps the picture where WebGL is drawn in software (src/gfx/gate.js),
// so to watch the 3D itself the page is told it has a graphics chip.
const PRETEND_GPU = () => {
  const real = WebGL2RenderingContext.prototype.getParameter
  WebGL2RenderingContext.prototype.getParameter = function (p) {
    return p === 0x9246 || p === this.RENDERER ? 'Test GPU' : real.call(this, p)
  }
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})

async function visit(width, height, { reduce = false, touch = false, gpu = true } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch,
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  })
  if (gpu) await ctx.addInitScript(PRETEND_GPU)
  const page = await ctx.newPage()
  const seen = { loaded: false, sceneBeforeLoad: false, scene: false, outside: [] }
  page.on('load', () => { seen.loaded = true })
  page.on('request', (r) => {
    const url = r.url()
    if (/rankScene/.test(url)) { seen.scene = true; if (!seen.loaded) seen.sceneBeforeLoad = true }
    if (!url.startsWith(BASE) && !/^(data|blob):/.test(url)) seen.outside.push(url)
  })
  await page.goto(BASE, { waitUntil: 'load' })
  // The front door is a piece of its own: wait for it to be drawn.
  await page.locator('.gx-poster').first().waitFor({ state: 'attached', timeout: 20000 })
  return { ctx, page, seen }
}
// The pictures are loading="lazy" (the arrangement not shown is never
// fetched), so they may finish just after the page's load event.
const pictured = (locator) => locator.evaluateAll((imgs) => imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0))
async function waitPictured(locator) {
  for (let i = 0; i < 40 && !(await pictured(locator)); i += 1) await locator.page().waitForTimeout(250)
  return pictured(locator)
}
const webgl2 = (page) => page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))

console.log('\n=== A computer: the picture first, then the 3D in its box ===')
{
  const { ctx, page, seen } = await visit(1440, 900)
  const band = page.getByTestId('gx-hero-band')
  const poster = band.locator('img.gx-poster')
  ok('the band\'s still picture is on the door', await poster.isVisible() && await waitPictured(poster))
  const box = await band.boundingBox()
  ok('in a box of the 3D\'s shape (640 × 150)', box && Math.abs(box.width / box.height - 640 / 150) < 0.02, box && `${box.width}×${box.height}`)
  const gl = await webgl2(page)
  if (gl) {
    await page.waitForFunction(() => document.querySelector('[data-testid="gx-hero-band"]')?.dataset.gx === 'live', null, { timeout: 30000 }).catch(() => {})
    ok('the 3D was fetched', seen.scene)
    ok('only after the page had loaded', !seen.sceneBeforeLoad)
    ok('and has taken over', await band.getAttribute('data-gx') === 'live')
    const [canvas, picture] = [await band.locator('canvas').boundingBox(), await poster.boundingBox()]
    ok('in exactly the picture\'s box', canvas && picture && ['x', 'y', 'width', 'height'].every((k) => Math.abs(canvas[k] - picture[k]) < 1.5), `${JSON.stringify(canvas)} vs ${JSON.stringify(picture)}`)
  } else {
    await page.waitForTimeout(3000)
    ok('no WebGL 2 here: the picture stays and nothing is fetched', !seen.scene && await band.getAttribute('data-gx') === 'poster')
  }
  ok('hidden from screen readers', await band.getAttribute('aria-hidden') === 'true')
  ok('nothing from another site', seen.outside.length === 0, seen.outside.join(', '))
  await ctx.close()
}

console.log('\n=== Motion turned down: the picture, and no 3D at all ===')
for (const [w, h] of [[1440, 900], [375, 812]]) {
  const { ctx, page, seen } = await visit(w, h, { reduce: true, touch: w < 960 })
  await page.waitForTimeout(3500)
  const id = w < 960 ? 'gx-hero-flank' : 'gx-hero-band'
  const stage = page.getByTestId(id)
  ok(`${w}: the picture stays`, await stage.getAttribute('data-gx') === 'poster' && await stage.locator('img.gx-poster').first().isVisible())
  ok(`${w}: the 3D is never fetched`, !seen.scene)
  ok(`${w}: and no canvas`, await stage.locator('canvas').count() === 0)
  await ctx.close()
}

console.log('\n=== WebGL drawn in software: the picture, and no 3D at all ===')
for (const [w, h] of [[1440, 900], [375, 812]]) {
  const { ctx, page, seen } = await visit(w, h, { touch: w < 960, gpu: false })
  await page.waitForTimeout(3500)
  const stage = page.getByTestId(w < 960 ? 'gx-hero-flank' : 'gx-hero-band')
  ok(`${w}: the picture stays`, await stage.getAttribute('data-gx') === 'poster' && await waitPictured(stage.locator('img.gx-poster')))
  ok(`${w}: the 3D is never fetched`, !seen.scene)
  await ctx.close()
}

console.log('\n=== Phones: no sideways scroll, and a finger lands on the page ===')
for (const [w, h] of [[320, 640], [375, 812]]) {
  const { ctx, page, seen } = await visit(w, h, { touch: true })
  const flank = page.getByTestId('gx-hero-flank')
  ok(`${w}: the coin and badge pictures are on the door`, await flank.locator('img.gx-poster').count() === 2 && await flank.locator('img.gx-poster').first().isVisible() && await waitPictured(flank.locator('img.gx-poster')))
  if (await webgl2(page)) {
    await page.waitForFunction(() => document.querySelector('[data-testid="gx-hero-flank"]')?.dataset.gx === 'live', null, { timeout: 30000 }).catch(() => {})
    ok(`${w}: the 3D has taken over`, await flank.getAttribute('data-gx') === 'live')
  }
  const wide = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }))
  ok(`${w}: the page does not scroll sideways`, wide.doc <= wide.win, `${wide.doc} > ${wide.win}`)
  const hit = await flank.evaluate((el) => {
    const r = el.querySelector('canvas, img.gx-poster').getBoundingClientRect()
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return { canvas: at?.tagName === 'CANVAS' || Boolean(at?.closest('.gx-flank')), touch: getComputedStyle(el.querySelector('.gx-canvas') || el).touchAction }
  })
  ok(`${w}: a finger on the 3D lands on the page, not on the canvas`, !hit.canvas)
  const y0 = await page.evaluate(() => window.scrollY)
  const r = await flank.boundingBox()
  await page.touchscreen.tap(r.x + r.width - 30, r.y + r.height / 2).catch(() => {})
  await page.mouse.wheel(0, 200)
  await page.waitForTimeout(300)
  const y1 = await page.evaluate(() => window.scrollY)
  const room = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  ok(`${w}: and the page still scrolls over it`, room <= 0 || y1 > y0, `${y0} → ${y1} (room ${room})`)
  ok(`${w}: nothing from another site`, seen.outside.length === 0, seen.outside.join(', '))
  await ctx.close()
}

await browser.close()
console.log(fails.length === 0 ? '\nALL CHECKS PASSED' : `\n${fails.length} FAILED: ${fails.join('; ')}`)
process.exit(fails.length === 0 ? 0 : 1)
