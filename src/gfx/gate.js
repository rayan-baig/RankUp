/*
 * Whether this phone gets the 3D (0.34.0), and the one way it is fetched.
 *
 * The 3D (src/gfx/rankScene.js, three.js) is a piece of its own, never in
 * the first file, fetched only when a screen that shows it asks: the front
 * door's coin and badge, and the three reward moments. Before anything is
 * fetched this says whether it should be at all. No, and the screen keeps
 * what it had: the still picture on the front door, the stylesheet's
 * simpler celebration in the app. No when:
 *
 *   - motion is turned down, on the device or in RankUp's own setting;
 *   - the browser has asked to save data;
 *   - the phone says it has under 4 GB of memory;
 *   - there is no WebGL 2 (three.js needs it), or it is drawn in software.
 *
 * Small on purpose: it is in the screens that import it, not in the 3D.
 */

let webgl2 = null
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i

/** True when this browser can draw WebGL 2 on a graphics chip. Asked once, then remembered. */
export function hasWebGL2() {
  if (webgl2 !== null) return webgl2
  try {
    const canvas = document.createElement('canvas')
    const gl = typeof WebGL2RenderingContext === 'function'
      ? canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      : null
    // Drawn in software (no usable graphics chip, or one the browser has
    // turned off), the 3D would hold the page up for seconds: as good as none.
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    const renderer = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '') : ''
    webgl2 = Boolean(gl) && !SOFTWARE.test(renderer)
    // Give the context back straight away: a page may only hold so many.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webgl2 = false
  }
  return webgl2
}

/** True when the 3D may run here. `still` is RankUp's own reduce-motion setting. */
export function gfxAllowed(still = false) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (still || document.documentElement.dataset.reduceMotion === 'true') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  const connection = navigator.connection
  if (connection && connection.saveData) return false
  const memory = navigator.deviceMemory
  if (typeof memory === 'number' && memory < 4) return false
  return hasWebGL2()
}

let loading = null
/** The 3D itself, fetched once, the first time anything asks for it. */
export function loadScene() {
  if (!loading) loading = import('./rankScene.js').catch((e) => { loading = null; throw e })
  return loading
}

/**
 * Fetch it ahead, while the phone is idle, so a reward moment does not wait
 * for it. Only where it would run.
 */
export function warmScene(still = false) {
  if (!gfxAllowed(still)) return () => {}
  const fetchIt = () => { loadScene().catch(() => {}) }
  // Older Safari has no requestIdleCallback: a little later instead.
  const idle = Boolean(window.requestIdleCallback)
  const id = window.requestIdleCallback
    ? window.requestIdleCallback(fetchIt, { timeout: 2500 })
    : setTimeout(fetchIt, 1200)
  return () => (idle ? window.cancelIdleCallback(id) : clearTimeout(id))
}

/** The largest pixel ratio worth drawing at: 2 on a computer, 1.5 on a phone. */
export function pixelRatioCap() {
  const phone = window.matchMedia?.('(max-width: 767px)').matches
  return Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2)
}
