// The aquarium itself: footprint shapes, glass, trim, stand and lamp.
import * as THREE from 'three'
import { U, dry } from './materials.js'
import { LAYER } from './pipeline.js'

export const SHAPES = ['panorama', 'cube', 'bow', 'cylinder', 'hexagon']
export const STAND = .80, GLASS = .012
/** Shapes sized by length alone: how much of it they use, and the most they grow to. */
export const COMPACT = { cube: [.55, .9], cylinder: [.36, .62], hexagon: [.40, .68] }

/** Outline (counter-clockwise from above, x/z) and the convex body used for physics and optics. */
export function footprint({ shape, length: L, depth: D }) {
  let pts, planes = [], cyl = null; const [part, most] = COMPACT[shape] || [1, L], size = Math.min(L * part, most)
  const poly = p => p.map(([x, z], i) => { const [X, Z] = p[(i + 1) % p.length], l = Math.hypot(X - x, Z - z); const n = [-(Z - z) / l, (X - x) / l]; return [...n, n[0] * x + n[1] * z] })
  if (shape === 'cylinder') {
    const r = size; cyl = [0, 0, r]
    pts = Array.from({ length: 96 }, (_, i) => { const a = -i / 96 * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] })
  } else if (shape === 'hexagon') {
    const r = size; pts = Array.from({ length: 6 }, (_, i) => { const a = -(i + .5) / 6 * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] }); planes = poly(pts)
  } else {
    const l = size, w = (shape === 'cube' ? l : D) / 2, h = l / 2
    const rect = [[-h, w], [h, w], [h, -w], [-h, -w]]
    planes = poly(rect); pts = rect
    if (shape === 'bow') {                          // front pane is an arc bulging by a fifth of the depth
      const s = D * .30, r = (h * h + s * s) / (2 * s), cz = w + s - r, a0 = Math.asin(h / r)
      cyl = [0, cz, r]; planes = planes.filter(p => p[1] < .5)
      pts = [...Array.from({ length: 33 }, (_, i) => { const a = a0 * (i / 16 - 1); return [Math.sin(a) * r, cz + Math.cos(a) * r] }), [h, -w], [-h, -w]]
    }
  }
  const ex = Math.max(...pts.map(p => Math.abs(p[0]))), ez = Math.max(...pts.map(p => Math.abs(p[1])))
  /** Distance to the nearest wall (positive inside) and, in `n`, the direction pointing inward. */
  const inside = (x, z, n) => {
    let g = Infinity, a = 0, b = 0
    for (const p of planes) { const d = p[2] - p[0] * x - p[1] * z; if (d < g) { g = d; a = -p[0]; b = -p[1] } }
    if (cyl) { const X = x - cyl[0], Z = z - cyl[1], l = Math.hypot(X, Z) || 1e-6, d = cyl[2] - l; if (d < g) { g = d; a = -X / l; b = -Z / l } }
    if (n) { n.x = a; n.z = b }
    return g
  }
  return { pts, planes, cyl, ex, ez, inside }
}

/** Closed wall that follows an outline; `out` grows it, `w` is its thickness. */
function ring(pts, out, w, y0, y1) {
  const off = d => pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]
    const n1 = nrm(a, p), n2 = nrm(p, b), k = 1 + n1[0] * n2[0] + n1[1] * n2[1]
    return [p[0] + (n1[0] + n2[0]) / k * d, p[1] + (n1[1] + n2[1]) / k * d]
  })
  const O = off(out), I = off(out - w), v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d)
  O.forEach((p, i) => {
    const j = (i + 1) % O.length, q = O[j], s = I[i], t = I[j]
    quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]])
    quad([t[0], y0, t[1]], [s[0], y0, s[1]], [s[0], y1, s[1]], [t[0], y1, t[1]])
    quad([p[0], y1, p[1]], [q[0], y1, q[1]], [t[0], y1, t[1]], [s[0], y1, s[1]])
    quad([q[0], y0, q[1]], [p[0], y0, p[1]], [s[0], y0, s[1]], [t[0], y0, t[1]])
  })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  const uv = []; for (let i = 0; i < v.length; i += 3) uv.push((Math.abs(v[i]) > Math.abs(v[i + 2]) ? v[i + 2] : v[i]) * 1.1 + v[i + 2] * .3, v[i + 1] * 1.1)
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g
}
const nrm = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [-z / l, x / l] }

