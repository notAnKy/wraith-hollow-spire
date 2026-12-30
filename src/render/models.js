import { phone } from '../core/device.js'
import * as THREE from 'three/webgpu'
import { facadeOf } from '../world/facade.js'
import { N, REACH } from '../world/extent.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { STYLE } from '../world/style.js'
import { raycast } from '../world/collide.js'

// Street furniture from Poly Haven (CC0) plus procedural overhead cables.
// Each kit file holds several variants; `pick` chooses one, which is re-origined so it can be
// stood on the floor ('floor': centred, base at y=0) or hung on a wall ('wall': back at z=0, facing +z).

function pick(root, keep, anchor) {
  root.updateMatrixWorld(true)
  const parts = []
  root.traverse((o) => {
    if (!o.isMesh) return
    let n = o
    let ok = false
    while (n) {
      if (n.name && keep(n.name)) ok = true
      n = n.parent
    }
    if (!ok) return
    parts.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material })
  })
  const box = new THREE.Box3()
  for (const p of parts) {
    p.geo.computeBoundingBox()
    box.union(p.geo.boundingBox)
  }
  const c = box.getCenter(new THREE.Vector3())
  const shift = anchor === 'floor' ? new THREE.Vector3(-c.x, -box.min.y, -c.z) : new THREE.Vector3(-c.x, 0, -box.min.z)
  for (const p of parts) p.geo.translate(shift.x, shift.y, shift.z)
  const size = box.getSize(new THREE.Vector3())
  return { parts, size, minY: box.min.y + shift.y }
}

// Detailed models only near the camera: each kit keeps its placements' matrices and, a few times a
// second, draws just the nearest `cap` within `radius` metres (these meshes are tens of thousands of
// triangles each; drawing all of them everywhere cost ~40M triangles a frame).
const drawSets = []
function instance(group, kit, placements, { cap = 40, radius = 90, shadows = false } = {}) {
  if (!placements.length) return
  if (phone) {
    cap = Math.ceil(cap / 3)
    radius *= 0.6
  }
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const mats = placements.map((pl) => {
    q.setFromAxisAngle(up, pl.yaw)
    return new THREE.Matrix4().compose(pl.p, q, new THREE.Vector3(pl.s ?? 1, pl.s ?? 1, pl.s ?? 1))
  })
  const meshes = kit.parts.map(({ geo, mat }) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.min(cap, placements.length))
    mesh.count = 0
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  })
  drawSets.push({ placements, mats, meshes, cap, r2: radius * radius, d2: new Float32Array(placements.length), order: placements.map((_, i) => i) })
}

