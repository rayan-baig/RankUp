/*
 * RankUp's 3D (0.34.0): a spinning gold coin and a glass rank badge with soft
 * sparkles, the signature objects, and the reward moments built from them.
 *
 * Everything here is made in code, from three.js shapes: no model files, no
 * pictures from anywhere else. The coin's emblem is the logo's two chevrons;
 * the badge is the logo's purple as glass, in a gold frame, with the level on
 * its face; the chore card is frosted glass with the demo's own chore on it.
 *
 * This file is a piece of its own (three.js with it, about 150 KB
 * compressed), fetched only after a screen has asked src/gfx/gate.js whether
 * it may run here. Two things use it:
 *
 *   createHero(canvas, …)   the front door: the coin, the badge and a chore
 *                           card. Once, as it opens, the card flips to done,
 *                           the coin arcs into the badge and the badge levels
 *                           up (about 1.5 s); then they float and turn.
 *   createBurst(canvas, …)  a reward moment, at most 1.5 s, then it ends by
 *                           itself: coins flying into the coin tile, the
 *                           level-up's burst, the weekly goal's badge.
 *
 * Positions are given in the canvas's own CSS pixels: the camera is set so a
 * unit at depth 0 is one CSS pixel, which is what lets a burst start exactly
 * on a button and land exactly on a tile.
 */
import {
  NeutralToneMapping, AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture,
  CircleGeometry, Color, DirectionalLight, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Scene, ShaderMaterial,
  Shape, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const TAU = Math.PI * 2
const FOV = 22
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const lerp = (a, b, t) => a + (b - a) * t
const easeOutCubic = (t) => 1 - (1 - t) ** 3
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
// Springy, for the rewards only (the shared look keeps UI motion unspringy).
const easeOutBack = (t) => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2 }

/** The brand's colours, and the theme's, read from the page where it sets them. */
export const BRAND = { gold: '#F6C453', goldDeep: '#C98A1B', violet: '#7C5CFF', violetDeep: '#4A22C9', ink: '#1B1F3B', good: '#22C55E' }

/* ----------------------------------------------------------------- a stage */

/**
 * A renderer, a scene, a camera that maps CSS pixels to units, and the room
 * light every gold and glass surface reflects.
 */
function makeStage(canvas, { pixelRatio = 1, antialias = true } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias, powerPreference: 'default', preserveDrawingBuffer: false })
  renderer.setPixelRatio(pixelRatio)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.035).texture
  scene.environment = env
  room.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.() })
  pmrem.dispose()

  const key = new DirectionalLight('#fff3dc', 2.2)
  key.position.set(-0.6, 0.9, 1)
  const rim = new DirectionalLight(BRAND.violet, 3.2)
  rim.position.set(0.8, 0.6, -1)
  const fill = new DirectionalLight('#ffe6c4', 0.8)
  fill.position.set(1, -0.4, 0.6)
  scene.add(key, rim, fill, new AmbientLight('#ffffff', 0.25))

  const camera = new PerspectiveCamera(FOV, 1, 1, 10000)
  const size = { w: 1, h: 1 }
  const resize = (w, h) => {
    size.w = Math.max(1, w)
    size.h = Math.max(1, h)
    renderer.setSize(size.w, size.h, false)
    const distance = (size.h / 2) / Math.tan((FOV / 2) * Math.PI / 180)
    camera.aspect = size.w / size.h
    camera.position.set(0, 0, distance)
    camera.near = distance / 20
    camera.far = distance * 4
    camera.updateProjectionMatrix()
  }
  /** A point in the canvas's CSS pixels, as a position in the scene at depth 0. */
  const at = (x, y) => new Vector2(x - size.w / 2, size.h / 2 - y)
  const owned = new Set([env])
  const own = (thing) => { owned.add(thing); return thing }
  const dispose = () => {
    scene.traverse((o) => {
      if (o.geometry) owned.add(o.geometry)
      const m = o.material
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { owned.add(x); if (x.map) owned.add(x.map) })
    })
    owned.forEach((t) => t.dispose?.())
    owned.clear()
    renderer.dispose()
    renderer.forceContextLoss?.()
  }
  return { renderer, scene, camera, size, resize, at, own, dispose }
}

/**
 * Every shader compiled before the first frame, hidden things included, so
 * nothing stalls mid-moment when a ring or a burst first appears.
 */
function warmUp(renderer, scene, camera, { wait = false } = {}) {
  const hidden = []
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
  let ready = Promise.resolve()
  try {
    // compileAsync lets the graphics chip build the shaders alongside the
    // page (KHR_parallel_shader_compile), so a tap is not held up by it.
    if (wait) ready = renderer.compileAsync(scene, camera).catch(() => {})
    else renderer.compile(scene, camera)
  } catch { /* drawn on first use instead */ }
  hidden.forEach((o) => { o.visible = false })
  return ready
}

