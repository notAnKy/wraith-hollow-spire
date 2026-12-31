import { phone } from '../core/device.js'
import * as THREE from 'three/webgpu'
import { N, HALF } from '../world/extent.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, select, vec3, float, step, abs, fract, positionLocal, normalLocal, instanceIndex, sin, dot, max } from 'three/tsl'

const SPAN = 2 * HALF + 20 // lanes run the full length of every street

// One car, facing +z, wheels on y = 0. Per-vertex `part`: 0 paint, 1 headlight, 2 tail light,
// 3 underglow, 4 glass, 5 tyre and black trim, 6 chrome, 7 number plate, 8 taxi sign.
// type: sedan, compact (a hatchback), van, pickup. { taxi } adds the roof sign; { far } is the
// cheap stand-in drawn past ~60 m. { patrol } adds a light bar (parts 9 and 10), { glow } a rim of
// underglow wide enough to see from the roofs; both are for the car chase (city/chase.js).
export const CAR_TYPES = ['sedan', 'compact', 'van', 'pickup']
// half length, half width, height of each body: what you bump into
export const CAR_SIZE = { sedan: [2.32, 0.95, 1.4], compact: [1.97, 0.9, 1.45], van: [2.47, 1.0, 2.05], pickup: [2.57, 0.97, 1.53] }
const SPECS = {
  sedan: {
    body: [[-2.25, 0.32], [2.25, 0.32], [2.28, 0.72], [1.95, 0.86], [0.95, 0.94], [0.42, 1.36], [-0.86, 1.38], [-1.46, 0.98], [-2.2, 0.93], [-2.28, 0.7]],
    glass: [[0.88, 0.97], [0.44, 1.31], [-0.82, 1.33], [-1.36, 0.99]],
    L: 2.25, W: 1.82, wz: 1.42, head: 0.74, tail: 0.8, seams: [0.45, -0.35, -1.15], mirror: 0.62, pillar: [-0.2, 1.14, 0.36], roof: 1.38,
  },
  compact: {
    body: [[-1.9, 0.32], [1.9, 0.32], [1.93, 0.72], [1.65, 0.86], [0.85, 0.94], [0.35, 1.42], [-1.3, 1.44], [-1.85, 1.1], [-1.93, 0.7]],
    glass: [[0.78, 0.98], [0.37, 1.37], [-1.22, 1.39], [-1.72, 1.08]],
    L: 1.9, W: 1.74, wz: 1.2, head: 0.76, tail: 0.95, seams: [0.4, -0.5], mirror: 0.55, pillar: [-0.4, 1.17, 0.38], roof: 1.44,
  },
  van: {
    body: [[-2.4, 0.35], [2.4, 0.35], [2.45, 0.8], [2.2, 1.05], [1.65, 1.95], [-2.4, 2.02], [-2.45, 0.75]],
    glass: [[2.12, 1.1], [1.64, 1.86], [0.95, 1.88], [0.95, 1.1]],
    L: 2.4, W: 1.96, wz: 1.55, head: 0.82, tail: 1.25, seams: [0.95, -0.35, -2.0], mirror: 1.15, pillar: null, roof: 2.02,
  },
  pickup: {
    body: [[-2.5, 0.35], [2.4, 0.35], [2.45, 0.78], [2.1, 0.95], [1.0, 1.0], [0.55, 1.5], [-0.55, 1.52], [-0.75, 1.02], [-2.5, 1.02], [-2.55, 0.7]],
    glass: [[0.95, 1.02], [0.52, 1.46], [-0.5, 1.48], [-0.66, 1.04]],
    L: 2.45, W: 1.9, wz: 1.6, head: 0.8, tail: 0.85, seams: [0.5, -0.25, -0.78], mirror: 0.5, pillar: [0.0, 1.25, 0.4], roof: 1.52, bed: true,
  },
}

