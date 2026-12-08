import { useEffect, useRef } from 'react'

/*
 * A number on the parent dashboard that counts up once as it comes into view
 * (0.34.0). Light: no 3D, no re-render while it counts.
 *
 * The number in the page is always the real one, from the first frame: what
 * counts is drawn over it by the stylesheet (dash.css, from data-n), while
 * the real digits are see-through. So a screen reader, a copy and paste, or a
 * test reading the tile get the true number at every moment, and the tile is
 * its final width from the start, so nothing beside it moves.
 *
 * Once per number per visit (`id`): coming back to the dashboard does not
 * count it all again. Never under reduce motion, RankUp's own or the device's.
 */
const counted = new Set()

const moving = () => typeof window !== 'undefined'
  && document.documentElement.dataset.reduceMotion !== 'true'
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function CountIn({ value, id, format = (n) => n.toLocaleString(), duration = 900 }) {
  const node = useRef(null)
  useEffect(() => {
    const el = node.current
    if (!el || typeof value !== 'number' || !(value > 0) || counted.has(id) || !moving()) return undefined
    if (typeof IntersectionObserver !== 'function') return undefined
    let raf = 0
    const run = () => {
      counted.add(id)
      const start = performance.now()
      el.dataset.n = format(0)
      el.dataset.counting = ''
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration)
        el.dataset.n = format(Math.round(value * (1 - (1 - t) ** 3)))
        if (t < 1) raf = requestAnimationFrame(step)
        else { delete el.dataset.counting; delete el.dataset.n }
      }
      raf = requestAnimationFrame(step)
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run() }
    }, { threshold: 0.6 })
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
      if (el.dataset.counting !== undefined) { delete el.dataset.counting; delete el.dataset.n }
    }
    // Once, for the value it opened with.
  }, [])
  return <span ref={node} className="gx-count">{format(value)}</span>
}
