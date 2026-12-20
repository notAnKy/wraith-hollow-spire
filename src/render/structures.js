import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chunked } from './chunks.js'
import { treeGeometry, trunkGeometry } from './streetlife.js'
import { ISLAND, FAR, WATER, HALF } from '../world/extent.js'

// Everything built round the city's edges and in its gaps: the suspension bridges' cables and
// lights, tower cranes over the building sites, gantry cranes and containers on the far shores,
// the waterfront (railings, lamps, piers, boats, buoys) and the parks' trees and fountains.
// All batched; the few things you can stand on or swing from come back as colliders.

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const _up = new THREE.Vector3(0, 1, 0)
const _d = new THREE.Vector3()
const _q = new THREE.Quaternion()

// A batch of one shape: put() places it upright (optionally turned about y), beam() stretches it
// between two points, any direction.
class Kit {
  constructor(geo) {
    this.geo = geo
    this.mats = []
    this.cols = []
  }
  put(p, s, col, rotY = 0) {
    this.mats.push(new THREE.Matrix4().compose(p, _q.setFromAxisAngle(_up, rotY), s))
    this.cols.push(col)
  }
  beam(a, b, t, col) {
    _d.subVectors(b, a)
    const len = _d.length()
    if (len < 1e-3) return
    const q = new THREE.Quaternion().setFromUnitVectors(_up, _d.clone().divideScalar(len))
    this.mats.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(t, len, t)))
    this.cols.push(col)
  }
  build(mat, linear = false, opts = {}) {
    if (!this.mats.length) return new THREE.Group()
    const cols = this.cols.map((c) => new THREE.Color().setRGB(...c, linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace))
    return chunked(this.geo, mat, this.mats, cols, { castShadow: false, receiveShadow: false, ...opts })
  }
}

// a steel lattice section, h tall and w square: four posts and X bracing on each face
function lattice(w, h) {
  const parts = []
  const t = 0.12
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push(new THREE.BoxGeometry(t, h, t).translate((x * w) / 2, h / 2, (z * w) / 2))
  const diag = Math.hypot(w, h), ang = Math.atan2(w, h)
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const sgn of [1, -1]) {
      const g = new THREE.BoxGeometry(0.06, diag, 0.06)
      if (nx) g.rotateX(sgn * ang).translate((nx * w) / 2, h / 2, 0)
      else g.rotateZ(sgn * ang).translate(0, h / 2, (nz * w) / 2)
      parts.push(g)
    }
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
}

function hullGeometry() {
  // a boat seen from above: a pointed bow, a square stern, raised sides; 8 m long, facing +z
  const s = new THREE.Shape()
  s.moveTo(-1.3, -4)
  s.lineTo(1.3, -4)
  s.lineTo(1.4, 1.6)
  s.quadraticCurveTo(1.0, 3.4, 0, 4.1)
  s.quadraticCurveTo(-1.0, 3.4, -1.4, 1.6)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false })
  g.rotateX(Math.PI / 2).translate(0, 0.8, 0)
  return g
}