export const FRAMES = { rimless: null, black: [0x0b0c0d, .5, .2], brass: [0xa67c3d, .28, 1], steel: [0xaab0b4, .3, 1], white: [0xe4e4df, .45, 0], copper: [0xa8583a, .3, 1] }
export const STANDS = {
  walnut: { tex: 'rosewood_veneer1', color: 0x9a8272, rough: .6 }, oak: { tex: 'oak_wood_planks', color: 0xffeedd, rough: .8 }, concrete: { tex: 'brushed_concrete', color: 0xc8c8c6, rough: 1 },
  ebony: { color: 0x0e0f11, rough: .35 }, chalk: { color: 0xdcdbd4, rough: .5 }, forest: { color: 0x1c3329, rough: .45 }, oxblood: { color: 0x431316, rough: .4 },
}

const loader = new THREE.TextureLoader(), texCache = {}
export function ground(name, kind, repeat = 1) {
  const key = name + kind
  if (!texCache[key]) {
    const t = texCache[key] = loader.load(`${import.meta.env.BASE_URL}ground/${name}_${kind}.webp`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace
  }
  return texCache[key]
}

export class Tank {
  constructor(scene) { this.group = new THREE.Group(); scene.add(this.group); this.lampGlow = new THREE.MeshBasicMaterial({ color: 0xffffff }) }

  build(cfg, volume) {
    for (const o of this.group.children) o.geometry?.dispose()
    this.group.clear()
    const f = this.foot = footprint(cfg), H = cfg.height, y0 = STAND + .02, level = y0 + H * .925, pts = f.pts
    this.y0 = y0; this.level = level; this.H = H
    U.uLevel.value = level; U.uFloor.value = y0; U.uExt.value.set(f.ex + .12, f.ez + .12)
    const v = volume.uniforms; v.uNP.value = f.planes.length
    f.planes.forEach((p, i) => v.uPl.value[i].set(...p)); v.uCyl.value.set(...(f.cyl || [0, 0, 0]))

    const add = (geo, mat, layer = LAYER.MAIN) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); this.group.add(m); return m }
    // panes above the water, and the green light-guiding edges of cut glass
    const pane = dry(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, metalness: 0, transparent: true, opacity: .06, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 }))
    pane.premultipliedAlpha = false
    add(ring(pts, GLASS, GLASS, level, y0 + H), pane, LAYER.GLASS)
    const edge = dry(new THREE.MeshStandardMaterial({ color: 0x6fa898, roughness: .12, transparent: true, opacity: .5, emissive: 0x1d5a48, emissiveIntensity: .22 }))
    add(ring(pts, GLASS, GLASS, y0 + H - .0015, y0 + H + .0015), edge, LAYER.GLASS)
    add(ring(pts, GLASS, GLASS, y0 - .006, y0), edge, LAYER.GLASS)
    if (pts.length <= 6 || cfg.shape === 'bow') {
      const seam = dry(new THREE.MeshStandardMaterial({ color: 0x5f9080, roughness: .2, transparent: true, opacity: .26, emissive: 0x1d5a48, emissiveIntensity: .12, depthWrite: false }))
      const corners = cfg.shape === 'bow' ? [pts[0], pts[32], pts[33], pts[34]] : pts
      for (const [x, z] of corners) {
        const l = Math.hypot(x, z), m = add(new THREE.BoxGeometry(GLASS, H, GLASS), seam, LAYER.GLASS)
        m.position.set(x + x / l * .006, y0 + H / 2, z + z / l * .006); if (cfg.shape === 'hexagon') m.rotation.y = -Math.atan2(z, x)
      }
    }
    const fr = FRAMES[cfg.frame]
    if (fr) {
      const m = dry(new THREE.MeshStandardMaterial({ color: fr[0], roughness: fr[1], metalness: fr[2] }))
      add(ring(pts, GLASS + .006, .024, y0 + H - .024, y0 + H + .006), m); add(ring(pts, GLASS + .006, .012, y0 - .012, y0 + .022), m)
    }
    // stand
    const s = STANDS[cfg.stand], mat = new THREE.MeshStandardMaterial({ color: s.color, roughness: s.rough })
    if (s.tex) { mat.map = ground(s.tex, 'diff'); mat.normalMap = ground(s.tex, 'nor'); mat.roughnessMap = ground(s.tex, 'arm') }
    dry(mat)
    const cap = (y, out, th) => {
      const sh = new THREE.Shape(pts.map(([x, z]) => { const l = Math.hypot(x, z); return new THREE.Vector2(x + x / l * out, -(z + z / l * out)) }))
      const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 2, curveSegments: 4 }); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g
    }
    add(cap(STAND - .03, .03, .034), mat); add(cap(.075, .008, STAND - .115), mat)
    add(cap(0, -.035, .08), dry(new THREE.MeshStandardMaterial({ color: 0x080808, roughness: .7 })))
    if (['panorama', 'bow', 'cube'].includes(cfg.shape)) {    // cupboard doors: shadow gaps and pulls
      const gap = dry(new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 })), pull = dry(new THREE.MeshStandardMaterial({ color: fr && fr[2] ? fr[0] : 0x8d8f90, roughness: .3, metalness: 1 }))
      const n = Math.max(2, Math.round(f.ex * 2 / .5)), w = f.ex * 2
      for (const side of cfg.shape === 'bow' ? [-1] : [1, -1]) {
        const z = side * ((cfg.shape === 'cube' ? f.ex : cfg.depth / 2) + .0125)
        for (let i = 1; i < n; i++) { const m = add(new THREE.BoxGeometry(.003, STAND - .13, .002), gap); m.position.set(-w / 2 + w * i / n, (STAND + .04) / 2, z) }
        for (let i = 0; i < n; i++) {
          const m = add(new THREE.CapsuleGeometry(.004, .09, 4, 10), pull); m.position.set(-w / 2 + w * (i + (i % 2 ? .08 : .92)) / n, STAND - .17, z + side * .018)
        }
      }
    }
    // lamp: a slim bar on two arms, low over the water
    if (cfg.lamp !== 'none') {
      const metal = dry(new THREE.MeshStandardMaterial({ color: fr ? fr[0] : 0x1a1c1e, roughness: .35, metalness: .85 })), y = y0 + H + .17
      const round = cfg.shape === 'cylinder' || cfg.shape === 'hexagon' || cfg.shape === 'cube'
      if (round) {
        add(new THREE.CylinderGeometry(f.ex * .62, f.ex * .62, .018, 64), metal).position.y = y
        add(new THREE.CylinderGeometry(f.ex * .57, f.ex * .57, .004, 64), this.lampGlow).position.y = y - .010
        const c = add(new THREE.CylinderGeometry(.0022, .0022, 4, 8), metal); c.position.y = y + 2
      } else {
        const w = f.ex * 1.72; add(new THREE.BoxGeometry(w, .016, .11), metal).position.y = y
        add(new THREE.BoxGeometry(w * .97, .004, .085), this.lampGlow).position.y = y - .009
        for (const x of [-1, 1]) { const c = add(new THREE.CylinderGeometry(.0018, .0018, 4, 8), metal); c.position.set(x * w * .42, y + 2, 0) }
      }
    }
    // soft contact shadow on the floor, by distance to the outline
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(f.ex * 2 + 1.4, f.ez * 2 + 1.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      defines: { N: pts.length }, uniforms: { o: { value: pts.map(p => new THREE.Vector2(...p)) } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform vec2 o[N]; void main(){ float d = 1e3; bool within = true;
        for (int i = 0; i < N; i++) { vec2 a = o[i], e = o[(i + 1) % N] - a, w = p - a; d = min(d, length(w - e * clamp(dot(w, e) / dot(e, e), 0., 1.))); if (e.x * w.y - e.y * w.x > 0.) within = false; }
        if (within) d = 0.; float a = .78 * exp(-max(d, 0.) * 13.) + .32 * exp(-max(d, 0.) * 3.6); gl_FragColor = vec4(0., 0., 0., a * smoothstep(.7, .4, d)); }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })); sh.position.y = .017; sh.renderOrder = -1; this.group.add(sh)
  }
}