/* ----------------------------------------------------------------- materials */

/** Fine circles, as the satin of a struck coin's field: light on the rings, lighter between. */
function brushedRoughness(own) {
  const t = canvasTexture(own, 256, 256, (g) => {
    g.fillStyle = '#7a7a7a'
    g.fillRect(0, 0, 256, 256)
    for (let r = 2; r < 182; r += 2) {
      const v = 96 + Math.round(Math.random() * 70)
      g.strokeStyle = `rgb(${v},${v},${v})`
      g.lineWidth = 1.2
      g.beginPath()
      g.arc(128, 128, r, 0, TAU)
      g.stroke()
    }
  })
  t.colorSpace = ''
  return t
}

function goldMaterials(own) {
  return {
    rim: own(new MeshStandardMaterial({ color: '#F2AE2E', metalness: 1, roughness: 0.18, envMapIntensity: 1.4 })),
    face: own(new MeshStandardMaterial({ color: '#D69A2C', metalness: 1, roughness: 0.6, roughnessMap: brushedRoughness(own), envMapIntensity: 1.2 })),
    emblem: own(new MeshStandardMaterial({ color: '#FFE7A6', metalness: 1, roughness: 0.3, envMapIntensity: 1.6 })),
  }
}

function glassMaterial(own, color) {
  const c = new Color(color)
  return own(new MeshPhysicalMaterial({
    color: c, metalness: 0.05, roughness: 0.12, transparent: true, opacity: 0.5,
    clearcoat: 1, clearcoatRoughness: 0.06,
    emissive: c.clone().multiplyScalar(0.14), envMapIntensity: 1.5, depthWrite: false,
  }))
}

/* ----------------------------------------------------------------- shapes */

/** The logo's double chevron, as one shape, about 0.84 wide and 0.8 high. */
function chevronShapes() {
  const one = (top) => {
    const s = new Shape()
    const w = 0.42, h = 0.3, t = 0.15
    s.moveTo(-w, top - h)
    s.lineTo(0, top)
    s.lineTo(w, top - h)
    s.lineTo(w, top - h - t)
    s.lineTo(0, top - t)
    s.lineTo(-w, top - h - t)
    s.closePath()
    return s
  }
  return [one(0.4), one(0.06)]
}

/** A hexagon standing on a point, with rounded corners. */
function hexShape(radius, round = 0.16) {
  const s = new Shape()
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 2 + (i * TAU) / 6
    return new Vector2(Math.cos(a) * radius, Math.sin(a) * radius * 1.06)
  })
  for (let i = 0; i < 6; i++) {
    const p = pts[i], prev = pts[(i + 5) % 6], next = pts[(i + 1) % 6]
    const a = p.clone().lerp(prev, round), b = p.clone().lerp(next, round)
    if (i === 0) s.moveTo(a.x, a.y)
    else s.lineTo(a.x, a.y)
    s.quadraticCurveTo(p.x, p.y, b.x, b.y)
  }
  s.closePath()
  return s
}

