// Material patches. Three worlds share one scene: the baked room, dry things near it, and everything under water.
import * as THREE from 'three'

export const U = {
  uTime: { value: 0 },
  uLevel: { value: 1.4 },                          // height of the water surface
  uFloor: { value: .82 },                          // inside bottom of the tank
  uExt: { value: new THREE.Vector2(.9, .5) },      // half size of the area the caustic map covers
  uCaustics: { value: null },
  uCausticGain: { value: 1 },
  uSun: { value: new THREE.Vector3(.12, 1, .08).normalize() },
  uAbsorb: { value: new THREE.Vector3(.5, .12, .08) },
  uAmbTop: { value: new THREE.Color() },
  uAmbBottom: { value: new THREE.Color() },
  uWave: { value: 1 },
  uTaps: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0)) },  // x, z, start time, strength
  uPl: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uNP: { value: 4 }, uCyl: { value: new THREE.Vector3() },  // glass walls: normal x, z, distance; optional cylinder x, z, radius
  uEye: { value: new THREE.Vector3() }, uFace: { value: -1 }, uMirror: { value: 0 },
  uBox: { value: new THREE.Vector3(4, 3.1, 3.6) }, // room half width, height, half depth (for parallax-correct reflections)
}

export const WAVES = /* glsl */`
uniform float uTime, uWave; uniform vec4 uTaps[8];
// height and slope of the water surface at p
vec3 wave(vec2 p) {
  vec3 s = vec3(0.); float k = 13.;
  for (int i = 0; i < 11; i++) {
    float a = float(i) * 2.399 + .7; vec2 d = vec2(cos(a), sin(a));
    float w = sqrt(9.8 * k) * .32, amp = .0105 / pow(k, 1.12), ph = dot(d, p) * k - w * uTime + float(i) * 1.7;
    ph += .55 * sin(dot(vec2(-d.y, d.x), p) * k * .37 + uTime * .5 + float(i));
    s += amp * vec3(sin(ph), d * k * cos(ph)); k *= 1.27;
  }
  s *= uWave;
  for (int i = 0; i < 8; i++) {
    float t = uTime - uTaps[i].z; if (t < 0. || t > 4.) continue;
    vec2 q = p - uTaps[i].xy; float r = length(q) + 1e-4, f = .34 * t;
    float e = exp(-pow((r - f) / .045, 2.) - t * 1.4) * uTaps[i].w * .0016, ph = (r - f) * 150.;
    s += e * vec3(sin(ph), q / r * 150. * cos(ph));
  }
  return s;
}
`

