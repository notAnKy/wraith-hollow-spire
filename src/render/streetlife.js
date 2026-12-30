import { phone } from '../core/device.js'
import * as THREE from 'three/webgpu'
import { N, REACH } from '../world/extent.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, select, vec3, float, step } from 'three/tsl'
import { carGeometry, carSurface, CAR_TYPES, CAR_PAINTS, CAR_SIZE } from './traffic.js'
import { chunked } from './chunks.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'

// Street life: autumn trees on the pavements, cars parked along the kerbs, and people walking.
// Streets run along x = 44k + 22 and z = 44k + 22 (see the street material).

const V = (x, y, z) => new THREE.Vector3(x, y, z)

// A street tree drawn the way a comic would: faceted leaf clumps gathered round the ends of three
// branches. far: two clumps, for trees past ~70 m.
export function treeGeometry(far = false) {
  const parts = []
  const clump = (r, x, y, z, d = 1) => parts.push(new THREE.IcosahedronGeometry(r, d).translate(x, y, z))
  if (far) {
    clump(1.7, 0, 4.7, 0, 0)
    clump(1.2, 0.5, 5.6, 0.2, 0)
  } else {
    clump(1.35, 0, 4.7, 0)
    clump(1.0, 1.15, 4.3, 0.35)
    clump(0.95, -1.05, 4.45, -0.45)
    clump(0.9, 0.2, 4.2, -1.1)
    clump(0.85, -0.3, 4.15, 1.05)
    clump(0.95, 0.15, 5.75, 0.15)
    clump(0.7, 0.85, 5.3, -0.6)
  }
  for (const g of parts) g.deleteAttribute('uv')
  return mergeGeometries(parts)
}

// Trunk, branches, an iron tree guard and the square soil pit it stands in.
export function trunkGeometry(far = false) {
  const parts = [new THREE.CylinderGeometry(0.11, 0.2, 4.3, far ? 4 : 8).translate(0, 2.15, 0)]
  if (!far) {
    const branch = (len, tilt, yaw) => {
      const g = new THREE.CylinderGeometry(0.04, 0.08, len, 6).translate(0, len / 2, 0).rotateZ(tilt).rotateY(yaw).translate(0, 3.0, 0)
      parts.push(g)
    }
    branch(1.5, 0.75, 0.3)
    branch(1.4, 0.7, 2.4)
    branch(1.3, 0.65, 4.3)
    // guard: four posts and two rings of rails, 1.2 m square; the soil pit under it
    const r = 0.6
    for (const [x, z] of [[r, r], [-r, r], [r, -r], [-r, -r]]) parts.push(new THREE.BoxGeometry(0.035, 0.75, 0.035).translate(x, 0.375, z))
    for (const y of [0.35, 0.72]) {
      parts.push(new THREE.BoxGeometry(1.2, 0.03, 0.03).translate(0, y, r), new THREE.BoxGeometry(1.2, 0.03, 0.03).translate(0, y, -r))
      parts.push(new THREE.BoxGeometry(0.03, 0.03, 1.2).translate(r, y, 0), new THREE.BoxGeometry(0.03, 0.03, 1.2).translate(-r, y, 0))
    }
    parts.push(new THREE.BoxGeometry(1.3, 0.03, 1.3).translate(0, 0.015, 0))
  }
  for (const g of parts) g.deleteAttribute('uv')
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
}