function roundedRect(w, h, r) {
  const s = new Shape()
  const x = -w / 2, y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

/* ----------------------------------------------------------------- textures */

function canvasTexture(own, w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  draw(g, w, h)
  const t = own(new CanvasTexture(c))
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

const glowTexture = (own) => canvasTexture(own, 128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
})

const DISPLAY = 'Outfit, system-ui, sans-serif'

/** The level on the badge's face: a big number, lit gold. */
function drawLevel(g, w, h, level) {
  g.clearRect(0, 0, w, h)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `800 ${Math.round(h * 0.56)}px ${DISPLAY}`
  g.shadowColor = 'rgba(255, 214, 120, 0.9)'
  g.shadowBlur = h * 0.08
  const grad = g.createLinearGradient(0, h * 0.25, 0, h * 0.8)
  grad.addColorStop(0, '#FFF6D8')
  grad.addColorStop(0.55, '#FFD36A')
  grad.addColorStop(1, '#E39A1E')
  g.fillStyle = grad
  g.fillText(String(level), w / 2, h * 0.56)
}

/** One face of the chore card: the demo's chore, before and after "I did it!". */
function drawCard(g, w, h, done) {
  g.clearRect(0, 0, w, h)
  const pad = w * 0.07
  // The chore's tile, in the brand's violet.
  const tile = h * 0.42
  const tg = g.createLinearGradient(pad, pad, pad + tile, pad + tile)
  tg.addColorStop(0, '#8E74FF')
  tg.addColorStop(1, '#4A22C9')
  g.fillStyle = tg
  roundRect(g, pad, h * 0.15, tile, tile, tile * 0.26)
  g.fill()
  // A bed, drawn: headboard, mattress, pillow.
  g.fillStyle = 'rgba(255,255,255,0.95)'
  const bx = pad + tile * 0.2, by = h * 0.15 + tile * 0.3, bw = tile * 0.6
  roundRect(g, bx, by, bw * 0.14, tile * 0.42, 3); g.fill()
  roundRect(g, bx, by + tile * 0.22, bw, tile * 0.16, 4); g.fill()
  roundRect(g, bx + bw * 0.2, by + tile * 0.08, bw * 0.3, tile * 0.12, 4); g.fill()
  // The words.
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.fillStyle = BRAND.ink
  g.font = `700 ${Math.round(h * 0.14)}px ${DISPLAY}`
  const tx = pad * 1.6 + tile
  g.fillText('Make your bed', tx, h * 0.32)
  if (done) {
    g.fillStyle = '#15803D'
    g.font = `800 ${Math.round(h * 0.12)}px ${DISPLAY}`
    g.fillText('I did it!', tx, h * 0.52)
  } else {
    g.fillStyle = 'rgba(27,31,59,0.55)'
    g.font = `600 ${Math.round(h * 0.1)}px ${DISPLAY}`
    g.fillText('New quest', tx, h * 0.52)
  }
  // The reward, as a gold pill.
  g.fillStyle = '#FFE7A3'
  roundRect(g, pad, h * 0.7, w * 0.36, h * 0.17, h * 0.085); g.fill()
  g.fillStyle = '#8A5A00'
  g.font = `800 ${Math.round(h * 0.11)}px ${DISPLAY}`
  g.fillText('+15 XP', pad + w * 0.05, h * 0.825)
  // The tick: an empty ring, then a filled green one.
  const cx = w - pad - h * 0.13, cy = h * 0.78, r = h * 0.12
  g.beginPath()
  g.arc(cx, cy, r, 0, TAU)
  if (done) {
    g.fillStyle = BRAND.good
    g.fill()
    g.strokeStyle = '#fff'
    g.lineWidth = r * 0.28
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(cx - r * 0.45, cy + r * 0.02)
    g.lineTo(cx - r * 0.1, cy + r * 0.36)
    g.lineTo(cx + r * 0.5, cy - r * 0.34)
    g.stroke()
  } else {
    g.strokeStyle = 'rgba(74,34,201,0.45)'
    g.lineWidth = r * 0.22
    g.stroke()
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

/* ----------------------------------------------------------------- objects */

/** A gold coin, radius 1, its faces towards the camera, the chevrons on both. */
function makeCoin(own, gold, icon = null) {
  const group = new Group()
  const profile = [
    [0.78, 0.075], [0.84, 0.115], [0.96, 0.11], [1.0, 0.07], [1.0, -0.07], [0.96, -0.11], [0.84, -0.115], [0.78, -0.075],
  ].map(([x, y]) => new Vector2(x, y))
  const rimGeo = own(new LatheGeometry(profile, 72))
  rimGeo.rotateX(Math.PI / 2)
  group.add(new Mesh(rimGeo, gold.rim))
  const faceGeo = own(new CircleGeometry(0.8, 64))
  const front = new Mesh(faceGeo, gold.face)
  front.position.z = 0.075
  const back = new Mesh(faceGeo, gold.face)
  back.position.z = -0.075
  back.rotation.y = Math.PI
  group.add(front, back)
  if (icon) {
    // A reward in the app: the world's own currency on the coin's faces.
    const tex = canvasTexture(own, 128, 128, (g) => {
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '84px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
      g.fillText(icon, 64, 70)
    })
    const mat = own(new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }))
    const decal = own(new PlaneGeometry(1.05, 1.05))
    const a = new Mesh(decal, mat)
    a.position.z = 0.08
    const b = new Mesh(decal, mat)
    b.position.z = -0.08
    b.rotation.y = Math.PI
    group.add(a, b)
  } else {
    const emblemGeo = own(new ExtrudeGeometry(chevronShapes(), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.018, bevelSegments: 2, curveSegments: 4 }))
    const e1 = new Mesh(emblemGeo, gold.emblem)
    e1.position.z = 0.07
    const e2 = new Mesh(emblemGeo, gold.emblem)
    e2.position.z = -0.07
    e2.rotation.y = Math.PI
    group.add(e1, e2)
  }
  return group
}

