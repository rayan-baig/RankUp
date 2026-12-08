import { useEffect, useRef, useState } from 'react'
import { gfxAllowed, loadScene, pixelRatioCap } from './gate.js'
import './gx.css'

/*
 * The front door's coin, badge and chore card (0.34.0), RankUp's signature
 * objects.
 *
 * Two arrangements of the same scene, both drawn on every front door and
 * shown by the stylesheet (gx.css), so the page never moves when one starts:
 *
 *   flank  a phone: the coin and the chore card on the left of the title,
 *          the badge on the right, in the space either side of it. Nothing
 *          on the door moves and the door still fits one phone screen.
 *   band   a computer: a band above the demo, the card, the coin and the
 *          badge in a row.
 *
 * First a still picture of the scene at rest (public/gx/, drawn from this
 * very scene by scripts/gx-capture.mjs), in exactly the box the 3D will use.
 * Then, after the page has loaded, when the box is near the screen, and only
 * where src/gfx/gate.js allows it, the 3D is fetched (its own file) and laid
 * over the picture; once its first frame is drawn the picture fades out and
 * the moment plays once: the card flips to done, the coin arcs into the
 * badge, the badge levels up. Then they float and turn.
 *
 * Decoration: hidden from screen readers (the words beside it say what
 * RankUp is), and never in the way of a finger: no taps, no touch handling,
 * so a thumb on it scrolls the page. Stops drawing when off the screen or
 * when the tab is hidden; let go of entirely when the door closes.
 */
const POSTERS = `${import.meta.env.BASE_URL}gx/`

/** Where the scene's three objects sit, in the canvas's pixels. */
function bandLayout({ w, h }) {
  return {
    card: { x: w * 0.2, y: h * 0.52, w: w * 0.25 },
    coin: { x: w * 0.475, y: h * 0.5, r: w * 0.058 },
    badge: { x: w * 0.8, y: h * 0.5, h: h * 0.8 },
    peak: h * 0.06,
  }
}

function flankLayout(canvas, left, right) {
  return () => {
    const c = canvas.getBoundingClientRect()
    const l = left.getBoundingClientRect()
    const r = right.getBoundingClientRect()
    const p = l.width
    return {
      card: { x: l.left - c.left + p * 0.47, y: l.top - c.top + p * 0.44, w: p * 0.84 },
      coin: { x: l.left - c.left + p * 0.76, y: l.top - c.top + p * 0.74, r: p * 0.22 },
      badge: { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2, h: r.height * 0.96 },
      peak: p * 0.22,
    }
  }
}

export default function HeroStage({ variant = 'band' }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const left = useRef(null)
  const right = useRef(null)
  const [near, setNear] = useState(false)
  const [shown, setShown] = useState(false)

  // After the page has loaded: is this box on the page at all (the other
  // arrangement is hidden by the stylesheet), may the 3D run, and is it near?
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    let io = null
    let stopped = false
    const watch = () => {
      if (stopped || !el.offsetParent || !gfxAllowed()) return
      if (typeof IntersectionObserver !== 'function') return
      io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect() }
      }, { rootMargin: '200px' })
      io.observe(el)
    }
    const afterPaint = () => requestAnimationFrame(() => setTimeout(watch, 0))
    if (document.readyState === 'complete') afterPaint()
    else window.addEventListener('load', afterPaint, { once: true })
    return () => { stopped = true; io?.disconnect(); window.removeEventListener('load', afterPaint) }
  }, [])

  // Near: fetch the 3D and draw it over the picture.
  useEffect(() => {
    if (!near || !canvas.current) return undefined
    let hero = null
    let gone = false
    const cleanup = []
    loadScene().then(({ createHero }) => {
      if (gone || !canvas.current) return
      const layout = variant === 'flank' ? flankLayout(canvas.current, left.current, right.current) : bandLayout
      let first = true
      hero = createHero(canvas.current, {
        layout,
        pixelRatio: pixelRatioCap(),
        onFrame: () => {
          if (!first) return
          first = false
          setShown(true)
          // The moment, once the canvas has faded in over the picture.
          const t = setTimeout(() => hero?.play(), 420)
          cleanup.push(() => clearTimeout(t))
        },
      })
      // Drawing only while it can be seen.
      let onScreen = true
      const update = () => hero?.setActive(onScreen && !document.hidden)
      const io = new IntersectionObserver((entries) => { onScreen = entries.some((e) => e.isIntersecting); update() })
      io.observe(box.current)
      document.addEventListener('visibilitychange', update)
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => hero?.resize()) : null
      ro?.observe(box.current)
      // A few degrees of turn with the mouse; nothing for touch.
      const onMove = (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return
        hero?.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
      }
      window.addEventListener('pointermove', onMove, { passive: true })
      // Motion turned down while it runs: back to the picture.
      const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
      const onMotion = (e) => { if (e.matches) { hero?.dispose(); hero = null; setShown(false) } }
      mq?.addEventListener?.('change', onMotion)
      update()
      cleanup.push(() => {
        io.disconnect()
        ro?.disconnect()
        document.removeEventListener('visibilitychange', update)
        window.removeEventListener('pointermove', onMove)
        mq?.removeEventListener?.('change', onMotion)
      })
    }).catch(() => { /* no 3D: the picture stays, which is a finished door */ })
    return () => {
      gone = true
      cleanup.forEach((fn) => fn())
      hero?.dispose()
      hero = null
    }
  }, [near, variant])

  const state = shown ? 'live' : 'poster'
  if (variant === 'flank') {
    return (
      <div ref={box} className="gx-flank" aria-hidden="true" data-testid="gx-hero-flank" data-gx={state}>
        <img ref={left} className="gx-poster gx-flank-l" src={`${POSTERS}hero-flank-left.webp`} alt="" width="66" height="66" loading="lazy" decoding="async" />
        <img ref={right} className="gx-poster gx-flank-r" src={`${POSTERS}hero-flank-right.webp`} alt="" width="66" height="66" loading="lazy" decoding="async" />
        {near && <canvas ref={canvas} className="gx-canvas" />}
      </div>
    )
  }
  return (
    <div ref={box} className="gx-band" aria-hidden="true" data-testid="gx-hero-band" data-gx={state}>
      <img className="gx-poster" src={`${POSTERS}hero-band.webp`} alt="" width="640" height="150" loading="lazy" decoding="async" />
      {near && <canvas ref={canvas} className="gx-canvas" />}
    </div>
  )
}