export function buildStructures({ bridges, sites, parks, R }) {
  const group = new THREE.Group()
  const colliders = []
  const solid = (x0, y0, z0, x1, y1, z1) => colliders.push({ min: [x0, y0, z0], max: [x1, y1, z1], kind: 'prop' })
  const steel = new THREE.MeshStandardMaterial({ roughness: 0.6 })
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const box = () => new THREE.BoxGeometry(1, 1, 1)
  const unitUp = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)

  const beams = new Kit(box())
  const blocks = new Kit(unitUp())
  const lamps = new Kit(new THREE.SphereGeometry(1, 8, 6))
  const masts = new Kit(lattice(1.8, 3))
  const jibs = new Kit(lattice(1.3, 3).rotateZ(Math.PI / 2))

  // ---- bridges: two main cables a side, hung from the towers, suspenders down to the deck ----
  const cableGeos = []
  for (const br of bridges) {
    const at = (s, y, c) => (br.axis === 'x' ? V(s * br.dir, y, br.line + c) : V(br.line + c, y, s * br.dir))
    const m = (br.t1 + br.t2) / 2, hspan = (br.t2 - br.t1) / 2
    const cableY = (s) => {
      if (s < br.t1) {
        const u = (s - br.s0) / (br.t1 - br.s0)
        return 1.2 + (61 - 1.2) * u - 7 * u * (1 - u)
      }
      if (s > br.t2) {
        const u = (br.s1 - s) / (br.s1 - br.t2)
        return 1.2 + (61 - 1.2) * u - 7 * u * (1 - u)
      }
      const u = (s - m) / hspan
      return 7 + (61 - 7) * u * u
    }
    for (const c of [-9.3, 9.3]) {
      const pts = []
      for (let s = br.s0; s <= br.s1 + 0.01; s += 3) pts.push(at(s, cableY(s), c))
      cableGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.32, 6))
      for (let s = br.s0 + 4; s < br.s1 - 3; s += 5) {
        if (Math.abs(s - br.t1) < 2.5 || Math.abs(s - br.t2) < 2.5) continue
        beams.beam(at(s, 1.0, c), at(s, cableY(s) - 0.2, c), 0.08, [0.2, 0.18, 0.22])
      }
      for (let s = br.s0 + 6; s < br.s1; s += 10) lamps.put(at(s, cableY(s) + 0.4, c), V(0.22, 0.22, 0.22), Math.round(s / 10) % 2 ? [3, 2.6, 2.2] : [3.4, 0.4, 0.6])
    }
    for (const t of [br.t1, br.t2]) for (const c of [-10.5, 10.5]) lamps.put(at(t, 62.6, c), V(0.45, 0.45, 0.45), [4, 0.2, 0.2])
  }
  if (cableGeos.length) {
    const cables = new THREE.Mesh(mergeGeometries(cableGeos), new THREE.MeshStandardMaterial({ color: 0x3a2f44, roughness: 0.5 }))
    group.add(cables)
  }

  // ---- tower cranes over the building sites ----
  for (const site of sites) {
    const [x, z] = site.crane
    const H = site.top + 14 + R() * 16
    const col = R() < 0.6 ? [0.86, 0.62, 0.08] : [0.78, 0.18, 0.12]
    for (let y = 0; y < H; y += 3) masts.put(V(x, y, z), V(1, 1, 1), col)
    solid(x - 0.95, 0, z - 0.95, x + 0.95, H, z + 0.95)
    // the jib swings out over the frame; the counter-jib the other way, weighted
    const yaw = Math.atan2(site.cx - x, site.cz - z) + (R() - 0.5) * 0.8
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    const jib = 30 + R() * 16, back = 11
    for (let s = -back; s < jib; s += 3) jibs.put(V(x + fx * (s + 1.5), H + 0.6, z + fz * (s + 1.5)), V(1, 1, 1), col, yaw - Math.PI / 2)
    blocks.put(V(x - fx * (back - 2), H - 1.2, z - fz * (back - 2)), V(3, 2.4, 3), [0.45, 0.44, 0.46], yaw)
    // the cab with a lit window, an apex frame, ties out to the jib tip, the hook
    blocks.put(V(x + fx * 1.6, H - 2.6, z + fz * 1.6), V(2, 2.2, 2), col, yaw)
    lamps.put(V(x + fx * 2.65, H - 1.4, z + fz * 2.65), V(0.5, 0.35, 0.5), [2.4, 1.8, 1.0])
    const apex = V(x, H + 7, z)
    beams.beam(V(x - 0.8, H + 1.2, z), apex, 0.12, col)
    beams.beam(V(x + 0.8, H + 1.2, z), apex, 0.12, col)
    beams.beam(apex, V(x + fx * jib * 0.7, H + 1.2, z + fz * jib * 0.7), 0.05, [0.2, 0.2, 0.22])
    beams.beam(apex, V(x - fx * back, H + 1.2, z - fz * back), 0.05, [0.2, 0.2, 0.22])
    const hx = x + fx * jib * (0.45 + R() * 0.4), hz = z + fz * jib * (0.45 + R() * 0.4)
    const hookY = Math.max(site.top + 3, H - 12 - R() * 25)
    beams.beam(V(hx, H, hz), V(hx, hookY, hz), 0.04, [0.15, 0.15, 0.16])
    blocks.put(V(hx, hookY - 1.1, hz), V(0.7, 1.1, 0.5), [0.9, 0.7, 0.1])
    lamps.put(apex.clone().add(V(0, 0.6, 0)), V(0.35, 0.35, 0.35), [4, 0.2, 0.2])
    // hoardings round the site at street level, painted with posters
    const half = site.S / 2 + 2
    for (const [ax, az, w, d] of [[0, -half, half * 2, 0.2], [0, half, half * 2, 0.2], [-half, 0, 0.2, half * 2], [half, 0, 0.2, half * 2]]) {
      blocks.put(V(site.cx + ax, 0, site.cz + az), V(w, 2.4, d), R() < 0.5 ? [0.16, 0.18, 0.3] : [0.3, 0.1, 0.12])
    }
  }

  // ---- the far shores: gantry cranes over the water, containers stacked behind ----
  const shoreCranes = []
  for (const z of [-260, -200, -140]) shoreCranes.push({ x: FAR + 12, z, out: -1, alongZ: true })
  for (const z of [60, 240, 300]) shoreCranes.push({ x: -FAR - 12, z, out: 1, alongZ: true })
  for (const c of shoreCranes) {
    const col = R() < 0.5 ? [0.82, 0.16, 0.1] : [0.86, 0.86, 0.82]
    const legs = [[-8, -6], [-8, 6], [8, -6], [8, 6]]
    for (const [a, b] of legs) blocks.put(V(c.x + a, 0, c.z + b), V(1.3, 40, 1.3), col)
    for (const a of [-8, 8]) blocks.put(V(c.x + a, 38, c.z), V(1.3, 2.4, 13.3), col)
    for (const b of [-6, 6]) blocks.put(V(c.x, 30, c.z + b), V(17.3, 1.2, 1.2), col)
    // the boom reaching out over the river, and back over the yard
    blocks.put(V(c.x + c.out * 14, 41, c.z), V(54, 2.6, 2.6), col)
    blocks.put(V(c.x - c.out * 4, 43.6, c.z), V(8, 4, 5), [0.4, 0.4, 0.44])
    lamps.put(V(c.x + c.out * 40, 42.6, c.z), V(0.4, 0.4, 0.4), [4, 0.3, 0.3])
    for (const [a, b] of legs) solid(c.x + a - 0.7, 0, c.z + b - 0.7, c.x + a + 0.7, 40, c.z + b + 0.7)
    // containers in rows behind
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 4; k++) {
        const stack = 1 + Math.floor(R() * 4)
        const cx = c.x - c.out * (18 + row * 4), cz = c.z - 18 + k * 13
        for (let lvl = 0; lvl < stack; lvl++) {
          const pal = [[0.7, 0.2, 0.1], [0.1, 0.3, 0.55], [0.85, 0.6, 0.1], [0.2, 0.45, 0.25], [0.6, 0.6, 0.62], [0.5, 0.1, 0.3]]
          blocks.put(V(cx, lvl * 2.6, cz), V(2.5, 2.55, 12), pal[Math.floor(R() * pal.length)])
        }
        solid(cx - 1.25, 0, cz - 6, cx + 1.25, stack * 2.6, cz + 6)
      }
    }
  }

  // ---- the waterfront: a railing along the quay, lamps on the promenade, piers, boats, buoys ----
  const gapAt = (axis, dir, v) => bridges.some((br) => br.axis === axis && br.dir === dir && Math.abs(br.line - v) < 10)
  const railY = 0.4
  for (const [axis, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
    for (let v = -ISLAND; v <= ISLAND; v += 2.5) {
      if (gapAt(axis, dir, v)) continue
      const p = axis === 'x' ? V(dir * (ISLAND + 0.6), railY, v) : V(v, railY, dir * (ISLAND + 0.6))
      blocks.put(p, V(0.07, 1.0, 0.07), [0.12, 0.11, 0.14])
      if (Math.round(v / 2.5) % 9 === 0) {
        // a promenade lamp
        blocks.put(p.clone().add(axis === 'x' ? V(-dir * 1.2, -railY, 0) : V(0, -railY, -dir * 1.2)), V(0.14, 5.2, 0.14), [0.1, 0.09, 0.12])
        lamps.put(p.clone().add(axis === 'x' ? V(-dir * 1.2, 4.9, 0) : V(0, 4.9, -dir * 1.2)), V(0.3, 0.3, 0.3), Math.round(v) % 2 ? [3.2, 1.6, 0.6] : [3.2, 0.5, 1.6])
      }
    }
    // the top rail, in runs between the bridge gaps
    let start = -ISLAND
    const ends = bridges.filter((br) => br.axis === axis && br.dir === dir).map((br) => br.line).sort((a, b) => a - b)
    for (const g of [...ends, ISLAND + 10]) {
      const a = start, b = Math.min(ISLAND, g - 10)
      if (b > a) {
        const mid = (a + b) / 2
        blocks.put(axis === 'x' ? V(dir * (ISLAND + 0.6), railY + 1.0, mid) : V(mid, railY + 1.0, dir * (ISLAND + 0.6)), axis === 'x' ? V(0.09, 0.09, b - a) : V(b - a, 0.09, 0.09), [0.12, 0.11, 0.14])
      }
      start = g + 10
    }
  }
  // piers off the quays, away from the bridges
  const piers = []
  for (const [axis, dir, v] of [['x', 1, 250], ['x', -1, -260], ['z', 1, 300], ['z', -1, -300], ['x', 1, -330], ['z', -1, 200]]) {
    if (gapAt(axis, dir, v)) continue
    const len = 26 + R() * 10
    const out0 = ISLAND + 1.2, out1 = out0 + len
    const c0 = (axis === 'x' ? V(dir * out0, 0, v) : V(v, 0, dir * out0)), c1 = axis === 'x' ? V(dir * out1, 0, v) : V(v, 0, dir * out1)
    const lo = c0.clone().min(c1), hi = c0.clone().max(c1)
    const wid = 5
    if (axis === 'x') {
      lo.z -= wid / 2
      hi.z += wid / 2
    } else {
      lo.x -= wid / 2
      hi.x += wid / 2
    }
    blocks.put(V((lo.x + hi.x) / 2, -0.3, (lo.z + hi.z) / 2), V(hi.x - lo.x, 0.35, hi.z - lo.z), [0.34, 0.22, 0.14])
    solid(lo.x, -0.3, lo.z, hi.x, 0.05, hi.z)
    for (let s = 2; s < len; s += 4) for (const side of [-1, 1]) {
      const p = axis === 'x' ? V(dir * (out0 + s), WATER - 1, v + side * (wid / 2 - 0.2)) : V(v + side * (wid / 2 - 0.2), WATER - 1, dir * (out0 + s))
      blocks.put(p, V(0.3, -0.3 - (WATER - 1), 0.3), [0.22, 0.14, 0.1])
    }
    piers.push({ axis, dir, v, out1, wid })
  }
  // boats: moored along the piers, and a few out on the river
  const boats = []
  for (const p of piers) {
    for (const side of [-1, 1]) {
      if (R() < 0.3) continue
      const along = ISLAND + 8 + R() * (p.out1 - ISLAND - 14)
      const off = p.v + side * (p.wid / 2 + 2)
      boats.push({ x: p.axis === 'x' ? p.dir * along : off, z: p.axis === 'x' ? off : p.dir * along, yaw: p.axis === 'x' ? Math.PI / 2 : 0, s: 0.8 + R() * 0.5, phase: R() * 6 })
    }
  }
  for (let i = 0; i < 10; i++) {
    const side = Math.floor(R() * 4), along = (R() - 0.5) * 2 * (FAR - 60), out = ISLAND + 40 + R() * (FAR - ISLAND - 80)
    const x = side === 0 ? out : side === 1 ? -out : along, z = side === 2 ? out : side === 3 ? -out : along
    if (bridges.some((br) => Math.abs((br.axis === 'x' ? z : x) - br.line) < 25)) continue
    boats.push({ x, z, yaw: side < 2 ? 0 : Math.PI / 2, s: 1 + R() * 0.8, phase: R() * 6 })
  }
  const BOAT = [[0.85, 0.84, 0.8], [0.6, 0.12, 0.1], [0.1, 0.16, 0.32], [0.12, 0.4, 0.42], [0.2, 0.2, 0.22]]
  const hullMesh = new THREE.InstancedMesh(hullGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.max(1, boats.length))
  const cabinMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.1, 2.6).translate(0, 2.35, -0.6), new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.max(1, boats.length))
  boats.forEach((b, i) => {
    hullMesh.setColorAt(i, new THREE.Color().setRGB(...BOAT[Math.floor(R() * BOAT.length)], THREE.SRGBColorSpace))
    cabinMesh.setColorAt(i, new THREE.Color().setRGB(0.82, 0.8, 0.76, THREE.SRGBColorSpace))
  })
  for (const m of [hullMesh, cabinMesh]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.frustumCulled = false
    group.add(m)
  }
  // channel buoys, red and green
  for (let i = 0; i < 24; i++) {
    const side = i % 4, along = (R() - 0.5) * 2 * (FAR - 30), out = (ISLAND + FAR) / 2 + (R() - 0.5) * 60
    const x = side === 0 ? out : side === 1 ? -out : along, z = side === 2 ? out : side === 3 ? -out : along
    blocks.put(V(x, WATER - 0.4, z), V(0.8, 1.6, 0.8), i % 2 ? [0.6, 0.08, 0.08] : [0.08, 0.4, 0.14])
    lamps.put(V(x, WATER + 1.5, z), V(0.25, 0.25, 0.25), i % 2 ? [4, 0.3, 0.3] : [0.3, 4, 0.8])
  }

  // ---- parks: trees in greens, a few conifers, bushes along the paths, a fountain in the middle ----
  const GREENS = [[0.18, 0.42, 0.16], [0.12, 0.34, 0.2], [0.32, 0.46, 0.14], [0.1, 0.3, 0.26], [0.4, 0.5, 0.18], [0.24, 0.38, 0.1]]
  const treeM = [], treeC = [], pineM = [], pineC = []
  const bushes = new Kit(new THREE.IcosahedronGeometry(1, 0))
  const stone = [0.46, 0.44, 0.46]
  for (const park of parks) {
    const h = park.size / 2
    const n = 7 + Math.floor(R() * 5)
    for (let i = 0; i < n; i++) {
      let x, z, tries = 0
      do {
        x = (R() - 0.5) * (park.size - 5)
        z = (R() - 0.5) * (park.size - 5)
        tries++
      } while ((Math.abs(x) < 2.2 || Math.abs(z) < 2.2) && tries < 8)
      const s = 1.1 + R() * 0.6
      const m = new THREE.Matrix4().compose(V(park.cx + x, 0.3, park.cz + z), _q.setFromAxisAngle(_up, R() * 6.28), V(s, s, s))
      const col = new THREE.Color().setRGB(...GREENS[Math.floor(R() * GREENS.length)], THREE.SRGBColorSpace)
      if (R() < 0.25) {
        pineM.push(m)
        pineC.push(col)
      } else {
        treeM.push(m)
        treeC.push(col)
      }
    }
    for (let i = 0; i < 10; i++) {
      const a = R() * Math.PI * 2, r = h - 3.4
      bushes.put(V(park.cx + Math.cos(a) * r * (Math.abs(Math.cos(a)) > 0.7 ? 1 : 0.95), 0.6, park.cz + Math.sin(a) * r), V(0.9 + R() * 0.4, 0.6, 0.9 + R() * 0.4), GREENS[Math.floor(R() * GREENS.length)], R() * 6)
    }
    // the fountain: a stone basin, the water, a jet
    blocks.put(V(park.cx, 0.3, park.cz), V(4.4, 0.55, 4.4), stone)
    lamps.put(V(park.cx, 0.86, park.cz), V(1.9, 0.04, 1.9), [0.3, 0.7, 1.2])
    beams.beam(V(park.cx, 0.8, park.cz), V(park.cx, 3.6, park.cz), 0.18, [0.7, 0.85, 1.0])
    solid(park.cx - 2.2, 0, park.cz - 2.2, park.cx + 2.2, 0.85, park.cz + 2.2)
  }
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true })
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x2a1d1c, roughness: 0.9 })
  if (treeM.length) {
    group.add(chunked(trunkGeometry(), barkMat, treeM, null, { far: { geo: trunkGeometry(true), dist: 70 } }))
    group.add(chunked(treeGeometry(), leafMat, treeM, treeC, { far: { geo: treeGeometry(true), dist: 70 } }))
  }
  if (pineM.length) {
    const pine = mergeGeometries([0, 1, 2].map((k) => new THREE.ConeGeometry(1.6 - k * 0.4, 2.2, 7).translate(0, 2.6 + k * 1.5, 0)))
    group.add(chunked(pine, leafMat, pineM, pineC))
    group.add(chunked(new THREE.CylinderGeometry(0.12, 0.18, 2.2, 6).translate(0, 1.1, 0), barkMat, pineM))
  }

  group.add(beams.build(steel), blocks.build(steel), masts.build(steel), jibs.build(steel), bushes.build(leafMat), lamps.build(glow, true))

  const m4 = new THREE.Matrix4()
  return {
    group,
    colliders,
    update(time) {
      // boats ride the swell
      boats.forEach((b, i) => {
        const bob = Math.sin(time * 0.9 + b.phase) * 0.18
        const roll = Math.sin(time * 0.7 + b.phase * 2) * 0.04
        _q.setFromEuler(new THREE.Euler(roll, b.yaw, roll * 0.5))
        m4.compose(V(b.x, WATER - 0.7 + bob, b.z), _q, V(b.s, b.s, b.s))
        hullMesh.setMatrixAt(i, m4)
        cabinMesh.setMatrixAt(i, m4)
      })
      hullMesh.instanceMatrix.needsUpdate = true
      cabinMesh.instanceMatrix.needsUpdate = true
    },
  }
}