export function carGeometry({ type = 'sedan', taxi = false, far = false, patrol = false, glow = false } = {}) {
  const S = SPECS[type] ?? SPECS.sedan
  const parts = []
  const tag = (g, part) => {
    if (g.attributes.uv) g.deleteAttribute('uv')
    g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1))
    parts.push(g.index ? g.toNonIndexed() : g)
  }
  const extrudeProfile = (pts, width, part, bevel = 0.06) => {
    const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)))
    const g = new THREE.ExtrudeGeometry(shape, bevel > 0 ? { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 } : { depth: width, bevelEnabled: false })
    // profile is in the XY plane (x = along the car); turn it so the car runs along z and is centred
    g.translate(0, 0, -(bevel > 0 ? width - bevel * 2 : width) / 2)
    g.rotateY(-Math.PI / 2)
    tag(g, part)
  }
  const box = (w, h, d, x, y, z, part) => tag(new THREE.BoxGeometry(w, h, d).translate(x, y, z), part)
  const hw = S.W / 2, wx = hw - 0.11
  if (far) {
    extrudeProfile(S.body, S.W, 0, 0)
    extrudeProfile(S.glass, S.W + 0.02, 4, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tag(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 6).rotateZ(Math.PI / 2).translate(sx * wx, 0.36, sz * S.wz), 5)
    box(S.W - 0.3, 0.12, 0.05, 0, S.head, S.L + 0.04, 1)
    box(S.W - 0.2, 0.1, 0.05, 0, S.tail, -S.L - 0.04, 2)
    if (taxi) box(0.6, 0.16, 0.25, 0, S.roof + 0.09, -0.2, 8)
    return mergeGeometries(parts)
  }
  extrudeProfile(S.body, S.W, 0)
  // glass house, a touch wider than the body so the side windows show
  extrudeProfile(S.glass, S.W + 0.04, 4, 0.02)
  // a chrome beltline under the side windows
  const gy = Math.min(...S.glass.map((q) => q[1])), gz0 = Math.min(...S.glass.map((q) => q[0])), gz1 = Math.max(...S.glass.map((q) => q[0]))
  for (const sx of [-1, 1]) box(0.02, 0.035, gz1 - gz0, sx * (hw + 0.025), gy - 0.01, (gz0 + gz1) / 2, 6)
  // wheels: tyres, chrome rims, a dark hub, and an arch of black trim over each
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      tag(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16).rotateZ(Math.PI / 2).translate(sx * wx, 0.36, sz * S.wz), 5)
      tag(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12).rotateZ(Math.PI / 2).translate(sx * (wx + 0.01), 0.36, sz * S.wz), 6)
      tag(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8).rotateZ(Math.PI / 2).translate(sx * (wx + 0.02), 0.36, sz * S.wz), 5)
      // five dark spokes across the chrome rim
      for (let k = 0; k < 5; k++) tag(new THREE.BoxGeometry(0.03, 0.05, 0.34).translate(0, 0, 0.085).rotateX((k * Math.PI * 2) / 5).translate(sx * (wx + 0.155), 0.36, sz * S.wz), 5)
      tag(new THREE.TorusGeometry(0.43, 0.045, 4, 14, Math.PI).rotateY(Math.PI / 2).translate(sx * (hw + 0.005), 0.36, sz * S.wz), 5)
    }
  }
  // panel seams in ink: door gaps, the body crease, the sill
  for (const sx of [-1, 1]) {
    const x = sx * (hw + 0.007)
    for (const z of S.seams) box(0.012, 0.5, 0.018, x, 0.67, z, 5)
    box(0.012, 0.018, S.L * 1.85, x, 0.76, 0, 5)
    box(0.02, 0.06, S.L * 1.3, sx * hw, 0.36, 0, 5)
    for (const z of S.seams.slice(0, 2)) box(0.03, 0.035, 0.13, sx * (hw + 0.015), 0.86, z - 0.33, 6)
    if (S.pillar) box(0.04, S.pillar[2], 0.08, sx * (hw + 0.025), S.pillar[1], S.pillar[0], 5)
    box(0.14, 0.09, 0.18, sx * (hw + 0.09), S.head + 0.3, S.mirror, 5)
  }
  box(S.W + 0.04, 0.16, 0.16, 0, 0.42, S.L + 0.02, 5) // bumpers
  box(S.W + 0.04, 0.16, 0.16, 0, 0.42, -S.L - 0.02, 5)
  box(0.44, 0.12, 0.06, -hw + 0.31, S.head, S.L + 0.02, 1) // headlights
  box(0.44, 0.12, 0.06, hw - 0.31, S.head, S.L + 0.02, 1)
  box(0.12, 0.06, 0.05, -hw + 0.03, S.head - 0.14, S.L, 1) // indicators
  box(0.12, 0.06, 0.05, hw - 0.03, S.head - 0.14, S.L, 1)
  if (type === 'van') {
    for (const sx of [-1, 1]) box(0.14, 0.5, 0.06, sx * (hw - 0.12), S.tail, -S.L - 0.03, 2) // tall tail lamps
  } else box(S.W - 0.22, 0.1, 0.06, 0, S.tail, -S.L - 0.03, 2) // tail light bar
  box(0.5, 0.08, 0.04, 0, S.head - 0.14, S.L + 0.05, 6) // grille
  box(0.5, 0.012, 0.03, 0, S.head - 0.08, S.L + 0.05, 5)
  box(0.48, 0.12, 0.02, 0, 0.42, S.L + 0.11, 7) // number plates
  box(0.48, 0.12, 0.02, 0, 0.62, -S.L - 0.06, 7)
  tag(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8).rotateX(Math.PI / 2).translate(0.55, 0.3, -S.L - 0.05), 6) // exhaust
  box(S.W - 0.12, 0.05, S.L * 1.78, 0, 0.18, 0, 3) // underglow
  if (S.bed) {
    // the open bed: a dark liner and the tailgate's top rail
    box(S.W - 0.2, 0.04, 1.65, 0, 1.03, -1.62, 5)
    box(S.W - 0.1, 0.06, 0.08, 0, 1.06, -S.L - 0.01, 6)
  }
  if (type === 'van') {
    // roof rack and a side door rail
    for (const z of [-1.6, -0.6, 0.4]) box(S.W - 0.3, 0.05, 0.06, 0, S.roof + 0.08, z, 6)
    for (const sx of [-1, 1]) box(0.02, 0.04, 2.0, sx * (hw + 0.01), 1.55, -1.0, 5)
  }
  if (patrol) {
    box(0.6, 0.15, 0.3, -0.36, S.roof + 0.1, -0.2, 9)
    box(0.6, 0.15, 0.3, 0.36, S.roof + 0.1, -0.2, 10)
    box(1.36, 0.04, 0.34, 0, S.roof + 0.01, -0.2, 5)
  }
  if (glow) box(S.W + 0.5, 0.03, S.L * 2 + 0.7, 0, 0.1, 0, 3)
  if (taxi) {
    box(0.62, 0.17, 0.26, 0, S.roof + 0.09, -0.2, 8) // roof sign
    box(0.66, 0.03, 0.3, 0, S.roof + 0.01, -0.2, 5)
  }
  return mergeGeometries(parts)
}