/** The rank badge: purple glass in a gold frame, about 2.3 high, with the level on its face. */
function makeBadge(own, gold, { color = BRAND.violet, level = 3, mark = 'level' } = {}) {
  const group = new Group()
  const body = own(new ExtrudeGeometry(hexShape(0.98), { depth: 0.26, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 4, curveSegments: 6 }))
  body.translate(0, 0, -0.13)
  const glass = new Mesh(body, glassMaterial(own, color))
  glass.renderOrder = 1
  const frameShape = hexShape(1.14)
  frameShape.holes.push(hexShape(1.0))
  const frameGeo = own(new ExtrudeGeometry(frameShape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3, curveSegments: 6 }))
  frameGeo.translate(0, 0, -0.18)
  const frame = new Mesh(frameGeo, gold.rim)
  group.add(frame, glass)

  const emblemGeo = own(new ExtrudeGeometry(chevronShapes(), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 4 }))
  let face = null
  let setLevel = () => {}
  if (mark === 'level') {
    const emblem = new Mesh(emblemGeo, gold.emblem)
    emblem.scale.setScalar(0.62)
    emblem.position.set(0, 0.5, 0.24)
    emblem.renderOrder = 2
    group.add(emblem)
    const cv = document.createElement('canvas')
    cv.width = 256
    cv.height = 256
    const g = cv.getContext('2d')
    drawLevel(g, 256, 256, level)
    const tex = own(new CanvasTexture(cv))
    tex.colorSpace = SRGBColorSpace
    face = new Mesh(own(new PlaneGeometry(1.3, 1.3)), own(new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false })))
    face.position.set(0, -0.24, 0.25)
    face.renderOrder = 3
    group.add(face)
    setLevel = (n) => { drawLevel(g, 256, 256, n); tex.needsUpdate = true }
  } else {
    // The weekly goal: a gold tick in the glass.
    const tick = new Shape()
    tick.moveTo(-0.5, 0.02)
    tick.lineTo(-0.16, -0.34)
    tick.lineTo(0.52, 0.36)
    tick.lineTo(0.38, 0.5)
    tick.lineTo(-0.16, -0.06)
    tick.lineTo(-0.36, -0.12)
    tick.closePath()
    const tg = own(new ExtrudeGeometry(tick, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }))
    const m = new Mesh(tg, gold.emblem)
    m.position.z = 0.22
    m.renderOrder = 2
    group.add(m)
  }
  return { group, setLevel }
}

/** The chore card: frosted glass, 1.6 by 1, the chore on the front and "I did it!" on the back. */
function makeCard(own) {
  const group = new Group()
  const geo = own(new ExtrudeGeometry(roundedRect(1.6, 1.0, 0.14), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 6 }))
  geo.translate(0, 0, -0.025)
  const mat = own(new MeshStandardMaterial({
    color: '#F1EEFF', metalness: 0, roughness: 0.3, transparent: true, opacity: 0.9,
    emissive: new Color('#5E4BD8').multiplyScalar(0.08), envMapIntensity: 1.2,
  }))
  group.add(new Mesh(geo, mat))
  const plane = own(new PlaneGeometry(1.52, 0.95))
  const faces = [false, true].map((done) => {
    const tex = canvasTexture(own, 512, 320, (g, w, h) => drawCard(g, w, h, done))
    const m = new Mesh(plane, own(new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false })))
    m.position.z = done ? -0.056 : 0.056
    if (done) m.rotation.y = Math.PI
    m.renderOrder = 2
    group.add(m)
    return { m, tex, done }
  })
  const redraw = () => faces.forEach((f) => {
    drawCard(f.tex.image.getContext('2d'), 512, 320, f.done)
    f.tex.needsUpdate = true
  })
  return { group, redraw }
}

function makeGlow(own, tex, color, opacity) {
  const s = new Sprite(own(new SpriteMaterial({ map: tex, color: new Color(color), blending: AdditiveBlending, transparent: true, opacity, depthWrite: false, toneMapped: false })))
  s.renderOrder = -1
  return s
}

/** A ring of gold light that widens and fades: a level, a goal, a coin landing. */
function makeRing(own, color) {
  const m = new Mesh(own(new TorusGeometry(1, 0.03, 10, 96)), own(new MeshBasicMaterial({ color: new Color(color), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false })))
  m.visible = false
  return m
}

/**
 * Soft sparkles: points drawn as four-pointed stars that twinkle, each at its
 * own pace. Positions are in pixels; `velocities` makes them a burst.
 */
