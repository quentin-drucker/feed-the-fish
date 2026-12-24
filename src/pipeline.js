// Frame pipeline: caustics -> mirrored tank -> scene -> water volume (refraction, fog, shafts, reflections) -> glass -> bloom, focus, grade.
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { U, WAVES } from './materials.js'

export const LAYER = { MAIN: 0, TANK: 1, GLASS: 2, AIR: 3 }     // GLASS is drawn after the water; AIR marks wet things that also stand above it
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const HF = THREE.HalfFloatType

const causticMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uWave: U.uWave, uTaps: U.uTaps, uExt: U.uExt },
  vertexShader: WAVES + /* glsl */`
    uniform vec2 uExt; varying vec2 vOld, vNew;
    void main() {
      vec2 p = position.xy * uExt * 1.15; vec3 w = wave(p);
      vec3 r = refract(vec3(0., -1., 0.), normalize(vec3(-w.y, 1., -w.z)), .75);
      vOld = p; vNew = p + r.xz / -r.y * .62;
      gl_Position = vec4(vNew / uExt, 0., 1.);
    }`,
  fragmentShader: /* glsl */`
    varying vec2 vOld, vNew;
    void main() {
      float a = length(dFdx(vOld)) * length(dFdy(vOld)), b = length(dFdx(vNew)) * length(dFdy(vNew));
      gl_FragColor = vec4(vec3(min(a / max(b, 1e-9), 9.)), 1.);
    }`,
  side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
})

