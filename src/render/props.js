import * as THREE from 'three/webgpu'
import { chunked } from './chunks.js'
import { STYLE } from '../world/style.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { triplanarTexture, texture, float, positionWorld, normalWorld, fract, instanceIndex, time, smoothstep, vec3 } from 'three/tsl'

// Rooftop and street furniture: real textures projected from three directions (no stretching on long
// cornices or odd shapes), times the per-instance colour.
export function propMaterial(tex, scale = 1.6, gain = 3.2) {
  const m = new THREE.MeshStandardNodeMaterial()
  const tri = (map) => triplanarTexture(texture(map), null, null, float(1 / scale), positionWorld, normalWorld)
  m.colorNode = tri(tex.diff).rgb.mul(gain)
  m.roughnessNode = tri(tex.rough).r
  m.metalnessNode = float(0)
  return m
}

// Aircraft-warning lights that blink out of step with each other.
function blinkMaterial() {
  const m = new THREE.MeshBasicNodeMaterial()
  const ph = fract(instanceIndex.toFloat().mul(0.618))
  const t = fract(time.mul(0.6).add(ph))
  const on = smoothstep(0.0, 0.05, t).mul(float(1).sub(smoothstep(0.25, 0.4, t)))
  m.colorNode = vec3(1.0, 0.06, 0.04).mul(on.mul(9.0).add(0.3))
  return m
}

export class Batch {
  constructor(geo) {
    this.geo = geo
    this.items = []
  }
  add(pos, scale, color, rotY = 0) {
    this.items.push({ pos, scale, color, rotY })
  }
  // Emissive batches pass linear HDR colours straight through. Built as map tiles so the renderer
  // can skip whatever is out of view (see chunks.js).
  build(mat, linear = false, shadow = true) {
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const mats = this.items.map((it) => new THREE.Matrix4().compose(it.pos, q.setFromAxisAngle(up, it.rotY), it.scale))
    const cols = this.items.map((it) => new THREE.Color().setRGB(...it.color, linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace))
    return chunked(this.geo, mat, mats, cols, { castShadow: shadow, receiveShadow: true })
  }
}