// City paints (linear): black, oxblood, teal, slate, cream, navy, forest, mustard, burgundy,
// silver, off-white, orange, plum, sky blue, olive.
export const CAR_PAINTS = [[0.03, 0.03, 0.04], [0.26, 0.04, 0.06], [0.04, 0.16, 0.2], [0.14, 0.15, 0.2], [0.55, 0.5, 0.38], [0.03, 0.05, 0.16],
  [0.04, 0.14, 0.07], [0.5, 0.34, 0.04], [0.18, 0.02, 0.06], [0.42, 0.43, 0.46], [0.7, 0.68, 0.64], [0.6, 0.18, 0.03], [0.2, 0.06, 0.2], [0.2, 0.36, 0.55], [0.22, 0.24, 0.1]]

// How each part of a car looks. Shared by moving traffic and parked cars; `paint` is a vec3 node.
// Drawn like a comic: flat paint with a hard shine band on the hood and roof, dark glass with a
// diagonal glint, chrome, pale plates, a glowing taxi sign.
export function carSurface(mat, paint, headColor, underColor, tailColor = vec3(5.0, 0.15, 0.2)) {
  const part = attribute('part', 'float')
  const is = (v) => step(abs(part.sub(v)), 0.5)
  const pl = positionLocal
  const glass = vec3(0.02, 0.025, 0.05)
  mat.colorNode = paint.mul(is(0)).add(glass.mul(is(4))).add(vec3(0.03).mul(is(5))).add(vec3(0.62).mul(is(6)))
    .add(vec3(0.72, 0.7, 0.6).mul(is(7))).add(vec3(0.05).mul(is(1).add(is(2)).add(is(3)).add(is(8))))
  mat.roughnessNode = float(0.4)
  mat.metalnessNode = float(0)
  // a hard shine stripe across the hood and roof, and two glints on the glass
  const up = step(0.6, normalLocal.y)
  const band = (x, a, b) => step(a, x).mul(step(x, b))
  const shine = up.mul(band(fract(pl.z.mul(0.42).add(pl.x.mul(0.25))), 0.2, 0.34)).mul(is(0))
  const g = fract(pl.z.mul(0.9).add(pl.y.mul(1.4)))
  const glint = band(g, 0.18, 0.3).add(band(g, 0.4, 0.45)).mul(is(4))
  // One car in five wears twin racing stripes over the hood and roof, another one in five a contrasting
  // roof. They're painted as their own flat light so they read on any paint (parked cars' paint
  // comes from their instance colour, which multiplies the base colour).
  const hc = fract(sin(instanceIndex.toFloat().mul(12.9898).add(4.1)).mul(43758.5453))
  const lum = dot(paint, vec3(0.3, 0.59, 0.11))
  const top = step(0.55, normalLocal.y)
  const stripe = step(hc, 0.2).mul(step(0.05, abs(pl.x))).mul(step(abs(pl.x), 0.17)).mul(top).mul(is(0))
  const roof = step(0.2, hc).mul(step(hc, 0.4)).mul(step(1.2, pl.y)).mul(top).mul(is(0))
  const stripeCol = select(lum.lessThan(0.25), vec3(0.75, 0.73, 0.68), vec3(0.02, 0.02, 0.03))
  const roofCol = select(fract(hc.mul(7.0)).lessThan(0.5), vec3(0.62, 0.6, 0.55), vec3(0.02, 0.02, 0.03))
  mat.colorNode = mat.colorNode.mul(float(1).sub(max(stripe, roof)))
  mat.emissiveNode = headColor.mul(is(1)).add(tailColor.mul(is(2))).add(underColor.mul(is(3)))
    .add(vec3(0.3, 0.28, 0.38).mul(shine).mul(float(1).sub(stripe))).add(vec3(0.3, 0.34, 0.5).mul(glint))
    .add(vec3(0.06, 0.06, 0.05).mul(is(7))).add(vec3(3.2, 2.0, 0.4).mul(is(8)))
    .add(stripeCol.mul(stripe).mul(0.55)).add(roofCol.mul(roof).mul(0.45))
}

