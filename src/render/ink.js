import * as THREE from 'three/webgpu'
import { Fn, uniform as uniformOf, renderGroup, vec3, vec4, float, normalWorld, positionWorld, dot, max, smoothstep, mix, clamp, inversesqrt, texture, materialColor } from 'three/tsl'
import { MOON, moonlit } from './shade.js'

// The comic "ink" shading every lit surface in the city shares, after the way swingverse paints:
// one cheap formula instead of physically based lighting. A banded key light (lit side, shade side,
// a hard terminator between), a sky/ground fill, and the few nearest neon lights spilling colour.
// The moon's shadows are baked (shade.js). No shadow maps, no reflections, no light clusters.

// shared by every draw, refreshed once a frame (render/still.js depends on it)
const uniform = (v) => uniformOf(v).setGroup(renderGroup)

export const INK_LIGHTS = 8
const lightPos = [] // xyz, w = 1 / range^4
const lightCol = [] // colour x intensity / pi
for (let i = 0; i < INK_LIGHTS; i++) {
  lightPos.push(uniform(new THREE.Vector4(0, -1e4, 0, 1)))
  lightCol.push(uniform(new THREE.Color(0, 0, 0)))
}

export const inkKey = {
  dir: uniform(MOON.clone()),
  // a pale rose moon as the key, violet sky fill, a dark wine bounce from the street
  // warm against cool: an amber-rose key, a blue sky fill. Colour separation is what makes it pop.
  col: uniform(new THREE.Color().setRGB(1.0, 0.7, 0.5).multiplyScalar(1.75)),
  sky: uniform(new THREE.Color().setRGB(0.27, 0.34, 0.74).multiplyScalar(0.9)),
  ground: uniform(new THREE.Color().setRGB(0.3, 0.13, 0.2).multiplyScalar(0.8)),
}

// Feed the nearest lights in (sources: {p, color, intensity, distance}, nearest first).
export function setInkLights(list) {
  for (let i = 0; i < INK_LIGHTS; i++) {
    const s = list[i]
    if (!s) {
      lightCol[i].value.setRGB(0, 0, 0)
      lightPos[i].value.set(0, -1e4, 0, 1)
      continue
    }
    lightPos[i].value.set(s.p.x, s.p.y, s.p.z, 1 / Math.pow(s.distance || 16, 4))
    lightCol[i].value.copy(s.color).multiplyScalar(s.intensity / Math.PI)
  }
}

const inkLight = Fn(() => {
  const N = normalWorld
  const nl = dot(N, inkKey.dir)
  // lit side, shade side, and the long shadows the towers throw (shade.js); down in the streets the
  // city's own glow keeps the shade from going dead
  const keyBand = smoothstep(-0.02, 0.1, nl).mul(mix(mix(float(0.62), float(0.2), smoothstep(5.0, 45.0, positionWorld.y)), float(1), moonlit()))
  const L = mix(inkKey.ground, inkKey.sky, N.y.mul(0.5).add(0.5)).add(inkKey.col.mul(keyBand)).toVar()
  for (let i = 0; i < INK_LIGHTS; i++) {
    const d = lightPos[i].xyz.sub(positionWorld)
    const d2 = dot(d, d).max(0.04)
    const win = clamp(float(1).sub(d2.mul(d2).mul(lightPos[i].w)), 0.0, 1.0)
    // wrapped a little: neon spills round corners the way a painter would let it
    const ndl = max(dot(N, d.mul(inversesqrt(d2))), 0.0).mul(0.8).add(0.2)
    L.addAssign(lightCol[i].mul(win.mul(win).div(d2)).mul(ndl))
  }
  return L
})

const cache = new Map()
const shared = new Map()
const COPY = ['name', 'side', 'transparent', 'opacity', 'alphaTest', 'depthWrite', 'depthTest', 'blending', 'vertexColors',
  'fog', 'map', 'alphaMap', 'colorWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'toneMapped', 'visible', 'wireframe', 'flatShading']

// A lit material, redrawn in ink. Unlit materials (glow, signs, sky) are returned as they are.
export function toInk(src) {
  if (!src || src.isInk) return src
  if (!(src.isMeshStandardMaterial || src.isMeshLambertMaterial || src.isMeshPhongMaterial || src.isMeshToonMaterial)) return src
  if (cache.has(src)) return cache.get(src)
  // identical copies (cloned models, every pedestrian) share one ink material: one shader to build
  const sig = [src.colorNode?.id, src.emissiveNode?.id, src.positionNode?.id, src.opacityNode?.id, src.map?.uuid, src.emissiveMap?.uuid, src.alphaMap?.uuid,
    src.color?.getHex(), src.emissive?.getHex(), src.emissiveIntensity, src.transparent, src.opacity, src.side, src.alphaTest, src.vertexColors, src.depthWrite, src.blending].join('|')
  if (shared.has(sig)) {
    const m = shared.get(sig)
    cache.set(src, m)
    return m
  }
  const m = new THREE.MeshBasicNodeMaterial()
  m.isInk = true
  m.lights = false
  for (const k of COPY) if (src[k] !== undefined) m[k] = src[k]
  if (src.color) m.color.copy(src.color)
  if (src.positionNode) m.positionNode = src.positionNode
  if (src.opacityNode) m.opacityNode = src.opacityNode
  if (src.alphaTestNode) m.alphaTestNode = src.alphaTestNode
  if (src.maskNode) m.maskNode = src.maskNode
  const L = inkLight()
  if (src.colorNode) {
    const c = vec4(src.colorNode)
    // a vec3 colour comes through vec4() with alpha 1
    m.colorNode = vec4(c.xyz.mul(L), c.w)
  } else {
    m.colorNode = vec4(materialColor.xyz.mul(L), materialColor.w)
  }
  if (src.emissiveNode) m.emissiveNode = src.emissiveNode
  else if (src.emissive && (src.emissive.r + src.emissive.g + src.emissive.b) * (src.emissiveIntensity ?? 1) > 0) {
    const e = vec3(src.emissive.clone().multiplyScalar(src.emissiveIntensity ?? 1))
    m.emissiveNode = src.emissiveMap ? e.mul(texture(src.emissiveMap).rgb) : e
  }
  cache.set(src, m)
  shared.set(sig, m)
  return m
}

// Redraw everything under root in ink.
export function inkScene(root) {
  const before = shared.size
  root.traverse((o) => {
    if (!o.material) return
    if (Array.isArray(o.material)) o.material = o.material.map((m) => toInk(m))
    else {
      o.material = toInk(o.material)
    }
    o.castShadow = false
    o.receiveShadow = false
  })
  return shared.size - before
}
