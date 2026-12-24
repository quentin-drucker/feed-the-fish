// Loads the rigged fish and turns School's intent into spine, jaw, gill and fin motion.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { wet } from './materials.js'
import { LAYER } from './pipeline.js'
import { School } from './school.js'

const base = import.meta.env.BASE_URL + 'fish/'
export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const tex = new THREE.TextureLoader()
const load = (f, srgb) => tex.loadAsync(base + f).then(t => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t })
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), side = new THREE.Vector3(), up = new THREE.Vector3()

const HUE = { fragHead: /* glsl */`uniform float uHue, uSat, uLum;
  vec3 recolor(vec3 c) { const vec3 k = vec3(.57735); float a = uHue * 6.28318, s = sin(a), o = cos(a);
    c = c * o + cross(k, c) * s + k * dot(k, c) * (1. - o); float l = dot(c, vec3(.3, .59, .11)); return max(mix(vec3(l), c, uSat), 0.) * uLum; }`, frag: 'diffuseColor.rgb = recolor(diffuseColor.rgb);' }

class Kind {
  constructor(id) { this.id = id; this.look = { uHue: { value: 0 }, uSat: { value: 1 }, uLum: { value: 1 } }; this.maps = {} }
  async load(form) {
    this.ready ??= Promise.all([gltf.loadAsync(base + this.id + '.glb'), load(this.id + '-normal.webp'), load(this.id + '-orm.webp')]).then(([g, n, o]) => {
      this.root = g.scene
      const common = { normalMap: n, roughnessMap: o, metalnessMap: o, metalness: 1, roughness: 1 }, look = { ...HUE, uniforms: this.look, key: 'fish' }
      const flow = this.id === 'betta' ? .055 : this.id === 'goldfish' || this.id === 'angelfish' ? .022 : .010
      this.body = wet(new THREE.MeshPhysicalMaterial({ ...common, clearcoat: .55, clearcoatRoughness: .22, iridescence: .28, iridescenceIOR: 1.4, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 }), { ...look, glow: .10 })
      this.fins = wet(new THREE.MeshStandardMaterial({ ...common, transparent: true, side: THREE.DoubleSide, alphaTest: .03 }), { ...look, glow: .75, flex: flow })
      this.eye = wet(new THREE.MeshPhysicalMaterial({ ...common, normalMap: null, clearcoat: 1, clearcoatRoughness: .03 }), { key: 'eye' })
      this.root.traverse(o => {
        if (!o.isMesh) return
        const g = o.geometry; for (const k in g.attributes) if (k.toLowerCase() === '_flex') { g.setAttribute('flex', g.attributes[k]); g.deleteAttribute(k) }
        o.material = this[o.material.name.split('.')[0]]
      })
    })
    await this.ready
    const map = await (this.maps[form] ??= load(`${this.id}-${form}.webp`, true))
    for (const m of [this.body, this.fins, this.eye]) { m.map = map; m.needsUpdate = true }
  }
}

export class Shoal {
  constructor(scene) { this.group = new THREE.Group(); scene.add(this.group); this.school = new School(); this.kinds = {}; this.bodies = new Map() }

  /** Match the tank to a stocking list: { species: { n, form, size, hue, sat, lum } } */
  async stock(list) {
    const ticket = this.ticket = {}
    await Promise.all(Object.entries(list).filter(([, c]) => c.n > 0).map(async ([id, c]) => {
      const k = this.kinds[id] ??= new Kind(id); await k.load(c.form)
      k.look.uHue.value = c.hue; k.look.uSat.value = c.sat; k.look.uLum.value = c.lum
    }))
    if (ticket !== this.ticket) return
    const { school } = this
    for (const [id, c] of Object.entries(list)) {
      const mine = school.fish.filter(f => f.kind === id)
      for (const f of mine.slice(c.n)) { school.fish.splice(school.fish.indexOf(f), 1); this.drop(f) }
      for (let i = mine.length; i < c.n; i++) { const f = school.add(id, c.size); f.size = c.size; this.embody(f) }
      for (const f of mine) if (f.size !== c.size) { f.k.len *= c.size / f.size; f.size = c.size }
    }
  }
  drop(f) { const b = this.bodies.get(f); if (b) { this.group.remove(b.root); b.skeletons.forEach(s => s.dispose()); this.bodies.delete(f) } }

