// Bubbles, drifting specks and fish food.
import * as THREE from 'three'
import { U, wet, WARP, CLIP } from './materials.js'
import { LAYER } from './pipeline.js'

const LIT = 'uniform sampler2D uCaustics; uniform float uLevel, uTime; uniform vec2 uExt; uniform vec3 uSun, uAbsorb, uAmbTop, uKey;' + CLIP

export class Particles {
  constructor(scene) { this.group = new THREE.Group(); scene.add(this.group); this.food = []; this.crumbs = []; this.key = { value: new THREE.Color(1, 1, 1) }; this.makeFood() }
  clear(o) { if (o) { this.group.remove(o); o.geometry.dispose(); o.material.dispose() } }

  /** Columns rise from spots on the sand; each bubble's whole life is a function of time, so nothing is simulated. */
  bubbles(spots, { rate, size }, floor, level) {
    this.clear(this.air); this.air = null; this.spots = spots; if (!spots.length) return
    const per = Math.round(26 + 110 * rate), N = per * spots.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    const a = new Float32Array(N * 4), b = new Float32Array(N * 4)
    for (let i = 0; i < N; i++) { const s = spots[i % spots.length]; a.set([s.x + (Math.random() - .5) * .012, floor(s.x, s.z) + .004, s.z + (Math.random() - .5) * .012, Math.random()], i * 4); b.set([(.0011 + .0032 * Math.random() ** 2.4) * size, Math.random() * 6.28, .8 + .5 * Math.random(), Math.random()], i * 4) }
    g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = N
    this.air = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uKey: this.key }, transparent: true, depthWrite: false,
      vertexShader: 'uniform float uTime, uLevel;' + WARP + `attribute vec4 a, b; varying vec2 q; varying vec3 vW; varying float vA;
        void main() { float rise = uLevel - a.y, v = (.17 + 13. * b.x) * b.z, t = fract(a.w + uTime * v / rise), h = t * rise; q = position.xy;
          float grow = b.x * (1. + .35 * t), wob = min(h * 5., 1.); vec3 p = a.xyz + vec3(0., h, 0.);
          p.x += wob * (.006 * sin(h * 46. + b.y) + .016 * sin(h * 9. + uTime * .6 + b.y) * t + .045 * (b.w - .5) * t); p.z += wob * (.006 * cos(h * 41. + b.y * 2.) + .016 * cos(h * 8. + uTime * .5) * t + .045 * (fract(b.w * 7.3) - .5) * t);
          vW = p; vA = smoothstep(0., .02, t) * smoothstep(1., .992, t); float sq = 1. + .16 * sin(uTime * 13. + b.y * 5.) * step(.002, b.x);
          seen(p, uLevel); vec4 e = viewMatrix * vec4(vApp, 1.); e.xy += position.xy * grow * vec2(sq, 1. / sq); gl_Position = projectionMatrix * e; if (uMirror > .5) gl_Position.x *= -1.; }`,
      fragmentShader: LIT + `varying vec2 q; varying vec3 vW; varying float vA;
        void main() { clipWet(vW, uLevel); float r = length(q); if (r > 1.) discard; float z = sqrt(1. - r * r), rim = pow(1. - z, 2.2); vec3 n = normalize(q.x * vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + q.y * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) + z * vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
          vec3 l = uKey * exp(-uAbsorb * (uLevel - vW.y)); float top = smoothstep(.35, .95, n.y), hot = pow(max(dot(n, normalize(vec3(.1, 1., .1) + vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))), 0.), 60.), low = pow(max(-n.y, 0.), 3.);
          vec3 c = l * (.10 + .55 * top * rim + 2.6 * hot + .22 * low) + uAmbTop * (.5 + rim); gl_FragColor = vec4(c, vA * clamp(.10 + .85 * rim + hot + .35 * top * (1. - z), 0., 1.) * smoothstep(1., .93, r)); }`,
    }))
    this.air.frustumCulled = false; this.air.layers.set(LAYER.TANK); this.air.renderOrder = 5; this.group.add(this.air)
  }

  motes(amount, foot, floor, level) {
    this.clear(this.dust); this.dust = null; const N = Math.round(1500 * amount); if (!N) return
    const g = new THREE.BufferGeometry(), p = [], s = []
    while (p.length < N * 3) { const x = (Math.random() * 2 - 1) * foot.ex, z = (Math.random() * 2 - 1) * foot.ez; if (foot.inside(x, z) < .03) continue; const y = floor(x, z); p.push(x, y + Math.random() * (level - y - .01), z); s.push(Math.random()) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1))
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uKey: this.key, uPx: { value: 1000 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'uniform float uTime, uLevel, uPx;' + WARP + `attribute float s; varying vec3 vW; varying float vS; void main() { vec3 p = position; float t = uTime * (.05 + .05 * s); p += .022 * vec3(sin(t * 2.1 + s * 40.), sin(t * 1.3 + s * 71.), cos(t * 1.7 + s * 23.)); vW = p; vS = s; gl_Position = seen(p, uLevel); gl_PointSize = clamp(uPx * (.0006 + .0011 * s * s) / gl_Position.w, 1., 7.); }`,
      fragmentShader: LIT + `varying vec3 vW; varying float vS; void main() { clipWet(vW, uLevel); float r = length(gl_PointCoord - .5) * 2.; float d = uLevel - vW.y; float c = textureLod(uCaustics, (vW.xz + uSun.xz / uSun.y * d * .75) / (2. * uExt) + .5, 2.).r; vec3 l = uKey * exp(-uAbsorb * d) * (.15 + .85 * c * c) + uAmbTop; gl_FragColor = vec4(l * .20 * smoothstep(1., 0., r), 1.); }` }))
    this.dust.frustumCulled = false; this.dust.layers.set(LAYER.TANK); this.dust.renderOrder = 4; this.group.add(this.dust)
  }

  makeFood() {
    const g = new THREE.CircleGeometry(1, 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = i ? .7 + .5 * ((i * 37 % 11) / 11) : 1; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, .18 * Math.sin(i * 2.3)) } g.computeVertexNormals()
    this.flakes = new THREE.InstancedMesh(g, wet(new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide }), { key: 'food', glow: .5 }), 400)
    this.flakes.count = 0; this.flakes.frustumCulled = false; this.flakes.castShadow = true; this.flakes.layers.set(LAYER.TANK); this.flakes.layers.enable(LAYER.AIR); this.group.add(this.flakes); this.o = new THREE.Object3D(); this.c = new THREE.Color()
  }
  /** A pinch of flakes at the surface around (x, z). */
  pinch(x, z, foot, level, n = 9) {
    for (let i = 0; i < n && this.food.length < 220; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * .055, nn = {}; let X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; const d = foot.inside(X, Z, nn); if (d < .03) { X += nn.x * (.03 - d); Z += nn.z * (.03 - d) }
      this.food.push({ pos: new THREE.Vector3(X, level + .10 + Math.random() * .12, Z), v: new THREE.Vector3(), age: 0, floating: true, soak: .6 + Math.random() * 3.2, sink: .016 + Math.random() * .022, r: .0022 + Math.random() * .0026, spin: Math.random() * 6, hue: [0xc8502a, 0xb9822c, 0x7e8a34, 0xa8361f, 0xcfa35a][Math.floor(Math.random() * 5)], wet: false })
    }
  }
  crumble(p) { for (let i = 0; i < 5; i++) this.crumbs.push({ pos: p.clone(), v: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(.05), r: .0007 + Math.random() * .0006, life: 1.4, hue: 0xb07a3c }) }

  update(dt, foot, floor, level, splash) {
    const t = U.uTime.value, nn = {}
    for (const f of this.food) {
      f.age += dt
      if (!f.wet) { f.v.y -= 2.2 * dt; f.pos.y += f.v.y * dt; if (f.pos.y <= level) { f.wet = true; f.pos.y = level - .002; if (Math.random() < .3) splash(f.pos.x, f.pos.z, .5) } else f.age = 0 }
      else if (f.soak > 0) { f.soak -= dt; f.pos.x += .010 * Math.sin(t * .8 + f.spin) * dt; f.pos.z += .010 * Math.cos(t * .7 + f.spin * 2) * dt }
      else { f.floating = false; const y = floor(f.pos.x, f.pos.z) + .002; if (f.pos.y > y) { f.pos.y -= f.sink * dt; f.pos.x += .012 * Math.sin(t * 1.7 + f.spin * 3) * dt; f.pos.z += .012 * Math.cos(t * 1.5 + f.spin * 5) * dt } else f.rest = (f.rest || 0) + dt }
      const d = foot.inside(f.pos.x, f.pos.z, nn); if (d < .012) { f.pos.x += nn.x * (.012 - d); f.pos.z += nn.z * (.012 - d) }
      if (f.rest > 14) f.gone = true
    }
    if (this.food.some(f => f.gone)) this.food = this.food.filter(f => !f.gone)
    for (const c of this.crumbs) { c.life -= dt; c.v.multiplyScalar(1 - 3 * dt); c.pos.addScaledVector(c.v, dt); c.pos.y -= .008 * dt }
    this.crumbs = this.crumbs.filter(c => c.life > 0)
    let i = 0; const { o, c } = this
    for (const f of this.food) { o.position.copy(f.pos); o.rotation.set(f.floating && f.wet ? 1.57 : f.spin + t * 1.3, f.spin * 3, t * .6 + f.spin); o.scale.setScalar(f.r); o.updateMatrix(); this.flakes.setMatrixAt(i, o.matrix); this.flakes.setColorAt(i++, c.set(f.hue)) }
    for (const f of this.crumbs) { if (i >= 400) break; o.position.copy(f.pos); o.rotation.set(t, f.life * 5, 0); o.scale.setScalar(f.r * Math.min(1, f.life * 2)); o.updateMatrix(); this.flakes.setMatrixAt(i, o.matrix); this.flakes.setColorAt(i++, c.set(f.hue)) }
    this.flakes.count = i; if (i) { this.flakes.instanceMatrix.needsUpdate = true; this.flakes.instanceColor.needsUpdate = true }
  }
}
