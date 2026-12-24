// A baked room. Daylight, lamps and tank glow are separate light layers, so each can be dimmed and tinted live.
import * as THREE from 'three'
import { U, roomMaterial } from './materials.js'
import { LAYER } from './pipeline.js'
import { gltf } from './fish.js'

export const ROOMS = {
  library: { name: 'The library', note: 'Rosewood, lamplight and dusk at the window' }, cabin: { name: 'Winter cabin', note: 'Log walls, a lit hearth, snow outside' },
  loft: { name: 'City loft', note: 'Tall windows and pale oak above the bay' }, clinic: { name: 'Waiting room', note: 'Quiet, bright, a little early for your appointment' },
}
// lamp brightness and how much of the lamps' color the walls keep
const LOOK = { library: [1.8, .70], cabin: [1.7, .46], loft: [.8, .85], clinic: [.42, .9] }
const base = import.meta.env.BASE_URL + 'rooms/', tl = new THREE.TextureLoader()
const KEYS = [[0, [.012, .022, .055]], [.16, [.05, .07, .16]], [.32, [.50, .27, .20]], [.5, [.95, .68, .42]], [.72, [1, .92, .82]], [1, [1.12, 1.12, 1.12]]]
/** Color of the daylight at `h`: 0 is midnight, .3 sunset, 1 noon. */
export function daylight(h, out = new THREE.Color()) {
  let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < h) i++
  const [a, A] = KEYS[i - 1], [b, B] = KEYS[i], t = Math.min(1, Math.max(0, (h - a) / (b - a))); return out.setRGB(...A.map((v, k) => v + (B[k] - v) * t))
}
/** Approximate color of a light by temperature in kelvin, normalized to its brightest channel. */
export function kelvin(k, out = new THREE.Color()) {
  k /= 100; const c = x => Math.min(255, Math.max(0, x)) / 255
  return out.setRGB(c(k <= 66 ? 255 : 329.7 * (k - 60) ** -.1332), c(k <= 66 ? 99.47 * Math.log(k) - 161.12 : 288.1 * (k - 60) ** -.0755), c(k >= 66 ? 255 : k <= 19 ? 0 : 138.5 * Math.log(k - 10) - 305), THREE.SRGBColorSpace)
}