// A pedestrian in parts (1.75 m tall, facing +z), each its own batch so each gets its own colour:
// coat and body, head, legs; a hat on some, a bag on others.
function personParts() {
  const clean = (g) => {
    g.deleteAttribute('uv')
    return g
  }
  return {
    coat: clean(new THREE.CapsuleGeometry(0.22, 0.55, 4, 10).translate(0, 1.15, 0)),
    head: clean(new THREE.SphereGeometry(0.12, 12, 8).translate(0, 1.62, 0.01)),
    legs: mergeGeometries([new THREE.CapsuleGeometry(0.075, 0.62, 4, 8).translate(-0.1, 0.42, 0), new THREE.CapsuleGeometry(0.075, 0.62, 4, 8).translate(0.1, 0.42, 0)].map(clean)),
    hat: mergeGeometries([new THREE.CylinderGeometry(0.19, 0.19, 0.02, 14).translate(0, 1.71, 0), new THREE.CylinderGeometry(0.11, 0.12, 0.13, 12).translate(0, 1.78, 0)].map(clean)),
    bag: mergeGeometries([new THREE.BoxGeometry(0.1, 0.28, 0.3).translate(0.27, 1.0, 0), new THREE.BoxGeometry(0.03, 0.5, 0.03).translate(0.2, 1.3, 0)].map(clean)),
  }
}

