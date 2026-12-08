/**
 * Makes the pictures in public/gx/ (0.34.0). Run by hand when the 3D or the
 * screens it shows change, with the dev server running:
 *
 *   npm run dev            (in one terminal)
 *   node scripts/gx-capture.mjs [http://localhost:5173]
 *
 *   hero-flank-left.webp, hero-flank-right.webp, hero-band.webp
 *       The front door's coin, card and badge at rest: the still pictures
 *       src/gfx/HeroStage.jsx shows before (or instead of) the 3D. Drawn by
 *       the 3D itself (scripts/gx-poster.html), so the two match.
 *   shot-dashboard.webp, shot-quests.webp
 *       The real app, from the look-around family: the parent dashboard on a
 *       computer (down to the children's list) and Noah's quests on a phone, taken at twice the pixels,
 *       for the front door's device frames (src/gfx/ProductShots.jsx). Never
 *       Block Craft, whose pictures are the owner's: Noah is in Pegasus
 *       Horizon. The demo's banner is left out of the picture; nothing else
 *       is changed.
 *
 * Nothing here runs in CI; tests/graphics.mjs checks the files exist.
 */
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'

const BASE = process.argv[2] || process.env.BASE_URL || 'http://localhost:5173'
const OUT = new URL('../public/gx/', import.meta.url)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const save = (name, dataUrl) => {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  writeFileSync(new URL(name, OUT), buf)
  console.log(`  public/gx/${name}  ${Math.round(buf.length / 1024)} KB`)
}

// --- the still pictures, drawn by the 3D itself
{
  const page = await browser.newPage()
  await page.goto(`${BASE}/scripts/gx-poster.html`)
  await page.waitForFunction(() => window.postersReady, null, { timeout: 30000 })
  const posters = await page.evaluate(() => window.renderPosters())
  for (const [name, url] of Object.entries(posters)) save(`${name}.webp`, url)
  await page.close()
}

// --- the real screens
const HIDE = '[data-testid="demo-banner"], .pilot-root { display: none !important; }'
async function shoot({ width, height, route, as, out, outWidth, clip }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByTestId('see-it-live').click()
  await page.waitForFunction(() => document.body.innerText.includes('Rivera'), null, { timeout: 15000 })
  if (as) await page.getByTestId('demo-banner').getByRole('button', { name: new RegExp(as) }).click()
  await page.evaluate((r) => { location.hash = r }, route)
  await page.waitForTimeout(1500)
  await page.addStyleTag({ content: HIDE })
  await page.waitForTimeout(600)
  const png = (await page.screenshot(clip ? { clip } : {})).toString('base64')
  // Scaled down in the browser and written as webp.
  const url = await page.evaluate(async ([data, w]) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = w
    c.height = Math.round((img.height / img.width) * w)
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/webp', 0.8)
  }, [png, outWidth])
  save(out, url)
  await ctx.close()
}
// Cut off above the children's list: Ava's picture is Block Craft's.
await shoot({ width: 1280, height: 800, route: '/parent', out: 'shot-dashboard.webp', outWidth: 1280, clip: { x: 0, y: 0, width: 1280, height: 536 } })
await shoot({ width: 390, height: 844, route: '/kid/quests', as: 'Noah', out: 'shot-quests.webp', outWidth: 440 })
await browser.close()