function updateDrawSets(camPos) {
  for (const set of drawSets) {
    const { placements, d2, order } = set
    let n = 0
    for (let i = 0; i < placements.length; i++) {
      d2[i] = placements[i].p.distanceToSquared(camPos)
      if (d2[i] < set.r2) order[n++] = i
    }
    const near = order.slice(0, n).sort((a, b) => d2[a] - d2[b]).slice(0, set.cap)
    for (const mesh of set.meshes) {
      near.forEach((idx, k) => mesh.setMatrixAt(k, set.mats[idx]))
      mesh.count = near.length
      if (phone) mesh.visible = near.length > 0
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

export function placeStreetModels(scene, models, boxes, lampSpots, R) {
  const group = new THREE.Group()
  const lights = []
  const colliders = []
  const V = (x, y, z) => new THREE.Vector3(x, y, z)

  const hydrant = pick(models.fire_hydrant, (n) => n.includes('aged'), 'floor')
  const bin = pick(models.metal_trash_can, (n) => n.includes('rust'), 'floor')
  const aircon = pick(models.exterior_aircon_unit, (n) => n.includes('rusted'), 'wall')
  const lantern = pick(models.street_lamp_02, () => true, 'wall')
  const statue = pick(models.gothic_statue, () => true, 'floor')
  const secLight = pick(models.security_light, () => true, 'wall')
  // the tallest, thinnest piece of the pipe kit is the straight vertical run
  let bestPipe = null
  for (const child of models.modular_industrial_pipes_01.children) {
    const k = pick(models.modular_industrial_pipes_01, (n) => n === child.name, 'wall')
    const ratio = k.size.y / Math.max(k.size.x, 0.01)
    if (!bestPipe || ratio > bestPipe.ratio) bestPipe = { ...k, ratio }
  }
  const pipe = bestPipe

  const solids = boxes.filter((b) => b.kind !== 'ground' && b.kind !== 'post')
  const blocked = (x, z, r = 0.6) => solids.some((b) => b.min[1] < 3 && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)
  const inCity = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 290

  // Faces of ground-standing buildings, as a frame: outward normal n, along-axis t.
  const faces = []
  for (const b of boxes) {
    if ((b.kind !== 'tower' && b.kind !== 'gothic') || b.min[1] > 1) continue
    const H = b.max[1] - b.min[1]
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xFace = nx !== 0
      const lo = xFace ? b.min[2] : b.min[0]
      const len = xFace ? b.max[2] - b.min[2] : b.max[0] - b.min[0]
      const at = nx > 0 ? b.max[0] : nx < 0 ? b.min[0] : nz > 0 ? b.max[2] : b.min[2]
      const point = (u, y, out) => (xFace ? V(at + nx * out, y, lo + u) : V(lo + u, y, at + nz * out))
      faces.push({ b, H, len, point, yaw: Math.atan2(nx, nz), n: V(nx, 0, nz) })
    }
  }

  const P = { hydrant: [], bin: [], aircon: [], lantern: [], pipe: [], sec: [], statue: [] }

  // Hydrants on the kerb, every other lamp, a few metres along.
  lampSpots.forEach((s, i) => {
    if (i % 2 || R() < 0.4) return
    const x = s.axisZ ? s.x - s.side * 0.4 : s.x + 5
    const z = s.axisZ ? s.z + 5 : s.z - s.side * 0.4
    if (!inCity(x, z) || blocked(x, z)) return
    P.hydrant.push({ p: V(x, 0, z), yaw: R() * Math.PI * 2 })
  })

  for (const f of faces) {
    const mid = f.point(f.len / 2, 0, 0)
    if (!inCity(mid.x, mid.z)) continue
    const style = f.b.style

    // Bins against the shopfronts.
    if (R() < 0.45) {
      const u = 1 + R() * (f.len - 2)
      P.bin.push({ p: f.point(u, 0, 0.55), yaw: f.yaw + (R() - 0.5) * 0.6 })
    }

    // AC units under windows on brick and concrete buildings.
    if (style === STYLE.concrete) {
      const fac = facadeOf(f.b)
      const cols = Math.max(1, Math.floor(f.len / fac.colW))
      const cw = f.len / cols
      const floors = Math.min(Math.floor(f.H / fac.floorH) - 1, 10)
      for (let k = 2; k <= floors; k++) {
        for (let c = 0; c < cols; c++) {
          if (R() > 0.13) continue
          P.aircon.push({ p: f.point((c + 0.5) * cw, k * fac.floorH + 0.05 - aircon.minY, 0), yaw: f.yaw })
        }
      }
      // one pipe run climbing the wall near a corner
      if (R() < 0.35 && f.H > 12) {
        const u = R() < 0.5 ? 0.7 : f.len - 0.7
        const top = Math.min(f.H - 1.5, 40)
        for (let y = 0; y < top; y += pipe.size.y) P.pipe.push({ p: f.point(u, y - pipe.minY, 0), yaw: f.yaw })
      }
    }

    // Wrought-iron lanterns on the gothic stone, each throwing warm light.
    if (style === STYLE.stone) {
      for (let u = 4; u < f.len - 2; u += 8 + R() * 4) {
        const p = f.point(u, 5.7 - lantern.minY, 0)
        P.lantern.push({ p, yaw: f.yaw })
        if (R() < 0.6) lights.push({ p: p.clone().addScaledVector(f.n, 0.7).add(V(0, 0.6, 0)), color: new THREE.Color(1.0, 0.62, 0.3), intensity: 30, distance: 11 })
      }
    }

    // Security lamps over a few loading doors: cold white pools.
    if (R() < 0.18) {
      const p = f.point(1.5 + R() * (f.len - 3), 3.5, 0)
      P.sec.push({ p, yaw: f.yaw })
      lights.push({ p: p.clone().addScaledVector(f.n, 0.8).add(V(0, -0.3, 0)), color: new THREE.Color(0.75, 0.85, 1.0), intensity: 22, distance: 10 })
    }
  }

  // Statues on plinths in the open plazas, and four on the Spire's terrace.
  for (let i = -N; i <= N; i++) {
    for (let j = -N; j <= N; j++) {
      const x = i * 44, z = j * 44
      if ((i === 0 && j === 0) || blocked(x, z, 3)) continue
      const pedestal = { min: [x - 1.4, 0, z - 1.4], max: [x + 1.4, 2.6, z + 1.4], kind: 'prop' }
      colliders.push(pedestal)
      P.statue.push({ p: V(x, 2.6, z), yaw: R() * Math.PI * 2, s: 2.2, pedestal })
    }
  }
  for (const [x, z, yaw] of [[0, 9.3, 0], [0, -9.3, Math.PI], [9.3, 0, Math.PI / 2], [-9.3, 0, -Math.PI / 2]]) {
    P.statue.push({ p: V(x, 150, z), yaw, s: 1.6 })
  }

  instance(group, hydrant, P.hydrant, { cap: 4, radius: 32 })
  instance(group, bin, P.bin, { cap: 10, radius: 45 })
  instance(group, aircon, P.aircon, { cap: 10, radius: 40 })
  instance(group, lantern, P.lantern, { cap: 6, radius: 38 })
  instance(group, pipe, P.pipe, { cap: 60, radius: 70 })
  instance(group, secLight, P.sec, { cap: 6, radius: 40 })
  instance(group, statue, P.statue, { cap: 8, radius: 220, shadows: true })

  // Pedestals: dark stone blocks.
  const pedGeo = new THREE.BoxGeometry(2.8, 2.6, 2.8).translate(0, 1.3, 0)
  const pedestals = P.statue.filter((s) => s.pedestal)
  if (pedestals.length) {
    const ped = new THREE.InstancedMesh(pedGeo, new THREE.MeshStandardMaterial({ color: 0x2a2430, roughness: 0.8 }), pedestals.length)
    const m = new THREE.Matrix4()
    pedestals.forEach((s, i) => ped.setMatrixAt(i, m.makeTranslation(s.p.x, 0, s.p.z)))
    ped.castShadow = ped.receiveShadow = true
    group.add(ped)
  }

  // Overhead cables: sagging wires strung across the streets between facing buildings.
  const cableGeos = []
  const dir = new THREE.Vector3()
  for (let k = -N - 1; k <= N; k++) {
    const c = k * 44 + 22
    for (let along = -REACH; along < REACH; along += 9 + R() * 14) {
      if (R() < 0.45) continue
      const y = 8 + R() * 9
      for (const axisZ of [true, false]) {
        const o = axisZ ? V(c, y, along) : V(along, y, c)
        dir.set(axisZ ? 1 : 0, 0, axisZ ? 0 : 1)
        const a = raycast(solids, o, dir, 20)
        dir.negate()
        const b = raycast(solids, o, dir, 20)
        if (!a || !b) continue
        const pa = o.clone().addScaledVector(dir, -a.t)
        const pb = o.clone().addScaledVector(dir, b.t)
        const sag = 0.6 + R() * 1.4
        const pts = []
        for (let i = 0; i <= 12; i++) {
          const t = i / 12
          pts.push(pa.clone().lerp(pb, t).add(V(0, -sag * 4 * t * (1 - t), 0)))
        }
        cableGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.03, 4, false))
      }
    }
  }
  if (cableGeos.length) {
    const cables = new THREE.Mesh(mergeGeometries(cableGeos), new THREE.MeshStandardMaterial({ color: 0x08070a, roughness: 0.5, metalness: 0.3 }))
    cables.frustumCulled = false
    group.add(cables)
  }

  scene.add(group)
  let timer = 0
  return {
    update(dt, camPos) {
      timer -= dt
      if (timer > 0) return
      timer = 0.25
      updateDrawSets(camPos)
    },
    group, lights, colliders, counts: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.length])), cables: cableGeos.length }
}