// Refraction done on geometry: every vertex moves to where it appears through one face of the water, so edges stay crisp.
// uFace: wall index, 6 = cylinder, 7 = the surface from above, -1 = parts standing in the air, drawn as they are.
const FACES = /* glsl */`
uniform vec3 uPl[6], uCyl, uEye; uniform int uNP, uFace; uniform float uFloor, uMirror;
float cylHit(vec3 o, vec3 d) { vec2 c = o.xz - uCyl.xy; float a = dot(d.xz, d.xz) + 1e-9, b = dot(c, d.xz); return (-b - sqrt(max(b * b - a * (dot(c, c) - uCyl.z * uCyl.z), 0.))) / a; }`
export const WARP = FACES + /* glsl */`
varying vec3 vApp;
// where a ray from C must cross the flat interface n·x = k to end up at p (Snell, solved by Newton steps)
vec3 crossing(vec3 C, vec3 p, vec3 n, float k) {
  float a = max(dot(n, C) - k, 2e-3), b = max(k - dot(n, p), 1e-4); vec3 c0 = C - n * a, m = p + n * b - c0; float L = length(m) + 1e-6, x = L * a / (a + b * .72);
  for (int i = 0; i < 5; i++) { float y = L - x, A = sqrt(x * x + a * a), B = sqrt(y * y + b * b); x = clamp(x - (x / A - 1.3333 * y / B) / (a * a / (A * A * A) + 1.3333 * b * b / (B * B * B)), 0., L); }
  return c0 + m / L * x;
}
vec4 seen(vec3 p, float lv) {
  if (uMirror > .5) p.y = 2. * lv - p.y;
  vec3 V = p, C = uEye, E;
  if (uFace == 6) {                      // curved glass: refine a tangent plane until it touches the crossing point
    vec2 u = normalize((C.xz + p.xz) * .5 - uCyl.xy);
    for (int i = 0; i < 7; i++) { vec3 n = vec3(u.x, 0., u.y); E = crossing(C, p, n, dot(u, uCyl.xy) + uCyl.z); u = normalize(mix(u, normalize(E.xz - uCyl.xy), .8)); }
    E.xz = uCyl.xy + u * uCyl.z;
  } else if (uFace >= 0) E = uFace == 7 ? crossing(C, p, vec3(0., 1., 0.), lv) : crossing(C, p, vec3(uPl[uFace].x, 0., uPl[uFace].y), uPl[uFace].z);
  if (uFace >= 0) V = C + normalize(E - C) * (distance(E, C) + distance(p, E));
  vApp = V; vec4 q = projectionMatrix * viewMatrix * vec4(V, 1.); if (uMirror > .5) q.x = -q.x; return q;
}
`
/** Drop fragments that belong to another face, or that poke through the glass. */
export const CLIP = FACES + /* glsl */`
varying vec3 vApp;
void clipWet(vec3 p, float lv) {
  if (uFace < 0) { if (p.y < lv) discard; return; }
  if (p.y > lv + .004 || p.y < uFloor - .002 || (uCyl.z > 0. && distance(p.xz, uCyl.xy) > uCyl.z)) discard;
  for (int i = 0; i < uNP; i++) if (dot(uPl[i].xy, p.xz) > uPl[i].z) discard;
  vec3 d = normalize(vApp - uEye), E;
  if (uFace == 6) E = uEye + d * cylHit(uEye, d);
  else { vec3 n = uFace == 7 ? vec3(0., 1., 0.) : vec3(uPl[uFace].x, 0., uPl[uFace].y); float k = uFace == 7 ? lv : uPl[uFace].z; E = uEye + d * (k - dot(n, uEye)) / dot(n, d); }
  for (int i = 0; i < uNP; i++) if (i != uFace && dot(uPl[i].xy, E.xz) > uPl[i].z + 1e-4) discard;
  if (uCyl.z > 0. && uFace != 6 && distance(E.xz, uCyl.xy) > uCyl.z + 1e-4) discard;
  if (uFace != 7 && E.y > lv) discard;
}
`

const LIGHT = /* glsl */`
uniform sampler2D uCaustics; uniform float uLevel, uCausticGain; uniform vec2 uExt; uniform vec3 uSun, uAbsorb, uAmbTop, uAmbBottom;
vec3 waterLight(vec3 p) {
  float d = max(uLevel - p.y, 0.);
  vec2 q = p.xz + uSun.xz / uSun.y * d * .75;
  float c = textureLod(uCaustics, q / (2. * uExt) + .5, mix(4.5, .4, smoothstep(.0, .3, d))).r; c = min(c, mix(1.35, 4., smoothstep(.02, .3, d)));
  return mix(1., c, uCausticGain) * exp(-uAbsorb * d);
}
`

const VARY = 'varying vec3 vWP;\n'
const worldPos = /* glsl */`
#include <project_vertex>
{ vec4 w = vec4(transformed, 1.);
#ifdef USE_INSTANCING
  w = instanceMatrix * w;
#endif
  vWP = (modelMatrix * w).xyz; }`

const noLights = THREE.ShaderChunk.lights_fragment_begin.replaceAll(/NUM_(SUN|DIR|POINT|SPOT|RECT_AREA|HEMI)_LIGHTS/g, '0')
const oneLight = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= waterLight(vWP);')

// bend reflections so they line up with the walls instead of sitting at infinity
const BOX = /* glsl */`
uniform vec3 uBox;
vec3 boxed(vec3 p, vec3 r) {
  vec3 c = vec3(0., uBox.y * .5, 0.), h = vec3(uBox.x, uBox.y * .5, uBox.z);
  vec3 a = (h - (p - c)) / r, b = (-h - (p - c)) / r, m = max(a, b);
  return p + r * max(min(min(m.x, m.y), m.z), .01) - vec3(0., 1.25, 0.);
}
`
const boxedEnv = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
  'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
  'reflectVec = normalize( boxed( vWP, transformDirectionByInverseViewMatrix( reflectVec, viewMatrix ) ) );')

function patch(mat, key, fn) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, U); fn(s) }
  mat.customProgramCacheKey = () => key
  return mat
}

