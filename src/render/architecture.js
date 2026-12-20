import * as THREE from 'three/webgpu'
import { facadeOf } from '../world/facade.js'
import { N, REACH } from '../world/extent.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Batch, propMaterial } from './props.js'
import { STYLE } from '../world/style.js'

// Real geometry that turns boxes into buildings: cornices, string courses, gothic buttresses,
// shop awnings, streetlamps and gargoyles.

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const LAMP_SIDE = 9.0 // pole distance from street centre; the head hangs out over the kerb at 7.5
const LAMP_SPACING = 22
const LAMP_MAG = [3.4, 0.35, 1.5]
const LAMP_AMBER = [3.4, 1.4, 0.4]

// A crouched stone gargoyle, facing -Z, sitting on y = 0. Roughly 1.4 m tall.
function gargoyleGeometry() {
  const parts = []
  const put = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)))
    parts.push(geo)
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
  const cone = (r, h) => new THREE.ConeGeometry(r, h, 5)
  put(box(0.62, 0.55, 0.8), 0, 0.3, 0.08, -0.25) // haunches
  put(box(0.5, 0.5, 0.45), 0, 0.68, -0.24, 0.3) // chest, leaning out
  put(box(0.34, 0.3, 0.4), 0, 0.98, -0.44, 0.15) // head
  put(box(0.22, 0.14, 0.26), 0, 0.92, -0.7, 0.1) // snout
  put(cone(0.06, 0.34), -0.13, 1.2, -0.36, -0.6, 0, 0.3) // horns
  put(cone(0.06, 0.34), 0.13, 1.2, -0.36, -0.6, 0, -0.3)
  put(box(0.13, 0.5, 0.13), -0.18, 0.25, -0.42) // forelegs
  put(box(0.13, 0.5, 0.13), 0.18, 0.25, -0.42)
  put(box(0.07, 0.95, 0.75), -0.36, 0.85, 0.2, 0.15, 0, 0.28) // folded wings
  put(box(0.07, 0.95, 0.75), 0.36, 0.85, 0.2, 0.15, 0, -0.28)
  put(cone(0.07, 0.45), -0.48, 1.45, 0.32, 0.2, 0, 0.35) // wing tips
  put(cone(0.07, 0.45), 0.48, 1.45, 0.32, 0.2, 0, -0.35)
  put(cone(0.08, 0.7), 0, 0.15, 0.62, 1.3) // tail
  return mergeGeometries(parts)
}