// Someone comes tearing down the middle of the street: the cars on it pull over a little, and one that
// is crossing hops over him, tyres off the ground, like a car in a comic.
// a: { x, z, dx, dz, turn }
function giveWay(p, c, a) {
  if (c.kind !== 0) return
  const rx = p.x - a.x, rz = p.z - a.z
  if (Math.abs(rx) > 34 || Math.abs(rz) > 34) return
  const same = (Math.abs(a.dx) > 0.7) === (c.axis === 0)
  const side = c.axis === 0 ? rz : rx, along = Math.abs(c.axis === 0 ? rx : rz)
  if (same && Math.abs(side) < 5) {
    const u = 1 - along / 34, k = u * u * (3 - 2 * u) * 1.0
    if (c.axis === 0) p.z += Math.sign(side) * k
    else p.x += Math.sign(side) * k
  }
  if (!same || a.turn) {
    const u = 1 - Math.hypot(rx, rz) / 10
    if (u > 0) p.y += u * u * (3 - 2 * u) * 2.9
  }
}

export function buildTraffic(R) {
  const cars = []
  const lane = (c, y, side, axis, dir, speed, n, kind) => {
    for (let j = 0; j < n; j++) {
      cars.push({ c: c + side, y, axis, dir, speed: speed * (0.9 + R() * 0.2), offset: (j / n) * SPAN + R() * 30, kind, paint: R(), bob: R() * 20 })
    }
  }
  // Street level: two opposing lanes on every street, both directions of the grid.
  for (let k = -N - 1; k <= N; k++) {
    const c = k * 44 + 22
    for (const axis of [0, 1]) {
      lane(c, 0, -2.6, axis, 1, 13 + R() * 6, 3, 0)
      lane(c, 0, 2.6, axis, -1, 13 + R() * 6, 3, 0)
    }
  }
  // Sky lanes: flying traffic stacked above some streets.
  for (let i = 0; i < 18; i++) {
    const k = Math.floor(R() * 13) - 7
    lane(k * 44 + 22, 40 + Math.floor(R() * 4) * 18, (R() - 0.5) * 6, R() < 0.5 ? 0 : 1, R() < 0.5 ? 1 : -1, 35 + R() * 25, 5, 1 + Math.floor(R() * 2))
  }

  // a share of the street cars are taxis
  for (const c of cars) {
    c.taxi = c.kind === 0 && c.paint < 0.16
    // a mix of bodies on the street; the flying traffic and taxis are sedans
    const t = R()
    c.type = c.taxi || c.kind > 0 ? 'sedan' : t < 0.38 ? 'sedan' : t < 0.65 ? 'compact' : t < 0.82 ? 'van' : 'pickup'
  }
  // Four batches: detailed and far, sedan and taxi. Each frame the cars nearest the camera go into
  // the detailed ones, everyone else into the cheap stand-ins.
  const NEAR = 40, NEAR2 = 70 * 70
  const mat = new THREE.MeshStandardNodeMaterial()
  const kind = attribute('aInfo', 'vec2').x
  const paintV = attribute('aInfo', 'vec2').y
  const TAXI = vec3(0.62, 0.42, 0.05)
  let paintCol = vec3(...CAR_PAINTS[CAR_PAINTS.length - 1])
  for (let i = CAR_PAINTS.length - 2; i >= 0; i--) paintCol = select(paintV.lessThan(0.16 + (0.84 * (i + 1)) / CAR_PAINTS.length), vec3(...CAR_PAINTS[i]), paintCol)
  paintCol = select(paintV.lessThan(0.16), TAXI, paintCol)
  const head = select(kind.lessThan(0.5), vec3(7.0, 6.4, 5.4), select(kind.lessThan(1.5), vec3(0.8, 4.0, 5.0), vec3(5.0, 0.6, 2.5)))
  const under = select(kind.lessThan(0.5), vec3(0.0), select(kind.lessThan(1.5), vec3(0.2, 1.6, 2.0), vec3(2.0, 0.2, 1.0)))
  carSurface(mat, paintCol, head, under)
  const batch = (geo, cap) => {
    const info = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2)
    info.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aInfo', info)
    const mesh = new THREE.InstancedMesh(geo, mat, cap)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.count = 0
    return { mesh, info, n: 0 }
  }
  // a batch per body type, near (detailed) and far (stand-in), and the taxis
  const count = (pred) => Math.max(1, cars.filter(pred).length)
  const sets = {}
  for (const type of CAR_TYPES) {
    sets[type + ':near'] = batch(carGeometry({ type }), NEAR)
    sets[type + ':far'] = batch(carGeometry({ type, far: true }), count((c) => c.type === type && !c.taxi))
  }
  sets['taxi:near'] = batch(carGeometry({ taxi: true }), NEAR)
  sets['taxi:far'] = batch(carGeometry({ taxi: true, far: true }), count((c) => c.taxi))
  const group = new THREE.Group()
  for (const k in sets) group.add(sets[k].mesh)

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)
  const up = new THREE.Vector3(0, 1, 0)
  // solid boxes for the street cars near the camera, rebuilt every frame (they carry their velocity)
  const boxes = []
  const pool = []
  return {
    mesh: group,
    boxes,
    // guests: cars that don't belong to the traffic (city/chase.js). avoid: where they are, so the
    // street makes way; boxes: solid ones to add
    update(time, cam, guests) {
      boxes.length = 0
      for (const k in sets) sets[k].n = 0
      let nearUsed = 0
      for (const c of cars) {
        const t = ((((c.offset + time * c.speed) % SPAN) + SPAN) % SPAN) - SPAN / 2
        const along = t * c.dir
        const bob = c.kind > 0 ? Math.sin(time * 1.3 + c.bob) * 0.4 : 0
        if (c.axis === 0) p.set(along, c.y + bob, c.c)
        else p.set(c.c, c.y + bob, along)
        for (const a of guests.avoid) giveWay(p, c, a)
        // the model faces +z; turn it to face its direction of travel
        const yaw = c.axis === 0 ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : c.dir > 0 ? 0 : Math.PI
        q.setFromAxisAngle(up, yaw)
        m.compose(p, q, one)
        if (c.kind === 0 && cam && Math.abs(p.x - cam.x) < 45 && Math.abs(p.z - cam.z) < 45) {
          const [hl, hw, h] = CAR_SIZE[c.type] ?? CAR_SIZE.sedan
          const b = (pool[boxes.length] ??= { min: [0, 0, 0], max: [0, 0, 0], kind: 'car', vx: 0, vz: 0 })
          const ex = c.axis === 0 ? hl : hw, ez = c.axis === 0 ? hw : hl
          b.min[0] = p.x - ex
          b.min[1] = p.y
          b.min[2] = p.z - ez
          b.max[0] = p.x + ex
          b.max[1] = p.y + h
          b.max[2] = p.z + ez
          b.vx = c.axis === 0 ? c.speed * c.dir : 0
          b.vz = c.axis === 0 ? 0 : c.speed * c.dir
          boxes.push(b)
        }
        const close = cam && nearUsed < NEAR && p.distanceToSquared(cam) < NEAR2
        const set = sets[(c.taxi ? 'taxi' : c.type) + (close ? ':near' : ':far')]
        if (close && set.n >= NEAR) continue
        if (close) nearUsed++
        set.mesh.setMatrixAt(set.n, m)
        set.info.setXY(set.n, c.kind, c.taxi ? 0.05 : 0.16 + c.paint * 0.84)
        set.n++
      }
      for (const b of guests.boxes) boxes.push(b)
      for (const k in sets) {
        const st = sets[k]
        st.mesh.count = st.n
        if (phone) st.mesh.visible = st.n > 0
        st.mesh.instanceMatrix.needsUpdate = true
        st.info.needsUpdate = true
      }
    },
  }
}