const volumeMat = new THREE.ShaderMaterial({
  uniforms: {
    ...U, tColor: { value: null }, tDepth: { value: null }, tIn: { value: null }, tInDepth: { value: null }, tMirror: { value: null }, tEnv: { value: null },
    uVP: { value: new THREE.Matrix4() }, uIVP: { value: new THREE.Matrix4() }, uDir: { value: new THREE.Vector3() },
    uTurbid: { value: .3 }, uScatter: { value: new THREE.Color() }, uShaft: { value: new THREE.Color() }, uFrame: { value: 0 }, uSteps: { value: 24 }, uClip: { value: new THREE.Vector2(.05, 60) },
  },
  vertexShader: VS,
  fragmentShader: WAVES + /* glsl */`
    varying vec2 vUv;
    uniform sampler2D tColor, tDepth, tIn, tInDepth, tMirror, uCaustics; uniform samplerCube tEnv;
    uniform mat4 uVP, uIVP; uniform vec3 uEye, uDir, uPl[6], uCyl, uSun, uAbsorb, uScatter, uShaft, uBox; uniform int uNP, uSteps;
    uniform float uLevel, uFloor, uTurbid, uFrame; uniform vec2 uExt, uClip;

    float viewZ(float d) { return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
    vec3 worldAt(vec2 uv, float d) { vec4 p = uIVP * vec4(vec3(uv, d) * 2. - 1., 1.); return p.xyz / p.w; }
    vec3 project(vec3 p) { vec4 q = uVP * vec4(p, 1.); return vec3(q.xy / q.w * .5 + .5, q.w); }

    // ray against the water body: planes, plus an optional vertical cylinder
    bool body(vec3 o, vec3 d, out float tE, out vec3 nE, out float tX, out vec3 nX) {
      tE = -1e9; tX = 1e9; nE = nX = vec3(0.);
      for (int i = 0; i < uNP + 2; i++) {
        vec3 n; float k;
        if (i == uNP) { n = vec3(0., 1., 0.); k = uLevel; } else if (i == uNP + 1) { n = vec3(0., -1., 0.); k = -uFloor; }
        else { n = vec3(uPl[i].x, 0., uPl[i].y); k = uPl[i].z; }
        float dn = dot(n, d), t = (k - dot(n, o)) / dn;
        if (abs(dn) < 1e-6) { if (dot(n, o) > k) return false; continue; }
        if (dn < 0.) { if (t > tE) { tE = t; nE = n; } } else if (t < tX) { tX = t; nX = n; }
      }
      if (uCyl.z > 0.) {
        vec2 c = o.xz - uCyl.xy; float a = dot(d.xz, d.xz), b = dot(c, d.xz), q = b * b - a * (dot(c, c) - uCyl.z * uCyl.z);
        if (q < 0.) return false; q = sqrt(q); float t0 = (-b - q) / a, t1 = (-b + q) / a;
        if (t0 > tE) { tE = t0; vec2 m = (c + d.xz * t0) / uCyl.z; nE = vec3(m.x, 0., m.y); }
        if (t1 < tX) { tX = t1; vec2 m = (c + d.xz * t1) / uCyl.z; nX = vec3(m.x, 0., m.y); }
      }
      return tX > max(tE, 0.);
    }
    vec3 envAt(vec3 p, vec3 r, float lod) {
      vec3 c = vec3(0., uBox.y * .5, 0.), h = vec3(uBox.x, uBox.y * .5, uBox.z), a = (h - (p - c)) / r, b = (-h - (p - c)) / r, m = max(a, b);
      return textureLod(tEnv, normalize(p + r * min(min(m.x, m.y), m.z) - vec3(0., 1.25, 0.)) * vec3(-1., 1., 1.), lod).rgb;
    }
    // the room along a ray leaving the tank: sharp where it is on screen, from the captured surroundings where it is not
    vec3 roomAt(vec3 p, vec3 r, float tE, out float z) {
      vec3 c = vec3(0., uBox.y * .5, 0.), h = vec3(uBox.x, uBox.y * .5, uBox.z), a = (h - (p - c)) / r, b = (-h - (p - c)) / r, m = max(a, b);
      vec3 q = project(p + r * min(min(m.x, m.y), m.z)); z = q.z; vec2 e = min(q.xy, 1. - q.xy); float in_ = q.z > 0. ? smoothstep(0., .06, min(e.x, e.y)) : 0.;
      if (in_ <= 0.) { z = 3.; return envAt(p, r, 1.); }
      float zz = viewZ(texture2D(tDepth, q.xy).r); if (zz < tE) return envAt(p, r, 1.); z = zz;
      return in_ < 1. ? mix(envAt(p, r, 1.), textureLod(tColor, q.xy, 0.).rgb, in_) : textureLod(tColor, q.xy, 0.).rgb;
    }
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    float fres(float c) { return .02 + .98 * pow(1. - clamp(c, 0., 1.), 5.); }

    void main() {
      float z0 = texture2D(tDepth, vUv).r; vec3 d = normalize(worldAt(vUv, 1.) - uEye); float perp = dot(d, uDir), dist = viewZ(z0) / perp;
      vec3 col = texture2D(tColor, vUv).rgb; float outZ = z0, focus = viewZ(z0);
      float tE, tX; vec3 nE, nX;
      if (body(uEye, d, tE, nE, tX, nX) && tE < dist && tE > 0.) {
        vec3 E = uEye + d * tE, n = nE; vec2 uv = vUv;
        if (nE.y > .5) { vec3 w = wave(E.xz); n = normalize(vec3(-w.y, 1., -w.z)); uv += project(E + vec3(w.y, 0., w.z) * .10).xy - project(E).xy; }
        vec3 r = refract(d, n, .75); float a, X; vec3 na, nO; body(E + r * 1e-4, r, a, na, X, nO); X = max(X, 1e-3);
        // what stands in the water was already drawn where it appears
        vec4 inside = texture2D(tIn, uv); float zi = texture2D(tInDepth, uv).r, seg = X; vec3 back = vec3(0.); float zb = 3.;
        if (inside.a < .996) {
          vec3 P = E + r * X;
          if (nO.y > .5) {                                      // total internal reflection off the surface
            vec3 w = wave(P.xz), A = uEye + d * (tE + X), m = normalize(vec3(-w.y, 1., -w.z)); vec2 o = project(A + vec3(w.y, 0., w.z) * .16).xy - project(A).xy;
            vec4 mi = texture2D(tMirror, vec2(1. - vUv.x - o.x, vUv.y + o.y)); vec3 rr = reflect(r, -m); rr.y = min(rr.y, -.02);
            back = envAt(P, rr, 1.) * .75 * (1. - mi.a) + mi.rgb; zb = (tE + X) * perp;
          } else {
            vec3 o = refract(r, -nO, 1.3333);
            if (dot(o, o) < .01) { back = envAt(P, reflect(r, -nO), 2.) * .8; zb = (tE + X) * perp; } else { back = roomAt(P, o, tE, zb); back *= 1. - fres(dot(o, nO)); }
          }
        }
        if (inside.a > .5) { outZ = zi; focus = viewZ(zi); seg = clamp(focus / perp - tE, 0., X + .3); } else focus = zb;
        // light scattered toward the eye along the path
        float jit = fract(ign(gl_FragCoord.xy) + uFrame * .618034), dt = seg / float(uSteps); vec3 glow = vec3(0.);
        for (int i = 0; i < uSteps; i++) {
          vec3 p = E + r * (float(i) + jit) * dt; float dep = max(uLevel - p.y, 0.);
          vec2 k = p.xz + uSun.xz / uSun.y * dep * .75;
          float c = textureLod(uCaustics, k / (2. * uExt) + .5, 2.6).r; c = clamp(c - .55, 0., .95) * 1.5; c *= c;
          glow += (uShaft * c + uScatter) * exp(-uAbsorb * (dep + distance(p, E))) * dt;
        }
        vec3 ext = exp(-(uAbsorb + uTurbid) * seg);
        col = inside.rgb * ext + back * (1. - inside.a) * exp(-(uAbsorb + uTurbid) * X) + glow * (uTurbid * 2.2 + .05);
        float F = fres(dot(-d, n)); if (nE.y < .5) F = min(F * 1.8, 1.);
        col = mix(col, envAt(E, reflect(d, n), 0.), F);
        // bright waterline where the surface climbs the glass
        if (nE.y < .5) { float m = (uLevel - E.y) / .004; col += envAt(E, vec3(0., 1., 0.), 2.) * .4 * exp(-m * m); }
      }
      gl_FragColor = vec4(min(col, 60.), focus); gl_FragDepth = outZ;
    }`,
  depthWrite: true, depthFunc: THREE.AlwaysDepth,
})

const focusMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, uFocus: { value: 2 }, uAperture: { value: .5 }, uTexel: { value: new THREE.Vector2() }, uTaps: { value: 36 } },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    varying vec2 vUv; uniform sampler2D tColor; uniform float uFocus, uAperture; uniform vec2 uTexel; uniform int uTaps;
    float coc(float z) { return clamp(abs(1. / uFocus - 1. / z) * uAperture, 0., 1.); }
    void main() {
      vec4 c = textureLod(tColor, vUv, 0.); float r0 = coc(c.a), R = 15.; vec3 sum = c.rgb; float w = 1.;
      for (int i = 1; i < uTaps; i++) {
        float f = sqrt(float(i) / float(uTaps)), a = float(i) * 2.39996;
        vec4 s = textureLod(tColor, vUv + vec2(cos(a), sin(a)) * f * R * uTexel, min(1.6, 2.2 * r0));
        float rs = coc(s.a); if (s.a > c.a) rs = min(rs, r0 * 1.5);       // sharp things keep clean edges
        float k = smoothstep(f - .08, f + .08, rs + .0); sum += min(s.rgb, 24.) * k; w += k;
      }
      gl_FragColor = vec4(sum / w, c.a);
    }`,
  depthTest: false, depthWrite: false,
})

const gradeMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, uExposure: { value: 1 }, uVignette: { value: .35 }, uGrain: { value: .035 }, uTime: U.uTime, uFade: { value: 1 }, uRes: { value: new THREE.Vector2() } },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    varying vec2 vUv; uniform sampler2D tColor; uniform float uExposure, uVignette, uGrain, uTime, uFade; uniform vec2 uRes;
    // AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch
    vec3 agx(vec3 v) {
      const mat3 m = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
      const mat3 k = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
      v = clamp((log2(max(m * v, 1e-10)) + 12.47393) / 16.5, 0., 1.);
      vec3 a = v * v, b = a * a; v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232;
      v = pow(max(v, 0.), vec3(1.3)); v = mix(vec3(dot(v, vec3(.2126, .7152, .0722))), v, 1.24);
      return clamp(k * v, 0., 1.);
    }
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 q = vUv - .5; vec2 ca = q * dot(q, q) * .0035;
      vec3 c = vec3(texture2D(tColor, vUv - ca).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv + ca).b) * uExposure;
      c *= 1. - uVignette * smoothstep(.12, .75, dot(q, q) * 1.9);
      c = agx(c); c += (h(gl_FragCoord.xy + fract(uTime) * 91.) - .5) * uGrain * (1. - c * .6);
      gl_FragColor = vec4(c * uFade, 1.);
    }`,
  depthTest: false, depthWrite: false,
})

