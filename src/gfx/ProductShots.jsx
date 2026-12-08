import { useEffect, useRef, useState } from 'react'
import { gfxAllowed } from './gate.js'
import './shots.css'

/*
 * The real app, under the front door on a computer (0.34.0): the parent
 * dashboard in a browser window and Noah's quests on a phone, both pictures
 * of the app itself with the look-around family in it (public/gx/, taken by
 * scripts/gx-capture.mjs), never drawings of it. Never Block Craft, whose
 * pictures are the owner's: the dashboard is cut off above the children's
 * list, and Noah is in Pegasus Horizon.
 *
 * Set at an angle in depth, with the badge from the door above floating
 * beside them. They rise into place once as they come into view, lean a few
 * degrees with the mouse, and drift apart a little as the page scrolls.
 * Only CSS transforms on two pictures: no 3D library here. Under reduce
 * motion (and wherever the door's 3D would not run) they simply sit at their
 * angle, still.
 *
 * Fetched after the page has loaded, and only on a window 960px wide or
 * more, like the strip of screens above it: the phone's front door fits one
 * screen and stays that way.
 */
const GX = `${import.meta.env.BASE_URL}gx/`

export default function ProductShots() {
  const root = useRef(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = root.current
    if (!el) return undefined
    const moving = gfxAllowed()
    el.dataset.motion = moving ? 'on' : 'off'
    let raf = 0
    const target = { x: 0, y: 0, p: 0 }
    const now = { x: 0, y: 0, p: 0 }
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setInView(true) } }, { threshold: 0.2 })
      : null
    io ? io.observe(el) : setInView(true)
    if (!moving) return () => io?.disconnect()

    const tick = () => {
      raf = 0
      let still = true
      for (const k of ['x', 'y', 'p']) {
        now[k] += (target[k] - now[k]) * 0.12
        if (Math.abs(target[k] - now[k]) > 0.001) still = false
      }
      el.style.setProperty('--gx-mx', now.x.toFixed(3))
      el.style.setProperty('--gx-my', now.y.toFixed(3))
      el.style.setProperty('--gx-p', now.p.toFixed(3))
      if (!still) raf = requestAnimationFrame(tick)
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick) }
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return
      const r = el.getBoundingClientRect()
      target.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      target.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      kick()
    }
    const onLeave = () => { target.x = 0; target.y = 0; kick() }
    const onScroll = () => {
      const r = el.getBoundingClientRect()
      // -1 as it enters from below, 0 centred, 1 as it leaves at the top.
      target.p = Math.max(-1, Math.min(1, ((window.innerHeight / 2) - (r.top + r.height / 2)) / window.innerHeight))
      kick()
    }
    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerleave', onLeave)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      io?.disconnect()
      if (raf) cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <section ref={root} className="gx-shots" data-in={inView ? '' : undefined} data-testid="gx-shots" aria-label="RankUp's own screens, from the demo family">
      <div className="gx-shots-stage">
        <figure className="gx-browser">
          <div className="gx-browser-bar" aria-hidden="true">
            <span /><span /><span />
            <b>rankup.mtrxhorizyn.com</b>
          </div>
          <img src={`${GX}shot-dashboard.webp`} alt="The parent dashboard: chores to review, this week's chores, XP and days in a row, and recent activity." width="1280" height="536" loading="lazy" decoding="async" />
          <figcaption>The parent dashboard</figcaption>
        </figure>
        <figure className="gx-phone">
          <div className="gx-phone-body">
            <span className="gx-phone-notch" aria-hidden="true" />
            <img src={`${GX}shot-quests.webp`} alt="A child's quests: four to do, each with its XP and coins." width="440" height="952" loading="lazy" decoding="async" />
          </div>
          <figcaption>Noah&rsquo;s quests, on his phone</figcaption>
        </figure>
        <img className="gx-shots-badge" src={`${GX}hero-flank-right.webp`} alt="" width="66" height="66" loading="lazy" decoding="async" aria-hidden="true" />
      </div>
    </section>
  )
}