  embody(f) {
    const root = new THREE.Group(), model = clone(this.kinds[f.kind].root), bones = {}, skeletons = new Set()
    root.add(model); model.updateMatrixWorld(true)
    model.traverse(o => {
      o.layers.set(LAYER.TANK)
      if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = o.material !== this.kinds[f.kind].eye; o.receiveShadow = true; skeletons.add(o.skeleton); o.userData.fish = f }
      if (o.isBone) {        // remember the rest pose, and how to rotate about the fish's own axes
        const w = o.getWorldQuaternion(new THREE.Quaternion()); bones[o.name] = { o, rest: o.quaternion.clone(), w, i: w.clone().invert() }
      }
    })
    this.group.add(root); const spine = Object.keys(bones).filter(b => b.startsWith('spine')).sort((a, b) => a.slice(5) - b.slice(5)).map(b => bones[b])
    this.bodies.set(f, { root, bones, spine, skeletons: [...skeletons] })
  }

  update(dt) {
    let left = Math.min(dt, .1); while (left > 1e-5) { const s = Math.min(left, 1 / 60); this.school.step(s); left -= s }
    for (const f of this.school.fish) { const b = this.bodies.get(f); if (b) pose(f, b) }
  }
}

/** Rotate a bone from rest about axes of the whole fish: x forward, y up, z right. */
function rot(b, ax, a, ax2, a2) {
  if (!b) return
  q.setFromAxisAngle(ax, a); if (ax2) q.premultiply(q2.setFromAxisAngle(ax2, a2))
  b.o.quaternion.copy(b.rest).multiply(q2.copy(b.i).multiply(q).multiply(b.w))
}

function pose(f, { root, bones: B, spine }) {
  const k = f.k, d = f.dir
  side.crossVectors(d, UP).normalize(); up.crossVectors(side, d)
  root.quaternion.setFromRotationMatrix(m4.makeBasis(d, up, side)).multiply(q.setFromAxisAngle(X, f.bank)); root.position.copy(f.pos); root.scale.setScalar(k.len)
  // a wave that travels tailward and grows: thunniform tails move mostly at the back, clownfish wag all over
  const drive = Math.min(1.9, .28 + .42 * f.drive), row = k.paddle * Math.max(0, 1 - f.drive * .32), amp = k.sway * drive * (1 - .62 * row), n = spine.length
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1); rot(spine[i], UP, amp * (.12 + 1.5 * s * s) * Math.sin(f.phase - s * 4.4) + f.bend * .115 * (1 - .35 * s))
  }
  rot(B.head, UP, -amp * .16 * Math.sin(f.phase + .9) - f.bend * .14)
  rot(B.jaw, Z, -f.jaw * .62)
  const br = .5 + .5 * Math.sin(f.breath - 1.1); rot(B.gill_L, UP, -br * .10 - f.bite * .16); rot(B.gill_R, UP, br * .10 + f.bite * .16)
  // pectorals row when it hovers, tuck in at speed, and flare to brake or turn
  const p = f.breath * .9 + f.phase * .25, tuck = Math.min(1, f.drive * .22), beat = (.20 + .50 * row) * Math.sin(p), twist = (.15 + .5 * row) * Math.cos(p)
  const flare = .22 - tuck * .55 + Math.abs(f.bend) * .18
  rot(B.pectoral_L, UP, -flare - beat, X, twist)
  rot(B.pectoral_R, UP, flare + beat * .92, X, -twist)
  const trail = .10 * Math.sin(f.phase * .5); rot(B.pelvic_L, X, .10 + trail, Z, -tuck * .25); rot(B.pelvic_R, X, -.10 - trail * .8, Z, -tuck * .25)
}
