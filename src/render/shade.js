import * as THREE from 'three/webgpu'
import { texture, positionWorld, normalWorld, smoothstep, step, max, abs, float } from 'three/tsl'
import { ISLAND } from '../world/extent.js'

// The moon's shadows over the whole city, for the price of one texture read.
// The moon and the buildings never move, so instead of redrawing a shadow map every frame we work out
// once, for every spot on the map, how high the shadow standing on it reaches. A surface is in the
// dark if it lies below that height. The towers throw long, sharp, drawn shadows and it costs nothing.

const SIZE = 1280
const SPAN = ISLAND * 2 + 40
const CELL = SPAN / SIZE

// where the moonlight comes from
export const MOON = new THREE.Vector3(-0.56, 0.6, -0.57).normalize()

const data = new Uint16Array(SIZE * SIZE)
const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RedFormat, THREE.HalfFloatType)
map.minFilter = map.magFilter = THREE.LinearFilter
map.generateMipmaps = false
map.needsUpdate = true

export function bakeShade(boxes) {
  const H = new Float32Array(SIZE * SIZE)
  const flat = Math.hypot(MOON.x, MOON.z), hx = MOON.x / flat, hz = MOON.z / flat, slope = MOON.y / flat
  const cell = (v) => (v + SPAN / 2) / CELL - 0.5
  for (const b of boxes) {
    const top = b.max[1]
    if (b.kind === 'ground' || top < 2.5 || b.max[0] - b.min[0] > 600) continue
    // things held up in the air (bridges, signs) would cast solid walls of shade: leave them out
    if (b.min[1] > 4 && b.kind !== 'tower') continue
    // the shadow stretches away from the moon, as far as it takes the ray to come down
    const reach = top / slope
    const ex = -hx * reach, ez = -hz * reach
    const i0 = Math.max(0, Math.floor(cell(Math.min(b.min[0], b.min[0] + ex)))), i1 = Math.min(SIZE - 1, Math.ceil(cell(Math.max(b.max[0], b.max[0] + ex))))
    const j0 = Math.max(0, Math.floor(cell(Math.min(b.min[2], b.min[2] + ez)))), j1 = Math.min(SIZE - 1, Math.ceil(cell(Math.max(b.max[2], b.max[2] + ez))))
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * CELL - SPAN / 2
      let za = (b.min[2] - z) / hz, zb = (b.max[2] - z) / hz
      if (za > zb) [za, zb] = [zb, za]
      if (zb < 0) continue
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * CELL - SPAN / 2
        let xa = (b.min[0] - x) / hx, xb = (b.max[0] - x) / hx
        if (xa > xb) { const t = xa; xa = xb; xb = t }
        const t0 = Math.max(xa, za, 0)
        if (t0 > Math.min(xb, zb)) continue
        const h = top - t0 * slope, k = j * SIZE + i
        if (h > H[k]) H[k] = h
      }
    }
  }
  for (let k = 0; k < H.length; k++) data[k] = THREE.DataUtils.toHalfFloat(H[k])
  map.needsUpdate = true
}

// 1 in the moonlight, 0 in a shadow. Read a little way out from the surface, so walls ask about the
// air in front of them and not about themselves.
export const moonlit = () => {
  const p = positionWorld, n = normalWorld
  const at = p.xz.add(n.xz.mul(CELL * 1.3))
  const h = texture(map, at.div(SPAN).add(0.5)).r
  const inside = step(max(abs(at.x), abs(at.y)), float(SPAN / 2 - 1))
  return smoothstep(-0.3, 0.3, p.y.add(0.45).sub(h.mul(inside)))
}