/** Baked room surface. `layers` holds three light-layer maps and their live colors. */
export function roomMaterial(mat, layers) {
  return patch(mat, 'room' + (mat.map ? 1 : 0), s => {
    Object.assign(s.uniforms, layers)
    s.vertexShader = 'varying vec2 vLM;\n' + VARY + s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lm;')
      .replace('#include <project_vertex>', worldPos + '\nvLM = lm;')
    s.fragmentShader = VARY + 'varying vec2 vLM; uniform sampler2D uL0, uL1, uL2; uniform vec3 uK0, uK1, uK2; uniform float uK3;\n' + BOX + s.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', boxedEnv)
      .replace('#include <lights_fragment_begin>', noLights)
      .replace('#include <lights_fragment_maps>', /* glsl */`
        material.diffuseContribution = mix(vec3(dot(material.diffuseContribution, vec3(.3, .55, .15))), material.diffuseContribution, uK3);
        vec3 baked = pow(texture2D(uL0, vLM).rgb, vec3(2.4)) * uK0 + pow(texture2D(uL1, vLM).rgb, vec3(2.4)) * uK1 + pow(texture2D(uL2, vLM).rgb, vec3(2.4)) * uK2;
        baked = mix(vec3(dot(baked, vec3(.3, .55, .15))), baked, uK3); irradiance += baked * PI;
        // corners that receive no light should not reflect the bright room either
        float open = clamp(dot(baked, vec3(.33)) / (dot(uK0 + uK1, vec3(.33)) * .05 + 1e-4), .08, 1.);
        #ifdef USE_ENVMAP
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * open;
        #endif`)
  })
}

/** Something in the room but not baked: lit by the captured surroundings only. */
export function dry(mat) {
  return patch(mat, 'dry', s => {
    s.vertexShader = VARY + s.vertexShader.replace('#include <project_vertex>', worldPos)
    s.fragmentShader = VARY + BOX + s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', boxedEnv).replace('#include <lights_fragment_begin>', noLights)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\nirradiance = mix(vec3(dot(irradiance, vec3(.3, .55, .15))), irradiance, .45);\n#endif')
  })
}

/**
 * Something under water: caustics, depth absorption and scattered fill light.
 * sway: meters of drift at the top of a unit-high plant. flex: fins flutter by the _FLEX attribute.
 * glow: light passing through thin tissue. vertex/fragment: extra GLSL.
 */
export function wet(mat, { sway = 0, flex = 0, glow = 0, uniforms = {}, vertHead = '', vert = '', fragHead = '', frag = '', key = '' } = {}) {
  return patch(mat, `wet${sway}|${flex}|${glow}|${key}`, s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VARY + 'uniform float uTime, uLevel;\n' + WARP + (flex ? 'attribute float flex;\n' : '') + vertHead + '\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (flex ? `
        transformed.z += flex * flex * ${flex.toFixed(4)} * sin(uTime * 4.2 + position.x * 13. + position.y * 7. + modelMatrix[3].x * 5.);` : '') + (sway ? `
        { mat4 im = mat4(1.);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
          float h = max(position.y, 0.); vec3 o = im[3].xyz; float sc = length(im[1].xyz);
          vec2 d = vec2(sin(uTime * .9 + o.x * 7. + h * 2.6), cos(uTime * .7 + o.z * 6. + h * 2.1)) + .5 * vec2(sin(uTime * 1.9 + o.z * 11. - h * 3.));
          vec3 off = vec3(d.x, 0., d.y) * h * h * ${sway.toFixed(4)};
          transformed += (transpose(mat3(im)) * off) / (sc * sc); }` : '') + vert)
      .replace('#include <project_vertex>', worldPos + '\ngl_Position = seen(vWP, uLevel);')
    s.fragmentShader = VARY + LIGHT + CLIP + fragHead + '\n' + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', 'clipWet(vWP, uLevel);')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + frag)
      .replace('#include <lights_fragment_begin>', oneLight + (glow ? `
        { float through = max(-dot(directLight.direction, geometryNormal), 0.) + .25;
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * through * ${glow.toFixed(3)} * RECIPROCAL_PI; }` : ''))
      .replace('#include <lights_fragment_maps>', /* glsl */`
        { vec3 wn = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix); float dp = max(uLevel - vWP.y, 0.);
          irradiance += mix(uAmbBottom, uAmbTop, wn.y * .5 + .5) * exp(-uAbsorb * dp) * PI;
          radiance += mix(uAmbBottom, uAmbTop, .7) * 1.7;
        #ifdef USE_ENVMAP
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * .35;
        #endif
        #if defined(USE_CLEARCOAT) && defined(USE_ENVMAP)
          clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness) * .5 + uAmbTop * .5;
        #endif
        }`)
  })
}