function makeSparkles(own, count, { color = '#FFE6A8', size = 18, pixelRatio = 1 } = {}) {
  const geo = own(new BufferGeometry())
  const pos = new Float32Array(count * 3)
  const phase = new Float32Array(count)
  const scale = new Float32Array(count)
  for (let i = 0; i < count; i++) { phase[i] = Math.random() * TAU; scale[i] = 0.5 + Math.random() * 0.8 }
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('aPhase', new BufferAttribute(phase, 1))
  geo.setAttribute('aScale', new BufferAttribute(scale, 1))
  const mat = own(new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: size * pixelRatio }, uOpacity: { value: 1 }, uColor: { value: new Color(color) } },
    vertexShader: `
      attribute float aPhase; attribute float aScale;
      uniform float uTime; uniform float uSize;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.45 + 0.55 * sin(uTime * 2.1 + aPhase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * aScale * (0.65 + 0.35 * vTwinkle);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying float vTwinkle;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        float core = pow(smoothstep(0.5, 0.0, d), 3.0);
        float rays = (smoothstep(0.08, 0.0, abs(p.x)) * smoothstep(0.5, 0.0, abs(p.y))
                    + smoothstep(0.08, 0.0, abs(p.y)) * smoothstep(0.5, 0.0, abs(p.x))) * 0.7;
        float a = (core + rays) * vTwinkle * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  const points = new Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 4
  return { points, pos, geo, mat, count }
}

/* ----------------------------------------------------------------- the front door */

/**
 * The front door's coin, badge and chore card.
 *
 * `layout()` returns where each sits, in the canvas's CSS pixels:
 *   { card: { x, y, w }, coin: { x, y, r }, badge: { x, y, h }, peak }
 * (peak: how high the coin's arc goes, as a y). The poster under the canvas
 * is this scene drawn at rest, so the canvas takes over without a jump.
 */
export function createHero(canvas, { layout, pixelRatio = 1, poster = false, onFrame } = {}) {
  const stage = makeStage(canvas, { pixelRatio, antialias: pixelRatio < 2 })
  const { scene, camera, renderer, own, at } = stage
  const gold = goldMaterials(own)
  const glowTex = glowTexture(own)

  const root = new Group()
  scene.add(root)
  const card = makeCard(own)
  const coin = makeCoin(own, gold)
  const badge = makeBadge(own, gold, { level: 3, color: '#5B3DF5' })
  const ring = makeRing(own, '#FFD978')
  const coinGlow = makeGlow(own, glowTex, '#FFC93D', 0.42)
  const badgeGlow = makeGlow(own, glowTex, BRAND.violet, 0.62)
  const cardGlow = makeGlow(own, glowTex, '#7CD4FF', 0.22)
  root.add(cardGlow, card.group, badgeGlow, badge.group, ring, coinGlow, coin)

  const ambient = makeSparkles(own, 26, { size: 15, pixelRatio })
  const burst = makeSparkles(own, 22, { size: 20, pixelRatio, color: '#FFF1C4' })
  burst.points.visible = false
  root.add(ambient.points, burst.points)
  const burstVel = new Float32Array(burst.count * 2)

  let L = null
  const place = () => {
    L = layout(stage.size)
    // The ambient sparkles drift round the three objects.
    for (let i = 0; i < ambient.count; i++) {
      const around = [L.card, L.coin, L.badge][i % 3]
      const span = (around.w || around.h || around.r * 2) * 0.85
      const p = at(around.x + (Math.random() - 0.5) * span * 1.5, around.y + (Math.random() - 0.5) * span)
      ambient.pos.set([p.x, p.y, 10 + Math.random() * 30], i * 3)
    }
    ambient.geo.attributes.position.needsUpdate = true
  }
  const resize = () => {
    const r = canvas.getBoundingClientRect()
    stage.resize(r.width, r.height)
    place()
  }
  resize()
  // The poster is drawn at once; the live door waits for its shaders.
  let ready = poster
  const warmed = warmUp(renderer, scene, camera, { wait: !poster })

  // Fonts first, so the card's words are in RankUp's typeface.
  document.fonts?.load?.(`700 40px ${DISPLAY}`).then(() => { card.redraw(); badge.setLevel(level) }).catch(() => {})

  let level = 3
  let heroAt = -1 // when the hero moment started (s); -1 not yet
  let pointer = { x: 0, y: 0 }
  const tilt = { x: 0, y: 0 }
  let last = 0
  // The coin's own turn, so the canvas starts where the poster left it.
  const POSTER_TURN = 0.62
  let coinTurn = POSTER_TURN
  const start = performance.now()

  const pose = (t, dt) => {
    const cardP = at(L.card.x, L.card.y)
    const coinP = at(L.coin.x, L.coin.y)
    const badgeP = at(L.badge.x, L.badge.y)
    const h = heroAt < 0 ? -1 : t - heroAt

    // Idle: each floats on a loop of its own (7 to 10 s), and the coin turns.
    const fCard = Math.sin((t / 9) * TAU + 2) * 3
    const fCoin = Math.sin((t / 7) * TAU) * 3
    const fBadge = Math.sin((t / 8) * TAU + 1) * 4
    coinTurn += dt * (TAU / 6)

    // The chore card flips to done, and (2.6 s on) back to a fresh chore.
    let flip = 0
    if (h >= 0) flip = Math.PI * easeOutBack(clamp01((h - 0.05) / 0.45))
    if (h >= 2.6) flip = Math.PI + Math.PI * easeOutCubic(clamp01((h - 2.6) / 0.55))
    card.group.position.set(cardP.x, cardP.y + fCard, 0)
    card.group.scale.setScalar(L.card.w / 1.6)
    card.group.rotation.set(-0.12 + Math.sin((t / 9) * TAU) * 0.04, 0.32 + flip, 0.04)
    cardGlow.position.set(cardP.x, cardP.y, -20)
    cardGlow.scale.set(L.card.w * 1.5, Math.min(L.card.w, stage.size.h * 0.95), 1)

    // The coin: turning at rest; arcs into the badge; a new one pops back.
    let cx = coinP.x, cy = coinP.y + fCoin, cz = 0, cs = 1, spin = coinTurn, show = true
    if (h >= 0.3 && h < 1.0) {
      const u = easeInOutCubic((h - 0.3) / 0.7)
      const peak = at(0, L.peak).y
      cx = lerp(coinP.x, badgeP.x, u)
      const straight = lerp(coinP.y, badgeP.y, u)
      cy = straight + (peak - Math.max(coinP.y, badgeP.y)) * 4 * u * (1 - u)
      cz = L.coin.r * 1.2 * 4 * u * (1 - u)
      cs = lerp(1, 0.5, u * u)
      spin = coinTurn + u * TAU * 2
    } else if (h >= 1.0 && h < 2.75) {
      show = false
    } else if (h >= 2.75) {
      const v = clamp01((h - 2.75) / 0.5)
      cs = Math.max(0.001, easeOutBack(v))
    }
    coin.visible = show
    coin.position.set(cx, cy, cz + 8)
    coin.scale.setScalar(L.coin.r * cs)
    coin.rotation.set(0.18, spin, -0.12)
    coinGlow.visible = show
    coinGlow.position.set(cx, cy, cz - 10)
    coinGlow.scale.setScalar(Math.min(L.coin.r * 3.4, stage.size.h * 0.95) * cs)

    // The badge: floats and sways; levels up when the coin lands.
    let bs = 1, bspin = 0
    if (h >= 1.0) {
      const v = clamp01((h - 1.0) / 0.5)
      bs = 1 + 0.2 * Math.sin(Math.PI * v) * (1 - 0.3 * v)
      bspin = TAU * easeOutCubic(v)
      if (level === 3 && bspin > Math.PI / 2) { level = 4; badge.setLevel(4) }
      ring.visible = v < 1
      ring.position.set(badgeP.x, badgeP.y, 0)
      ring.scale.setScalar((L.badge.h / 2) * lerp(0.8, 1.9, easeOutCubic(v)))
      ring.material.opacity = (1 - v) * 0.9
      if (!burst.points.visible && v < 1) {
        burst.points.visible = true
        for (let i = 0; i < burst.count; i++) {
          const a = (i / burst.count) * TAU + Math.random() * 0.3
          const speed = L.badge.h * (0.9 + Math.random() * 0.8)
          burstVel[i * 2] = Math.cos(a) * speed
          burstVel[i * 2 + 1] = Math.sin(a) * speed
          burst.pos.set([badgeP.x, badgeP.y, 30], i * 3)
        }
      }
      if (burst.points.visible) {
        for (let i = 0; i < burst.count; i++) {
          burst.pos[i * 3] += burstVel[i * 2] * dt
          burst.pos[i * 3 + 1] += burstVel[i * 2 + 1] * dt
          burstVel[i * 2] *= 0.94
          burstVel[i * 2 + 1] *= 0.94
        }
        burst.geo.attributes.position.needsUpdate = true
        burst.mat.uniforms.uOpacity.value = 1 - clamp01((h - 1.0) / 0.9)
        if (h > 1.9) burst.points.visible = false
      }
    }
    badge.group.position.set(badgeP.x, badgeP.y + fBadge, 0)
    badge.group.scale.setScalar((L.badge.h / 2.3) * bs)
    badge.group.rotation.set(0.06, -0.28 + Math.sin((t / 10) * TAU) * 0.12 + bspin, 0)
    badgeGlow.position.set(badgeP.x, badgeP.y, -30)
    badgeGlow.scale.set(L.badge.h * 1.9, Math.min(L.badge.h * 1.5, stage.size.h * 0.96), 1)

    ambient.mat.uniforms.uTime.value = t
    burst.mat.uniforms.uTime.value = t

    // Pointer parallax: a few degrees, eased.
    tilt.x += (pointer.y * 0.07 - tilt.x) * Math.min(1, dt * 4)
    tilt.y += (pointer.x * 0.1 - tilt.y) * Math.min(1, dt * 4)
    root.rotation.set(tilt.x, tilt.y, 0)
  }

  let raf = 0
  let active = false
  const frame = (now) => {
    raf = 0
    if (!active) return
    const t = (now - start) / 1000
    // Outside the moment it only floats, slowly: 30 frames a second is
    // smooth for that and half the work (and battery).
    const moment = heroAt >= 0 && t - heroAt < 3.4
    if (!moment && last && now - last < 31) { raf = requestAnimationFrame(frame); return }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    pose(t, dt)
    renderer.render(scene, camera)
    onFrame?.(now)
    raf = requestAnimationFrame(frame)
  }

  warmed.then(() => {
    ready = true
    if (active && !raf) raf = requestAnimationFrame(frame)
  })

  if (poster) {
    // Drawn once at rest, for the still picture.
    coinTurn = POSTER_TURN
    pose(0, 0)
    renderer.render(scene, camera)
  }

  return {
    resize,
    /** The hero moment, once. */
    play() { if (heroAt < 0) heroAt = (performance.now() - start) / 1000 },
    setPointer(x, y) { pointer = { x, y } },
    setActive(on) {
      if (on === active) return
      active = on
      last = 0
      if (on && ready && !raf) raf = requestAnimationFrame(frame)
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0 }
    },
    renderOnce() { pose((performance.now() - start) / 1000, 0); renderer.render(scene, camera) },
    dispose() { active = false; if (raf) cancelAnimationFrame(raf); stage.dispose() },
  }
}

/* ----------------------------------------------------------------- reward moments */

/** How long a reward moment's 3D lasts, at most (ms). */
export const BURST_MS = 1450

/**
 * A reward moment, drawn once and gone.
 *
 *   kind 'coins'  six coins with the world's icon on them, from `from` to `to`
 *                 (points in the canvas), in arcs, landing one after another
 *   kind 'level'  coins and sparkles thrown out from `center`, and a ring of
 *                 light widening, behind the level-up card
 *   kind 'goal'   a glass badge with a gold tick pops at `center`, turns once
 *                 and settles into the goal's ring as sparkles burst
 *
 * Starts once its shaders are ready (onBegin), or not at all if that takes
 * longer than maxWait; ends by itself within BURST_MS (onDone), or sooner
 * when skip() is called.
 */
export function createBurst(canvas, { kind, from, to, center, icon = null, color = BRAND.violet, pixelRatio = 1, maxWait = 600, onBegin, onDone } = {}) {
  const created = performance.now()
  const stage = makeStage(canvas, { pixelRatio, antialias: pixelRatio < 1.5 })
  const { scene, camera, renderer, own, at } = stage
  const r = canvas.getBoundingClientRect()
  stage.resize(r.width, r.height)
  const gold = goldMaterials(own)
  const glowTex = glowTexture(own)
  const short = Math.min(r.width, r.height)

  const coins = []
  const coinCount = kind === 'coins' ? 6 : kind === 'level' ? 10 : 0
  for (let i = 0; i < coinCount; i++) {
    const m = makeCoin(own, gold, kind === 'coins' ? icon : null)
    const a = (i / Math.max(1, coinCount)) * TAU + (Math.random() - 0.5) * 0.5
    coins.push({
      m, a,
      delay: kind === 'coins' ? i * 0.07 : Math.random() * 0.08,
      size: kind === 'coins' ? 15 : 11 + Math.random() * 6,
      speed: short * (0.32 + Math.random() * 0.22),
      lift: 90 + Math.random() * 60,
      spread: (Math.random() - 0.5) * 70,
      spinA: 6 + Math.random() * 6, spinB: 3 + Math.random() * 4,
    })
    scene.add(m)
  }

  const ring = makeRing(own, '#FFD978')
  const ring2 = makeRing(own, '#FFF4D6')
  const glow = makeGlow(own, glowTex, color, 0)
  scene.add(ring, ring2, glow)
  const sparks = makeSparkles(own, kind === 'coins' ? 18 : 44, { size: kind === 'coins' ? 16 : 22, pixelRatio, color: '#FFF0C2' })
  sparks.points.visible = false
  scene.add(sparks.points)
  const vel = new Float32Array(sparks.count * 2)
  // The centre may move while the moment opens (the level-up's card pops in),
  // so a function is asked again every frame.
  const where = typeof center === 'function' ? center : () => center
  const centreNow = () => { const p = where(); return p ? at(p.x, p.y) : null }
  let c = centreNow()
  let seeded = false
  const seedSparks = (p, power) => {
    for (let i = 0; i < sparks.count; i++) {
      const a = Math.random() * TAU
      const s = power * (0.35 + Math.random() * 0.9)
      vel[i * 2] = Math.cos(a) * s
      vel[i * 2 + 1] = Math.sin(a) * s
      sparks.pos.set([p.x, p.y, 40], i * 3)
    }
    sparks.geo.attributes.position.needsUpdate = true
  }

  let badge = null
  if (kind === 'goal') {
    badge = makeBadge(own, gold, { color, mark: 'tick' })
    scene.add(badge.group)
  }

  // The clock starts once the shaders are ready, so no part of it is skipped.
  let start = 0
  let end = Infinity
  let fadeFrom = Infinity
  let raf = 0
  let done = false
  let last = 0
  let landedSparks = false
  const p0 = from ? at(from.x, from.y) : null
  const p1 = to ? at(to.x, to.y) : null

  const finish = () => {
    if (done) return
    done = true
    if (raf) cancelAnimationFrame(raf)
    stage.dispose()
    onDone?.()
  }

  const frame = (now) => {
    raf = 0
    if (done) return
    const t = (now - start) / 1000
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const fade = now < fadeFrom ? 1 : clamp01(1 - (now - fadeFrom) / Math.max(1, end - fadeFrom))
    if (center) c = centreNow() || c
    if (c && !seeded && t > (kind === 'goal' ? 0.4 : 0.12)) { seeded = true; seedSparks(c, short * 0.55); sparks.points.visible = true }

    for (const k of coins) {
      const u = (t - k.delay)
      if (kind === 'coins') {
        const v = clamp01(u / 0.85)
        const e = easeInOutCubic(v)
        const x = lerp(p0.x, p1.x, e) + k.spread * Math.sin(Math.PI * v)
        const y = lerp(p0.y, p1.y, e) + k.lift * 4 * v * (1 - v)
        k.m.visible = u > 0 && v < 1
        k.m.position.set(x, y, 40 * Math.sin(Math.PI * v))
        k.m.scale.setScalar(k.size * (v < 0.15 ? easeOutBack(v / 0.15) : lerp(1, 0.75, v)))
        k.m.rotation.set(0.5 * Math.sin(v * 5), u * k.spinB, 0.2)
        if (v >= 1 && !landedSparks) { landedSparks = true; seedSparks(p1, 160); sparks.points.visible = true }
      } else {
        // Thrown out from the centre, falling a little, turning.
        const v = Math.max(0, u)
        const dist = k.speed * (1 - Math.exp(-3.2 * v))
        const x = c.x + Math.cos(k.a) * dist
        const y = c.y + Math.sin(k.a) * dist - 120 * v * v
        k.m.visible = u > 0
        k.m.position.set(x, y, 60 + 40 * Math.sin(k.a * 3))
        k.m.scale.setScalar(k.size * Math.min(1, v * 8) * fade)
        k.m.rotation.set(v * k.spinA, v * k.spinB, 0.3)
      }
    }

    if (c) {
      const v = clamp01((t - (kind === 'goal' ? 0.42 : 0.05)) / 0.75)
      for (const [m, delay, grow] of [[ring, 0, 1], [ring2, 0.14, 1.15]]) {
        const w = clamp01(v - delay)
        m.visible = w > 0 && w < 1
        m.position.set(c.x, c.y, 0)
        m.scale.setScalar(short * 0.1 + easeOutCubic(w) * short * 0.2 * grow)
        m.material.opacity = (1 - w) ** 1.5 * fade
      }
      glow.position.set(c.x, c.y, -20)
      const g = clamp01(t / 0.18) * (1 - clamp01((t - 0.2) / 0.7))
      glow.material.opacity = g * 0.75
      glow.scale.setScalar(short * 0.55)
    }

    if (badge) {
      // Pops, turns once, then settles into the goal's ring.
      const pop = easeOutBack(clamp01(t / 0.42))
      const settle = easeInOutCubic(clamp01((t - 0.95) / 0.4))
      const size = 70 * pop * lerp(1, 0.55, settle)
      badge.group.position.set(c.x, c.y + 4 * Math.sin(t * 6) * (1 - settle), 80 * (1 - settle))
      badge.group.scale.setScalar(Math.max(0.001, size / 2.3))
      badge.group.rotation.set(0.1, TAU * easeOutCubic(clamp01((t - 0.1) / 0.8)) - 0.2 * (1 - settle), 0)
      badge.group.visible = t < 1.4
      badge.group.traverse((o) => { if (o.material && 'opacity' in o.material && o.material.transparent) o.material.opacity = Math.min(o.material.userData.base ?? (o.material.userData.base = o.material.opacity), (1 - settle * 0.8) * fade) })
    }

    if (sparks.points.visible) {
      for (let i = 0; i < sparks.count; i++) {
        sparks.pos[i * 3] += vel[i * 2] * dt
        sparks.pos[i * 3 + 1] += vel[i * 2 + 1] * dt - 30 * dt
        vel[i * 2] *= 0.95
        vel[i * 2 + 1] *= 0.95
      }
      sparks.geo.attributes.position.needsUpdate = true
      sparks.mat.uniforms.uTime.value = t
      sparks.mat.uniforms.uOpacity.value = fade
    }

    renderer.render(scene, camera)
    if (now >= end) { finish(); return }
    raf = requestAnimationFrame(frame)
  }
  warmUp(renderer, scene, camera, { wait: true }).then(() => {
    if (done) return
    // Too late to keep step with the moment it is for: not drawn at all.
    if (performance.now() - created > maxWait) { finish(); return }
    onBegin?.()
    start = performance.now()
    end = start + BURST_MS
    fadeFrom = end - 260
    last = start
    raf = requestAnimationFrame(frame)
  })

  return {
    /** A tap: end now, with a short fade (or at once, before it has begun). */
    skip() {
      if (!start) { finish(); return }
      const now = performance.now()
      if (end - now > 140) { end = now + 140; fadeFrom = now }
    },
    dispose: finish,
  }
}
