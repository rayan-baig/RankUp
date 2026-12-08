/*
 * Development only: draws src/gfx/rankScene.js at rest into canvases of the
 * exact boxes src/gfx/HeroStage.jsx shows, and hands back each as a webp.
 */
import '../src/styles/fonts.css'
import { createHero } from '../src/gfx/rankScene.js'

function draw(width, height, pixelRatio, layout, asCanvas = false) {
  const canvas = document.createElement('canvas')
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  document.body.appendChild(canvas)
  const hero = createHero(canvas, { layout, pixelRatio, poster: true })
  // Copied out at once, while the frame just drawn is still there.
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  copy.getContext('2d').drawImage(canvas, 0, 0)
  hero.dispose()
  canvas.remove()
  return asCanvas ? copy : copy.toDataURL('image/webp', 0.82)
}

window.renderPosters = async () => {
  await document.fonts.load('700 40px Outfit')
  await document.fonts.load('800 40px Outfit')
  /*
   * A phone's two pictures are cut from one drawing of the whole layer, as a
   * 375px-wide phone has it (367 by 76, the pictures 66px square, 2px in
   * from each end, 9px down; src/gfx/gx.css), so each is seen from exactly
   * where the 3D will see it.
   */
  const W = 367, H = 76, P = 66, top = 9, left = 2, right = W - 2 - P, scale = 3
  const layer = draw(W, H, scale, () => ({
    card: { x: left + P * 0.47, y: top + P * 0.44, w: P * 0.84 },
    coin: { x: left + P * 0.76, y: top + P * 0.74, r: P * 0.22 },
    badge: { x: right + P / 2, y: top + P / 2, h: P * 0.96 },
    peak: P * 0.22,
  }), true)
  const cut = (x) => {
    const c = document.createElement('canvas')
    c.width = P * scale
    c.height = P * scale
    c.getContext('2d').drawImage(layer, x * scale, top * scale, P * scale, P * scale, 0, 0, P * scale, P * scale)
    return c.toDataURL('image/webp', 0.82)
  }
  return {
    'hero-flank-left': cut(left),
    'hero-flank-right': cut(right),
    'hero-band': draw(640, 150, 2, ({ w, h }) => ({
      card: { x: w * 0.2, y: h * 0.52, w: w * 0.25 },
      coin: { x: w * 0.475, y: h * 0.5, r: w * 0.058 },
      badge: { x: w * 0.8, y: h * 0.5, h: h * 0.8 },
      peak: h * 0.06,
    })),
  }
}
window.postersReady = true

/*
 * The 3D alone, running, for a frame rate that is the scene's own and not
 * the rest of the page's: frames drawn in `ms`, in a canvas of the given
 * CSS size. Used by hand (docs/PERFORMANCE.md, 0.34.0).
 */
window.benchHero = async (width, height, pixelRatio, ms = 3000) => {
  const canvas = document.createElement('canvas')
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  document.body.appendChild(canvas)
  let frames = 0
  const times = []
  const hero = createHero(canvas, {
    pixelRatio,
    layout: ({ w, h }) => ({ card: { x: w * 0.2, y: h * 0.52, w: w * 0.25 }, coin: { x: w * 0.475, y: h * 0.5, r: w * 0.058 }, badge: { x: w * 0.8, y: h * 0.5, h: h * 0.8 }, peak: h * 0.06 }),
    onFrame: (now) => { frames += 1; times.push(now) },
  })
  hero.setActive(true)
  await new Promise((r) => setTimeout(r, 600))
  hero.play()
  const from = times.length
  await new Promise((r) => setTimeout(r, ms))
  hero.dispose()
  canvas.remove()
  const t = times.slice(from)
  const gaps = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b)
  return { fps: +((1000 * gaps.length) / (t[t.length - 1] - t[0])).toFixed(1), p95: +(gaps[Math.floor(gaps.length * 0.95)] || 0).toFixed(1), frames }
}