export function buildProps(boxes, R, surfaces) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const tanks = new Batch(new THREE.CylinderGeometry(1, 1, 1, 14).translate(0, 0.5, 0))
  const tankTops = new Batch(new THREE.ConeGeometry(1, 1, 14).translate(0, 0.5, 0))
  const legs = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const boxesB = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const masts = new Batch(new THREE.CylinderGeometry(0.5, 1, 1, 6).translate(0, 0.5, 0))
  const pyramids = new Batch(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0))
  const lights = new Batch(new THREE.SphereGeometry(1, 8, 6))
  // roof furniture
  const parapets = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const hoops = new Batch(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, 0.5, 0))
  const rails = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const vents = new Batch(mergeVent())
  const dishes = new Batch(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2.6))
  const fans = new Batch(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0))
  const glows = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  // roof shapes: a pitched prism (ridge along x), a mansard frustum, a dome on its drum
  const prism = (() => {
    const t = new THREE.Shape()
    t.moveTo(-0.5, 0)
    t.lineTo(0.5, 0)
    t.lineTo(0, 1)
    t.closePath()
    return new THREE.ExtrudeGeometry(t, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2)
  })()
  const gables = new Batch(prism)
  const mansards = new Batch(new THREE.CylinderGeometry(0.62 * Math.SQRT1_2, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0))
  const drums = new Batch(new THREE.CylinderGeometry(1, 1, 1, 18).translate(0, 0.5, 0))
  const domes = new Batch(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2))
  const beds = new Batch(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const shrubs = new Batch(new THREE.IcosahedronGeometry(1, 1))
  const ROOFS = [[0.55, 0.22, 0.14], [0.2, 0.21, 0.26], [0.25, 0.45, 0.38], [0.32, 0.18, 0.16], [0.5, 0.3, 0.2]]
  const GARDEN = [[0.18, 0.42, 0.16], [0.12, 0.34, 0.2], [0.32, 0.46, 0.14], [0.4, 0.5, 0.18]]

  // A roof is a top only if nothing stands on it.
  const isTop = (b) =>
    !boxes.some((o) => o !== b && o.kind !== 'post' && o.min[1] >= b.max[1] - 0.01 && o.min[1] <= b.max[1] + 0.01 &&
      o.min[0] < b.max[0] && o.max[0] > b.min[0] && o.min[2] < b.max[2] && o.max[2] > b.min[2])

  const STONE = [0.2, 0.16, 0.22]
  const METAL = [0.14, 0.12, 0.18]

  // Invisible collision boxes, so Wraith can't fly through what's on the roofs.
  const colliders = []
  const solid = (x0, y0, z0, x1, y1, z1) => colliders.push({ min: [x0, y0, z0], max: [x1, y1, z1], kind: 'prop' })
  const solidPyramid = (x, y, z, s, h) => {
    for (let k = 0; k < 3; k++) {
      const half = (s * (1 - (k + 0.5) / 3)) / 2
      solid(x - half, y + (h * k) / 3, z - half, x + half, y + (h * (k + 1)) / 3, z + half)
    }
  }
  const pyramid = (pos, s, h) => {
    pyramids.add(pos, V(s, h, s), STONE)
    solidPyramid(pos.x, pos.y, pos.z, s, h)
  }
  const posts = boxes.filter((b) => b.kind === 'post')
  const nearPost = (x, y, z) => posts.some((p) => Math.abs(p.min[1] - y) < 0.5 && Math.hypot((p.min[0] + p.max[0]) / 2 - x, (p.min[2] + p.max[2]) / 2 - z) < 2.2)

  for (const b of boxes) {
    const top = b.max[1]
    const w = b.max[0] - b.min[0]
    const d = b.max[2] - b.min[2]
    const cx = (b.min[0] + b.max[0]) / 2
    const cz = (b.min[2] + b.max[2]) / 2

    if (b.kind === 'spire') {
      // The Spire's needle: the landmark you can see from anywhere.
      pyramid(V(cx, top, cz), 5, 34)
      lights.add(V(cx, top + 34.4, cz), V(0.5, 0.5, 0.5), [1, 0, 0])
      continue
    }
    if (b.kind !== 'tower' && b.kind !== 'gothic') continue
    if (b.landmark) continue
    if (w < 6 || d < 6 || !isTop(b)) continue

    if (b.kind === 'gothic') {
      // Pinnacles on the corners (where no gargoyle sits) and a steep pyramid roof.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = cx + sx * (w / 2 - 1.1)
        const z = cz + sz * (d / 2 - 1.1)
        if (nearPost(x, top, z)) continue
        pyramid(V(x, top, z), 1.2, 6 + R() * 3)
      }
      if (R() < 0.7) {
        const s = Math.min(w, d) * 0.7
        pyramid(V(cx, top, cz), s, s * (0.9 + R() * 0.6))
      }
      continue
    }

    // Plain roofs: a parapet round the edge, water tanks, stair huts, plant, vents, aerials, skylights.
    const inner = (m) => [b.min[0] + m + R() * (w - 2 * m), b.min[2] + m + R() * (d - 2 * m)]
    const wallCol = (b.tint ?? [0.3, 0.25, 0.32]).map((v) => v * 0.75)
    // ---- a roof with a shape: what makes a skyline read as many buildings rather than one ----
    const shapeRoll = R()
    const glassy = b.style === STYLE.glass
    if (top < 48 && w < 34 && d < 34 && !glassy && shapeRoll < 0.34) {
      // pitched roof along the long side, chimneys poking through
      const alongX = w >= d
      const span = alongX ? d : w
      const rh = span * (0.28 + R() * 0.16)
      gables.add(V(cx, top, cz), alongX ? V(w + 0.3, rh, d + 0.3) : V(d + 0.3, rh, w + 0.3), ROOFS[Math.floor(R() * ROOFS.length)], alongX ? 0 : Math.PI / 2)
      for (let k = 0; k < 3; k++) {
        const hw = (span * (1 - (k + 0.5) / 3)) / 2
        const y0 = top + (rh * k) / 3, y1 = top + (rh * (k + 1)) / 3
        if (alongX) solid(b.min[0], y0, cz - hw, b.max[0], y1, cz + hw)
        else solid(cx - hw, y0, b.min[2], cx + hw, y1, b.max[2])
      }
      for (let i = 0; i < 1 + Math.floor(R() * 2); i++) {
        const [x, z] = inner(2)
        boxesB.add(V(x, top, z), V(0.8, rh * 0.75 + 1.3, 0.8), wallCol)
      }
      continue
    }
    if (top < 75 && !glassy && shapeRoll < 0.5) {
      // mansard: steep slate slopes round a flat top
      const mh = 3.2 + R() * 1.6
      mansards.add(V(cx, top, cz), V(w + 0.2, mh, d + 0.2), [0.17, 0.17, 0.21])
      solid(b.min[0] + 1, top, b.min[2] + 1, b.max[0] - 1, top + mh * 0.85, b.max[2] - 1)
      // a lit dormer or two on each long side
      for (const sz of [-1, 1]) for (let i = 0; i < Math.max(1, Math.floor(w / 7)); i++) {
        const x = b.min[0] + ((i + 0.5) * w) / Math.max(1, Math.floor(w / 7))
        glows.add(V(x, top + mh * 0.3, cz + sz * (d / 2 - mh * 0.2)), V(0.9, 1.1, 0.2), [1.3, 0.85, 0.45])
      }
      continue
    }
    if (top > 40 && top < 140 && !glassy && w > 12 && d > 12 && shapeRoll < 0.58) {
      // a dome on a drum, verdigris or gilt, a lit lantern on top
      const r = Math.min(w, d) * 0.32
      drums.add(V(cx, top, cz), V(r * 1.05, 2.4, r * 1.05), wallCol)
      domes.add(V(cx, top + 2.4, cz), V(r, r * 0.95, r), R() < 0.6 ? [0.3, 0.55, 0.45] : [0.78, 0.62, 0.26])
      glows.add(V(cx, top + 2.4 + r * 0.95 - 0.2, cz), V(0.7, 1.4, 0.7), [1.6, 1.1, 0.5])
      solid(cx - r, top, cz - r, cx + r, top + 2.4, cz + r)
      for (let k = 0; k < 3; k++) {
        const fr = r * (1 - k / 3.2)
        solid(cx - fr, top + 2.4 + (r * 0.95 * k) / 3, cz - fr, cx + fr, top + 2.4 + (r * 0.95 * (k + 1)) / 3, cz + fr)
      }
      continue
    }
    if (top > 100 && glassy && shapeRoll < 0.3) {
      // a crown spire on a tall glass tower
      const sw = Math.min(w, d) * 0.45, sh = 14 + R() * 18
      pyramid(V(cx, top, cz), sw, sh)
      lights.add(V(cx, top + sh + 0.4, cz), V(0.35, 0.35, 0.35), [1, 0, 0])
    }
    if (shapeRoll > 0.86 && w > 10 && d > 10) {
      // a rooftop garden: raised beds and shrubs
      for (let i = 0; i < 3 + Math.floor(R() * 3); i++) {
        const [x, z] = inner(2.5)
        const bw = 2 + R() * 3, bd = 1.2 + R() * 1.5
        beds.add(V(x, top, z), V(bw, 0.45, bd), [0.3, 0.24, 0.2], R() < 0.5 ? 0 : Math.PI / 2)
        for (let k = 0; k < 2; k++) shrubs.add(V(x + (R() - 0.5) * bw * 0.6, top + 0.9, z + (R() - 0.5) * bd * 0.4), V(0.6 + R() * 0.4, 0.55, 0.6 + R() * 0.4), GARDEN[Math.floor(R() * GARDEN.length)])
      }
    }
    const ph = 0.7 + R() * 0.5, pt = 0.3
    parapets.add(V(cx, top, b.min[2] + pt / 2), V(w, ph, pt), wallCol)
    parapets.add(V(cx, top, b.max[2] - pt / 2), V(w, ph, pt), wallCol)
    parapets.add(V(b.min[0] + pt / 2, top, cz), V(pt, ph, d - 2 * pt), wallCol)
    parapets.add(V(b.max[0] - pt / 2, top, cz), V(pt, ph, d - 2 * pt), wallCol)
    // a cap of coping stones along the parapet, a shade lighter
    const cap = wallCol.map((v) => v * 1.35)
    parapets.add(V(cx, top + ph, b.min[2] + pt / 2), V(w + 0.1, 0.08, pt + 0.1), cap)
    parapets.add(V(cx, top + ph, b.max[2] - pt / 2), V(w + 0.1, 0.08, pt + 0.1), cap)
    parapets.add(V(b.min[0] + pt / 2, top + ph, cz), V(pt + 0.1, 0.08, d), cap)
    parapets.add(V(b.max[0] - pt / 2, top + ph, cz), V(pt + 0.1, 0.08, d), cap)
    if (w > 10 && d > 10 && R() < 0.6) {
      // the stair hut, its door lit from inside
      const [x, z] = inner(3.5)
      const hw = 2.6, hh = 2.8, hd = 3.2
      boxesB.add(V(x, top, z), V(hw, hh, hd), wallCol)
      rails.add(V(x, top + hh, z), V(hw + 0.3, 0.12, hd + 0.3), cap)
      glows.add(V(x + hw / 2 + 0.01, top, z), V(0.05, 2.0, 0.9), [1.6, 0.9, 0.45])
      solid(x - hw / 2, top, z - hd / 2, x + hw / 2, top + hh, z + hd / 2)
    }
    const nv = 2 + Math.floor(R() * 4)
    for (let i = 0; i < nv; i++) {
      const [x, z] = inner(1.5)
      vents.add(V(x, top, z), V(1, 0.7 + R() * 0.8, 1), METAL)
    }
    if (R() < 0.45) {
      const [x, z] = inner(2)
      dishes.add(V(x, top + 1.1, z), V(0.9, 0.9, 0.9), [0.5, 0.48, 0.52], R() * Math.PI * 2)
      rails.add(V(x, top, z), V(0.12, 1.1, 0.12), METAL)
    }
    if (R() < 0.5) {
      const [x, z] = inner(1.5)
      const h = 3 + R() * 5
      masts.add(V(x, top, z), V(0.06, h, 0.06), METAL)
      rails.add(V(x, top + h * 0.7, z), V(1.4, 0.05, 0.05), METAL)
      rails.add(V(x, top + h * 0.85, z), V(1.0, 0.05, 0.05), METAL)
    }
    if (R() < 0.4) {
      const [x, z] = inner(3)
      const sw = 1.6 + R() * 1.6, sd = 1.2 + R()
      glows.add(V(x, top, z), V(sw, 0.35, sd), [1.3, 0.75, 0.4])
      rails.add(V(x, top + 0.35, z), V(sw + 0.15, 0.06, sd + 0.15), METAL)
    }
    if (R() < 0.5) {
      const [x, z] = inner(3)
      const r = 1.3 + R() * 0.6
      const lh = 2 + R() * 1.5
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) legs.add(V(x + sx * r * 0.6, top, z + sz * r * 0.6), V(0.18, lh, 0.18), METAL)
      const th = 3 + R() * 1.5
      tanks.add(V(x, top + lh, z), V(r, th, r), [0.22, 0.16, 0.2])
      tankTops.add(V(x, top + lh + th, z), V(r * 1.05, 1.1, r * 1.05), [0.18, 0.13, 0.17])
      for (let k = 1; k <= 3; k++) hoops.add(V(x, top + lh + (th * k) / 4 - 0.05, z), V(r + 0.04, 0.1, r + 0.04), [0.06, 0.05, 0.07])
      for (const sx of [-0.25, 0.25]) rails.add(V(x + sx, top, z + r + 0.08), V(0.05, lh + th, 0.05), METAL)
      for (let k = 0; k < (lh + th) / 0.45; k++) rails.add(V(x, top + 0.3 + k * 0.45, z + r + 0.08), V(0.5, 0.04, 0.04), METAL)
      // cross bracing between the legs
      rails.add(V(x, top + lh * 0.5, z + r * 0.6), V(r * 1.2, 0.06, 0.06), METAL)
      rails.add(V(x, top + lh * 0.5, z - r * 0.6), V(r * 1.2, 0.06, 0.06), METAL)
      solid(x - r, top, z - r, x + r, top + lh + th + 0.6, z + r)
    }
    const nb = Math.floor(R() * 4)
    for (let i = 0; i < nb; i++) {
      const [x, z] = inner(2)
      const sx = 1.2 + R() * 2, sy = 0.8 + R() * 1.2, sz = 1.2 + R() * 2
      boxesB.add(V(x, top, z), V(sx, sy, sz), METAL, R() * Math.PI)
      if (R() < 0.6) fans.add(V(x, top + sy, z), V(Math.min(sx, sz) * 0.32, 0.12, Math.min(sx, sz) * 0.32), [0.04, 0.04, 0.05])
      const half = Math.max(sx, sz) * 0.6
      solid(x - half, top, z - half, x + half, top + sy, z + half)
    }
    if (b.max[1] > 55 && R() < 0.55) {
      const [x, z] = inner(2)
      const h = 6 + R() * 12
      masts.add(V(x, top, z), V(0.18, h, 0.18), METAL)
      solid(x - 0.2, top, z - 0.2, x + 0.2, top + h, z + 0.2)
      lights.add(V(x, top + h + 0.2, z), V(0.28, 0.28, 0.28), [1, 0, 0])
    }
  }

  const mat = propMaterial(surfaces.castle)
  const metal = propMaterial(surfaces.metal, 2.0, 2.4)
  const blink = blinkMaterial()
  blink.userData.noMerge = true // each light blinks on its own beat (instanceIndex): keep it instanced
  const group = new THREE.Group()
  for (const batch of [tanks, tankTops, legs, boxesB, masts, parapets, hoops, rails, vents, dishes, fans]) {
    const mesh = batch.build(metal)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const batch of [gables, mansards, drums, domes, beds]) group.add(batch.build(mat))
  group.add(shrubs.build(new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true })))
  const stone = pyramids.build(mat)
  stone.castShadow = stone.receiveShadow = true
  group.add(stone, lights.build(blink, false, false), glows.build(new THREE.MeshBasicMaterial({ color: 0xffffff }), true, false))

  return {
    group,
    colliders,
    update(time) {
    },
    materials: [mat],
  }
}

// A mushroom roof vent: a short pipe under a wide cap.
function mergeVent() {
  const pipe = new THREE.CylinderGeometry(0.16, 0.16, 0.8, 8).translate(0, 0.4, 0)
  const cap = new THREE.ConeGeometry(0.42, 0.3, 8).translate(0, 0.92, 0)
  const lip = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 8).translate(0, 0.77, 0)
  return mergeGeometries([pipe, cap, lip].map((g) => g.toNonIndexed()))
}