export class Pipeline {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.volume = volumeMat; this.focus = focusMat; this.grade = gradeMat
    this.quad = new FullScreenQuad(volumeMat)
    this.caustics = new THREE.WebGLRenderTarget(768, 768, { type: HF, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false })
    U.uCaustics.value = this.caustics.texture
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 360, 360), causticMat); this.grid.frustumCulled = false
    this.gridScene = new THREE.Scene().add(this.grid)
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .7, 1.2)
    this.samples = 4
  }

  setSize(w, h, samples = this.samples) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h))
    if (this.w === w && this.h === h && this.samples === samples && this.main) return
    this.w = w; this.h = h; this.samples = samples
    for (const k of ['main', 'inside', 'mixed', 'mirror', 'soft']) this[k]?.dispose()
    const o = { type: HF, samples }, deep = () => new THREE.WebGLRenderTarget(w, h, { ...o, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    this.main = deep(); this.inside = deep()
    this.mixed = new THREE.WebGLRenderTarget(w, h, { ...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.mirror = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { type: HF })
    this.soft = new THREE.WebGLRenderTarget(w, h, { type: HF, depthBuffer: false })
    this.bloom.setSize(w, h)
    focusMat.uniforms.uTexel.value.set(1 / w, 1 / h)
  }

  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.quad.render(this.r) }

  render(cam) {
    const { r, scene } = this, v = volumeMat.uniforms, level = U.uLevel.value, p = cam.position
    r.setRenderTarget(this.caustics); r.setClearColor(0, 1); r.clear(); r.render(this.gridScene, this.flat)
    r.shadowMap.needsUpdate = true; U.uEye.value.copy(p)
    // the tank's contents, once per wall of water that faces the camera
    const faces = []; for (let i = 0; i < U.uNP.value; i++) { const w = U.uPl.value[i]; if (w.x * p.x + w.y * p.z > w.z) faces.push(i) }
    if (U.uCyl.value.z > 0) faces.push(6); if (p.y > level) faces.push(7)
    const draw = (target, list, mirror) => { r.setRenderTarget(target); r.setClearColor(0, 0); r.clear(); U.uMirror.value = mirror; for (const f of list) { U.uFace.value = f; r.render(scene, cam) } U.uMirror.value = 0 }
    r.autoClear = false; cam.layers.set(LAYER.TANK); draw(this.inside, faces, 0); if (p.y < level + .3) draw(this.mirror, faces.filter(f => f !== 7), 1)
    U.uFace.value = -1; cam.layers.set(LAYER.MAIN); cam.layers.enable(LAYER.AIR)
    r.setRenderTarget(this.main); r.setClearColor(0, 1); r.clear(); r.render(scene, cam)

    v.tColor.value = this.main.texture; v.tDepth.value = this.main.depthTexture; v.tIn.value = this.inside.texture; v.tInDepth.value = this.inside.depthTexture; v.tMirror.value = this.mirror.texture
    v.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); v.uIVP.value.copy(v.uVP.value).invert()
    cam.getWorldDirection(v.uDir.value); v.uClip.value.set(cam.near, cam.far); v.uFrame.value++
    this.pass(volumeMat, this.mixed)
    r.autoClear = false
    cam.layers.set(LAYER.GLASS); r.setRenderTarget(this.mixed); r.render(scene, cam); cam.layers.enableAll()

    let out = this.mixed
    if (focusMat.uniforms.uAperture.value > .001) { focusMat.uniforms.tColor.value = out.texture; this.pass(focusMat, this.soft); out = this.soft }
    if (this.bloom.strength > 0) this.bloom.render(r, null, out, 0, false)
    gradeMat.uniforms.tColor.value = out.texture; this.pass(gradeMat, null)
    r.autoClear = true
  }
}