export function buildStreetLife(boxes, R, hero) {
  const solids = boxes.filter((b) => b.kind !== 'ground' && b.min[1] < 3)
  const blocked = (x, z, r) => solids.some((b) => x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)
  const group = new THREE.Group()
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = V(0, 1, 0)
  const c = new THREE.Color()

  // ---- trees: on the pavement, halfway between streetlamps ----
  const trees = []
  for (let k = -N - 1; k <= N; k++) {
    const s = k * 44 + 22
    for (let j = -Math.ceil(REACH / 22); j <= Math.ceil(REACH / 22); j++) {
      const along = j * 22
      if (R() < 0.35) continue
      for (const side of [-1, 1]) {
        for (const axisZ of [true, false]) {
          const x = axisZ ? s + side * 8.2 : along
          const z = axisZ ? along : s + side * 8.2
          if (Math.max(Math.abs(x), Math.abs(z)) > REACH || blocked(x, z, 1.2)) continue
          // keep crossings clear
          const cx = ((x - 22) % 44 + 44) % 44, cz = ((z - 22) % 44 + 44) % 44
          if (Math.min(cx, 44 - cx) < 10 && Math.min(cz, 44 - cz) < 10) continue
          if (R() < 0.3) continue
          trees.push({ x, z, s: 0.85 + R() * 0.4, yaw: R() * 6.28, hue: R() })
        }
      }
    }
  }
  // autumn in the city: amber, rust, plum, with a few still green
  // mostly greens, a few trees already turning
  const AUTUMN = [[0.18, 0.42, 0.16], [0.12, 0.34, 0.2], [0.32, 0.46, 0.14], [0.1, 0.3, 0.26], [0.24, 0.38, 0.1], [0.4, 0.5, 0.18], [0.78, 0.36, 0.12], [0.62, 0.18, 0.1], [0.85, 0.55, 0.18]]
  const treeMats = trees.map((t) => new THREE.Matrix4().compose(V(t.x, 0, t.z), new THREE.Quaternion().setFromAxisAngle(up, t.yaw), V(t.s, t.s, t.s)))
  const treeCols = trees.map((t) => new THREE.Color().setRGB(...AUTUMN[Math.floor(t.hue * AUTUMN.length)], THREE.SRGBColorSpace))
  group.add(chunked(trunkGeometry(), new THREE.MeshStandardMaterial({ color: 0x241a20, roughness: 0.9 }), treeMats, null, { far: { geo: trunkGeometry(true), dist: 70 } }))
  group.add(chunked(treeGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), treeMats, treeCols, { far: { geo: treeGeometry(true), dist: 70 } }))

  // ---- parked cars: nose to tail along the kerbs, gaps at crossings and hydrants ----
  const parked = []
  for (let k = -N - 1; k <= N; k++) {
    const s = k * 44 + 22
    for (let along = -REACH; along < REACH; along += 5.6 + R() * 2.5) {
      for (const side of [-1, 1]) {
        if (R() < 0.66) continue
        for (const axisZ of [true, false]) {
          const x = axisZ ? s + side * 5.6 : along
          const z = axisZ ? along : s + side * 5.6
          const cx = ((x - 22) % 44 + 44) % 44, cz = ((z - 22) % 44 + 44) % 44
          if (Math.min(cx, 44 - cx) < 9 && Math.min(cz, 44 - cz) < 9) continue
          if (blocked(x, z, 1.3)) continue
          const dir = side > 0 ? 1 : -1
          const yaw = axisZ ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2
          parked.push({ x, z, yaw, paint: R() })
        }
      }
    }
  }
  const carMat = new THREE.MeshStandardNodeMaterial()
  // the instance colour carries the paint; parked cars have their lights off, a faint tail glow
  carSurface(carMat, vec3(1.0), vec3(0.15, 0.14, 0.12), vec3(0.0), vec3(0.6, 0.02, 0.03))
  // muted city colours: taxi amber, deep red, teal, cream, slate, black
  // noir: deep, glossy paints that pick up the neon instead of glowing pale themselves
  const PAINTS = [[0.42, 0.28, 0.06], [0.3, 0.05, 0.07], [0.05, 0.2, 0.24], [0.22, 0.2, 0.24], [0.14, 0.15, 0.2], [0.04, 0.04, 0.05]]
  // every body type, every city paint; about one in six is a taxi. Each batch swaps to a cheap
  // stand-in past 60 m.
  for (const p of parked) {
    const t = (p.paint * 7919) % 1
    p.taxi = p.paint < 0.16
    p.type = p.taxi ? 'sedan' : t < 0.36 ? 'sedan' : t < 0.64 ? 'compact' : t < 0.82 ? 'van' : 'pickup'
  }
  for (const kind of [...CAR_TYPES, 'taxi']) {
    const list = parked.filter((p) => (kind === 'taxi' ? p.taxi : !p.taxi && p.type === kind))
    if (!list.length) continue
    const carMats = list.map((p) => new THREE.Matrix4().compose(V(p.x, 0, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.yaw), V(1, 1, 1)))
    const carCols = list.map((p) => kind === 'taxi'
      ? new THREE.Color().setRGB(0.62, 0.42, 0.05, THREE.SRGBColorSpace)
      : new THREE.Color().setRGB(...CAR_PAINTS[Math.floor(((p.paint * 104729) % 1) * CAR_PAINTS.length)], THREE.LinearSRGBColorSpace))
    const opts = { type: kind === 'taxi' ? 'sedan' : kind, taxi: kind === 'taxi' }
    group.add(chunked(carGeometry(opts), carMat, carMats, carCols, { castShadow: false, far: { geo: carGeometry({ ...opts, far: true }), dist: 60 } }))
  }


  // ---- people walking the pavements ----
  const walkers = []
  for (let i = 0; i < 360; i++) {
    const k = Math.floor(R() * (2 * N + 2)) - N - 1
    walkers.push({
      s: k * 44 + 22 + (R() < 0.5 ? -1 : 1) * (7.6 + R() * 1.0),
      axisZ: R() < 0.5,
      along: (R() - 0.5) * 2 * REACH,
      dir: R() < 0.5 ? 1 : -1,
      speed: 1.1 + R() * 0.6,
      phase: R() * 10,
      coat: R(),
      h: 0.9 + R() * 0.2,
      wid: 0.82 + R() * 0.4,
      skin: R(),
      legs: R(),
      hat: R() < 0.32,
      bag: R() < 0.3,
      hatCol: R(),
    })
  }
  // coats: black, navy, camel, olive, burgundy, red, mustard, teal, grey, cream, forest, plum, denim, orange
  const COATS = [[0.12, 0.12, 0.16], [0.1, 0.13, 0.3], [0.58, 0.44, 0.28], [0.34, 0.36, 0.2], [0.4, 0.1, 0.16], [0.7, 0.16, 0.14], [0.76, 0.58, 0.18],
    [0.1, 0.42, 0.44], [0.42, 0.42, 0.45], [0.82, 0.78, 0.68], [0.12, 0.3, 0.18], [0.38, 0.18, 0.42], [0.24, 0.34, 0.55], [0.82, 0.4, 0.14]]
  const SKIN = [[0.92, 0.74, 0.6], [0.8, 0.58, 0.42], [0.62, 0.42, 0.3], [0.44, 0.28, 0.2], [0.3, 0.2, 0.15], [0.96, 0.82, 0.7]]
  const TROUSERS = [[0.08, 0.08, 0.1], [0.14, 0.2, 0.36], [0.32, 0.3, 0.26], [0.24, 0.24, 0.26], [0.5, 0.42, 0.3], [0.2, 0.12, 0.1]]
  const HATS = [[0.08, 0.08, 0.1], [0.5, 0.36, 0.22], [0.55, 0.1, 0.12], [0.22, 0.26, 0.3]]
  const pick = (list, r) => list[Math.floor(r * list.length)]
  const parts = personParts()
  const crowd = (geo, list) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), Math.max(1, list.length))
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = false
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const all = walkers.map((_, i) => i)
  const withHat = all.filter((i) => walkers[i].hat)
  const withBag = all.filter((i) => walkers[i].bag)
  const people = crowd(parts.coat, all), heads = crowd(parts.head, all), legs = crowd(parts.legs, all)
  const hats = crowd(parts.hat, withHat), bags = crowd(parts.bag, withBag)
  walkers.forEach((w, i) => {
    people.setColorAt(i, c.setRGB(...pick(COATS, w.coat), THREE.SRGBColorSpace))
    heads.setColorAt(i, c.setRGB(...pick(SKIN, w.skin), THREE.SRGBColorSpace))
    legs.setColorAt(i, c.setRGB(...pick(TROUSERS, w.legs), THREE.SRGBColorSpace))
  })
  withHat.forEach((i, k) => hats.setColorAt(k, c.setRGB(...pick(HATS, walkers[i].hatCol), THREE.SRGBColorSpace)))
  withBag.forEach((i, k) => bags.setColorAt(k, c.setRGB(...pick(TROUSERS, walkers[i].hatCol), THREE.SRGBColorSpace)))
  const slotHat = new Map(withHat.map((i, k) => [i, k]))
  const slotBag = new Map(withBag.map((i, k) => [i, k]))

  const p = V(0, 0, 0)
  const sc = V(1, 1, 1)
  // a phone draws only the nearest of them (they are dots beyond), so a place in the batch changes hands
  const SHOWN = phone ? 80 : walkers.length
  const paint = (mesh, k, list, r) => mesh.setColorAt(k, c.setRGB(...pick(list, r), THREE.SRGBColorSpace))

  // The walkers nearest the camera become real people: the rigged body in a coloured coat,
  // playing the walk cycle at their own pace. The rest stay cheap silhouettes.
  const NEAR = phone ? 2 : 6
  const actors = []
  const walk = hero?.animations.find((a) => a.name === 'Walk_Loop')
  if (hero && walk) {
    for (let i = 0; i < NEAR; i++) {
      const model = SkeletonUtils.clone(hero.scene)
      const coat = COATS[(i * 5 + 3) % COATS.length]
      model.traverse((o) => {
        if (!o.isMesh) return
        o.frustumCulled = false
        o.castShadow = false // frame rate: animated people skip the shadow pass
        if (o.isSkinnedMesh) o.material = new THREE.MeshStandardMaterial({ color: c.setRGB(...coat, THREE.SRGBColorSpace).clone(), roughness: 0.75, normalMap: o.material.normalMap ?? null })
      })
      model.visible = false
      const mixer = new THREE.AnimationMixer(model)
      const action = mixer.clipAction(walk)
      action.play()
      action.time = Math.random() * walk.duration
      group.add(model)
      actors.push({ model, mixer, action })
    }
  }
  const pos = walkers.map(() => V(0, 0, 0))
  const yaws = new Float32Array(walkers.length)
  const order = walkers.map((_, i) => i)
  const d2 = new Float32Array(walkers.length)
  const hidden = new Set()
  let lastTime = 0

  return {
    group,
    counts: { trees: trees.length, parked: parked.length, people: walkers.length },
    // parked cars are solid: you climb over them or go round
    colliders: parked.map((p) => {
      const [hl, hw, h] = CAR_SIZE[p.type] ?? CAR_SIZE.sedan
      const alongZ = Math.abs(Math.cos(p.yaw)) > 0.5
      const ex = alongZ ? hw : hl, ez = alongZ ? hl : hw
      return { min: [p.x - ex, 0, p.z - ez], max: [p.x + ex, h, p.z + ez], kind: 'car' }
    }),
    update(time, camPos) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime))
      lastTime = time
      walkers.forEach((w, i) => {
        const t = ((w.along + time * w.speed * w.dir + REACH) % (2 * REACH) + 2 * REACH) % (2 * REACH) - REACH
        if (w.axisZ) pos[i].set(w.s, 0, t)
        else pos[i].set(t, 0, w.s)
        yaws[i] = w.axisZ ? (w.dir > 0 ? 0 : Math.PI) : w.dir > 0 ? Math.PI / 2 : -Math.PI / 2
        d2[i] = camPos ? pos[i].distanceToSquared(camPos) : 1e9
      })
      // the nearest walkers within 70 m get a real animated body
      hidden.clear()
      if (actors.length && camPos) {
        order.sort((a, b) => d2[a] - d2[b])
        actors.forEach((a, k) => {
          const i = order[k]
          if (d2[i] > 40 * 40) {
            a.model.visible = false
            return
          }
          const w = walkers[i]
          a.model.visible = true
          a.model.position.copy(pos[i])
          a.model.rotation.y = yaws[i]
          a.model.scale.set(w.h * w.wid, w.h, w.h * Math.min(1.1, w.wid))
          a.action.timeScale = w.speed / 1.3
          a.mixer.update(dt)
          hidden.add(i)
        })
      }
      if (phone) {
        if (!actors.length) order.sort((a, b) => d2[a] - d2[b])
        let nh = 0, nb = 0
        for (let k = 0; k < SHOWN; k++) {
          const i = order[k], w = walkers[i]
          p.copy(pos[i]).setY(Math.abs(Math.sin(time * w.speed * 5 + w.phase)) * 0.04)
          q.setFromAxisAngle(up, yaws[i])
          if (hidden.has(i)) sc.set(0, 0, 0)
          else sc.set(w.wid, w.h, Math.min(1.15, w.wid))
          m.compose(p, q, sc)
          for (const mesh of [people, heads, legs]) mesh.setMatrixAt(k, m)
          paint(people, k, COATS, w.coat)
          paint(heads, k, SKIN, w.skin)
          paint(legs, k, TROUSERS, w.legs)
          if (w.hat) {
            hats.setMatrixAt(nh, m)
            paint(hats, nh++, HATS, w.hatCol)
          }
          if (w.bag) {
            bags.setMatrixAt(nb, m)
            paint(bags, nb++, TROUSERS, w.hatCol)
          }
        }
        people.count = heads.count = legs.count = SHOWN
        hats.count = nh
        bags.count = nb
        for (const mesh of [people, heads, legs, hats, bags]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
        return
      }
      walkers.forEach((w, i) => {
        const bob = Math.abs(Math.sin(time * w.speed * 5 + w.phase)) * 0.04
        p.copy(pos[i]).setY(bob)
        q.setFromAxisAngle(up, yaws[i])
        if (hidden.has(i)) sc.set(0, 0, 0)
        else sc.set(w.wid, w.h, Math.min(1.15, w.wid))
        m.compose(p, q, sc)
        people.setMatrixAt(i, m)
        heads.setMatrixAt(i, m)
        legs.setMatrixAt(i, m)
        if (slotHat.has(i)) hats.setMatrixAt(slotHat.get(i), m)
        if (slotBag.has(i)) bags.setMatrixAt(slotBag.get(i), m)
      })
      for (const mesh of [people, heads, legs, hats, bags]) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
