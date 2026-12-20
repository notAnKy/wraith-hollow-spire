import * as THREE from 'three/webgpu'
import { facadeOf } from '../world/facade.js'
import { HALF } from '../world/extent.js'
import { surfaceOf } from '../world/style.js'
import { chunked } from './chunks.js'

// Fire escapes and balconies: real iron and concrete on the facades, so walls get depth and
// throw striped shadows instead of being flat paint. Window layouts match city-materials.js.

const BRICK = { colW: 1.8, floorH: 3.9 }
const RENDER = { colW: 2.0, floorH: 3.9, sill: 0.26 }

// Collects unit-box instances as full matrices (any orientation), then builds one InstancedMesh.
class Boxes {
  constructor() {
    this.mats = []
  }
  // A box running from p0 to p1, `h` thick (in the plane of the wall) and `d` deep (out of the wall).
  span(p0, p1, normal, h, d) {
    const dir = p1.clone().sub(p0)
    const len = dir.length()
    dir.divideScalar(len)
    // a bar running straight out of the wall is parallel to its normal: orient it by "up" instead
    const ref = Math.abs(dir.dot(normal)) > 0.9 ? new THREE.Vector3(0, 1, 0) : normal
    const y = new THREE.Vector3().crossVectors(ref, dir).normalize()
    const z = new THREE.Vector3().crossVectors(dir, y).normalize()
    const basis = new THREE.Matrix4().makeBasis(dir, y, z)
    const q = new THREE.Quaternion().setFromRotationMatrix(basis)
    const c = p0.clone().add(p1).multiplyScalar(0.5)
    this.mats.push(new THREE.Matrix4().compose(c, q, new THREE.Vector3(len, h, d)))
  }
  build(material, castShadow) {
    return chunked(new THREE.BoxGeometry(1, 1, 1), material, this.mats, null, { castShadow })
  }
}

export function buildFacades(boxes, R) {
  const iron = new Boxes()
  const slab = new Boxes()
  const V = (x, y, z) => new THREE.Vector3(x, y, z)

  for (const b of boxes) {
    if ((b.kind !== 'tower' && b.kind !== 'gothic') || b.min[1] > 1 || b.landmark) continue
    const surf = surfaceOf(b)
    const H = b.max[1] - b.min[1]
    if (H < 14) continue
    if (Math.max(Math.abs(b.min[0]), Math.abs(b.min[2])) > HALF + 10) continue

    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xFace = nx !== 0
      const lo = xFace ? b.min[2] : b.min[0]
      const len = xFace ? b.max[2] - b.min[2] : b.max[0] - b.min[0]
      const at = nx > 0 ? b.max[0] : nx < 0 ? b.min[0] : nz > 0 ? b.max[2] : b.min[2]
      const n = V(nx, 0, nz)
      const P = (u, y, out) => (xFace ? V(at + nx * out, y, lo + u) : V(lo + u, y, at + nz * out))

      // ---- fire escapes on brick: platforms, railings, zigzag stairs, a drop ladder ----
      const fac = facadeOf(b)
      const BRICK = fac, RENDER = { ...fac, sill: fac.my }
      if (surf === 'brick' && R() < 0.55) {
        const cols = Math.max(1, Math.floor(len / BRICK.colW))
        const cw = len / cols
        if (cols < 4) continue
        const c = 1 + Math.floor(R() * (cols - 3))
        const u0 = c * cw + 0.1
        const u1 = (c + 2) * cw - 0.1
        const top = Math.min(Math.floor(H / BRICK.floorH) - 1, 14)
        for (let k = 2; k <= top; k++) {
          const y = b.min[1] + k * BRICK.floorH
          // grated platform
          slab.span(P(u0, y, 0.6), P(u1, y, 0.6), n, 0.06, 1.2)
          // railing: top rail, mid rail, end rails, balusters
          iron.span(P(u0, y + 1.0, 1.17), P(u1, y + 1.0, 1.17), n, 0.04, 0.04)
          iron.span(P(u0, y + 0.5, 1.17), P(u1, y + 0.5, 1.17), n, 0.025, 0.025)
          for (const ue of [u0, u1]) iron.span(P(ue, y, 0.02), P(ue, y, 1.17), n, 0.04, 0.04)
          for (let u = u0; u <= u1 + 0.01; u += 0.42) iron.span(P(u, y, 1.17), P(u, y + 1.0, 1.17), n, 0.022, 0.022)
          // stairs up to the next platform, alternating direction each floor
          if (k < top) {
            const flip = k % 2 === 0
            const sa = flip ? u0 + 0.2 : u1 - 0.2
            const sb = flip ? u1 - 0.9 : u0 + 0.9
            iron.span(P(sa, y, 0.85), P(sb, y + BRICK.floorH, 0.85), n, 0.08, 0.6)
            // stringers and a handrail
            iron.span(P(sa, y + 0.9, 1.16), P(sb, y + BRICK.floorH + 0.9, 1.16), n, 0.03, 0.03)
          }
        }
        // drop ladder from the first platform toward the pavement
        const y2 = b.min[1] + 2 * BRICK.floorH
        const ul = u1 - 0.5
        for (const off of [-0.2, 0.2]) iron.span(P(ul + off, y2 - 4.2, 1.0), P(ul + off, y2, 1.0), n, 0.035, 0.035)
        for (let y = y2 - 4.0; y < y2; y += 0.33) iron.span(P(ul - 0.2, y, 1.0), P(ul + 0.2, y, 1.0), n, 0.025, 0.025)
      }

      // ---- balconies on render and stone: a slab and an iron front under some windows ----
      if ((surf === 'concrete' || surf === 'church' || surf === 'castle') && R() < 0.5) {
        const cols = Math.max(1, Math.floor(len / RENDER.colW))
        const cw = len / cols
        const floors = Math.min(Math.floor(H / RENDER.floorH) - 1, 16)
        const pick = R()
        for (let k = 2; k <= floors; k++) {
          for (let c = 0; c < cols; c++) {
            // a column pattern per facade, so balconies line up the way real ones do
            if (((c * 7 + Math.floor(pick * 13)) % 3) !== 0 || R() < 0.25) continue
            const y = b.min[1] + k * RENDER.floorH + 0.05
            const ua = c * cw + 0.15
            const ub = (c + 1) * cw - 0.15
            slab.span(P(ua, y, 0.45), P(ub, y, 0.45), n, 0.14, 0.9)
            iron.span(P(ua, y + 0.95, 0.88), P(ub, y + 0.95, 0.88), n, 0.035, 0.035)
            for (let u = ua; u <= ub + 0.01; u += 0.3) iron.span(P(u, y, 0.88), P(u, y + 0.95, 0.88), n, 0.02, 0.02)
            for (const ue of [ua, ub]) iron.span(P(ue, y + 0.95, 0.02), P(ue, y + 0.95, 0.88), n, 0.03, 0.03)
          }
        }
      }
    }
  }

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x17141d, roughness: 0.55, metalness: 0.5 })
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x3a3442, roughness: 0.8, metalness: 0.2 })
  const group = new THREE.Group()
  group.add(iron.build(ironMat, false), slab.build(slabMat, true))
  return { group, counts: { iron: iron.mats.length, slabs: slab.mats.length } }
}
