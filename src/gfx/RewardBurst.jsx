import { useEffect, useRef, useState } from 'react'
import { gfxAllowed, loadScene, pixelRatioCap } from './gate.js'
import './gx-burst.css'

/*
 * A reward moment in 3D (0.34.0): the coins of a claimed bonus flying into
 * the coin tile, the level-up's burst, the weekly goal's badge. Gold and
 * glass, the same as the front door's coin and badge (src/gfx/rankScene.js).
 *
 * Laid over the celebration that was already there, never instead of it:
 * the words, the numbers and the buttons are unchanged, and where the 3D
 * does not run (reduce motion, saving data, an older phone, no WebGL 2;
 * src/gfx/gate.js) this draws nothing and the moment is exactly as before.
 *
 * Short and out of the way: at most 1.5 s, then it is gone and its canvas
 * let go; it takes no taps (the page under it gets every one) and the first
 * tap anywhere ends it early. If the 3D is not on the phone yet it is
 * fetched, and a moment that would start too late (`wait`, for the fetch and
 * again for the shaders) is skipped rather than shown out of step.
 *
 *   kind="coins"  from, to: points in the window; icon: the world's coin
 *   kind="level"  anchor: the element the burst comes out of (the avatar)
 *   kind="goal"   anchor: the goal's ring
 *
 * onStart is told when the 3D has taken over, so the flat version of the
 * same thing (the coins' emoji) can step aside for it.
 */
export default function RewardBurst({ kind, anchor = null, from = null, to = null, icon = null, color, still = false, wait = 900, onStart, onEnd }) {
  const canvas = useRef(null)
  const [on, setOn] = useState(() => gfxAllowed(still))
  const [ready, setReady] = useState(false)
  const started = useRef(onStart)
  started.current = onStart
  const ended = useRef(onEnd)
  ended.current = onEnd

  // Fetch the 3D, or give up if it would arrive too late.
  useEffect(() => {
    if (!on) return undefined
    let live = true
    const late = setTimeout(() => { if (live) setOn(false) }, wait)
    loadScene().then(() => { if (live) { clearTimeout(late); setReady(true) } }).catch(() => { if (live) setOn(false) })
    return () => { live = false; clearTimeout(late) }
  }, [on, wait])

  useEffect(() => {
    if (!ready || !canvas.current) return undefined
    let burst = null
    let live = true
    loadScene().then(({ createBurst }) => {
      if (!live || !canvas.current) return
      // Where the anchor is now, asked every frame: the level-up's card is
      // still popping in as the burst starts.
      const center = () => {
        const el = typeof anchor === 'string' ? document.querySelector(anchor) : anchor?.current
        const r = el?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight * 0.4 }
      }
      burst = createBurst(canvas.current, {
        kind, from, to, center: kind === 'coins' ? null : center, icon, color, pixelRatio: Math.min(1.5, pixelRatioCap()),
        maxWait: wait,
        onBegin: () => { if (live) started.current?.() },
        onDone: () => { burst = null; if (live) { setOn(false); ended.current?.() } },
      })
    }).catch(() => setOn(false))
    // The first tap anywhere ends it; the tap still reaches what it was for.
    const skip = () => burst?.skip()
    const onKey = (e) => { if (e.key === 'Escape') skip() }
    window.addEventListener('pointerdown', skip, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      live = false
      window.removeEventListener('pointerdown', skip, true)
      window.removeEventListener('keydown', onKey, true)
      burst?.dispose()
    }
    // Once, when it is ready: the points are where things were as it began.
  }, [ready])

  if (!on || !ready) return null
  return <canvas ref={canvas} className={`gx-burst gx-burst-${kind}`} aria-hidden="true" data-testid="gx-burst" data-kind={kind} />
}