export class Room {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.cache = {}
    this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.probe = new THREE.CubeCamera(.05, 60, this.cube); this.probe.position.set(0, 1.25, 0); this.probe.layers.set(LAYER.MAIN); this.probe.children.forEach(c => c.layers.set(LAYER.MAIN))
    this.pmrem = new THREE.PMREMGenerator(renderer); this.k = [new THREE.Color(), new THREE.Color(), new THREE.Color()]
  }

  async load(id) {
    this.want = id
    this.cache[id] ??= (async () => {
      const u = base + id + '/', lm = n => tl.loadAsync(u + n + '.webp').then(t => { t.flipY = false; t.anisotropy = 4; return t })
      const [g, meta, w, l, t, view] = await Promise.all([gltf.loadAsync(u + 'room.glb'), fetch(u + 'room.json').then(r => r.json()), lm('window'), lm('lamps'), lm('tank'), tl.loadAsync(u + 'view.webp')])
      view.colorSpace = THREE.SRGBColorSpace; view.wrapS = THREE.RepeatWrapping
      const layers = { uL0: { value: w }, uL1: { value: l }, uL2: { value: t }, uK0: { value: new THREE.Color() }, uK1: { value: new THREE.Color() }, uK2: { value: new THREE.Color() }, uK3: { value: LOOK[id][1] } }, lit = []
      g.scene.traverse(o => {
        if (!o.isMesh) return
        o.geometry.setAttribute('lm', o.geometry.attributes.uv1); o.geometry.deleteAttribute('uv1')
        const m = o.material; if (/^(bulb|panel)/.test(m.name)) { lit.push(m); m.userData.e = m.name.startsWith('panel') ? 2.2 : 16 }
        for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = 8
        if (m.transparent) { m.transparent = false; m.alphaTest = .4 }
        if (!m.userData.done) { m.userData.done = true; m.aoMap = null; m.lightMap = null; roomMaterial(m, layers) }
      })
      const sky = new THREE.Mesh(new THREE.SphereGeometry(28, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: view }, k: { value: new THREE.Color() }, a: { value: meta.turn * Math.PI / 180 } },
        vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec3 d; uniform sampler2D t; uniform vec3 k; uniform float a; void main() { vec3 n = normalize(d); vec2 h = vec2(n.x, -n.z); float c = cos(a), s = sin(a); h = vec2(c * h.x - s * h.y, s * h.x + c * h.y); vec2 uv = vec2(atan(h.y, -h.x) / 6.2831853 + .5, asin(n.y) / 3.14159265 + .5); gl_FragColor = vec4(textureGrad(t, uv, vec2(.0005, 0.), vec2(0., .0005)).rgb * k, 1.); }' }))
      const root = new THREE.Group(); root.add(g.scene, sky); if (meta.fire) root.add(this.fire(meta.fire))
      return { root, meta, layers, lit, sky }
    })()
    let c; try { c = await this.cache[id] } catch (e) { delete this.cache[id]; throw e }
    if (this.want !== id) return false
    this.group.clear(); this.group.add(c.root); this.now = c; U.uBox.value.set(c.meta.half[0], c.meta.half[2], c.meta.half[1]); this.hasFire = !!c.meta.fire
    return true
  }

  fire([x, y, z]) {
    const g = new THREE.Group(); g.position.set(x, z, -y)
    const m = this.flame = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, k: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 v; varying float o; void main() { v = uv; o = modelMatrix[3].x * 9. + modelMatrix[0].x * 4.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 v; varying float o; uniform float uTime, k; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { vec2 p = v; float t = uTime * 1.5 + o; p.x += (n(vec2(p.x * 3. + o, p.y * 3. - t * 1.4)) - .5) * .42 * p.y; float f = n(vec2(p.x * 7. + o, p.y * 3.4 - t * 2.)) * .6 + n(vec2(p.x * 15., p.y * 7. - t * 3.3)) * .4;
          float e = 1. - pow(abs(p.x - .5) * 2.1, 1.7); float a = smoothstep(.0, .55, e * (1.15 - p.y * 1.25) + f * .62 - .55) * smoothstep(0., .07, p.y) * smoothstep(1., .7, p.y); vec3 c = mix(vec3(1., .16, .02), vec3(1., .62, .20), smoothstep(.2, 1., a * (1.25 - p.y))); gl_FragColor = vec4(c * a * 5. * k, a); }` })
    for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(.62 - i * .08, .60 - i * .06), m); q.position.set((i - 1) * .10, .24, (i - 1) * .06); q.rotation.y = (i - 1) * .5; g.add(q) }
    return g
  }

  /** hour: 0-1, lamps and glow: brightness, warmth: kelvin, glowColor: the tank light's color */
  light({ hour, lamps, warmth }, glow, glowColor) {
    const n = this.now; if (!n) return; const { range } = n.meta
    this.k[0].copy(daylight(hour)).multiplyScalar(range.window); this.k[1].copy(kelvin(warmth)).multiply(kelvin(3100).clone().set(1 / kelvin(3100).r, 1 / kelvin(3100).g, 1 / kelvin(3100).b)).multiplyScalar(range.lamps * lamps * LOOK[this.want][0]); this.k[2].copy(glowColor).multiplyScalar(range.tank * glow)
    n.lit.forEach(m => { m.emissiveIntensity = m.userData.e * lamps; m.emissive.copy(kelvin(warmth)) }); daylight(hour, n.sky.material.uniforms.k.value).multiplyScalar(1.5)
    this.lamps = lamps; if (this.flame) this.flame.uniforms.k.value = Math.min(1.4, lamps); this.apply(1)
  }
  apply(f) { const l = this.now.layers; l.uK0.value.copy(this.k[0]); l.uK1.value.copy(this.k[1]).multiplyScalar(f); l.uK2.value.copy(this.k[2]) }
  update(t) { if (this.now && this.hasFire) this.apply(1 + .05 * Math.sin(t * 9.1) * Math.sin(t * 3.7) + .04 * Math.sin(t * 17.3 + Math.sin(t * 5))) }

  /** Re-photograph the room for reflections. */
  capture(hide) {
    const was = hide.map(o => o.visible); hide.forEach(o => { o.visible = false }); const env = this.scene.environment; this.scene.environment = null
    this.probe.update(this.r, this.scene); hide.forEach((o, i) => { o.visible = was[i] }); this.env?.dispose(); this.env = this.pmrem.fromCubemap(this.cube.texture); this.scene.environment = this.env.texture; env?.dispose?.(); this.r.setRenderTarget(null)
  }
}