export function buildArchitecture(boxes, R, surfaces) {
  const unit = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const cornices = new Batch(unit())
  const fins = new Batch(unit())
  const piers = new Batch(unit())
  const pierCaps = new Batch(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0))
  const awnings = new Batch(unit())
  const poles = new Batch(new THREE.CylinderGeometry(0.07, 0.11, 1, 6).translate(0, 0.5, 0))
  const arms = new Batch(unit())
  const heads = new Batch(unit())
  const gargoyles = new Batch(gargoyleGeometry())
  const eyes = new Batch(new THREE.BoxGeometry(0.05, 0.035, 0.03))

  const slab = (batch, x0, y0, z0, x1, y1, z1, color) =>
    batch.add(V((x0 + x1) / 2, y0, (z0 + z1) / 2), V(x1 - x0, y1 - y0, z1 - z0), color)

  // A ring of slabs around a box at height y, sticking out by `out`.
  const band = (batch, b, y, h, out, color) => {
    const [x0, , z0] = b.min
    const [x1, , z1] = b.max
    slab(batch, x0 - out, y, z0 - out, x1 + out, y + h, z0 + 0.3, color)
    slab(batch, x0 - out, y, z1 - 0.3, x1 + out, y + h, z1 + out, color)
    slab(batch, x0 - out, y, z0 - out, x0 + 0.3, y + h, z1 + out, color)
    slab(batch, x1 - 0.3, y, z0 - out, x1 + out, y + h, z1 + out, color)
  }

  const faces = (b) => [
    { n: [1, 0], at: b.max[0], lo: b.min[2], hi: b.max[2], x: true },
    { n: [-1, 0], at: b.min[0], lo: b.min[2], hi: b.max[2], x: true },
    { n: [0, 1], at: b.max[2], lo: b.min[0], hi: b.max[0], x: false },
    { n: [0, -1], at: b.min[2], lo: b.min[0], hi: b.max[0], x: false },
  ]
  // A point on face f, `along` metres from its low end, `out` metres off the wall.
  const onFace = (f, along, out) =>
    f.x ? [f.at + f.n[0] * out, f.lo + along] : [f.lo + along, f.at + f.n[1] * out]

  for (const b of boxes) {
    if (b.kind !== 'tower' && b.kind !== 'gothic' && b.kind !== 'spire') continue
    const H = b.max[1] - b.min[1]
    const top = b.max[1]
    const stone = b.style === STYLE.stone
    const glass = b.style === STYLE.glass
    const tone = b.tint.map((v) => v * (stone ? 1.25 : 1.1))
    const ground = b.min[1] < 1

    // Crowning cornice: overhangs the wall and rises as a parapet above the roof.
    if (H > 6) band(cornices, b, top - 0.45, 0.7, glass ? 0.2 : 0.45, glass ? [0.1, 0.09, 0.16] : tone)

    // A ledge over the shopfronts.
    if (ground && !b.landmark) band(cornices, b, 4.4, 0.35, 0.35, tone.map((v) => v * 0.9))

    // A real ledge under every floor's windows (matches the window layout in city-materials.js):
    // it catches the light on top and throws a shadow line below, so facades have relief, not paint.
    if (H > 10) {
      const fac = facadeOf(b)
      const sillAt = fac.my * fac.floorH - 0.05
      const fh = fac.floorH
      for (let k = 2; b.min[1] + k * fh + sillAt < top - 2; k++) {
        band(glass ? fins : cornices, b, b.min[1] + k * fh + sillAt, glass ? 0.06 : 0.13, glass ? 0.07 : 0.16, glass ? [0.12, 0.11, 0.16] : tone.map((v) => v * 1.1))
      }
    }

    // Stone: a string course every four floors.
    if (stone && H > 20) {
      const fh4 = facadeOf(b).floorH * 4
      for (let y = fh4; y < H - 4; y += fh4) band(cornices, b, b.min[1] + y - 0.15, 0.3, 0.22, tone)
    }

    // Gothic: buttresses between every third bay of windows, each with a pointed cap.
    if (b.kind === 'gothic' && H > 12) {
      for (const f of faces(b)) {
        const len = f.hi - f.lo
        const colW = len / Math.max(1, Math.floor(len / 2.6))
        for (let along = colW * 3; along < len - 1.5; along += colW * 3) {
          const [px, pz] = onFace(f, along, 0.45)
          const sx = f.x ? 0.9 : 1.1
          const sz = f.x ? 1.1 : 0.9
          const ph = H - 2.8
          piers.add(V(px, b.min[1], pz), V(sx, ph, sz), tone)
          pierCaps.add(V(px, b.min[1] + ph, pz), V(1.2, 2.2, 1.2), tone)
        }
      }
    }

    // Shop awnings on some ground-floor bays.
    if (ground && H > 8 && !b.landmark) {
      for (const f of faces(b)) {
        const len = f.hi - f.lo
        const bays = Math.max(1, Math.floor(len / 4.2))
        const sw = len / bays
        for (let i = 0; i < bays; i++) {
          if (R() > 0.3) continue
          const [ax, az] = onFace(f, (i + 0.5) * sw, 0.75)
          const w = sw * 0.86
          const color = R() < 0.5 ? [0.32, 0.06, 0.18] : R() < 0.5 ? [0.05, 0.18, 0.2] : [0.2, 0.12, 0.3]
          awnings.add(V(ax, 3.15, az), f.x ? V(1.5, 0.12, w) : V(w, 0.12, 1.5), color)
        }
      }
    }
  }

  // Streetlamps: same layout as the light pools in the street shader.
  const lampLights = []
  const lampSpots = []
  const solids = boxes.filter((b) => b.kind !== 'ground' && b.min[1] < 1)
  const blocked = (x, z) => solids.some((b) => x > b.min[0] - 0.6 && x < b.max[0] + 0.6 && z > b.min[2] - 0.6 && z < b.max[2] + 0.6)
  const POLE = [0.1, 0.09, 0.13]
  for (let k = -N - 1; k <= N; k++) {
    const c = k * 44 + 22
    for (let j = -Math.ceil(REACH / LAMP_SPACING); j <= Math.ceil(REACH / LAMP_SPACING); j++) {
      const along = j * LAMP_SPACING + 11
      if (Math.abs(along) > REACH) continue
      const color = ((j % 3) + 3) % 3 === 0 ? LAMP_MAG : LAMP_AMBER
      for (const side of [-1, 1]) {
        // street running along z (lamp offset in x), then along x (offset in z)
        for (const axisZ of [true, false]) {
          const px = axisZ ? c + side * LAMP_SIDE : along
          const pz = axisZ ? along : c + side * LAMP_SIDE
          if (blocked(px, pz)) continue
          poles.add(V(px, 0, pz), V(1, 7.4, 1), POLE)
          const ax = axisZ ? px - side * 0.8 : px
          const az = axisZ ? pz : pz - side * 0.8
          arms.add(V(ax, 7.25, az), axisZ ? V(1.7, 0.12, 0.12) : V(0.12, 0.12, 1.7), POLE)
          const hx = axisZ ? px - side * 1.5 : px
          const hz = axisZ ? pz : pz - side * 1.5
          heads.add(V(hx, 7.0, hz), axisZ ? V(0.7, 0.16, 0.36) : V(0.36, 0.16, 0.7), color)
          lampLights.push({ p: V(hx, 6.6, hz), color: new THREE.Color(color[0], color[1], color[2]).multiplyScalar(1 / Math.max(...color)), intensity: 45, distance: 20 })
          lampSpots.push({ x: px, z: pz, axisZ, side })
        }
      }
    }
  }

  // Traffic lights on the corners of every crossing: a pole, an arm over the road, a signal head.
  // One street shows green while the crossing street shows red.
  const sigPoles = new Batch(new THREE.CylinderGeometry(0.1, 0.13, 1, 8).translate(0, 0.5, 0))
  const sigArms = new Batch(unit())
  const sigHeads = new Batch(unit())
  const sigLamps = new Batch(new THREE.SphereGeometry(1, 10, 8))
  const GREEN = [0.4, 5.0, 1.6], RED = [5.0, 0.25, 0.15], OFF = [0.04, 0.04, 0.05]
  for (let i = -N - 1; i <= N; i++) {
    for (let j = -N - 1; j <= N; j++) {
      const cx = i * 44 + 22, cz = j * 44 + 22
      if (Math.max(Math.abs(cx), Math.abs(cz)) > REACH) continue
      const zGreen = (i + j) % 2 === 0
      for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const px = cx + sx * 9.6, pz = cz + sz * 9.6
        if (blocked(px, pz)) continue
        // alternate corners serve the two streets
        const forZ = sx === sz
        sigPoles.add(V(px, 0, pz), V(1, 6.4, 1), POLE)
        const hx = forZ ? cx + sx * 4.5 : px, hz = forZ ? pz : cz + sz * 4.5
        const ax = (px + hx) / 2, az = (pz + hz) / 2
        sigArms.add(V(ax, 6.1, az), forZ ? V(Math.abs(px - hx), 0.14, 0.14) : V(0.14, 0.14, Math.abs(pz - hz)), POLE)
        sigHeads.add(V(hx, 4.9, hz), V(0.42, 1.15, 0.42), [0.06, 0.06, 0.07])
        const green = forZ ? zGreen : !zGreen
        // the lamps face the oncoming traffic of the street this head serves
        const face = forZ ? V(0, 0, -sz * 0.23) : V(-sx * 0.23, 0, 0)
        const lamp = (y, col) => sigLamps.add(V(hx, y, hz).add(face), V(0.12, 0.12, 0.12), col)
        lamp(5.78, green ? OFF : RED)
        lamp(5.47, OFF)
        lamp(5.16, green ? GREEN : OFF)
      }
    }
  }

  // ---- street furniture: benches, bollards, newspaper boxes, mailboxes, bus shelters ----
  // Placed in street space: lx runs along the street, lz from the kerb toward the buildings.
  const wood = new Batch(unit()), iron = new Batch(unit()), paintBox = new Batch(unit())
  const bollards = new Batch(new THREE.CylinderGeometry(0.11, 0.13, 1, 10).translate(0, 0.5, 0))
  const bands = new Batch(new THREE.CylinderGeometry(0.115, 0.115, 1, 10, 1, true).translate(0, 0.5, 0))
  const panes = new Batch(unit()), ads = new Batch(unit())
  const IRON = [0.07, 0.065, 0.09], WOOD = [0.42, 0.24, 0.14]
  const streetBox = (batch, c, axisZ, side, along, lx, lz, y, sx, sy, sz, col) => {
    const off = 7 + lz
    const x = axisZ ? c + side * off : along + lx
    const z = axisZ ? along + lx : c + side * off
    batch.add(V(x, y, z), axisZ ? V(sz, sy, sx) : V(sx, sy, sz), col)
    return [x, z]
  }
  const bench = (c, axisZ, side, along, lz) => {
    for (const k of [-1, 0, 1]) streetBox(wood, c, axisZ, side, along, 0, lz + k * 0.13, 0.43, 1.8, 0.04, 0.1, WOOD)
    for (const [y, dz] of [[0.62, 0.26], [0.78, 0.29]]) streetBox(wood, c, axisZ, side, along, 0, lz + dz, y, 1.8, 0.1, 0.04, WOOD)
    for (const e of [-0.85, 0.85]) {
      streetBox(iron, c, axisZ, side, along, e, lz, 0, 0.06, 0.45, 0.5, IRON)
      streetBox(iron, c, axisZ, side, along, e, lz + 0.3, 0, 0.06, 0.9, 0.06, IRON)
    }
  }
  const NEWS = [[0.6, 0.06, 0.08], [0.06, 0.18, 0.5], [0.75, 0.55, 0.05], [0.05, 0.4, 0.2]]
  const nearCrossing = (along) => {
    const m = (((along - 22) % 44) + 44) % 44
    return Math.min(m, 44 - m) < 14
  }
  for (let k = -N - 1; k <= N; k++) {
    const c = k * 44 + 22
    for (let j = -Math.ceil(REACH / 44); j <= Math.ceil(REACH / 44); j++) {
      for (const side of [-1, 1]) {
        for (const axisZ of [true, false]) {
          // a bench a quarter of the way between lamp and tree
          const a1 = j * 44 + 5.5
          if (Math.abs(a1) < REACH && !nearCrossing(a1) && R() < 0.4) {
            const [x, z] = axisZ ? [c + side * 8.4, a1] : [a1, c + side * 8.4]
            if (!blocked(x, z)) bench(c, axisZ, side, a1, 1.25)
          }
          // now and then a bus shelter
          const a2 = j * 44 + 16
          if (Math.abs(a2) < REACH && !nearCrossing(a2) && R() < 0.12) {
            const [x, z] = axisZ ? [c + side * 8.2, a2] : [a2, c + side * 8.2]
            if (blocked(x, z)) continue
            for (const lx of [-1.8, 1.8]) for (const lz of [0.5, 1.85]) streetBox(iron, c, axisZ, side, a2, lx, lz, 0, 0.08, 2.5, 0.08, IRON)
            streetBox(iron, c, axisZ, side, a2, 0, 1.15, 2.5, 3.9, 0.1, 1.7, [0.12, 0.11, 0.15])
            streetBox(panes, c, axisZ, side, a2, 0, 1.88, 0.15, 3.5, 2.2, 0.03, [0.08, 0.12, 0.2])
            streetBox(ads, c, axisZ, side, a2, 1.86, 1.15, 0.2, 0.05, 1.9, 1.15, R() < 0.5 ? [2.2, 0.4, 1.4] : [0.5, 1.8, 2.2])
            bench(c, axisZ, side, a2, 1.45)
          }
        }
      }
    }
  }
  // corners: bollards along the kerb, newspaper boxes and the odd mailbox
  for (let i = -N - 1; i <= N; i++) {
    for (let j = -N - 1; j <= N; j++) {
      const cx = i * 44 + 22, cz = j * 44 + 22
      if (Math.max(Math.abs(cx), Math.abs(cz)) > REACH) continue
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (const [ox, oz] of [[7.5, 10], [7.5, 12.9], [10, 7.5], [12.9, 7.5]]) {
            const x = cx + sx * ox, z = cz + sz * oz
            if (blocked(x, z)) continue
            bollards.add(V(x, 0, z), V(1, 0.95, 1), IRON)
            bands.add(V(x, 0.72, z), V(1, 0.09, 1), [2.2, 2.0, 1.7])
          }
          if (R() < 0.45) {
            const x = cx + sx * 8.5, z = cz + sz * 14.5
            if (!blocked(x, z)) for (const d of [0, 0.62]) {
              const col = NEWS[Math.floor(R() * NEWS.length)]
              paintBox.add(V(x, 0, z + sz * d), V(0.45, 1.0, 0.5), col)
              iron.add(V(x - sx * 0.23, 0.62, z + sz * d), V(0.02, 0.3, 0.36), [0.5, 0.55, 0.7])
            }
          }
          if (R() < 0.25) {
            const x = cx + sx * 14.5, z = cz + sz * 8.5
            if (!blocked(x, z)) {
              paintBox.add(V(x, 0, z), V(0.55, 1.05, 0.5), [0.05, 0.12, 0.42])
              paintBox.add(V(x, 1.05, z), V(0.58, 0.12, 0.53), [0.06, 0.14, 0.48])
              iron.add(V(x, 0.82, z - sz * 0.26), V(0.32, 0.05, 0.02), [0.6, 0.6, 0.65])
            }
          }
        }
      }
    }
  }

  // Gargoyles crouch on the perch posts of stone buildings, looking out over the street.
  for (const b of boxes) {
    if (b.kind !== 'post' || !b.gargoyle) continue
    const cx = (b.min[0] + b.max[0]) / 2
    const cz = (b.min[2] + b.max[2]) / 2
    const y = b.min[1] + 1.0
    const s = 1.15
    gargoyles.add(V(cx, y, cz), V(s, s, s), [0.26, 0.21, 0.29], b.faceYaw)
    // two ember eyes
    const fwd = V(-Math.sin(b.faceYaw), 0, -Math.cos(b.faceYaw))
    const right = V(Math.cos(b.faceYaw), 0, -Math.sin(b.faceYaw))
    for (const sd of [-1, 1]) {
      const e = V(cx, y + 1.02 * s, cz).addScaledVector(fwd, 0.645 * s).addScaledVector(right, sd * 0.09 * s)
      eyes.add(e, V(s, s, s), [5, 0.35, 0.1], b.faceYaw)
    }
  }

  const stoneMat = propMaterial(surfaces.castle, 1.4, 3.4)
  const metalMat = propMaterial(surfaces.metal, 1.0, 2.0)
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const group = new THREE.Group()
  const solid = (batch, mat) => {
    const mesh = batch.build(mat)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const batch of [cornices, piers, pierCaps, gargoyles]) solid(batch, stoneMat)
  for (const batch of [awnings, poles, arms, fins]) group.add(batch.build(metalMat, false, false))
  group.add(heads.build(glow, true, false), eyes.build(glow, true, false))
  group.add(wood.build(metalMat, false, false), iron.build(metalMat, false, false), paintBox.build(metalMat, false, false), bollards.build(metalMat, false, false), panes.build(metalMat, false, false), bands.build(glow, true, false), ads.build(glow, true, false))
  group.add(sigPoles.build(metalMat, false, false), sigArms.build(metalMat, false, false), sigHeads.build(metalMat, false, false), sigLamps.build(glow, true, false))
  return { group, lampLights, lampSpots }
}
